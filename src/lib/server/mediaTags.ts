import { and, asc, count, eq } from "drizzle-orm";
import { db, schema } from "./db";
import { normalizeUserTags, systemTagForContext } from "./mediaTagRules";

export {
    isSystemTag,
    MAX_USER_TAGS,
    normalizeUserTag,
    normalizeUserTags,
    SYSTEM_TAGS,
    type SystemTag,
    systemTagForContext,
} from "./mediaTagRules";

export interface MediaTagSet {
    system: string[];
    user: string[];
}

export interface MediaTagFacet {
    tag: string;
    kind: "system" | "user";
    count: number;
}

export async function getMediaTags(mediaId: number): Promise<MediaTagSet> {
    const rows = await db
        .select({ tag: schema.mediaTags.tag, kind: schema.mediaTags.kind })
        .from(schema.mediaTags)
        .where(eq(schema.mediaTags.mediaId, mediaId))
        .orderBy(asc(schema.mediaTags.tag));

    const result: MediaTagSet = { system: [], user: [] };
    for (const row of rows) {
        if (row.kind === "system") result.system.push(row.tag);
        else result.user.push(row.tag);
    }
    return result;
}

export async function addSystemTag(
    mediaId: number,
    context?: string | null,
): Promise<void> {
    const tag = systemTagForContext(context);
    await db.insert(schema.mediaTags).values({
        mediaId,
        tag,
        kind: "system",
    }).onConflictDoNothing();
}

export async function replaceUserTags(
    mediaId: number,
    rawTags: string[],
): Promise<string[]> {
    const tags = normalizeUserTags(rawTags);
    await db.delete(schema.mediaTags).where(
        and(
            eq(schema.mediaTags.mediaId, mediaId),
            eq(schema.mediaTags.kind, "user"),
        ),
    );
    if (tags.length > 0) {
        await db.insert(schema.mediaTags).values(
            tags.map((tag) => ({ mediaId, tag, kind: "user" as const })),
        ).onConflictDoNothing();
    }
    return tags;
}

/** Distinct user tags, used as suggestions in the tag editor. */
export async function listUserTags(): Promise<string[]> {
    const rows = await db
        .selectDistinct({ tag: schema.mediaTags.tag })
        .from(schema.mediaTags)
        .where(eq(schema.mediaTags.kind, "user"))
        .orderBy(asc(schema.mediaTags.tag));
    return rows.map((row) => row.tag);
}

/** Tag list with counts, for the library filter chips. */
export async function listTagFacets(): Promise<MediaTagFacet[]> {
    const rows = await db
        .select({
            tag: schema.mediaTags.tag,
            kind: schema.mediaTags.kind,
            count: count(),
        })
        .from(schema.mediaTags)
        .groupBy(schema.mediaTags.tag, schema.mediaTags.kind)
        .orderBy(asc(schema.mediaTags.tag));

    return rows.map((row) => ({
        tag: row.tag,
        kind: row.kind === "system" ? "system" : "user",
        count: row.count,
    }));
}
