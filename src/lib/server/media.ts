import { and, eq, isNull } from "drizzle-orm";
import { AtlasClient, isUploadAccepted } from "@atlas-media/client";
import { db, schema } from "./db";
import type { NewMediaItem } from "./schema";

export interface UploadedMedia {
    wpId: number | null;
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

function wpUrl(): string {
    const url = process.env.WP_URL;
    if (!url) throw new Error("WP_URL nu este definit în .env");
    return url.replace(/\/+$/, "");
}

function basicAuth(): string {
    const user = process.env.WP_USER;
    const password = process.env.WP_APP_PASSWORD;
    if (!user || !password) {
        throw new Error("WP_USER / WP_APP_PASSWORD nu sunt definite în .env");
    }
    return `Basic ${btoa(`${user}:${password}`)}`;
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

function mediaProvider(): "wordpress" | "atlas" {
    const provider = process.env.MEDIA_PROVIDER ?? "wordpress";
    if (provider !== "wordpress" && provider !== "atlas") {
        throw new Error("MEDIA_PROVIDER must be 'wordpress' or 'atlas'");
    }
    return provider;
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

    // Keep WordPress as the fallback for types this Atlas instance does not
    // accept. Do not silently fall back when Atlas itself is unavailable.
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
        wpId: null,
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

interface WPMediaResponse {
    id: number;
    source_url?: string;
    title?: { raw?: string };
    alt_text?: string;
    mime_type?: string;
    media_details?: { width?: number; height?: number };
}

export async function uploadToWP(
    file: File,
    metadata?: { alt?: string; title?: string; caption?: string },
): Promise<UploadedMedia> {
    const form = new FormData();
    form.append("file", file, file.name);
    if (metadata?.title) form.append("title", metadata.title);
    if (metadata?.caption) form.append("caption", metadata.caption);

    const resp = await fetch(`${wpUrl()}/wp-json/wp/v2/media`, {
        method: "POST",
        headers: {
            Authorization: basicAuth(),
            "Content-Disposition": `attachment; filename="${
                encodeURIComponent(file.name)
            }"`,
        },
        body: form,
    });

    if (!resp.ok) {
        const text = await resp.text();
        throw new Error(
            `Upload WP eșuat (${resp.status}): ${text.slice(0, 300)}`,
        );
    }

    const json = (await resp.json()) as WPMediaResponse;

    const alt = metadata?.alt ?? "";
    if (alt || metadata?.title || metadata?.caption) {
        await fetch(`${wpUrl()}/wp-json/wp/v2/media/${json.id}`, {
            method: "POST",
            headers: {
                Authorization: basicAuth(),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                alt_text: alt,
                title: metadata?.title,
                caption: metadata?.caption,
            }),
        }).catch(() => {});
    }

    const mimeType = json.mime_type ?? file.type ?? "application/octet-stream";

    return {
        wpId: json.id,
        atlasId: null,
        url: json.source_url ?? "",
        filename: file.name,
        mimeType,
        type: detectType(mimeType),
        width: json.media_details?.width ?? null,
        height: json.media_details?.height ?? null,
        alt,
        title: metadata?.title ?? json.title?.raw ?? file.name,
        caption: metadata?.caption ?? "",
    };
}

export async function uploadMedia(
    file: File,
    uploadedBy: string,
    metadata?: { alt?: string; title?: string; caption?: string },
) {
    const uploaded = mediaProvider() === "atlas"
        ? await uploadToAtlas(file, metadata) ??
            await uploadToWP(file, metadata)
        : await uploadToWP(file, metadata);
    const [row] = await db
        .insert(schema.media)
        .values({
            wpId: uploaded.wpId,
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
 * Import one asset from a public URL into the configured provider and the media
 * registry. Used by the WordPress-to-Atlas migration.
 *
 * Import never writes to WordPress: it requires the Atlas provider and refuses
 * file types Atlas does not accept instead of falling back. Repeat runs are
 * cheap because Atlas identifies an asset by its bytes, so an existing asset is
 * reused rather than stored twice.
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
    if (mediaProvider() !== "atlas") {
        throw new Error(
            "Importul necesită MEDIA_PROVIDER=atlas; nu se scriu fișiere în WordPress.",
        );
    }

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

    // A WordPress-era row for the same file may already exist without an asset.
    // Fill it in rather than leaving a duplicate entry in the media library.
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

/** Permanently delete the attachment on WordPress (media cannot be trashed). */
async function deleteMediaFromWP(
    wpId: number,
): Promise<{ ok: boolean; status: number; message?: string }> {
    const resp = await fetch(
        `${wpUrl()}/wp-json/wp/v2/media/${wpId}?force=true`,
        { method: "DELETE", headers: { Authorization: basicAuth() } },
    );
    // 404/410 = already gone on WP → treat as success
    if (resp.ok || resp.status === 404 || resp.status === 410) {
        return { ok: true, status: resp.status };
    }
    const text = await resp.text();
    return { ok: false, status: resp.status, message: text.slice(0, 300) };
}

/**
 * Delete a media item end-to-end: remove the file from WordPress (when the
 * registry row has a wpId), then drop the local registry row. If the WP call
 * fails, the local row is kept so the registry stays truthful.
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

    if (row.wpId != null) {
        const wp = await deleteMediaFromWP(row.wpId);
        if (!wp.ok) {
            return {
                ok: false,
                status: 502,
                message: `Ștergerea de pe WordPress a eșuat (${wp.status}): ${
                    wp.message ?? ""
                }`,
            };
        }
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
