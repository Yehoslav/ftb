/**
 * Matcher for references to a media asset in stored content.
 *
 * Assets are stored as Atlas URLs (`/media/<id>/w<width>?g=<generation>`, with
 * or without an origin), so matching is keyed on the asset ID. A reference at
 * any rendition width or generation counts, and a longer ID that merely starts
 * with the same characters does not.
 *
 * Pure module (no db imports) so it can be tested and reused outside the
 * server runtime.
 */

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchAtlasRegex(atlasId: string): RegExp {
    return new RegExp(`/media/${escapeRegExp(atlasId)}(?:[/?#]|$)`, "i");
}

/**
 * Every Atlas asset ID referenced in one string, without duplicates. Accepts
 * relative or absolute URLs and any rendition width, generation or format.
 */
export function extractAtlasIds(value: string): string[] {
    const re = /\/media\/([A-Za-z0-9_-]+)(?:[/?#]|$)/gi;
    const ids = new Set<string>();
    for (const match of value.matchAll(re)) {
        ids.add(match[1]);
    }
    return Array.from(ids);
}
