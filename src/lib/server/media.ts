import { and, eq, isNull } from "drizzle-orm";
import { AtlasClient, isUploadAccepted } from "@atlas-media/client";
import { db, schema } from "./db";
import type { NewMediaItem } from "./schema";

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
    const url = kind === "image" && largestRendition
        ? client.mediaUrl({
            id: asset.id,
            width: largestRendition.max_width,
            generation: asset.generation,
        })
        : client.originalUrl(asset.id);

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
    metadata?: { alt?: string; title?: string; caption?: string },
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

    return { row, reused: false };
}

export async function deleteMediaRecord(id: number): Promise<boolean> {
    const rows = await db.delete(schema.media).where(eq(schema.media.id, id))
        .returning();
    return rows.length > 0;
}

/**
 * Delete a media item from the registry.
 *
 * Atlas-backed assets are blocked until the CMS has a trash/restore flow, so
 * the file is never removed by accident. A registry row without an Atlas asset
 * can be removed locally.
 */
export async function deleteMedia(
    id: number,
): Promise<{ ok: boolean; status: number; message?: string }> {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    if (!row) return { ok: false, status: 404, message: "Fișierul nu există" };

    if (row.atlasId) {
        return {
            ok: false,
            status: 409,
            message:
                "Ștergerea activelor Atlas din CMS nu este disponibilă încă; activul nu a fost modificat.",
        };
    }

    await deleteMediaRecord(id);
    return { ok: true, status: 200 };
}

export async function listMedia(type?: NewMediaItem["type"], limit = 60) {
    if (type) {
        return db.select().from(schema.media).where(eq(schema.media.type, type))
            .limit(limit);
    }
    return db.select().from(schema.media).limit(limit);
}

export async function getMediaById(id: number) {
    const [row] = await db.select().from(schema.media).where(
        eq(schema.media.id, id),
    );
    return row;
}
