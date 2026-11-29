/// <reference lib="deno.ns" />

// Rewrites stored WordPress media URLs to Atlas asset URLs, using the mapping
// produced by the import.
//
//   deno task media:rewrite --db .local-db/experiment-1.db               # dry run
//   deno task media:rewrite --db .local-db/experiment-1.db --apply
//   deno task media:rewrite --db .local-db/experiment-1.db --table events --apply
//
// Only structured image columns are rewritten: covers, photos, and the JSON
// gallery arrays. Inline HTML in post and page content is reported as deferred,
// because srcset descriptors have to be regenerated rather than substituted.
//
// Nothing is written without --apply, and the WordPress originals are never
// touched: this only changes which URL the content points at.

const DEFAULT_STATE = ".migration/media-import.json";
const DEFAULT_MANIFEST = ".migration/media-manifest.json";
const RENDITION_WIDTHS = [320, 640, 960, 1280];

interface StateEntry {
    status: string;
    atlasId?: string | null;
    mediaId?: number;
}

type State = Record<string, StateEntry>;

interface ManifestOriginal {
    original: string;
    variants: string[];
}

interface Manifest {
    originals: ManifestOriginal[];
}

interface Target {
    table: string;
    column: string;
    kind: "url" | "json-array" | "srcset" | "content-json";
    width: number;
}

// Columns that hold one image URL, a JSON array of image URLs, a srcset that
// must be rebuilt from the mapped asset, or an Editor.js document whose blocks
// carry image URLs.
const TARGETS: Target[] = [
    { table: "posts", column: "featured_image_url", kind: "url", width: 1280 },
    {
        table: "posts",
        column: "featured_image_srcset",
        kind: "srcset",
        width: 1280,
    },
    { table: "posts", column: "content", kind: "content-json", width: 1280 },
    { table: "pages", column: "image", kind: "url", width: 1280 },
    { table: "pages", column: "content", kind: "content-json", width: 1280 },
    { table: "projects", column: "imagine", kind: "url", width: 1280 },
    { table: "projects", column: "galerie", kind: "json-array", width: 1280 },
    { table: "events", column: "image", kind: "url", width: 1280 },
    { table: "events", column: "gallery", kind: "json-array", width: 1280 },
    { table: "team", column: "foto", kind: "url", width: 640 },
    { table: "people", column: "foto", kind: "url", width: 640 },
];

// Content columns still holding WordPress URLs after the rewrite; reported so
// the gap is visible rather than silently ignored.
const DEFERRED: { table: string; column: string }[] = [];

const UPLOADS_FRAGMENT = "/wp-content/uploads/";
const URL_PATTERN =
    /(?:https?:)?\/\/[^\s"'<>()]*?\/wp-content\/uploads\/[^\s"'<>(),]+/g;

/**
 * Files Atlas does not accept yet (image/svg+xml). They are served from the
 * repo so the page keeps working without WordPress; move them to Atlas once it
 * gains SVG support.
 */
const LEGACY_MEDIA: Record<string, string> = {
    "logo.da9d8e65.svg": "/legacy-media/be-live.svg",
    "f739273059f1900ec6794924439f4257.svg": "/legacy-media/streamyard.svg",
};

const OUR_HOSTS = new Set(["ftbromania.ro", "www.ftbromania.ro"]);

function legacyReplacement(url: string): string | null {
    const clean = url.split("?")[0].split("#")[0];
    const base = clean.slice(clean.lastIndexOf("/") + 1);
    return LEGACY_MEDIA[base] ?? null;
}

/** External media (another site's uploads) is not ours to rewrite. */
function isOurMedia(url: string): boolean {
    if (url.startsWith("/")) return true;
    try {
        const host = new URL(url, "https://placeholder.invalid").hostname;
        return OUR_HOSTS.has(host);
    } catch {
        return false;
    }
}
const SIZE_VARIANT_PATTERN = /-(\d+)x(\d+)(\.[A-Za-z0-9]+)$/;

function usage(message?: string): never {
    if (message) console.error(`${message}\n`);
    console.error(
        [
            "Usage: deno task media:rewrite --db <path> [options]",
            "",
            "  --db <path>          SQLite database to rewrite (required)",
            "  --state <path>       Import state (default: " + DEFAULT_STATE +
            ")",
            "  --manifest <path>    Inventory manifest (default: " +
            DEFAULT_MANIFEST + ")",
            "  --media-base <url>   Public Atlas base (default: taken from the",
            "                       registry rows, else same-origin)",
            "  --table <name>       Only rewrite this table",
            "  --apply              Write changes (default: dry run)",
        ].join("\n"),
    );
    Deno.exit(2);
}

function parseArgs(args: string[]): {
    db: string;
    state: string;
    manifest: string;
    mediaBase: string | null;
    table: string;
    apply: boolean;
} {
    let db = "";
    let state = DEFAULT_STATE;
    let manifest = DEFAULT_MANIFEST;
    let mediaBase: string | null = null;
    let table = "";
    let apply = false;

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const next = () => {
            const value = args[++index];
            if (!value) usage(`Missing value for ${arg}`);
            return value;
        };
        if (arg === "--db") db = next();
        else if (arg === "--state") state = next();
        else if (arg === "--manifest") manifest = next();
        else if (arg === "--media-base") mediaBase = next().replace(/\/+$/, "");
        else if (arg === "--table") table = next();
        else if (arg === "--apply") apply = true;
        else usage(`Unknown argument: ${arg}`);
    }

    if (!db) usage("Pass --db with the database to rewrite.");
    return { db, state, manifest, mediaBase, table, apply };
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

async function applySqlite(databasePath: string, sql: string): Promise<void> {
    const result = await new Deno.Command("sqlite3", {
        args: ["-batch", "-bail", databasePath],
        stdin: "piped",
        stdout: "piped",
        stderr: "piped",
    }).spawn();

    const writer = result.stdin.getWriter();
    await writer.write(new TextEncoder().encode(sql));
    await writer.close();

    const stderrPromise = new Response(result.stderr).text();
    const status = await result.status;
    const stderr = (await stderrPromise).trim();
    if (!status.success) {
        throw new Error(stderr || "sqlite3 write failed");
    }
}

function groupingKey(url: string): string {
    return url.replace(SIZE_VARIANT_PATTERN, "$3");
}

function variantWidth(url: string): number | null {
    const match = url.match(SIZE_VARIANT_PATTERN);
    return match ? Number(match[1]) : null;
}

function renditionWidthFor(requested: number | null, fallback: number): number {
    if (requested === null) return fallback;
    return RENDITION_WIDTHS.find((width) => width >= requested) ??
        RENDITION_WIDTHS[RENDITION_WIDTHS.length - 1];
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
    try {
        return JSON.parse(await Deno.readTextFile(path)) as T;
    } catch (error) {
        if (error instanceof Deno.errors.NotFound) return fallback;
        throw error;
    }
}

const options = parseArgs(Deno.args);

try {
    await Deno.stat(options.db);
} catch {
    usage(`Database not found: ${options.db}`);
}

const state = await readJson<State>(options.state, {});
const manifest = await readJson<Manifest | null>(options.manifest, null);
if (!manifest) {
    usage(
        `Manifest not found: ${options.manifest}. Run deno task media:inventory first.`,
    );
}

// Every URL of an original (including WordPress size variants) resolves to the
// same Atlas asset.
const atlasByUrl = new Map<string, string>();
for (const item of manifest.originals) {
    const entry = state[item.original];
    if (!entry?.atlasId) continue;
    if (entry.status !== "done" && entry.status !== "reused") continue;
    atlasByUrl.set(item.original, entry.atlasId);
    for (const variant of item.variants) atlasByUrl.set(variant, entry.atlasId);
    atlasByUrl.set(groupingKey(item.original), entry.atlasId);
}

// The registry stores the URL Atlas returned at import time; reuse its
// generation so rewritten URLs keep pointing at the same rendition set.
const registry = await runSqlite(
    options.db,
    "SELECT atlas_id, url FROM media WHERE atlas_id IS NOT NULL;",
);
const generationByAtlasId = new Map<string, number>();
let derivedBase = "";
for (const row of registry) {
    const atlasId = String(row.atlas_id);
    const url = String(row.url ?? "");
    const match = url.match(/\/media\/[^/]+\/w\d+\?g=(\d+)/);
    generationByAtlasId.set(atlasId, match ? Number(match[1]) : 1);
    if (!derivedBase) {
        const origin = url.match(/^(https?:\/\/[^/]+)/);
        if (origin) derivedBase = origin[1];
    }
}

const mediaBase = options.mediaBase ?? derivedBase;

function atlasUrl(atlasId: string, width: number): string {
    const generation = generationByAtlasId.get(atlasId) ?? 1;
    return `${mediaBase}/media/${atlasId}/w${width}?g=${generation}`;
}

function atlasSrcset(atlasId: string): string {
    return RENDITION_WIDTHS.map((width) =>
        `${atlasUrl(atlasId, width)} ${width}w`
    ).join(", ");
}

interface Stats {
    rowsTouched: number;
    urlsReplaced: number;
    legacy: number;
    unmapped: string[];
}

function rewriteHtmlString(
    value: string,
    target: Target,
    stats: Stats,
): string {
    // Rebuild srcset attributes from the mapped asset first: keeping the
    // WordPress width descriptors after substituting URLs would make the
    // browser pick a rendition of the wrong width.
    let result = value.replace(/srcset="([^"]*)"/g, (match, inner: string) => {
        const first = inner.match(URL_PATTERN)?.[0];
        if (!first) return match;
        if (!isOurMedia(first)) return match;
        const atlasId = atlasByUrl.get(groupingKey(first));
        if (!atlasId) {
            stats.unmapped.push(first);
            return match;
        }
        stats.urlsReplaced++;
        return `srcset="${atlasSrcset(atlasId)}"`;
    });

    for (const raw of new Set(result.match(URL_PATTERN) ?? [])) {
        const legacy = legacyReplacement(raw);
        if (legacy) {
            result = result.split(raw).join(legacy);
            stats.urlsReplaced++;
            stats.legacy++;
            continue;
        }
        if (!isOurMedia(raw)) continue;
        const atlasId = atlasByUrl.get(groupingKey(raw));
        if (!atlasId) {
            stats.unmapped.push(raw);
            continue;
        }
        const replacement = atlasUrl(
            atlasId,
            renditionWidthFor(variantWidth(raw), target.width),
        );
        result = result.split(raw).join(replacement);
        stats.urlsReplaced++;
    }
    return result;
}

function rewriteEditorDocument(
    value: string,
    target: Target,
    stats: Stats,
): string {
    let document: unknown;
    try {
        document = JSON.parse(value);
    } catch {
        // Not an Editor.js document; treat it as HTML so nothing is skipped.
        return rewriteHtmlString(value, target, stats);
    }

    let changed = false;
    const walk = (node: unknown): unknown => {
        if (typeof node === "string") {
            if (!node.includes(UPLOADS_FRAGMENT)) return node;
            const next = rewriteHtmlString(node, target, stats);
            if (next !== node) changed = true;
            return next;
        }
        if (Array.isArray(node)) return node.map(walk);
        if (node && typeof node === "object") {
            const out: Record<string, unknown> = {};
            for (const [key, item] of Object.entries(node)) {
                out[key] = walk(item);
            }
            return out;
        }
        return node;
    };

    const next = walk(document);
    return changed ? JSON.stringify(next) : value;
}

function rewriteValue(value: string, target: Target, stats: Stats): string {
    if (target.kind === "content-json") {
        return rewriteEditorDocument(value, target, stats);
    }
    if (target.kind === "json-array") {
        let parsed: unknown;
        try {
            parsed = JSON.parse(value);
        } catch {
            parsed = null;
        }
        if (Array.isArray(parsed)) {
            let changed = false;
            const next = parsed.map((item) => {
                if (typeof item !== "string") return item;
                const legacy = legacyReplacement(item);
                if (legacy) {
                    changed = true;
                    stats.urlsReplaced++;
                    stats.legacy++;
                    return legacy;
                }
                if (!isOurMedia(item)) return item;
                const atlasId = atlasByUrl.get(groupingKey(item));
                if (!atlasId) {
                    stats.unmapped.push(item);
                    return item;
                }
                changed = true;
                stats.urlsReplaced++;
                return atlasUrl(
                    atlasId,
                    renditionWidthFor(variantWidth(item), target.width),
                );
            });
            return changed ? JSON.stringify(next) : value;
        }
    }

    if (target.kind === "srcset") {
        const first = value.match(URL_PATTERN)?.[0];
        if (!first || !isOurMedia(first)) return value;
        const atlasId = atlasByUrl.get(groupingKey(first));
        if (!atlasId) {
            stats.unmapped.push(first);
            return value;
        }
        stats.urlsReplaced++;
        return atlasSrcset(atlasId);
    }

    let result = value;
    for (const raw of new Set(value.match(URL_PATTERN) ?? [])) {
        const legacy = legacyReplacement(raw);
        if (legacy) {
            result = result.split(raw).join(legacy);
            stats.urlsReplaced++;
            stats.legacy++;
            continue;
        }
        if (!isOurMedia(raw)) continue;
        const atlasId = atlasByUrl.get(groupingKey(raw));
        if (!atlasId) {
            stats.unmapped.push(raw);
            continue;
        }
        const replacement = atlasUrl(
            atlasId,
            renditionWidthFor(variantWidth(raw), target.width),
        );
        result = result.split(raw).join(replacement);
        stats.urlsReplaced++;
    }
    return result;
}

const tables = options.table
    ? TARGETS.filter((target) => target.table === options.table)
    : TARGETS;

if (tables.length === 0) {
    usage(`No rewritable columns for table '${options.table}'.`);
}

console.log(`Database:  ${options.db}`);
console.log(`Media base: ${mediaBase || "(same origin)"}`);
console.log(`Mapped assets: ${atlasByUrl.size} URLs`);
console.log(
    options.apply ? "Mode: APPLY" : "Mode: dry run (pass --apply to write)",
);

let totalRows = 0;
let totalUrls = 0;
const updates: { sql: string; label: string }[] = [];

for (const target of tables) {
    const exists = await runSqlite(
        options.db,
        `SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name = '${target.table}';`,
    );
    if (Number(exists[0]?.n ?? 0) === 0) continue;

    const rows = await runSqlite(
        options.db,
        `SELECT rowid AS id, "${target.column}" AS value FROM "${target.table}" WHERE "${target.column}" LIKE '%wp-content/uploads%';`,
    );

    const stats: Stats = {
        rowsTouched: 0,
        urlsReplaced: 0,
        legacy: 0,
        unmapped: [],
    };
    const rowUpdates: string[] = [];

    for (const row of rows) {
        const value = row.value;
        if (typeof value !== "string") continue;
        const next = rewriteValue(value, target, stats);
        if (next === value) continue;
        stats.rowsTouched++;
        const escaped = next.replace(/'/g, "''");
        rowUpdates.push(
            `UPDATE "${target.table}" SET "${target.column}" = '${escaped}' WHERE rowid = ${
                Number(row.id)
            };`,
        );
    }

    const unmappedUnique = [...new Set(stats.unmapped)];
    console.log(
        `\n${target.table}.${target.column}: ${stats.rowsTouched} row(s), ` +
            `${stats.urlsReplaced} URL(s) replaced` +
            (stats.legacy > 0 ? ` (${stats.legacy} legacy)` : "") +
            (unmappedUnique.length > 0
                ? `, ${unmappedUnique.length} unmapped`
                : ""),
    );
    for (const url of unmappedUnique.slice(0, 3)) {
        console.log(`  unmapped: ${url}`);
    }

    totalRows += stats.rowsTouched;
    totalUrls += stats.urlsReplaced;
    if (rowUpdates.length > 0) {
        updates.push({
            sql: rowUpdates.join("\n"),
            label: `${target.table}.${target.column}`,
        });
    }
}

const deferred = DEFERRED.filter((item) =>
    !options.table || options.table === item.table
);
if (deferred.length > 0) {
    console.log("\nDeferred (inline HTML needs a srcset-aware pass):");
    for (const item of deferred) {
        const rows = await runSqlite(
            options.db,
            `SELECT count(*) AS n FROM "${item.table}" WHERE "${item.column}" LIKE '%wp-content/uploads%';`,
        );
        console.log(
            `  ${item.table}.${item.column}: ${Number(rows[0]?.n ?? 0)} row(s)`,
        );
    }
}

console.log(
    `\nTotal: ${totalRows} row(s), ${totalUrls} URL(s).`,
);

if (!options.apply) {
    console.log(
        "Nothing written. Re-run with --apply to commit these changes.",
    );
    Deno.exit(0);
}
if (updates.length === 0) {
    console.log("Nothing to write.");
    Deno.exit(0);
}

await applySqlite(
    options.db,
    `BEGIN;\n${updates.map((update) => update.sql).join("\n")}\nCOMMIT;\n`,
);
console.log(`Applied to ${updates.map((update) => update.label).join(", ")}.`);
