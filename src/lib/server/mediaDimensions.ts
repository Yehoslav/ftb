import { inArray } from "drizzle-orm";
import {
    atlasIdFromUrl,
    type IntrinsicImageDimensions,
} from "../utils/atlasImage";
import { db, schema } from "./db";

/**
 * Original dimensions for registered Atlas assets, keyed by Atlas ID.
 * The registry owns intrinsic dimensions; no Atlas metadata or srcset request
 * is needed at render time.
 */
export async function getAtlasImageDimensionsByIds(
    ids: Iterable<string>,
): Promise<Map<string, IntrinsicImageDimensions>> {
    const uniqueIds = [...new Set(ids)].filter(Boolean);
    if (uniqueIds.length === 0) return new Map();

    const result = new Map<string, IntrinsicImageDimensions>();
    for (let offset = 0; offset < uniqueIds.length; offset += 400) {
        const batch = uniqueIds.slice(offset, offset + 400);
        const rows = await db
            .select({
                atlasId: schema.media.atlasId,
                width: schema.media.width,
                height: schema.media.height,
            })
            .from(schema.media)
            .where(inArray(schema.media.atlasId, batch));

        for (const row of rows) {
            if (
                row.atlasId && row.width && row.height &&
                row.width > 0 && row.height > 0
            ) {
                result.set(row.atlasId, {
                    width: row.width,
                    height: row.height,
                });
            }
        }
    }

    return result;
}

/** Intrinsic dimensions for Atlas URLs found in a collection of values. */
export async function getAtlasImageDimensionsByUrls(
    urls: Iterable<string | null | undefined>,
): Promise<Map<string, IntrinsicImageDimensions>> {
    const ids = new Set<string>();
    for (const url of urls) {
        if (!url) continue;
        const id = atlasIdFromUrl(url);
        if (id) ids.add(id);
    }
    return getAtlasImageDimensionsByIds(ids);
}
