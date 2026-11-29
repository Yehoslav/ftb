import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { type Page, pages } from "../schema";
import { resurseCategorii } from "$lib/data/resurse";
import { getContentSlugsForFamily } from "./links";
import { getPublishedProjectFamilySlugs } from "./projects";
import type { PageView } from "$lib/types/content";

export function toPageView(row: Page): PageView {
    return {
        title: row.title,
        slug: row.slug,
        uri: `/${row.slug}/`,
        content: row.content,
        date: (row.date ?? row.createdAt).toISOString(),
        modified: (row.modified ?? row.updatedAt).toISOString(),
        featuredImage: row.image ? { node: { sourceUrl: row.image } } : null,
    };
}

export async function getPageBySlug(slug: string): Promise<PageView | null> {
    const [row] = await db
        .select()
        .from(pages)
        .where(and(eq(pages.status, "published"), eq(pages.slug, slug)));
    return row ? toPageView(row) : null;
}

export interface GuideMeta {
    slug: string;
    title: string;
    description: string;
    image: string | null;
    categorie: string | null;
    volatility: "timeless" | "volatile" | "critical" | null;
    modified: string;
    menuOrder: number;
}

export interface GuideData extends GuideMeta {
    content: string;
    date: string;
}

function toGuideMeta(row: Page): GuideMeta {
    return {
        slug: row.slug,
        title: row.title,
        description: row.description,
        image: row.image,
        categorie: row.categorie,
        volatility: row.volatility,
        modified: (row.modified ?? row.updatedAt).toISOString(),
        menuOrder: row.menuOrder,
    };
}

export async function getPublishedGuides(): Promise<GuideMeta[]> {
    const rows = await db
        .select()
        .from(pages)
        .where(eq(pages.status, "published"))
        .orderBy(pages.menuOrder);
    return rows.map(toGuideMeta);
}

export async function getGuideBySlug(slug: string): Promise<GuideData | null> {
    const [row] = await db
        .select()
        .from(pages)
        .where(and(eq(pages.status, "published"), eq(pages.slug, slug)));
    if (!row) return null;
    return {
        ...toGuideMeta(row),
        content: row.content,
        date: (row.date ?? row.createdAt).toISOString(),
    };
}

export interface GuideGroup {
    id: string;
    label: string;
    items: GuideMeta[];
}

export async function getGuideGroups(): Promise<GuideGroup[]> {
    const guides = await getPublishedGuides();
    const groups: GuideGroup[] = resurseCategorii
        .map((cat) => ({
            id: cat.id,
            label: cat.label,
            items: guides.filter((g) => g.categorie === cat.id),
        }))
        .filter((g) => g.items.length > 0);
    const cunoscute = new Set(groups.map((g) => g.id));
    const altele = guides.filter((g) => !cunoscute.has(g.categorie ?? ""));
    if (altele.length > 0) {
        groups.push({ id: "altele", label: "Alte resurse", items: altele });
    }
    return groups;
}

export async function getGuidesForProject(
    hubSlug: string,
): Promise<GuideMeta[]> {
    const familySlugs = await getPublishedProjectFamilySlugs(hubSlug);
    const slugs = await getContentSlugsForFamily(familySlugs, "page");
    if (slugs.length === 0) return [];
    const rows = await db
        .select()
        .from(pages)
        .where(and(eq(pages.status, "published"), inArray(pages.slug, slugs)))
        .orderBy(pages.menuOrder);
    return rows.map(toGuideMeta);
}
