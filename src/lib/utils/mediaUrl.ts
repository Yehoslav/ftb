/**
 * Atlas media URLs are stored relative to the site's own origin
 * (`/media/{id}/w720?g=1`), so the database can move between a dev machine and
 * a server without carrying a host that only exists in one of them. A
 * deployment serves them same-origin through its reverse proxy; the dev server
 * proxies `/media` to Atlas (see `vite.config.ts`).
 *
 * `ATLAS_MEDIA_URL` is only for the rare case where media must be served from a
 * different origin than the app.
 */

const ATLAS_PATH = "/media/";

/** Remove any of `origins` from Atlas URLs inside a string. */
export function stripMediaOrigins(
    value: string,
    origins: Iterable<string>,
): string {
    let result = value;
    for (const origin of origins) {
        const base = origin.trim().replace(/\/+$/, "");
        if (!base) continue;
        result = result.split(`${base}${ATLAS_PATH}`).join(ATLAS_PATH);
    }
    return result;
}

/**
 * Strip an Atlas origin that only exists on a developer machine.
 *
 * `ATLAS_MEDIA_URL` is allowed to name another origin, but a loopback one can
 * only ever be right on the machine that uploaded the file: stored that way it
 * breaks every page once the database is copied to a server. Keeping the path
 * relative is always safe, since the site serves `/media` itself.
 */
export function stripLoopbackMediaOrigins(value: string): string {
    return value.replace(
        /https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?=\/media\/)/g,
        "",
    );
}

/** Make a same-origin path absolute, for metadata that requires a full URL. */
export function absoluteMediaUrl(
    value: string | null | undefined,
    origin: string,
): string | undefined {
    if (!value) return undefined;
    if (!value.startsWith("/")) return value;
    return `${origin.replace(/\/+$/, "")}${value}`;
}
