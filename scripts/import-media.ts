/// <reference lib="deno.ns" />

// Drives the WordPress → Atlas media import against a running FTB app.
//
//   deno task media:import --limit 5
//   deno task media:import --batch 8
//
// Reads the inventory manifest, posts batches to /api/admin/media/import, and
// records per-URL progress in a state file so an interrupted run resumes where
// it stopped. Imports only entries that are ours and accepted by Atlas; the
// server refuses to fall back to WordPress.

const DEFAULT_MANIFEST = ".migration/media-manifest.json";
const DEFAULT_STATE = ".migration/media-import.json";
const MAX_BATCH = 20;

interface ManifestOriginal {
    original: string;
    filename: string;
    external: boolean;
    atlasEligible: boolean;
}

interface Manifest {
    originals: ManifestOriginal[];
}

interface ImportedRow {
    id: number;
    atlasId: string | null;
    filename: string;
    url: string;
    sourceUrl: string;
}

interface BatchResponse {
    imported: ImportedRow[];
    reused: ImportedRow[];
    failed: { sourceUrl: string; error: string }[];
}

type EntryStatus = "done" | "reused" | "failed";

interface StateEntry {
    status: EntryStatus;
    atlasId?: string | null;
    mediaId?: number;
    wpId?: number;
    error?: string;
    at: string;
}

type State = Record<string, StateEntry>;

// WordPress reports the uploaded file's own URL, while our inventory collapses
// generated sizes back to that file. Only some of those files still have an
// attachment row, so the map is best-effort provenance, not a requirement.
function normalizeWpPath(url: string): string {
    return url.replace(/-(scaled|rotated|e\d+)(\.[A-Za-z0-9]+)$/, "$2");
}

async function fetchWpMediaIds(
    wpUrl: string,
): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    for (let page = 1; page <= 200; page++) {
        const endpoint =
            `${wpUrl}/wp-json/wp/v2/media?per_page=100&page=${page}&_fields=id,source_url`;
        const response = await fetch(endpoint, {
            signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) {
            if (page === 1) {
                throw new Error(
                    `WordPress media listing failed (${response.status}); retry without --wp-url.`,
                );
            }
            break;
        }
        const items = (await response.json()) as {
            id: number;
            source_url: string;
        }[];
        if (items.length === 0) break;
        for (const item of items) map.set(item.source_url, item.id);
        const totalPages = Number(
            response.headers.get("x-wp-totalpages") ?? "0",
        );
        if (totalPages > 0 && page >= totalPages) break;
    }
    return map;
}

function usage(message?: string): never {
    if (message) console.error(`${message}\n`);
    console.error(
        [
            "Usage: deno task media:import [options]",
            "",
            "  --manifest <path>    Inventory manifest (default: " +
            DEFAULT_MANIFEST + ")",
            "  --state <path>       Progress file (default: " + DEFAULT_STATE +
            ")",
            "  --base-url <url>     App base URL (default: http://127.0.0.1:5173)",
            "  --cookie-file <path> Session cookie file (required)",
            "  --batch <n>          Items per request, 1-" + MAX_BATCH +
            " (default: 8)",
            "  --limit <n>          Stop after this many assets",
            "  --only <text>        Import only URLs containing this text",
            "  --wp-url <url>       Resolve WordPress media IDs as provenance",
            "  --dry-run            List what would be imported",
        ].join("\n"),
    );
    Deno.exit(2);
}

function parseArgs(args: string[]): {
    manifest: string;
    state: string;
    baseUrl: string;
    cookieFile: string;
    batch: number;
    limit: number;
    only: string;
    wpUrl: string;
    dryRun: boolean;
} {
    let manifest = DEFAULT_MANIFEST;
    let state = DEFAULT_STATE;
    let baseUrl = "http://127.0.0.1:5173";
    let cookieFile = "";
    let batch = 8;
    let limit = 0;
    let only = "";
    let wpUrl = "";
    let dryRun = false;

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const next = () => {
            const value = args[++index];
            if (!value) usage(`Missing value for ${arg}`);
            return value;
        };
        if (arg === "--manifest") manifest = next();
        else if (arg === "--state") state = next();
        else if (arg === "--base-url") baseUrl = next().replace(/\/+$/, "");
        else if (arg === "--cookie-file") cookieFile = next();
        else if (arg === "--batch") batch = Number(next());
        else if (arg === "--limit") limit = Number(next());
        else if (arg === "--only") only = next();
        else if (arg === "--wp-url") wpUrl = next().replace(/\/+$/, "");
        else if (arg === "--dry-run") dryRun = true;
        else usage(`Unknown argument: ${arg}`);
    }

    if (!Number.isInteger(batch) || batch < 1 || batch > MAX_BATCH) {
        usage(`--batch must be between 1 and ${MAX_BATCH}`);
    }
    if (!Number.isInteger(limit) || limit < 0) {
        usage("--limit must be a number");
    }
    if (!cookieFile) usage("Pass --cookie-file with the admin session cookie.");
    return {
        manifest,
        state,
        baseUrl,
        cookieFile,
        batch,
        limit,
        only,
        wpUrl,
        dryRun,
    };
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
    try {
        return JSON.parse(await Deno.readTextFile(path)) as T;
    } catch (error) {
        if (error instanceof Deno.errors.NotFound) return fallback;
        throw error;
    }
}

async function writeJson(path: string, value: unknown): Promise<void> {
    const separator = path.lastIndexOf("/");
    if (separator > 0) {
        await Deno.mkdir(path.slice(0, separator), { recursive: true });
    }
    await Deno.writeTextFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

const options = parseArgs(Deno.args);
const manifest = await readJson<Manifest | null>(options.manifest, null);
if (!manifest) {
    usage(
        `Manifest not found: ${options.manifest}. Run deno task media:inventory first.`,
    );
}

const state = await readJson<State>(options.state, {});

const candidates = manifest.originals.filter((item) =>
    !item.external && item.atlasEligible &&
    (options.only === "" || item.original.includes(options.only))
);

const pending = candidates.filter((item) =>
    state[item.original]?.status !== "done"
);
const alreadyDone = candidates.length - pending.length;
const budget = options.limit > 0
    ? Math.min(options.limit, pending.length)
    : pending.length;

let wpIds = new Map<string, number>();
const wpIdsByPath = new Map<string, number>();
if (options.wpUrl) {
    wpIds = await fetchWpMediaIds(options.wpUrl);
    for (const [url, id] of wpIds) wpIdsByPath.set(normalizeWpPath(url), id);
    console.log(`WordPress attachments read: ${wpIds.size}.`);
}

function wpIdFor(url: string): number | undefined {
    return wpIds.get(url) ?? wpIdsByPath.get(normalizeWpPath(url));
}

console.log(
    `Candidates: ${candidates.length}; already imported: ${alreadyDone}; ` +
        `this run: ${budget}.`,
);
if (options.wpUrl) {
    const withWpId = candidates.filter((item) =>
        wpIdFor(item.original) !== undefined
    ).length;
    console.log(
        `WordPress IDs found for ${withWpId} of ${candidates.length} candidates; ` +
            `the rest are files without an attachment row.`,
    );
}

if (options.dryRun) {
    for (const item of pending.slice(0, budget)) {
        console.log(`  - ${item.original}`);
    }
    Deno.exit(0);
}
if (budget === 0) {
    console.log("Nothing to do.");
    Deno.exit(0);
}

let cookie: string;
try {
    cookie = (await Deno.readTextFile(options.cookieFile)).trim();
} catch {
    usage(`Cookie file not found: ${options.cookieFile}`);
}
if (!cookie) usage(`Cookie file is empty: ${options.cookieFile}`);

let cursor = 0;
let importedCount = 0;
let reusedCount = 0;
let failedCount = 0;

while (cursor < budget) {
    const slice = pending.slice(
        cursor,
        cursor + Math.min(options.batch, budget - cursor),
    );

    const response = await fetch(`${options.baseUrl}/api/admin/media/import`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
        },
        body: JSON.stringify({
            items: slice.map((item) => ({
                url: item.original,
                filename: item.filename,
                wpId: wpIdFor(item.original),
            })),
        }),
    });

    if (response.status === 401) {
        console.error(
            "Unauthorized: refresh the admin session cookie and retry.",
        );
        Deno.exit(1);
    }
    if (!response.ok) {
        console.error(
            `Batch failed with HTTP ${response.status}: ${
                (await response.text()).slice(0, 300)
            }`,
        );
        Deno.exit(1);
    }

    const result = (await response.json()) as BatchResponse;
    const at = new Date().toISOString();

    for (const row of result.imported) {
        state[row.sourceUrl] = {
            status: "done",
            atlasId: row.atlasId,
            mediaId: row.id,
            wpId: wpIdFor(row.sourceUrl),
            at,
        };
        importedCount++;
    }
    for (const row of result.reused) {
        state[row.sourceUrl] = {
            status: "reused",
            atlasId: row.atlasId,
            mediaId: row.id,
            wpId: wpIdFor(row.sourceUrl),
            at,
        };
        reusedCount++;
    }
    for (const failure of result.failed) {
        state[failure.sourceUrl] = {
            status: "failed",
            error: failure.error,
            at,
        };
        failedCount++;
    }

    // Every candidate must end up with an entry, including ones the server did
    // not answer for, so the run cannot silently skip an asset.
    const answered = new Set([
        ...result.imported.map((row) => row.sourceUrl),
        ...result.reused.map((row) => row.sourceUrl),
        ...result.failed.map((row) => row.sourceUrl),
    ]);
    for (const item of slice) {
        if (answered.has(item.original)) continue;
        state[item.original] = {
            status: "failed",
            error: "No result returned for this asset",
            at,
        };
        failedCount++;
    }

    await writeJson(options.state, state);

    cursor += slice.length;
    console.log(
        `Progress: ${cursor}/${budget} this run — imported ${importedCount}, ` +
            `reused ${reusedCount}, failed ${failedCount}.`,
    );
}

console.log(
    `Done. Imported ${importedCount}, reused ${reusedCount}, failed ${failedCount}. ` +
        `State: ${options.state}`,
);
Deno.exit(failedCount > 0 ? 1 : 0);
