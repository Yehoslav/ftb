/**
 * Link targets for media usage references.
 *
 * Pure module (no db imports) so the mapping is easy to test: a page row is
 * served as a guide under `/ghiduri/<slug>`, while posts and events have their
 * own listing sections.
 */

export type UsageKind =
    | "post"
    | "page"
    | "event"
    | "team"
    | "person"
    | "member";

export function mediaUsageHref(kind: UsageKind, slug: string): string {
    switch (kind) {
        case "post":
            return `/noutati/${slug}`;
        case "event":
            return `/evenimente/${slug}`;
        case "page":
            // `pages` rows are the guides rendered by /ghiduri/[slug].
            return `/ghiduri/${slug}`;
        case "member":
            return "/organizatii-membre";
        case "team":
        case "person":
            return "/echipa";
    }
}
