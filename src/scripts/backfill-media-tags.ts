/**
 * Backfill system tags for existing media from their current usage.
 *
 * Usage:
 *   deno task media:backfill-tags             # apply
 *   deno task media:backfill-tags --dry-run   # preview only
 *   deno task media:backfill-tags --reset     # replace system tags first
 *
 * User tags are never touched. Assets with no references get `biblioteca`.
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../lib/server/db.ts";
import {
    collectEntityReferences,
    type FieldKey,
    type UsageKind,
} from "../lib/server/mediaUsage.ts";
import { addSystemTag, getMediaTags } from "../lib/server/mediaTags.ts";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const reset = args.includes("--reset");

/**
 * Which system tag a field implies. An asset used in several places receives
 * every matching system tag.
 */
const TAGS_BY_FIELD: Record<
    UsageKind,
    Partial<Record<FieldKey, readonly string[]>>
> = {
    post: {
        content: ["articol"],
        excerpt: ["articol"],
        featuredImageUrl: ["coperta"],
        featuredImageSrcset: ["coperta"],
    },
    page: {
        content: ["ghid"],
        description: ["ghid"],
        image: ["coperta"],
    },
    event: {
        content: ["eveniment"],
        description: ["eveniment"],
        image: ["coperta"],
        gallery: ["galerie"],
    },
    team: {
        foto: ["profil"],
        descriere: ["profil"],
    },
    person: {
        foto: ["profil"],
        descriere: ["profil"],
    },
    member: {
        logo: ["logo"],
    },
};

const [posts, pages, events, team, people, members, mediaRows] = await Promise
    .all([
        db.select().from(schema.posts),
        db.select().from(schema.pages),
        db.select().from(schema.events),
        db.select().from(schema.team),
        db.select().from(schema.people),
        db.select().from(schema.members),
        db.select().from(schema.media),
    ]);

const tagsByAtlasId = new Map<string, Set<string>>();
const mention = (atlasId: string, tags: readonly string[]) => {
    let set = tagsByAtlasId.get(atlasId);
    if (!set) {
        set = new Set();
        tagsByAtlasId.set(atlasId, set);
    }
    for (const tag of tags) set.add(tag);
};

const scanEntity = (kind: UsageKind, row: Record<string, unknown>) => {
    for (const reference of collectEntityReferences(kind, row)) {
        const tags = TAGS_BY_FIELD[kind][reference.field] ?? [];
        if (tags.length > 0) mention(reference.atlasId, tags);
    }
};

for (const row of posts) scanEntity("post", row);
for (const row of pages) scanEntity("page", row);
for (const row of events) scanEntity("event", row);
for (const row of team) scanEntity("team", row);
for (const row of people) scanEntity("person", row);
for (const row of members) scanEntity("member", row);

if (reset && !dryRun) {
    await db.delete(schema.mediaTags).where(
        eq(schema.mediaTags.kind, "system"),
    );
}

const distribution = new Map<string, number>();
let changedAssets = 0;
let addedTags = 0;
let withoutAtlas = 0;

for (const media of mediaRows) {
    const inferred = media.atlasId
        ? [...(tagsByAtlasId.get(media.atlasId) ?? [])]
        : [];
    if (!media.atlasId) withoutAtlas += 1;
    if (inferred.length === 0) inferred.push("biblioteca");

    const existing = reset && !dryRun
        ? { system: [] as string[], user: [] as string[] }
        : await getMediaTags(media.id);
    const missing = inferred.filter((tag) => !existing.system.includes(tag));
    if (missing.length === 0) continue;

    changedAssets += 1;
    addedTags += missing.length;
    for (const tag of missing) {
        distribution.set(tag, (distribution.get(tag) ?? 0) + 1);
        if (!dryRun) await addSystemTag(media.id, tag);
    }
}

const summary = [...distribution.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => `${tag}: ${count}`)
    .join(", ");

console.log(
    `${
        dryRun
            ? "[dry-run] "
            : ""
    }${changedAssets} fișiere actualizate, ${addedTags} etichete adăugate.`,
);
if (summary) console.log(`Distribuție: ${summary}.`);
if (withoutAtlas > 0) {
    console.log(
        `${withoutAtlas} fișiere fără Atlas ID au primit „biblioteca” (nu pot fi potrivite după asset).`,
    );
}
