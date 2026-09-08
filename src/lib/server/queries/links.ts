import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { projectLinks } from "../schema";

export type LinkableContentType = "post" | "page" | "event";

export function isLinkableContentType(value: string): value is LinkableContentType {
    return value === "post" || value === "page" || value === "event";
}

export async function getProjectSlugsForContent(
    contentType: LinkableContentType,
    contentSlug: string,
): Promise<string[]> {
    const rows = await db
        .select({ projectSlug: projectLinks.projectSlug })
        .from(projectLinks)
        .where(
            and(
                eq(projectLinks.contentType, contentType),
                eq(projectLinks.contentSlug, contentSlug),
            ),
        );
    return rows.map((r) => r.projectSlug);
}

export async function getContentSlugsForProject(
    projectSlug: string,
    contentType: LinkableContentType,
): Promise<string[]> {
    const rows = await db
        .select({ contentSlug: projectLinks.contentSlug })
        .from(projectLinks)
        .where(
            and(
                eq(projectLinks.projectSlug, projectSlug),
                eq(projectLinks.contentType, contentType),
            ),
        );
    return rows.map((r) => r.contentSlug);
}

export async function getContentSlugsForFamily(
    familySlugs: string[],
    contentType: LinkableContentType,
): Promise<string[]> {
    if (familySlugs.length === 0) return [];
    const rows = await db
        .select({ contentSlug: projectLinks.contentSlug })
        .from(projectLinks)
        .where(
            and(
                inArray(projectLinks.projectSlug, familySlugs),
                eq(projectLinks.contentType, contentType),
            ),
        );
    return [...new Set(rows.map((r) => r.contentSlug))];
}

export async function linkContent(
    contentType: LinkableContentType,
    contentSlug: string,
    projectSlug: string,
): Promise<void> {
    await db
        .insert(projectLinks)
        .values({ contentType, contentSlug, projectSlug })
        .onConflictDoNothing();
}

export async function unlinkContent(
    contentType: LinkableContentType,
    contentSlug: string,
    projectSlug: string,
): Promise<void> {
    await db
        .delete(projectLinks)
        .where(
            and(
                eq(projectLinks.contentType, contentType),
                eq(projectLinks.contentSlug, contentSlug),
                eq(projectLinks.projectSlug, projectSlug),
            ),
        );
}

export async function setLinksForContent(
    contentType: LinkableContentType,
    contentSlug: string,
    projectSlugs: string[],
): Promise<void> {
    const curente = new Set(
        await getProjectSlugsForContent(contentType, contentSlug),
    );
    const dorite = new Set(projectSlugs);
    for (const slug of curente) {
        if (!dorite.has(slug)) await unlinkContent(contentType, contentSlug, slug);
    }
    for (const slug of dorite) {
        if (!curente.has(slug)) await linkContent(contentType, contentSlug, slug);
    }
}

export async function deleteLinksForContent(
    contentType: LinkableContentType,
    contentSlug: string,
): Promise<void> {
    await db
        .delete(projectLinks)
        .where(
            and(
                eq(projectLinks.contentType, contentType),
                eq(projectLinks.contentSlug, contentSlug),
            ),
        );
}

export async function deleteLinksForProject(projectSlug: string): Promise<void> {
    await db
        .delete(projectLinks)
        .where(eq(projectLinks.projectSlug, projectSlug));
}

export async function renameContentSlugLinks(
    contentType: LinkableContentType,
    oldSlug: string,
    newSlug: string,
): Promise<void> {
    await db
        .update(projectLinks)
        .set({ contentSlug: newSlug, updatedAt: new Date() })
        .where(
            and(
                eq(projectLinks.contentType, contentType),
                eq(projectLinks.contentSlug, oldSlug),
            ),
        );
}

export async function renameProjectSlugLinks(
    oldSlug: string,
    newSlug: string,
): Promise<void> {
    await db
        .update(projectLinks)
        .set({ projectSlug: newSlug, updatedAt: new Date() })
        .where(eq(projectLinks.projectSlug, oldSlug));
}