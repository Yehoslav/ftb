/**
 * Matcher for references to a media file in stored content.
 *
 * Pure module (no db imports) so it can be tested and reused outside the
 * server runtime.
 */

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Builds a matcher for references to a media file.
 *
 * Content rarely stores the exact upload URL: WordPress serves named sizes
 * (`name-300x200.jpg`) and `-scaled` variants, and `srcset`/`data-full-url`
 * carry several of them. Matching on the basename (stem + optional size
 * suffix + extension) catches every variant while skipping unrelated
 * similarly-prefixed files.
 */
export function matchMediaRegex(url: string): RegExp {
    const clean = url.split("?")[0].split("#")[0];
    const base = clean.slice(clean.lastIndexOf("/") + 1);
    if (!base.includes(".")) return new RegExp(escapeRegExp(base), "i");
    const dot = base.lastIndexOf(".");
    const stem = base.slice(0, dot);
    const ext = escapeRegExp(base.slice(dot));
    return new RegExp(
        `${escapeRegExp(stem)}(?:-\\d+x\\d+)?(?:-scaled)?${ext}`,
        "i",
    );
}

/**
 * Builds a matcher for references to an Atlas asset.
 *
 * Atlas URLs are `/media/<id>/w<width>?g=<generation>`, with or without an
 * origin. Matching on the asset ID alone catches every rendition width and
 * generation, while the boundary after the ID avoids matching a longer ID that
 * merely starts with the same characters.
 */
export function matchAtlasRegex(atlasId: string): RegExp {
    return new RegExp(`/media/${escapeRegExp(atlasId)}(?:[/?#]|$)`, "i");
}
