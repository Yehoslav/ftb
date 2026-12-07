import { db, schema } from "./db";
import { extractAtlasIds } from "./mediaMatch";

export type UsageKind =
    | "post"
    | "page"
    | "event"
    | "team"
    | "person"
    | "member";

export interface MediaUsageRef {
    kind: UsageKind;
    id: number;
    slug: string;
    title: string;
    fields: string[];
    href: string;
}

const FIELD_LABELS = {
    content: "conținut",
    excerpt: "rezumat",
    featuredImageUrl: "imagine reprezentativă",
    featuredImageSrcset: "imagine reprezentativă (srcset)",
    image: "imagine",
    description: "descriere",
    gallery: "galerie",
    foto: "fotografie",
    descriere: "descriere",
    logo: "logo",
} as const;

type FieldKey = keyof typeof FIELD_LABELS;

interface UsageRow {
    id: number;
    slug?: string;
    title: string;
}

interface TextEntry {
    value: string;
    kind: UsageKind;
    row: UsageRow;
    field: FieldKey;
}

export interface MediaScanItem {
    id: number;
    atlasId: string | null;
    filename: string;
    url: string;
    type: string;
    usages: MediaUsageRef[];
    stale: boolean;
}

export interface MediaScanOrphan {
    atlasId: string;
    usages: MediaUsageRef[];
}

export interface MediaScanSummary {
    total: number;
    used: number;
    stale: number;
    orphanRefs: number;
}

export interface MediaScanResult {
    items: MediaScanItem[];
    orphanRefs: MediaScanOrphan[];
    summary: MediaScanSummary;
}

function usageHref(kind: UsageKind, slug: string): string {
    switch (kind) {
        case "post":
            return `/noutati/${slug}`;
        case "event":
            return `/evenimente/${slug}`;
        case "page":
            return `/${slug}`;
        case "member":
            return "/organizatii-membre";
        case "team":
        case "person":
            return "/echipa";
    }
}

function pushRef(
    refs: Map<string, MediaUsageRef>,
    kind: UsageKind,
    row: UsageRow,
    field: FieldKey,
) {
    const label = FIELD_LABELS[field];
    const key = `${kind}:${row.id}`;
    const existing = refs.get(key);
    if (existing) {
        if (!existing.fields.includes(label)) existing.fields.push(label);
        return;
    }
    refs.set(key, {
        kind,
        id: row.id,
        slug: row.slug ?? "",
        title: row.title,
        fields: [label],
        href: usageHref(kind, row.slug ?? ""),
    });
}

function sortRefs(refs: MediaUsageRef[]): MediaUsageRef[] {
    return refs.sort((a, b) =>
        a.kind === b.kind
            ? a.title.localeCompare(b.title, "ro")
            : a.kind.localeCompare(b.kind)
    );
}

/**
 * Scan the whole database once and map every media registry row to the content
 * that references it. Assets referenced from no content row are marked stale.
 *
 * Only database content is inspected (posts, pages, events, team, people,
 * member organisations); URLs hardcoded in Svelte components cannot be seen
 * here.
 */
export async function scanMediaUsage(): Promise<MediaScanResult> {
    const [mediaRows, posts, pages, events, team, people, members] =
        await Promise.all([
            db.select().from(schema.media),
            db.select().from(schema.posts),
            db.select().from(schema.pages),
            db.select().from(schema.events),
            db.select().from(schema.team),
            db.select().from(schema.people),
            db.select().from(schema.members),
        ]);

    const byAtlasId = new Map<string, Map<string, MediaUsageRef>>();
    const textEntries: TextEntry[] = [];

    const add = (
        value: unknown,
        kind: UsageKind,
        row: UsageRow,
        field: FieldKey,
    ) => {
        if (typeof value !== "string" || value.length === 0) return;
        textEntries.push({ value, kind, row, field });
        for (const atlasId of extractAtlasIds(value)) {
            let refs = byAtlasId.get(atlasId);
            if (!refs) {
                refs = new Map();
                byAtlasId.set(atlasId, refs);
            }
            pushRef(refs, kind, row, field);
        }
    };

    for (const post of posts) {
        const row = { id: post.id, slug: post.slug, title: post.title };
        add(post.content, "post", row, "content");
        add(post.excerpt, "post", row, "excerpt");
        add(post.featuredImageUrl, "post", row, "featuredImageUrl");
        add(post.featuredImageSrcset, "post", row, "featuredImageSrcset");
    }

    for (const page of pages) {
        const row = { id: page.id, slug: page.slug, title: page.title };
        add(page.content, "page", row, "content");
        add(page.image, "page", row, "image");
        add(page.description, "page", row, "description");
    }

    for (const event of events) {
        const row = { id: event.id, slug: event.slug, title: event.title };
        add(event.content, "event", row, "content");
        add(event.description, "event", row, "description");
        add(event.image, "event", row, "image");
        if (Array.isArray(event.gallery) && event.gallery.length > 0) {
            add(JSON.stringify(event.gallery), "event", row, "gallery");
        }
    }

    for (const member of team) {
        const row = { id: member.id, title: member.nume };
        add(member.foto, "team", row, "foto");
        add(member.descriere, "team", row, "descriere");
    }

    for (const person of people) {
        const row = { id: person.id, slug: person.slug, title: person.nume };
        add(person.foto, "person", row, "foto");
        add(person.descriere, "person", row, "descriere");
    }

    for (const member of members) {
        const row = { id: member.id, title: member.nume };
        add(member.logo, "member", row, "logo");
    }

    const registered = new Set<string>();
    for (const media of mediaRows) {
        if (media.atlasId) registered.add(media.atlasId);
    }

    const legacy = mediaRows.filter((media) => !media.atlasId);
    const legacyUsage = new Map<number, MediaUsageRef[]>();
    for (const media of legacy) {
        if (!media.url) continue;
        const refs = new Map<string, MediaUsageRef>();
        for (const entry of textEntries) {
            if (entry.value.includes(media.url)) {
                pushRef(refs, entry.kind, entry.row, entry.field);
            }
        }
        if (refs.size > 0) {
            legacyUsage.set(media.id, sortRefs([...refs.values()]));
        }
    }

    const items: MediaScanItem[] = mediaRows.map((media) => {
        const usages = media.atlasId
            ? sortRefs(
                [...(byAtlasId.get(media.atlasId)?.values() ?? [])],
            )
            : legacyUsage.get(media.id) ?? [];
        return {
            id: media.id,
            atlasId: media.atlasId,
            filename: media.filename,
            url: media.url,
            type: media.type,
            usages,
            stale: usages.length === 0,
        };
    });

    items.sort((a, b) =>
        a.stale === b.stale
            ? a.filename.localeCompare(b.filename, "ro")
            : a.stale
            ? -1
            : 1
    );

    const orphanRefs: MediaScanOrphan[] = [...byAtlasId.entries()]
        .filter(([atlasId]) => !registered.has(atlasId))
        .map(([atlasId, refs]) => ({
            atlasId,
            usages: sortRefs([...refs.values()]),
        }))
        .sort((a, b) => a.atlasId.localeCompare(b.atlasId));

    const stale = items.filter((item) => item.stale).length;

    return {
        items,
        orphanRefs,
        summary: {
            total: items.length,
            used: items.length - stale,
            stale,
            orphanRefs: orphanRefs.length,
        },
    };
}

/**
 * Finds every article / page / event / team / person / member that references
 * the media item. Used to block a deletion that would break published content.
 */
export async function findMediaUsage(
    media: { atlasId: string | null; url?: string | null },
): Promise<MediaUsageRef[]> {
    const scan = await scanMediaUsage();
    if (media.atlasId) {
        const item = scan.items.find((entry) =>
            entry.atlasId === media.atlasId
        );
        return item?.usages ?? [];
    }
    if (media.url) {
        const item = scan.items.find((entry) => entry.url === media.url);
        return item?.usages ?? [];
    }
    return [];
}
