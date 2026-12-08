import { db, schema } from "./db";
import { mediaUsageHref, type UsageKind } from "./mediaUsageLinks";
import { extractAtlasIds } from "./mediaMatch";

export type { UsageKind };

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

export type FieldKey = keyof typeof FIELD_LABELS;
export { FIELD_LABELS };

/** Raw values of the media-bearing fields for one content row. */
function entityFieldValues(
    kind: UsageKind,
    row: Record<string, unknown>,
): Array<[FieldKey, unknown]> {
    switch (kind) {
        case "post":
            return [
                ["content", row.content],
                ["excerpt", row.excerpt],
                ["featuredImageUrl", row.featuredImageUrl],
                ["featuredImageSrcset", row.featuredImageSrcset],
            ];
        case "page":
            return [
                ["content", row.content],
                ["image", row.image],
                ["description", row.description],
            ];
        case "event":
            return [
                ["content", row.content],
                ["description", row.description],
                ["image", row.image],
                [
                    "gallery",
                    Array.isArray(row.gallery) && row.gallery.length > 0
                        ? JSON.stringify(row.gallery)
                        : null,
                ],
            ];
        case "team":
            return [
                ["foto", row.foto],
                ["descriere", row.descriere],
            ];
        case "person":
            return [
                ["foto", row.foto],
                ["descriere", row.descriere],
            ];
        case "member":
            return [["logo", row.logo]];
    }
}

export interface EntityMediaReference {
    atlasId: string;
    field: FieldKey;
}

/**
 * Every Atlas reference in one content row, with the field that carries it.
 * Shared by the scanner, the save-time usage sync, and the audit.
 */
export function collectEntityReferences(
    kind: UsageKind,
    row: Record<string, unknown>,
): EntityMediaReference[] {
    const refs: EntityMediaReference[] = [];
    for (const [field, value] of entityFieldValues(kind, row)) {
        if (typeof value !== "string" || value.length === 0) continue;
        for (const atlasId of extractAtlasIds(value)) {
            refs.push({ atlasId, field });
        }
    }
    return refs;
}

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
    width: number | null;
    height: number | null;
    usages: MediaUsageRef[];
    stale: boolean;
    audit: { missing: number; stale: number };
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
    missing: number;
    staleRows: number;
}

export interface MediaScanResult {
    items: MediaScanItem[];
    orphanRefs: MediaScanOrphan[];
    summary: MediaScanSummary;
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
        href: mediaUsageHref(kind, row.slug ?? ""),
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
    const detectedKeys = new Map<string, Set<string>>();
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

            let keys = detectedKeys.get(atlasId);
            if (!keys) {
                keys = new Set();
                detectedKeys.set(atlasId, keys);
            }
            keys.add(`${kind}:${row.id}:${field}`);
        }
    };

    const addEntity = (
        kind: UsageKind,
        source: Record<string, unknown>,
        row: UsageRow,
    ) => {
        for (const [field, value] of entityFieldValues(kind, source)) {
            add(value, kind, row, field);
        }
    };

    for (const post of posts) {
        addEntity("post", post, {
            id: post.id,
            slug: post.slug,
            title: post.title,
        });
    }

    for (const page of pages) {
        addEntity("page", page, {
            id: page.id,
            slug: page.slug,
            title: page.title,
        });
    }

    for (const event of events) {
        addEntity("event", event, {
            id: event.id,
            slug: event.slug,
            title: event.title,
        });
    }

    for (const member of team) {
        addEntity("team", member, { id: member.id, title: member.nume });
    }

    for (const person of people) {
        addEntity("person", person, {
            id: person.id,
            slug: person.slug,
            title: person.nume,
        });
    }

    for (const member of members) {
        addEntity("member", member, { id: member.id, title: member.nume });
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

    let stored = new Map<number, Set<string>>();
    try {
        const { storedUsageKeys } = await import("./mediaUsageSync");
        stored = await storedUsageKeys();
    } catch (err) {
        console.error("Stored media usage could not be read:", err);
    }

    const items: MediaScanItem[] = mediaRows.map((media) => {
        const usages = media.atlasId
            ? sortRefs(
                [...(byAtlasId.get(media.atlasId)?.values() ?? [])],
            )
            : legacyUsage.get(media.id) ?? [];

        const detected = media.atlasId
            ? detectedKeys.get(media.atlasId) ?? new Set<string>()
            : new Set<string>();
        const saved = stored.get(media.id) ?? new Set<string>();
        let missing = 0;
        let stale = 0;
        for (const key of detected) {
            if (!saved.has(key)) missing += 1;
        }
        for (const key of saved) {
            if (!detected.has(key)) stale += 1;
        }

        return {
            id: media.id,
            atlasId: media.atlasId,
            filename: media.filename,
            url: media.url,
            type: media.type,
            width: media.width,
            height: media.height,
            usages,
            stale: usages.length === 0,
            audit: { missing, stale },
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
    const missing = items.reduce((sum, item) => sum + item.audit.missing, 0);
    const staleRows = items.reduce((sum, item) => sum + item.audit.stale, 0);

    return {
        items,
        orphanRefs,
        summary: {
            total: items.length,
            used: items.length - stale,
            stale,
            orphanRefs: orphanRefs.length,
            missing,
            staleRows,
        },
    };
}
