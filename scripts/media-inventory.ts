/// <reference lib="deno.ns" />

// Read-only inventory of every WordPress media reference in the content
// database and the source tree. Writes a manifest that groups WordPress size
// variants into originals, so the import step can work on assets rather than on
// URLs.
//
//   deno task media:inventory --db .local-db/experiment-1.db
//   deno task media:inventory --db .local-db/experiment-1.db --check-links
//
// Never writes to the database and never contacts WordPress; --check-links only
// issues HEAD requests against the referenced media URLs.

const DEFAULT_OUTPUT = ".migration/media-manifest.json";
const UPLOADS_MARKER = "/wp-content/uploads/";
const OWN_HOSTS = new Set(["ftbromania.ro", "www.ftbromania.ro"]);
// Atlas accepts these image formats as uploads. Anything else is reported as
// ineligible; the two svg logos referenced by the `platforme-digitale` guide are
// served from `static/legacy-media/` until Atlas gains SVG support.
const ATLAS_IMAGE_TYPES = new Set([
    "jpg",
    "jpeg",
    "png",
    "webp",
    "avif",
    "jxl",
    "heic",
    "heif",
]);

const URL_PATTERN =
    /(?:https?:)?\/\/[^\s"'<>()]*?\/wp-content\/uploads\/[^\s"'<>(),]+/g;
const SIZE_VARIANT_PATTERN = /-(\d+)x(\d+)(\.[A-Za-z0-9]+)$/;

interface Reference {
    source: "database" | "source";
    table?: string;
    rowId?: number;
    identity?: string;
    column?: string;
    file?: string;
}

interface Original {
    original: string;
    host: string;
    external: boolean;
    filename: string;
    extension: string;
    atlasEligible: boolean;
    variants: string[];
    references: Reference[];
}

interface Totals {
    databaseUrls: number;
    sourceUrls: number;
    distinctUrls: number;
    originals: number;
    ownMedia: number;
    external: number;
    atlasEligible: number;
    ineligible: number;
    deadLinks: number;
}

interface Manifest {
    generatedAt: string;
    database: string;
    sourceRoot: string;
    totals: Totals;
    byExtension: Record<string, number>;
    ineligible: { original: string; extension: string }[];
    external: { original: string; extension: string }[];
    deadLinks: { original: string; status: number | string }[];
    originals: Original[];
}

function usage(message?: string): never {
    if (message) console.error(`${message}\n`);
    console.error(
        [
            "Usage: deno task media:inventory [options]",
            "",
            "  --db <path>        SQLite database to scan (required unless",
            "                     TURSO_DATABASE_URL is a file: URL)",
            "  --src <dir>        Source tree to scan (default: src)",
            "  --out <path>       Manifest path (default: " + DEFAULT_OUTPUT +
            ")",
            "  --check-links      Request each original and report failures",
        ].join("\n"),
    );
    Deno.exit(2);
}

function parseArgs(args: string[]): {
    db: string;
    src: string;
    out: string;
    checkLinks: boolean;
} {
    let db = "";
    let src = "src";
    let out = DEFAULT_OUTPUT;
    let checkLinks = false;

    const envUrl = Deno.env.get("TURSO_DATABASE_URL") ?? "";
    if (envUrl.startsWith("file:")) db = envUrl.slice("file:".length);

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const next = () => {
            const value = args[++index];
            if (!value) usage(`Missing value for ${arg}`);
            return value;
        };
        if (arg === "--db") db = next();
        else if (arg === "--src") src = next();
        else if (arg === "--out") out = next();
        else if (arg === "--check-links") checkLinks = true;
        else usage(`Unknown argument: ${arg}`);
    }

    if (!db) {
        usage("No database selected. Pass --db or set TURSO_DATABASE_URL.");
    }
    return { db, src, out, checkLinks };
}

async function runSqlite(
    databasePath: string,
    sql: string,
): Promise<Record<string, unknown>[]> {
    const result = await new Deno.Command("sqlite3", {
        args: ["-readonly", "-json", databasePath, sql],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
    }).output();

    const stdout = new TextDecoder().decode(result.stdout).trim();
    const stderr = new TextDecoder().decode(result.stderr).trim();
    if (!result.success) {
        throw new Error(stderr || `sqlite3 failed: ${sql.slice(0, 80)}`);
    }
    if (!stdout) return [];
    return JSON.parse(stdout) as Record<string, unknown>[];
}

function normalizeUrl(value: string): string {
    return value.startsWith("//") ? `https:${value}` : value;
}

function extractUrls(value: string): string[] {
    const matches = value.match(URL_PATTERN) ?? [];
    return [...new Set(matches.map(normalizeUrl))].filter((url) =>
        url.includes(UPLOADS_MARKER)
    );
}

function groupingKey(url: string): string {
    // WordPress appends -WIDTHxHEIGHT before the extension for every generated
    // size. Collapsing it recovers the uploaded original.
    return url.replace(SIZE_VARIANT_PATTERN, "$3");
}

function extensionOf(url: string): string {
    const match = url.match(/\.([A-Za-z0-9]+)(?:[?#]|$)/);
    return match ? match[1].toLowerCase() : "";
}

function hostOf(url: string): string {
    try {
        return new URL(url).host;
    } catch {
        return "";
    }
}

function identityColumn(columns: string[]): string | undefined {
    for (const candidate of ["slug", "nume", "title", "filename", "titlu"]) {
        if (columns.includes(candidate)) return candidate;
    }
    return undefined;
}

async function scanDatabase(databasePath: string): Promise<
    { url: string; reference: Reference }[]
> {
    const tables = await runSqlite(
        databasePath,
        "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
    );

    const found: { url: string; reference: Reference }[] = [];

    for (const table of tables) {
        const name = String(table.name);
        const columns = await runSqlite(
            databasePath,
            `SELECT name, type FROM pragma_table_info('${name}');`,
        );
        const textColumns = columns
            .filter((column) =>
                String(column.type ?? "").toUpperCase() === "TEXT"
            )
            .map((column) => String(column.name));
        if (textColumns.length === 0) continue;

        const predicate = textColumns
            .map((column) => `"${column}" LIKE '%wp-content/uploads%'`)
            .join(" or ");
        const identity = identityColumn(textColumns);
        const selection = [
            "rowid as __rowid",
            identity ? `"${identity}" as __identity` : "NULL as __identity",
            ...textColumns.map((column) => `"${column}"`),
        ].join(", ");

        const rows = await runSqlite(
            databasePath,
            `SELECT ${selection} FROM "${name}" WHERE ${predicate};`,
        );

        for (const row of rows) {
            for (const column of textColumns) {
                const value = row[column];
                if (typeof value !== "string") continue;
                for (const url of extractUrls(value)) {
                    found.push({
                        url,
                        reference: {
                            source: "database",
                            table: name,
                            rowId: Number(row.__rowid),
                            identity: row.__identity
                                ? String(row.__identity)
                                : undefined,
                            column,
                        },
                    });
                }
            }
        }
    }

    return found;
}

async function scanSources(
    root: string,
): Promise<{ url: string; reference: Reference }[]> {
    const found: { url: string; reference: Reference }[] = [];
    const decoder = new TextDecoder();

    async function walk(directory: string): Promise<void> {
        for await (const entry of Deno.readDir(directory)) {
            if (entry.name === "node_modules" || entry.name.startsWith(".")) {
                continue;
            }
            const path = `${directory}/${entry.name}`;
            if (entry.isDirectory) {
                await walk(path);
                continue;
            }
            if (!/\.(ts|js|svelte|json|css|html)$/.test(entry.name)) continue;
            const text = decoder.decode(await Deno.readFile(path));
            for (const url of extractUrls(text)) {
                found.push({
                    url,
                    reference: { source: "source", file: path },
                });
            }
        }
    }

    await walk(root);
    return found;
}

async function checkLink(url: string): Promise<number | string> {
    try {
        const head = await fetch(url, {
            method: "HEAD",
            redirect: "follow",
            signal: AbortSignal.timeout(20_000),
        });
        await head.body?.cancel();
        if (head.status < 400) return head.status;
    } catch {
        // Some servers reject HEAD; fall through to a ranged GET.
    }

    try {
        const get = await fetch(url, {
            method: "GET",
            redirect: "follow",
            headers: { Range: "bytes=0-0" },
            signal: AbortSignal.timeout(20_000),
        });
        await get.body?.cancel();
        return get.status;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

const { db, src, out, checkLinks } = parseArgs(Deno.args);

try {
    await Deno.stat(db);
} catch {
    usage(`Database not found: ${db}`);
}

await new Deno.Command("sqlite3", {
    args: ["--version"],
    stdin: "null",
    stdout: "null",
    stderr: "null",
}).output().catch(() => {
    usage(
        "The sqlite3 command was not found. Enter the Nix dev shell and retry.",
    );
});

const databaseReferences = await scanDatabase(db);
const sourceReferences = await scanSources(src);
const allReferences = [...databaseReferences, ...sourceReferences];

const byUrl = new Map<string, Reference[]>();
for (const { url, reference } of allReferences) {
    const references = byUrl.get(url) ?? [];
    references.push(reference);
    byUrl.set(url, references);
}

const byOriginal = new Map<string, Original>();
for (const [url, references] of byUrl) {
    const key = groupingKey(url);
    const host = hostOf(key);
    const entry = byOriginal.get(key) ?? {
        original: key,
        host,
        external: !OWN_HOSTS.has(host),
        filename: key.split("/").pop() ?? key,
        extension: extensionOf(key),
        atlasEligible: ATLAS_IMAGE_TYPES.has(extensionOf(key)),
        variants: [],
        references: [],
    };
    if (url !== key) entry.variants.push(url);
    entry.references.push(...references);
    byOriginal.set(key, entry);
}

const originals = [...byOriginal.values()].sort((a, b) =>
    a.original.localeCompare(b.original)
);
const ownMedia = originals.filter((item) => !item.external);

const byExtension: Record<string, number> = {};
for (const item of ownMedia) {
    byExtension[item.extension] = (byExtension[item.extension] ?? 0) + 1;
}

const ineligible = ownMedia
    .filter((item) => !item.atlasEligible)
    .map((item) => ({ original: item.original, extension: item.extension }));
const external = originals
    .filter((item) => item.external)
    .map((item) => ({ original: item.original, extension: item.extension }));

const deadLinks: { original: string; status: number | string }[] = [];
if (checkLinks) {
    const queue = [...ownMedia];
    const workers = Array.from({ length: 5 }, async () => {
        for (;;) {
            const item = queue.shift();
            if (!item) return;
            const status = await checkLink(item.original);
            if (typeof status === "string" || status >= 400) {
                deadLinks.push({ original: item.original, status });
            }
        }
    });
    await Promise.all(workers);
}

const manifest: Manifest = {
    generatedAt: new Date().toISOString(),
    database: db,
    sourceRoot: src,
    totals: {
        databaseUrls: databaseReferences.length,
        sourceUrls: sourceReferences.length,
        distinctUrls: byUrl.size,
        originals: originals.length,
        ownMedia: ownMedia.length,
        external: external.length,
        atlasEligible: ownMedia.length - ineligible.length,
        ineligible: ineligible.length,
        deadLinks: deadLinks.length,
    },
    byExtension,
    ineligible,
    external,
    deadLinks,
    originals,
};

const outputPath = out;
const separator = outputPath.lastIndexOf("/");
if (separator > 0) {
    await Deno.mkdir(outputPath.slice(0, separator), { recursive: true });
}
await Deno.writeTextFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`Scanned database: ${db}`);
console.log(`Scanned sources:  ${src}`);
console.log(
    `References: ${manifest.totals.databaseUrls} in the database, ${manifest.totals.sourceUrls} in source ` +
        `(${manifest.totals.distinctUrls} distinct URLs).`,
);
console.log(
    `Originals: ${originals.length} — ${ownMedia.length} ours, ${external.length} on other hosts.`,
);
console.log(
    `Our media: ${ownMedia.length} (${manifest.totals.atlasEligible} Atlas-eligible).`,
);
console.log(
    `By extension: ${
        Object.entries(byExtension)
            .sort((a, b) => b[1] - a[1])
            .map(([key, count]) => `${key} ${count}`)
            .join(", ")
    }`,
);
if (ineligible.length > 0) {
    console.log("Our media not accepted by Atlas:");
    for (const item of ineligible) {
        console.log(`  - ${item.original}`);
    }
}
if (external.length > 0) {
    console.log(
        `External WordPress references (not ours, left as links): ${external.length}.`,
    );
}
if (checkLinks) {
    console.log(
        deadLinks.length === 0
            ? "Link check: every original responded."
            : `Link check: ${deadLinks.length} problem(s); see the manifest.`,
    );
}
console.log(`Manifest: ${outputPath}`);
