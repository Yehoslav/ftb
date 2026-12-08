import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { AtlasClient, AtlasError, isUploadAccepted } from "@atlas-media/client";
import type {
    Asset,
    AssetKind,
    AssetStateName,
    TrashEntry,
} from "@atlas-media/client";
import { stripLoopbackMediaOrigins } from "../utils/mediaUrl";
import { db, schema } from "./db";
import type { NewMediaItem } from "./schema";
import type { MediaUsageRef } from "./mediaUsage";
import { getStoredMediaUsage } from "./mediaUsageSync";
import { addSystemTag } from "./mediaTags";

export class UnsupportedMediaError extends Error {
    readonly status = 415;
}

export interface UploadedMedia {
    atlasId: string | null;
    url: string;
    filename: string;
    mimeType: string;
    type: NewMediaItem["type"];
    width: number | null;
    height: number | null;
    alt: string;
    title: string;
    caption: string;
}

function detectType(mimeType: string): NewMediaItem["type"] {
    if (mimeType.startsWith("image/")) return "image";
    if (mimeType.startsWith("video/")) return "video";
    if (
        mimeType === "application/pdf" || mimeType.includes("officedocument") ||
        mimeType.startsWith("text/")
    ) {
        return "document";
    }
    return "other";
}

function createAtlasClient(): AtlasClient {
    const baseUrl = process.env.ATLAS_API_URL;
    const token = process.env.ATLAS_API_TOKEN;
    if (!baseUrl || !token) {
        throw new Error("ATLAS_API_URL and ATLAS_API_TOKEN must be configured");
    }
    return new AtlasClient({
        baseUrl,
        token,
        mediaBaseUrl: process.env.ATLAS_MEDIA_URL ?? "",
    });
}

async function uploadAtlasImage(
    client: AtlasClient,
    file: File,
    contentType: string,
) {
    const result = await client.uploadAsync("image", file, {
        filename: file.name,
        contentType,
    });
    if (!isUploadAccepted(result)) return result;

    const deadline = Date.now() + 120_000;
    let delay = 300;
    while (Date.now() < deadline) {
        const job = await client.uploadJob(result.job_id);
        if (job.state === "ready" && job.asset) return job.asset;
        if (job.state === "failed") {
            throw new Error(
                job.error?.message ?? "Atlas image conversion failed",
            );
        }
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 3_000);
    }
    throw new Error("Atlas image conversion did not finish within two minutes");
}

async function uploadToAtlas(
    file: File,
    metadata?: { alt?: string; title?: string; caption?: string },
): Promise<UploadedMedia | null> {
    const client = createAtlasClient();
    const readiness = await client.ready();
    if (!readiness.ok) {
        throw new Error("Atlas is not ready to accept media");
    }
    client.assertCompatible(readiness);

    const contentType = file.type || "application/octet-stream";
    const kind = contentType.startsWith("image/") ? "image" : "document";
    const formats = await client.formats();
    const acceptedTypes = kind === "image"
        ? formats.images.media_types
        : formats.documents.media_types;

    // Types this Atlas instance does not accept fail the upload; there is no
    // second storage provider to fall back to.
    if (!acceptedTypes.includes(contentType)) return null;

    const asset = kind === "image"
        ? await uploadAtlasImage(client, file, contentType)
        : await client.upload("document", file, {
            filename: file.name,
            contentType,
        });

    const largestRendition = [...asset.renditions].sort(
        (a, b) => b.max_width - a.max_width,
    )[0];
    // The client prefixes URLs with `ATLAS_MEDIA_URL`. A loopback prefix is a
    // dev-machine artifact and must never reach the registry: the database is
    // copied between machines and served through a same-origin `/media` route.
    const url = stripLoopbackMediaOrigins(
        kind === "image" && largestRendition
            ? client.mediaUrl({
                id: asset.id,
                width: largestRendition.max_width,
                generation: asset.generation,
            })
            : client.originalUrl(asset.id),
    );

    return {
        atlasId: asset.id,
        url,
        filename: file.name,
        mimeType: asset.original.content_type || contentType,
        type: detectType(contentType),
        width: asset.original.width,
        height: asset.original.height,
        alt: metadata?.alt ?? "",
        title: metadata?.title ?? asset.original.filename ?? file.name,
        caption: metadata?.caption ?? "",
    };
}

export async function uploadMedia(
    file: File,
    uploadedBy: string,
    metadata?: {
        alt?: string;
        title?: string;
        caption?: string;
        context?: string;
    },
) {
    const uploaded = await uploadToAtlas(file, metadata);
    if (!uploaded) {
        throw new UnsupportedMediaError(
            `Atlas nu acceptă tipul ${
                file.type || "necunoscut"
            }; fișierul nu a fost încărcat.`,
        );
    }
    const [row] = await db
        .insert(schema.media)
        .values({
            atlasId: uploaded.atlasId,
            filename: uploaded.filename,
            url: uploaded.url,
            alt: uploaded.alt,
            caption: uploaded.caption,
            mimeType: uploaded.mimeType,
            type: uploaded.type,
            width: uploaded.width,
            height: uploaded.height,
            uploadedBy,
        })
        .returning();
    await addSystemTag(row.id, metadata?.context);
    return row;
}

/**
 * Import one asset from a public URL into Atlas and the media registry.
 *
 * Used by the content migration and by ad-hoc backfills. It refuses file types
 * Atlas does not accept instead of falling back to another provider. Repeat
 * runs are cheap because Atlas identifies an asset by its bytes, so an existing
 * asset is reused rather than stored twice.
 */
export async function importMediaFromUrl(
    sourceUrl: string,
    uploadedBy: string,
    metadata?: {
        alt?: string;
        title?: string;
        filename?: string;
        wpId?: number;
        context?: string;
    },
) {
    const response = await fetch(sourceUrl, {
        redirect: "follow",
        signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
        throw new Error(
            `Descărcarea a eșuat (${response.status}) pentru ${sourceUrl}`,
        );
    }

    const mimeType = (response.headers.get("content-type") ?? "")
        .split(";")[0].trim() || "application/octet-stream";
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0) {
        throw new Error(`Fișier gol pentru ${sourceUrl}`);
    }
    if (bytes.byteLength > 40 * 1024 * 1024) {
        throw new Error(
            `Fișier prea mare (${bytes.byteLength} bytes) pentru ${sourceUrl}`,
        );
    }

    const fromUrl = decodeURIComponent(
        sourceUrl.split("/").pop() ?? "media",
    );
    const filename = metadata?.filename ?? fromUrl;

    const uploaded = await uploadToAtlas(
        new File([bytes], filename, { type: mimeType }),
        metadata,
    );
    if (!uploaded) {
        throw new Error(
            `Atlas nu acceptă tipul ${mimeType} (${filename}); fișierul nu a fost importat.`,
        );
    }
    if (!uploaded.atlasId) {
        throw new Error(`Atlas nu a returnat un ID pentru ${filename}`);
    }

    const [existing] = await db.select().from(schema.media).where(
        eq(schema.media.atlasId, uploaded.atlasId),
    );
    if (existing) {
        await addSystemTag(existing.id, metadata?.context);
        return { row: existing, reused: true };
    }

    // A legacy registry row for the same file may already exist without an
    // asset. Fill it in rather than leaving a duplicate entry.
    const [existingByName] = await db.select().from(schema.media).where(
        and(
            eq(schema.media.filename, filename),
            isNull(schema.media.atlasId),
        ),
    );
    if (existingByName) {
        const [updated] = await db.update(schema.media).set({
            wpId: metadata?.wpId ?? existingByName.wpId,
            atlasId: uploaded.atlasId,
            filename: uploaded.filename,
            url: uploaded.url,
            alt: uploaded.alt,
            caption: uploaded.caption,
            mimeType: uploaded.mimeType,
            type: uploaded.type,
            width: uploaded.width,
            height: uploaded.height,
            uploadedBy,
        }).where(eq(schema.media.id, existingByName.id)).returning();
        await addSystemTag(updated.id, metadata?.context);
        return { row: updated, reused: false };
    }

    const [row] = await db.insert(schema.media).values({
        wpId: metadata?.wpId ?? null,
        atlasId: uploaded.atlasId,
        filename: uploaded.filename,
        url: uploaded.url,
        alt: uploaded.alt,
        caption: uploaded.caption,
        mimeType: uploaded.mimeType,
        type: uploaded.type,
        width: uploaded.width,
        height: uploaded.height,
        uploadedBy,
    }).returning();

    await addSystemTag(row.id, metadata?.context);
    return { row, reused: false };
}

export async function deleteMediaRecord(id: number): Promise<boolean> {
    const rows = await db.delete(schema.media).where(eq(schema.media.id, id))
        .returning();
    return rows.length > 0;
}

/**
 * Atlas stores images in their own collection and everything else as a
 * document, so the registry type decides which collection an asset lives in.
 */
export function atlasKindFor(type: NewMediaItem["type"]): AssetKind {
    return type === "image" ? "image" : "document";
}

export interface MediaActionResult {
    ok: boolean;
    status: number;
    message?: string;
}

function mediaActionError(
    err: unknown,
    action: "delete" | "restore" | "pin" | "renditions",
): MediaActionResult | null {
    if (!(err instanceof AtlasError)) return null;

    if (err.code === "asset_not_found" || err.code === "asset_purged") {
        return {
            ok: false,
            status: err.code === "asset_purged" ? 409 : 404,
            message: err.code === "asset_purged"
                ? "Asset-ul a fost eliminat definitiv din Atlas și nu mai poate fi restaurat."
                : "Atlas nu cunoaște acest asset; registrul local poate fi desincronizat.",
        };
    }
    if (err.code === "asset_retired") {
        return {
            ok: false,
            status: 409,
            message: action === "restore"
                ? "Asset-ul este deja activ."
                : "Asset-ul este deja în coșul Atlas.",
        };
    }
    if (err.code === "invalid_state") {
        return {
            ok: false,
            status: 409,
            message: "Starea asset-ului nu permite această operațiune.",
        };
    }
    return null;
}

/**
 * Move a media item to Atlas's trash (or remove a legacy registry row).
 *
 * Atlas keeps trashed assets for its retention window and can restore them
 * with their asset ID, so every `/media/...` URL keeps working after a
 * restore. The registry row is intentionally kept: it is what lets the trash
 * view show a filename and what `findMediaUsage` uses to warn about content
 * that would break.
 */
export async function deleteMedia(id: number): Promise<MediaActionResult> {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    if (!row) {
        return { ok: false, status: 404, message: "Fișierul nu există" };
    }

    if (!row.atlasId) {
        await deleteMediaRecord(id);
        return { ok: true, status: 200 };
    }

    try {
        await createAtlasClient().delete(
            atlasKindFor(row.type),
            row.atlasId,
        );
    } catch (err) {
        if (err instanceof AtlasError && err.code === "asset_retired") {
            // Already in the trash; deleting twice is harmless.
            return { ok: true, status: 200 };
        }
        const mapped = mediaActionError(err, "delete");
        if (mapped) return mapped;
        throw err;
    }

    return { ok: true, status: 200 };
}

/** Restore an Atlas asset from the trash without changing its asset ID. */
export async function restoreAtlasAsset(
    atlasId: string,
    kind: AssetKind,
): Promise<MediaActionResult> {
    try {
        await createAtlasClient().restore(kind, atlasId);
    } catch (err) {
        const mapped = mediaActionError(err, "restore");
        if (mapped) return mapped;
        throw err;
    }

    return { ok: true, status: 200 };
}

/** Restore a registry item's Atlas asset. */
export async function restoreMedia(id: number): Promise<MediaActionResult> {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    if (!row) {
        return { ok: false, status: 404, message: "Fișierul nu există" };
    }
    if (!row.atlasId) {
        return {
            ok: false,
            status: 409,
            message: "Fișierul nu are un asset Atlas de restaurat.",
        };
    }

    return await restoreAtlasAsset(row.atlasId, atlasKindFor(row.type));
}

/**
 * Mark an asset as in use. Atlas's purge skips pinned assets, so a pinned file
 * survives the trash retention window even after it is deleted.
 */
export async function setAtlasAssetPinned(
    atlasId: string,
    kind: AssetKind,
    pinned: boolean,
): Promise<MediaActionResult & { pinned?: boolean }> {
    try {
        const asset = await createAtlasClient().pin(kind, atlasId, pinned);
        return { ok: true, status: 200, pinned: asset.pinned };
    } catch (err) {
        const mapped = mediaActionError(err, "pin");
        if (mapped) return mapped;
        throw err;
    }
}

/** Mark a registry item's Atlas asset as pinned or unpinned. */
export async function setMediaPinned(
    id: number,
    pinned: boolean,
): Promise<MediaActionResult & { pinned?: boolean }> {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    if (!row) {
        return { ok: false, status: 404, message: "Fișierul nu există" };
    }
    if (!row.atlasId) {
        return {
            ok: false,
            status: 409,
            message: "Fișierul nu are un asset Atlas de fixat.",
        };
    }

    return await setAtlasAssetPinned(
        row.atlasId,
        atlasKindFor(row.type),
        pinned,
    );
}

/**
 * Remove a registry row whose Atlas asset is gone for good.
 *
 * A trashed asset must be restored from the trash instead, and an active one
 * must be deleted first; removing its registry row would orphan a live asset.
 * The Atlas state is re-checked here so a stale browser tab cannot drop the row
 * of an asset that still exists. If Atlas cannot answer, nothing is removed.
 */
export async function removeMediaRegistryRow(
    id: number,
): Promise<MediaActionResult> {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    if (!row) {
        return { ok: false, status: 404, message: "Fișierul nu există" };
    }

    if (row.atlasId) {
        let state: AssetStateName;
        try {
            const response = await createAtlasClient().states([row.atlasId]);
            state = response.assets[0]?.state ?? "missing";
        } catch (err) {
            console.error("Atlas state lookup failed:", err);
            return {
                ok: false,
                status: 503,
                message:
                    "Atlas nu a putut fi interogat; rândul nu a fost eliminat.",
            };
        }
        if (state !== "missing" && state !== "purged") {
            return {
                ok: false,
                status: 409,
                message: state === "deleted"
                    ? "Assetul este în coșul Atlas; restaurează-l sau lasă-l să expire înainte de a elimina rândul."
                    : "Assetul există încă în Atlas; mută-l în coș în loc să elimini rândul.",
            };
        }
    }

    await deleteMediaRecord(id);
    return { ok: true, status: 200 };
}

export type MediaRow = typeof schema.media.$inferSelect;

export interface MediaWithState extends MediaRow {
    state: AssetStateName | null;
    pinned: boolean;
}

function chunk<T>(values: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let index = 0; index < values.length; index += size) {
        chunks.push(values.slice(index, index + size));
    }
    return chunks;
}

/**
 * Ask Atlas about the lifecycle state of a page of registry rows.
 *
 * A failure is not fatal: the media library keeps working with unknown state
 * instead of going blank because Atlas had a bad moment. Atlas accepts at most
 * 500 ids per call.
 */
export async function getAtlasStates(
    ids: string[],
): Promise<Map<string, { state: AssetStateName; pinned: boolean }>> {
    const states = new Map<
        string,
        { state: AssetStateName; pinned: boolean }
    >();
    if (ids.length === 0) return states;

    try {
        const client = createAtlasClient();
        for (const batch of chunk(ids, 500)) {
            const response = await client.states(batch);
            for (const asset of response.assets) {
                states.set(asset.id, {
                    state: asset.state,
                    pinned: asset.pinned,
                });
            }
        }
    } catch (err) {
        console.error("Atlas state lookup failed:", err);
    }

    return states;
}

/**
 * Registry rows for the library, annotated with Atlas state and pin flag.
 * Trashed and purged assets are excluded: the trash view lists them.
 */
export type MediaSort = "newest" | "oldest" | "name" | "name-desc";

export interface MediaListOptions {
    type?: NewMediaItem["type"];
    query?: string;
    tags?: string[];
    sort?: MediaSort;
    limit?: number;
    offset?: number;
}

export interface MediaListResult {
    items: MediaWithState[];
    total: number;
}

/**
 * One page of the media library.
 *
 * Search and sorting run in SQL, but Atlas lifecycle state only exists on the
 * Atlas side, so matching rows are annotated before the page is sliced. That
 * keeps `total` and the page boundaries honest when some rows are trashed.
 */
export async function listMedia(
    options: MediaListOptions = {},
): Promise<MediaListResult> {
    const {
        type,
        query,
        tags,
        sort = "newest",
        limit = 60,
        offset = 0,
    } = options;

    const conditions: SQL[] = [];
    if (type) conditions.push(eq(schema.media.type, type));

    for (const tag of tags ?? []) {
        conditions.push(
            inArray(
                schema.media.id,
                db.select({ id: schema.mediaTags.mediaId })
                    .from(schema.mediaTags)
                    .where(eq(schema.mediaTags.tag, tag)),
            ),
        );
    }

    const search = query?.trim();
    if (search) {
        const escaped = search.replace(/[\\%_]/g, (char) => `\\${char}`);
        const pattern = `%${escaped}%`;
        conditions.push(sql`(
            ${schema.media.filename} LIKE ${pattern} ESCAPE '\\'
            OR ${schema.media.alt} LIKE ${pattern} ESCAPE '\\'
        )`);
    }

    const order = (() => {
        switch (sort) {
            case "oldest":
                return [asc(schema.media.uploadedAt), asc(schema.media.id)];
            case "name":
                return [asc(schema.media.filename), asc(schema.media.id)];
            case "name-desc":
                return [desc(schema.media.filename), asc(schema.media.id)];
            default:
                return [desc(schema.media.uploadedAt), desc(schema.media.id)];
        }
    })();

    const rows = conditions.length > 0
        ? await db.select().from(schema.media).where(and(...conditions))
            .orderBy(...order)
        : await db.select().from(schema.media).orderBy(...order);

    const atlasIds = rows
        .map((row) => row.atlasId)
        .filter((id): id is string => id != null);
    const states = await getAtlasStates(atlasIds);

    const annotated = rows
        .map((row) => {
            const atlas = row.atlasId ? states.get(row.atlasId) : undefined;
            return {
                ...row,
                state: atlas?.state ?? null,
                pinned: atlas?.pinned ?? false,
            };
        })
        .filter((row) => row.state !== "deleted" && row.state !== "purged");

    return {
        items: annotated.slice(offset, offset + limit),
        total: annotated.length,
    };
}

export interface TrashMediaItem {
    atlasId: string;
    kind: AssetKind;
    state: "deleted" | "purged";
    pinned: boolean;
    deletedAt: number | null;
    purgedAt: number | null;
    bytes: number;
    contentType: string;
    width: number | null;
    height: number | null;
    mediaId: number | null;
    filename: string;
    alt: string;
    usages: MediaUsageRef[];
}

export interface TrashMediaList {
    items: TrashMediaItem[];
    retentionDays: number | null;
}

/**
 * Atlas's trash joined with the registry (filename/alt) and the usage scan, so
 * an editor can see what restoring or purging a file would affect.
 */
export async function listTrashMedia(): Promise<TrashMediaList> {
    const client = createAtlasClient();
    const [entries, registry, settings] = await Promise.all([
        (async () => {
            const all: TrashEntry[] = [];
            for (let offset = 0;;) {
                const page = await client.trash({ limit: 500, offset });
                all.push(...page.assets);
                offset += page.assets.length;
                if (page.assets.length === 0 || offset >= page.total) break;
            }
            return all;
        })(),
        db.select().from(schema.media),
        client.settings().catch(() => null),
    ]);

    const byAtlasId = new Map(
        registry
            .filter((row) => row.atlasId != null)
            .map((row) => [row.atlasId as string, row]),
    );

    const items: TrashMediaItem[] = await Promise.all(
        entries
            .filter((entry) =>
                entry.state === "deleted" || entry.state === "purged"
            )
            .map(async (entry) => {
                const row = byAtlasId.get(entry.id);
                return {
                    atlasId: entry.id,
                    kind: entry.kind,
                    state: entry.state as "deleted" | "purged",
                    pinned: entry.pinned,
                    deletedAt: entry.deleted_at,
                    purgedAt: entry.purged_at,
                    bytes: entry.bytes,
                    contentType: entry.content_type,
                    width: entry.width,
                    height: entry.height,
                    mediaId: row?.id ?? null,
                    filename: row?.filename ?? entry.id,
                    alt: row?.alt ?? "",
                    usages: row ? await getStoredMediaUsage(row.id) : [],
                };
            }),
    );

    items.sort((a, b) => {
        if (a.state !== b.state) return a.state === "deleted" ? -1 : 1;
        return (b.deletedAt ?? 0) - (a.deletedAt ?? 0);
    });

    return {
        items,
        retentionDays: settings?.settings.trash_retention_days ?? null,
    };
}

/** Retention window shown next to the delete confirmation in the library. */
export async function getTrashRetentionDays(): Promise<number | null> {
    try {
        const settings = await createAtlasClient().settings();
        return settings.settings.trash_retention_days;
    } catch {
        return null;
    }
}

export async function getMediaById(id: number) {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    return row;
}

export interface AtlasAssetDetails {
    asset: Asset | null;
    originalUrl: string | null;
    error?: string;
}

/**
 * Full Atlas metadata for one asset. A missing asset is not an error: the
 * detail view still shows the registry row and offers a registry cleanup.
 */
export async function getAtlasAssetDetails(
    atlasId: string,
    kind: AssetKind,
): Promise<AtlasAssetDetails> {
    try {
        const client = createAtlasClient();
        const asset = await client.find(kind, atlasId);
        return { asset, originalUrl: client.originalUrl(atlasId) };
    } catch (err) {
        console.error("Atlas asset lookup failed:", err);
        return {
            asset: null,
            originalUrl: null,
            error: "Atlas nu a putut fi interogat.",
        };
    }
}

/** Save the CMS-owned alt text and caption for one media item. */
export async function updateMediaMetadata(
    id: number,
    metadata: { alt: string; caption: string },
) {
    const [row] = await db.update(schema.media).set({
        alt: metadata.alt,
        caption: metadata.caption,
    }).where(eq(schema.media.id, id)).returning();
    return row ?? null;
}

/**
 * Generate the configured renditions an image is missing. With WebP-only
 * output this adds WebP files to assets encoded under the old format set
 * without re-encoding what already exists.
 */
export async function regenerateMediaRenditions(
    id: number,
): Promise<MediaActionResult & { added?: number[]; generation?: number }> {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    if (!row) {
        return { ok: false, status: 404, message: "Fișierul nu există" };
    }
    if (!row.atlasId) {
        return {
            ok: false,
            status: 409,
            message: "Fișierul nu are un asset Atlas.",
        };
    }
    if (row.type !== "image") {
        return {
            ok: false,
            status: 409,
            message: "Doar imaginile au renditions.",
        };
    }

    try {
        const result = await createAtlasClient().renditions(row.atlasId);
        return {
            ok: true,
            status: 200,
            added: result.added,
            generation: result.generation,
        };
    } catch (err) {
        const mapped = mediaActionError(err, "renditions");
        if (mapped) return mapped;
        throw err;
    }
}
