import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "./db";
import type { ContentType } from "./validation";
import {
    collectEntityReferences,
    FIELD_LABELS,
    type FieldKey,
    type MediaUsageRef,
    type UsageKind,
} from "./mediaUsage";
import { mediaUsageHref } from "./mediaUsageLinks";

const TYPE_TO_KIND: Record<ContentType, UsageKind> = {
    posts: "post",
    pages: "page",
    events: "event",
    team: "team",
    people: "person",
    members: "member",
};

const KINDS: UsageKind[] = [
    "post",
    "page",
    "event",
    "team",
    "person",
    "member",
];

type Row = Record<string, unknown> & { id: number };

async function fetchEntityRow(
    kind: UsageKind,
    id: number,
): Promise<Row | null> {
    switch (kind) {
        case "post": {
            const [row] = await db.select().from(schema.posts).where(
                eq(schema.posts.id, id),
            );
            return row ?? null;
        }
        case "page": {
            const [row] = await db.select().from(schema.pages).where(
                eq(schema.pages.id, id),
            );
            return row ?? null;
        }
        case "event": {
            const [row] = await db.select().from(schema.events).where(
                eq(schema.events.id, id),
            );
            return row ?? null;
        }
        case "team": {
            const [row] = await db.select().from(schema.team).where(
                eq(schema.team.id, id),
            );
            return row ?? null;
        }
        case "person": {
            const [row] = await db.select().from(schema.people).where(
                eq(schema.people.id, id),
            );
            return row ?? null;
        }
        case "member": {
            const [row] = await db.select().from(schema.members).where(
                eq(schema.members.id, id),
            );
            return row ?? null;
        }
    }
}

export function kindForContentType(type: ContentType): UsageKind {
    return TYPE_TO_KIND[type];
}

export async function clearEntityUsage(
    kind: UsageKind,
    entityId: number,
): Promise<void> {
    await db.delete(schema.mediaUsage).where(
        and(
            eq(schema.mediaUsage.entityType, kind),
            eq(schema.mediaUsage.entityId, entityId),
        ),
    );
}

/**
 * Rebuild the stored usage rows for one content entity. Called after every
 * create/update in the content layer so the usage map follows content saves.
 */
export async function syncEntityUsage(
    kind: UsageKind,
    entityId: number,
): Promise<void> {
    await clearEntityUsage(kind, entityId);

    const row = await fetchEntityRow(kind, entityId);
    if (!row) return;

    const references = collectEntityReferences(kind, row);
    if (references.length === 0) return;

    const atlasIds = [...new Set(references.map((ref) => ref.atlasId))];
    const mediaRows = await db
        .select({ id: schema.media.id, atlasId: schema.media.atlasId })
        .from(schema.media)
        .where(inArray(schema.media.atlasId, atlasIds));

    const mediaByAtlas = new Map<string, number>();
    for (const media of mediaRows) {
        if (media.atlasId) mediaByAtlas.set(media.atlasId, media.id);
    }

    const seen = new Set<string>();
    const values: Array<typeof schema.mediaUsage.$inferInsert> = [];
    for (const reference of references) {
        const mediaId = mediaByAtlas.get(reference.atlasId);
        if (!mediaId) continue;
        const key = `${mediaId}:${reference.field}`;
        if (seen.has(key)) continue;
        seen.add(key);
        values.push({
            mediaId,
            entityType: kind,
            entityId,
            field: reference.field,
        });
    }

    if (values.length > 0) {
        await db.insert(schema.mediaUsage).values(values)
            .onConflictDoNothing();
    }
}

export interface RebuildResult {
    entities: number;
    references: number;
}

/**
 * Recompute the whole usage map from the current content. Used by the scanner
 * repair action and the CLI backfill.
 */
export async function rebuildMediaUsage(): Promise<RebuildResult> {
    const [mediaRows, ...entityRows] = await Promise.all([
        db.select({ id: schema.media.id, atlasId: schema.media.atlasId })
            .from(schema.media),
        db.select().from(schema.posts),
        db.select().from(schema.pages),
        db.select().from(schema.events),
        db.select().from(schema.team),
        db.select().from(schema.people),
        db.select().from(schema.members),
    ]);

    const mediaByAtlas = new Map<string, number>();
    for (const media of mediaRows) {
        if (media.atlasId) mediaByAtlas.set(media.atlasId, media.id);
    }

    const values: Array<typeof schema.mediaUsage.$inferInsert> = [];
    const seen = new Set<string>();
    let entities = 0;

    KINDS.forEach((kind, index) => {
        const rows = entityRows[index] as Row[];
        for (const row of rows) {
            entities += 1;
            for (const reference of collectEntityReferences(kind, row)) {
                const mediaId = mediaByAtlas.get(reference.atlasId);
                if (!mediaId) continue;
                const key = `${mediaId}:${kind}:${row.id}:${reference.field}`;
                if (seen.has(key)) continue;
                seen.add(key);
                values.push({
                    mediaId,
                    entityType: kind,
                    entityId: row.id,
                    field: reference.field,
                });
            }
        }
    });

    await db.delete(schema.mediaUsage);
    for (let start = 0; start < values.length; start += 100) {
        await db.insert(schema.mediaUsage)
            .values(values.slice(start, start + 100))
            .onConflictDoNothing();
    }

    return { entities, references: values.length };
}

/** Stored usage keys per media id, used by the scanner audit. */
export async function storedUsageKeys(): Promise<Map<number, Set<string>>> {
    const rows = await db.select().from(schema.mediaUsage);
    const map = new Map<number, Set<string>>();
    for (const row of rows) {
        let set = map.get(row.mediaId);
        if (!set) {
            set = new Set();
            map.set(row.mediaId, set);
        }
        set.add(`${row.entityType}:${row.entityId}:${row.field}`);
    }
    return map;
}

interface EntityMeta {
    slug: string;
    title: string;
}

async function entityMeta(
    kind: UsageKind,
    ids: number[],
): Promise<Map<number, EntityMeta>> {
    const map = new Map<number, EntityMeta>();
    if (ids.length === 0) return map;

    switch (kind) {
        case "post": {
            const rows = await db
                .select({
                    id: schema.posts.id,
                    slug: schema.posts.slug,
                    title: schema.posts.title,
                })
                .from(schema.posts)
                .where(inArray(schema.posts.id, ids));
            for (const row of rows) {
                map.set(row.id, { slug: row.slug, title: row.title });
            }
            break;
        }
        case "page": {
            const rows = await db
                .select({
                    id: schema.pages.id,
                    slug: schema.pages.slug,
                    title: schema.pages.title,
                })
                .from(schema.pages)
                .where(inArray(schema.pages.id, ids));
            for (const row of rows) {
                map.set(row.id, { slug: row.slug, title: row.title });
            }
            break;
        }
        case "event": {
            const rows = await db
                .select({
                    id: schema.events.id,
                    slug: schema.events.slug,
                    title: schema.events.title,
                })
                .from(schema.events)
                .where(inArray(schema.events.id, ids));
            for (const row of rows) {
                map.set(row.id, { slug: row.slug, title: row.title });
            }
            break;
        }
        case "team": {
            const rows = await db
                .select({ id: schema.team.id, nume: schema.team.nume })
                .from(schema.team)
                .where(inArray(schema.team.id, ids));
            for (const row of rows) {
                map.set(row.id, { slug: "", title: row.nume });
            }
            break;
        }
        case "person": {
            const rows = await db
                .select({
                    id: schema.people.id,
                    slug: schema.people.slug,
                    nume: schema.people.nume,
                })
                .from(schema.people)
                .where(inArray(schema.people.id, ids));
            for (const row of rows) {
                map.set(row.id, { slug: row.slug, title: row.nume });
            }
            break;
        }
        case "member": {
            const rows = await db
                .select({ id: schema.members.id, nume: schema.members.nume })
                .from(schema.members)
                .where(inArray(schema.members.id, ids));
            for (const row of rows) {
                map.set(row.id, { slug: "", title: row.nume });
            }
            break;
        }
    }
    return map;
}

/** Stored usage for one media item, as the UI expects it. */
export async function getStoredMediaUsage(
    mediaId: number,
): Promise<MediaUsageRef[]> {
    const rows = await db.select().from(schema.mediaUsage).where(
        eq(schema.mediaUsage.mediaId, mediaId),
    );
    if (rows.length === 0) return [];

    const idsByKind = new Map<UsageKind, Set<number>>();
    for (const row of rows) {
        const kind = row.entityType as UsageKind;
        let ids = idsByKind.get(kind);
        if (!ids) {
            ids = new Set();
            idsByKind.set(kind, ids);
        }
        ids.add(row.entityId);
    }

    const meta = new Map<UsageKind, Map<number, EntityMeta>>();
    await Promise.all(
        [...idsByKind.entries()].map(async ([kind, ids]) => {
            meta.set(kind, await entityMeta(kind, [...ids]));
        }),
    );

    const refs = new Map<string, MediaUsageRef>();
    for (const row of rows) {
        const kind = row.entityType as UsageKind;
        const info = meta.get(kind)?.get(row.entityId);
        if (!info) continue;
        const key = `${kind}:${row.entityId}`;
        const label = FIELD_LABELS[row.field as FieldKey] ?? row.field;
        const existing = refs.get(key);
        if (existing) {
            if (!existing.fields.includes(label)) existing.fields.push(label);
            continue;
        }
        refs.set(key, {
            kind,
            id: row.entityId,
            slug: info.slug,
            title: info.title,
            fields: [label],
            href: mediaUsageHref(kind, info.slug),
        });
    }

    return [...refs.values()].sort((a, b) =>
        a.kind === b.kind
            ? a.title.localeCompare(b.title, "ro")
            : a.kind.localeCompare(b.kind)
    );
}

/**
 * Usage rows for a media item, used to block deletions that would break
 * published content. Reads the persisted map maintained on content saves.
 */
export async function findMediaUsage(
    media: { id?: number; atlasId: string | null; url?: string | null },
): Promise<MediaUsageRef[]> {
    let mediaId = media.id;
    if (mediaId == null && media.atlasId) {
        const [row] = await db
            .select({ id: schema.media.id })
            .from(schema.media)
            .where(eq(schema.media.atlasId, media.atlasId));
        mediaId = row?.id;
    }
    if (mediaId == null && media.url) {
        const [row] = await db
            .select({ id: schema.media.id })
            .from(schema.media)
            .where(eq(schema.media.url, media.url));
        mediaId = row?.id;
    }
    if (mediaId == null) return [];
    return getStoredMediaUsage(mediaId);
}
