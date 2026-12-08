/// <reference lib="deno.ns" />

// Generate the renditions every Atlas image is missing for the configured
// width profiles. A shallow backup restore brings originals and no renditions,
// so until this runs every `/media/{id}/wNNN` answers 404; the same repair also
// covers assets uploaded under a narrower profile set.
//
// The widths come from Atlas's `/readyz`, not from a hardcoded list, so the
// script follows `atlas.toml` (`variant_widths`). Missing widths only: a
// representation that already exists is never re-encoded.
//
//   deno task media:renditions --dry-run
//   deno task media:renditions
//   deno task media:renditions --ids=rd6al5dm0kby6wf4gc,t5o2ppwm3ko325clek
//   deno task media:renditions --concurrency=2
//
// On a server without the checkout, pipe it into the app container, which
// already has ATLAS_API_URL and ATLAS_API_TOKEN:
//
//   docker compose exec -T app deno run -A - < scripts/atlas-renditions.ts
//
// Large originals are slow: a 22-megapixel JPEG can take several minutes per
// asset at Atlas's configured limits. Atlas serializes conversions, so raising
// --concurrency mostly queues work; it does not make it faster.

const baseUrl = (Deno.env.get("ATLAS_API_URL") ?? "http://127.0.0.1:3000")
    .replace(/\/+$/, "");
const token = Deno.env.get("ATLAS_API_TOKEN");
if (!token) {
    console.error("ATLAS_API_TOKEN is not set.");
    Deno.exit(2);
}

interface Options {
    dryRun: boolean;
    concurrency: number;
    ids: Set<string> | null;
}

function parseOptions(args: string[]): Options {
    const options: Options = { dryRun: false, concurrency: 1, ids: null };
    for (const arg of args) {
        if (arg === "--dry-run") {
            options.dryRun = true;
        } else if (arg.startsWith("--concurrency=")) {
            const value = Number(arg.slice("--concurrency=".length));
            if (!Number.isInteger(value) || value < 1) {
                console.error("--concurrency must be a positive integer.");
                Deno.exit(2);
            }
            options.concurrency = value;
        } else if (arg.startsWith("--ids=")) {
            options.ids = new Set(
                arg.slice("--ids=".length).split(",").map((id) => id.trim())
                    .filter(Boolean),
            );
        } else {
            console.error(`Unknown argument: ${arg}`);
            Deno.exit(2);
        }
    }
    return options;
}

function headers(): HeadersInit {
    return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: { ...headers(), ...(init?.headers ?? {}) },
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) {
        const detail = body?.error?.message ?? body?.message ??
            text.slice(0, 200);
        throw new Error(`${response.status}: ${detail}`);
    }
    return body as T;
}

interface Rendition {
    max_width: number;
}

interface Asset {
    id: string;
    kind: string;
    state?: string;
    renditions?: Rendition[];
}

interface ListResponse {
    assets: Asset[];
    total: number;
}

interface Config {
    rendition_widths: number[];
}

async function configuredWidths(): Promise<number[]> {
    const ready = await json<Config>("/readyz");
    if (!ready.rendition_widths?.length) {
        throw new Error("/readyz reported no rendition widths.");
    }
    return ready.rendition_widths;
}

async function allImages(): Promise<Asset[]> {
    const images: Asset[] = [];
    let offset = 0;
    const limit = 200;
    while (true) {
        const page = await json<ListResponse>(
            `/api/v1/images?limit=${limit}&offset=${offset}`,
        );
        images.push(...page.assets);
        offset += limit;
        if (offset >= page.total) return images;
    }
}

function missingWidths(asset: Asset, widths: number[]): number[] {
    const present = new Set((asset.renditions ?? []).map((r) => r.max_width));
    return widths.filter((width) => !present.has(width));
}

function seconds(ms: number): string {
    return `${(ms / 1000).toFixed(1)}s`;
}

const options = parseOptions(Deno.args);
const widths = await configuredWidths();
const images = (await allImages()).filter((asset) => asset.kind === "image");
const candidates = options.ids
    ? images.filter((asset) => options.ids!.has(asset.id))
    : images;

const missing = candidates
    .map((asset) => ({ asset, widths: missingWidths(asset, widths) }))
    .filter((entry) => entry.widths.length > 0);

console.log(
    `${images.length} images, ${widths.join("/")} configured, ` +
        `${missing.length} need renditions`,
);
if (options.ids) {
    const known = new Set(candidates.map((asset) => asset.id));
    for (const id of options.ids) {
        if (!known.has(id)) console.warn(`not an image: ${id}`);
    }
}
if (options.dryRun || missing.length === 0) {
    for (const entry of missing) {
        console.log(`  ${entry.asset.id} missing ${entry.widths.join(",")}`);
    }
    Deno.exit(0);
}

let finished = 0;
let failed = 0;
const failures: string[] = [];

async function repair(asset: Asset, wanted: number[]): Promise<void> {
    const started = performance.now();
    try {
        const result = await json<{ added?: number[] }>(
            `/api/v1/images/${encodeURIComponent(asset.id)}/renditions`,
            { method: "POST" },
        );
        const added = result.added ?? [];
        if (added.length === 0) {
            console.warn(`  ${asset.id} added nothing (${wanted.join(",")})`);
        } else {
            console.log(
                `  ${asset.id} +${added.join(",")} ${
                    seconds(performance.now() - started)
                }`,
            );
        }
    } catch (error) {
        failed++;
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${asset.id}: ${message}`);
        console.error(
            `  ${asset.id} FAILED ${
                seconds(performance.now() - started)
            } ${message}`,
        );
    } finally {
        finished++;
        console.log(`[${finished}/${missing.length}]`);
    }
}

for (let index = 0; index < missing.length; index += options.concurrency) {
    await Promise.all(
        missing.slice(index, index + options.concurrency)
            .map((entry) => repair(entry.asset, entry.widths)),
    );
}

if (failed > 0) {
    console.error(`${failed} of ${missing.length} failed:`);
    for (const failure of failures) console.error(`  ${failure}`);
    Deno.exit(1);
}
console.log(`Repaired ${missing.length} images.`);
