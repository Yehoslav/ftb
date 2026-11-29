import { db, schema } from "./db";
import { matchAtlasRegex, matchMediaRegex } from "./mediaMatch";

export type UsageKind = "post" | "page" | "event";

export interface MediaUsageRef {
    kind: UsageKind;
    id: number;
    slug: string;
    title: string;
    fields: string[];
}

const FIELD_LABELS: Record<string, string> = {
    content: "conținut",
    description: "descriere",
    featuredImageUrl: "imagine reprezentativă",
    featuredImageSrcset: "imagine reprezentativă (srcset)",
    image: "imagine",
    gallery: "galerie",
};

/**
 * Finds every article / page / event whose content references the media item.
 *
 * Atlas assets are matched by asset ID, so any rendition width or generation
 * counts. Legacy WordPress rows fall back to the filename matcher, which also
 * catches the named size variants (`-300x200`, `-scaled`, …).
 */
export async function findMediaUsage(
    media: { atlasId: string | null; url: string | null },
): Promise<MediaUsageRef[]> {
    const re = media.atlasId
        ? matchAtlasRegex(media.atlasId)
        : media.url
        ? matchMediaRegex(media.url)
        : null;
    if (!re) return [];
    const byId = new Map<string, MediaUsageRef>();

    const push = (
        kind: UsageKind,
        row: { id: number; slug: string; title: string },
        field: string,
    ) => {
        if (!FIELD_LABELS[field]) return;
        const key = `${kind}:${row.id}`;
        const existing = byId.get(key);
        if (existing) {
            if (!existing.fields.includes(FIELD_LABELS[field])) {
                existing.fields.push(FIELD_LABELS[field]);
            }
        } else {
            byId.set(key, {
                kind,
                id: row.id,
                slug: row.slug,
                title: row.title,
                fields: [FIELD_LABELS[field]],
            });
        }
    };

    const test = (value: unknown): boolean =>
        typeof value === "string" && re.test(value);

    const posts = await db.select().from(schema.posts);
    for (const p of posts) {
        if (test(p.content)) push("post", p, "content");
        if (test(p.featuredImageUrl)) push("post", p, "featuredImageUrl");
        if (test(p.featuredImageSrcset)) push("post", p, "featuredImageSrcset");
    }

    const pages = await db.select().from(schema.pages);
    for (const p of pages) {
        if (test(p.content)) push("page", p, "content");
    }

    const events = await db.select().from(schema.events);
    for (const e of events) {
        if (test(e.content)) push("event", e, "content");
        if (test(e.description)) push("event", e, "description");
        if (test(e.image)) push("event", e, "image");
        if (Array.isArray(e.gallery) && test(JSON.stringify(e.gallery))) {
            push("event", e, "gallery");
        }
    }

    return Array.from(byId.values());
}
