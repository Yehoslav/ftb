/**
 * Atlas rendition profiles configured in atlas.toml.
 *
 * Keep this list aligned with `variant_widths` in the committed Atlas config.
 * The set is derived from the measured CSS sizes our pages actually use
 * (avatars 320, desktop cards 400, tablet/mobile cards 720, 3x phones 1100,
 * desktop heroes 1280) rather than generic web defaults.
 */
export const ATLAS_RENDITION_WIDTHS = [320, 400, 720, 1100, 1280] as const;

export interface AtlasImageSources {
    src: string;
    srcset?: string;
}

export interface IntrinsicImageDimensions {
    width: number;
    height: number;
}

interface ParsedAtlasUrl {
    prefix: string;
    suffix: string;
}

/** Return the Atlas ID when `src` is an Atlas profile or original URL. */
export function atlasIdFromUrl(src: string): string | null {
    try {
        const url = new URL(src, "https://atlas-image.invalid");
        const match = url.pathname.match(
            /\/media\/([^/]+)\/(?:w\d+|original)$/,
        );
        return match ? decodeURIComponent(match[1]) : null;
    } catch {
        return null;
    }
}

function parseAtlasUrl(src: string): ParsedAtlasUrl | null {
    try {
        const absolute = /^[a-z][a-z\d+.-]*:\/\//i.test(src);
        const url = new URL(src, "https://atlas-image.invalid");
        const match = url.pathname.match(
            /^(.*\/media\/[^/]+)\/(?:w\d+|original)$/,
        );
        if (!match) return null;

        return {
            prefix: absolute ? `${url.origin}${match[1]}` : match[1],
            suffix: `${url.search}${url.hash}`,
        };
    } catch {
        return null;
    }
}

function renditionUrl(parsed: ParsedAtlasUrl, width: number): string {
    return `${parsed.prefix}/w${width}${parsed.suffix}`;
}

/**
 * Build responsive sources from Atlas's known width profiles and the
 * original image width stored in the FTB media registry. The descriptor is
 * the actual output width: Atlas doesn't upscale, so profiles wider than the
 * source produce the source width. Duplicate actual widths are collapsed.
 *
 * No call is made to Atlas's srcset endpoint and no Atlas-provided srcset is
 * used. If intrinsic width is unknown, the helper selects a moderate fallback
 * URL but omits an unverifiable srcset.
 */
export function createAtlasImageSources(
    src: string,
    intrinsicWidth?: number | null,
    fallbackWidth = 640,
): AtlasImageSources {
    const parsed = parseAtlasUrl(src);
    if (!parsed) return { src };

    const profiles = ATLAS_RENDITION_WIDTHS;

    const sourceWidth = Number.isSafeInteger(intrinsicWidth) &&
            (intrinsicWidth ?? 0) > 0
        ? intrinsicWidth as number
        : null;

    const fallbackProfile = sourceWidth == null
        ? profiles.find((width) => width >= fallbackWidth) ??
            profiles[profiles.length - 1]
        : profiles.find((width) =>
            width >= Math.min(sourceWidth, fallbackWidth)
        ) ?? profiles[profiles.length - 1];
    const fallback = renditionUrl(parsed, fallbackProfile);

    if (sourceWidth == null) return { src: fallback };

    const candidates = new Map<number, number>();
    for (const profile of profiles) {
        const actualWidth = Math.min(profile, sourceWidth);
        if (!candidates.has(actualWidth)) {
            candidates.set(actualWidth, profile);
        }
    }

    const srcset = [...candidates.entries()]
        .sort(([a], [b]) => a - b)
        .map(([actualWidth, profile]) =>
            `${renditionUrl(parsed, profile)} ${actualWidth}w`
        )
        .join(", ");

    return { src: fallback, srcset: srcset || undefined };
}

function escapeAttribute(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function readAttribute(tag: string, name: string): string | null {
    const match = tag.match(
        new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"),
    );
    return match ? (match[1] ?? match[2] ?? "") : null;
}

function setAttribute(tag: string, name: string, value: string): string {
    const escaped = escapeAttribute(value);
    const pattern = new RegExp(
        `(?:^|\\s)${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`,
        "i",
    );
    if (pattern.test(tag)) {
        return tag.replace(pattern, (attribute) => {
            const leadingSpace = /^\s/.test(attribute) ? " " : "";
            return `${leadingSpace}${name}="${escaped}"`;
        });
    }
    return tag.replace(
        /\s*\/?\s*>$/,
        (ending) => ` ${name}="${escaped}"${ending}`,
    );
}

/**
 * Apply the same Atlas candidate generation to `<img>` tags rendered as
 * server-side HTML (e.g. Editor.js blocks), where a Svelte component cannot
 * be instantiated inside the serialized markup.
 */
export function addAtlasResponsiveImagesToHtml(
    html: string,
    dimensionsByAtlasId: ReadonlyMap<string, IntrinsicImageDimensions>,
    sizes = "(max-width: 1279px) 100vw, 1232px",
): string {
    return html.replace(/<img\b[^>]*>/gi, (tag) => {
        const rawSrc = readAttribute(tag, "src");
        if (!rawSrc) return tag;
        const src = rawSrc.replace(/&amp;/g, "&");
        const atlasId = atlasIdFromUrl(src);
        if (!atlasId) return tag;

        const dimensions = dimensionsByAtlasId.get(atlasId);
        if (!dimensions) return tag;
        const sources = createAtlasImageSources(src, dimensions.width);
        if (!sources.srcset) return tag;

        let updated = readAttribute(tag, "data-full-url")
            ? tag
            : setAttribute(tag, "data-full-url", src);
        updated = setAttribute(updated, "src", sources.src);
        updated = setAttribute(updated, "srcset", sources.srcset);
        updated = setAttribute(updated, "sizes", sizes);
        updated = setAttribute(updated, "width", String(dimensions.width));
        updated = setAttribute(updated, "height", String(dimensions.height));
        updated = setAttribute(updated, "loading", "lazy");
        updated = setAttribute(updated, "decoding", "async");
        return updated;
    });
}
