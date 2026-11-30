import {
    and,
    count,
    desc,
    eq,
    gte,
    inArray,
    lt,
    or,
    type SQL,
    sql,
} from "drizzle-orm";
import { db, getClient } from "../db";
import { type Post, posts } from "../schema";
import type { PostView } from "$lib/types/content";
import { postCategories } from "$lib/data/postCategories";

export interface PostFilters {
    category?: string;
    tag?: string;
    period?: string;
    year?: string;
    search?: string;
}

export interface PostFacetOption {
    value: string;
    label: string;
    count: number;
}

export interface PostFilterOptions {
    categories: PostFacetOption[];
    tags: PostFacetOption[];
    periods: PostFacetOption[];
}

const MAX_POST_OFFSET = 100_000;

const SEARCH_FOLDINGS: Array<[string, string]> = [
    ["ă", "a"],
    ["Ă", "a"],
    ["â", "a"],
    ["Â", "a"],
    ["î", "i"],
    ["Î", "i"],
    ["ș", "s"],
    ["Ș", "s"],
    ["ş", "s"],
    ["Ş", "s"],
    ["ț", "t"],
    ["Ț", "t"],
    ["ţ", "t"],
    ["Ţ", "t"],
];

export function toPostView(row: Post): PostView {
    const mediaDetails =
        row.featuredImageWidth != null && row.featuredImageHeight != null
            ? { width: row.featuredImageWidth, height: row.featuredImageHeight }
            : null;
    return {
        title: row.title,
        slug: row.slug,
        excerpt: row.excerpt,
        content: row.content,
        date: row.date.toISOString(),
        category: row.category,
        tags: row.tags,
        dbId: row.id,
        modified: (row.updatedAt ?? row.date).toISOString(),
        featuredImage: row.featuredImageUrl
            ? {
                node: {
                    sourceUrl: row.featuredImageUrl,
                    srcSet: row.featuredImageSrcset,
                    sizes: row.featuredImageSizes,
                    mediaDetails,
                },
            }
            : null,
    };
}

export interface PostsPage {
    nodes: PostView[];
    total: number;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

export function encodeCursor(offset: number): string {
    return btoa(`o:${offset}`);
}

export function decodeCursor(cursor: string | null | undefined): number | null {
    if (!cursor) return null;
    try {
        const decoded = atob(cursor);
        if (!decoded.startsWith("o:")) return null;
        const offset = Number(decoded.slice(2));
        return Number.isSafeInteger(offset) && offset >= 0 &&
                offset <= MAX_POST_OFFSET
            ? offset
            : null;
    } catch {
        return null;
    }
}

function normalizeSearch(value: string): string {
    return value
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLocaleLowerCase("ro");
}

function foldSearchColumn(value: SQL): SQL {
    let folded = sql`lower(${value})`;
    for (const [source, replacement] of SEARCH_FOLDINGS) {
        folded = sql`replace(${folded}, ${source}, ${replacement})`;
    }
    return folded;
}

function wherePublishedPosts(filters: PostFilters): SQL {
    const conditions: SQL[] = [eq(posts.status, "published")];

    if (filters.category) conditions.push(eq(posts.category, filters.category));
    if (filters.tag) {
        conditions.push(sql`EXISTS (
            SELECT 1
            FROM json_each(
                CASE WHEN json_valid(${posts.tags}) THEN ${posts.tags} ELSE '[]' END
            )
            WHERE value = ${filters.tag}
        )`);
    }

    if (filters.period && /^\d{4}-(0[1-9]|1[0-2])$/.test(filters.period)) {
        const [year, month] = filters.period.split("-").map(Number);
        const start = new Date(Date.UTC(year, month - 1, 1));
        const end = new Date(Date.UTC(year, month, 1));
        conditions.push(gte(posts.date, start), lt(posts.date, end));
    }

    if (filters.year && /^(19|20)\d{2}$/.test(filters.year)) {
        const year = Number(filters.year);
        conditions.push(
            gte(posts.date, new Date(Date.UTC(year, 0, 1))),
            lt(posts.date, new Date(Date.UTC(year + 1, 0, 1))),
        );
    }

    const search = filters.search?.trim().slice(0, 100);
    if (search) {
        const searchTerm = normalizeSearch(search);
        conditions.push(
            or(
                sql`instr(${
                    foldSearchColumn(sql`${posts.title}`)
                }, ${searchTerm}) > 0`,
                sql`instr(${
                    foldSearchColumn(sql`${posts.excerpt}`)
                }, ${searchTerm}) > 0`,
                sql`instr(${
                    foldSearchColumn(sql`${posts.category}`)
                }, ${searchTerm}) > 0`,
                sql`instr(${
                    foldSearchColumn(sql`${posts.tags}`)
                }, ${searchTerm}) > 0`,
            )!,
        );
    }

    return and(...conditions)!;
}

export async function getPublishedPosts(
    limit: number,
    offset = 0,
    filters: PostFilters = {},
): Promise<PostsPage> {
    const where = wherePublishedPosts(filters);
    const [[{ value: total }], rows] = await Promise.all([
        db.select({ value: count() }).from(posts).where(
            where,
        ),
        db
            .select()
            .from(posts)
            .where(where)
            .orderBy(desc(posts.date), desc(posts.id))
            .limit(limit + 1)
            .offset(offset),
    ]);

    const hasNextPage = rows.length > limit;
    const pageRows = rows.slice(0, limit);

    return {
        nodes: pageRows.map(toPostView),
        total,
        pageInfo: {
            hasNextPage,
            endCursor: hasNextPage ? encodeCursor(offset + limit) : null,
        },
    };
}

export async function getPostFilterOptions(): Promise<PostFilterOptions> {
    const [categoryResult, tagResult, periodResult] = await Promise.all([
        getClient().execute({
            sql: `SELECT category AS value, COUNT(*) AS count
                FROM posts
                WHERE status = 'published'
                GROUP BY category`,
            args: [],
        }),
        getClient().execute({
            sql: `SELECT json_each.value AS value, COUNT(DISTINCT posts.id) AS count
                FROM posts,
                    json_each(
                        CASE WHEN json_valid(posts.tags) THEN posts.tags ELSE '[]' END
                    )
                WHERE posts.status = 'published'
                GROUP BY json_each.value`,
            args: [],
        }),
        getClient().execute({
            sql: `SELECT strftime('%Y-%m', datetime(date, 'unixepoch')) AS value,
                        COUNT(*) AS count
                FROM posts
                WHERE status = 'published'
                GROUP BY value
                ORDER BY value DESC`,
            args: [],
        }),
    ]);

    const categoryLabels = new Map(
        postCategories.map((category) => [category.id, category.label]),
    );
    const categoryOrder = new Map(
        postCategories.map((category, index) => [category.id, index]),
    );
    const categories = categoryResult.rows
        .map((row) => {
            const value = String(row.value);
            const label = categoryLabels.get(value) ??
                value
                    .replace(/[-_]+/g, " ")
                    .replace(
                        /\b\p{L}/gu,
                        (letter) => letter.toLocaleUpperCase("ro"),
                    );
            return { value, label, count: Number(row.count) };
        })
        .sort((a, b) => {
            const orderA = categoryOrder.get(a.value) ??
                Number.MAX_SAFE_INTEGER;
            const orderB = categoryOrder.get(b.value) ??
                Number.MAX_SAFE_INTEGER;
            return orderA - orderB || a.label.localeCompare(b.label, "ro");
        });

    const tags = tagResult.rows
        .map((row) => {
            const value = String(row.value);
            const label = value
                .split("-")
                .map((word) =>
                    word.charAt(0).toLocaleUpperCase("ro") + word.slice(1)
                )
                .join(" ");
            return { value, label, count: Number(row.count) };
        })
        .sort((a, b) =>
            b.count - a.count || a.label.localeCompare(b.label, "ro")
        );

    const periods = periodResult.rows
        .filter((row) => typeof row.value === "string")
        .map((row) => {
            const value = String(row.value);
            const date = new Date(`${value}-01T12:00:00.000Z`);
            const label = date.toLocaleString("ro", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
            });
            return {
                value,
                label: label.charAt(0).toLocaleUpperCase("ro") + label.slice(1),
                count: Number(row.count),
            };
        });

    return { categories, tags, periods };
}

export async function getRecentPosts(limit: number): Promise<PostView[]> {
    const rows = await db
        .select()
        .from(posts)
        .where(eq(posts.status, "published"))
        .orderBy(desc(posts.date), desc(posts.id))
        .limit(limit);
    return rows.map(toPostView);
}

export async function getPostBySlug(slug: string): Promise<PostView | null> {
    const [row] = await db
        .select()
        .from(posts)
        .where(and(eq(posts.status, "published"), eq(posts.slug, slug)));
    return row ? toPostView(row) : null;
}

export async function getPostsBySlugs(slugs: string[]): Promise<PostView[]> {
    if (slugs.length === 0) return [];
    const rows = await db
        .select()
        .from(posts)
        .where(and(eq(posts.status, "published"), inArray(posts.slug, slugs)));
    const bySlug = new Map(rows.map((r) => [r.slug, toPostView(r)]));
    return slugs.map((s) => bySlug.get(s)).filter((p): p is PostView =>
        p !== undefined
    );
}

export async function getPublishedPostSlugs(
    limit = 100,
): Promise<Array<{ slug: string; modified: string }>> {
    const rows = await db
        .select({ slug: posts.slug, updatedAt: posts.updatedAt })
        .from(posts)
        .where(eq(posts.status, "published"))
        .orderBy(desc(posts.date), desc(posts.id))
        .limit(limit);
    return rows.map((r) => ({
        slug: r.slug,
        modified: r.updatedAt.toISOString(),
    }));
}
