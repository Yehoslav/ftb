/**
 * Pure rules for media tag names and upload contexts.
 *
 * Kept free of database imports so the mapping can be unit-tested.
 */

/** Where an upload comes from. The context maps to one system tag. */
export const SYSTEM_TAGS = [
    "biblioteca",
    "articol",
    "coperta",
    "ghid",
    "eveniment",
    "galerie",
    "profil",
    "logo",
] as const;

export type SystemTag = (typeof SYSTEM_TAGS)[number];

export const MAX_USER_TAGS = 10;
const MAX_TAG_LENGTH = 32;
const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u;

export function isSystemTag(value: string): value is SystemTag {
    return (SYSTEM_TAGS as readonly string[]).includes(value);
}

/** Unknown or missing contexts fall back to the plain library tag. */
export function systemTagForContext(context?: string | null): SystemTag {
    return context && isSystemTag(context) ? context : "biblioteca";
}

/** Normalize one free-form tag; invalid input returns null. */
export function normalizeUserTag(raw: string): string | null {
    const tag = raw.trim().toLocaleLowerCase("ro").replace(/\s+/g, "-");
    if (!tag || tag.length > MAX_TAG_LENGTH) return null;
    if (!TAG_PATTERN.test(tag)) return null;
    if (isSystemTag(tag)) return null;
    return tag;
}

export function normalizeUserTags(raw: string[]): string[] {
    const seen = new Set<string>();
    const tags: string[] = [];
    for (const value of raw) {
        const tag = normalizeUserTag(value);
        if (!tag || seen.has(tag)) continue;
        seen.add(tag);
        tags.push(tag);
        if (tags.length >= MAX_USER_TAGS) break;
    }
    return tags;
}
