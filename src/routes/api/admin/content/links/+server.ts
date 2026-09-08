import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { eq } from "drizzle-orm";
import { requireUser } from "$lib/server/auth";
import { db, schema } from "$lib/server/db";
import {
    isLinkableContentType,
    linkContent,
    unlinkContent,
    getContentSlugsForProject,
    getProjectSlugsForContent,
    setLinksForContent,
} from "$lib/server/queries/links";

async function contentExists(
    contentType: "post" | "page" | "event",
    slug: string,
): Promise<boolean> {
    if (contentType === "post") {
        const [row] = await db.select({ id: schema.posts.id }).from(schema.posts)
            .where(eq(schema.posts.slug, slug));
        return !!row;
    }
    if (contentType === "page") {
        const [row] = await db.select({ id: schema.pages.id }).from(schema.pages)
            .where(eq(schema.pages.slug, slug));
        return !!row;
    }
    const [row] = await db.select({ id: schema.events.id }).from(schema.events)
        .where(eq(schema.events.slug, slug));
    return !!row;
}

async function projectExists(slug: string): Promise<boolean> {
    const [row] = await db.select({ id: schema.projects.id }).from(
        schema.projects,
    ).where(eq(schema.projects.slug, slug));
    return !!row;
}

interface LinkBody {
    contentType?: unknown;
    contentSlug?: unknown;
    projectSlug?: unknown;
    projectSlugs?: unknown;
}

function parseType(value: unknown): "post" | "page" | "event" {
    if (typeof value !== "string" || !isLinkableContentType(value)) {
        error(400, "Tip de conținut invalid");
    }
    return value;
}

function parseSlug(value: unknown, name: string): string {
    if (typeof value !== "string" || value.length === 0 || value.length > 200) {
        error(400, `Slug invalid: ${name}`);
    }
    return value;
}

export const GET: RequestHandler = async ({ cookies, url }) => {
    await requireUser(cookies);

    const content = url.searchParams.get("content");
    const project = url.searchParams.get("project");

    if (content) {
        const contentType = parseType(content);
        const contentSlug = parseSlug(url.searchParams.get("slug"), "slug");
        const projectSlugs = await getProjectSlugsForContent(
            contentType,
            contentSlug,
        );
        return json({ projectSlugs });
    }

    if (project) {
        const projectSlug = parseSlug(project, "project");
        const type = parseType(url.searchParams.get("type") ?? "");
        const contentSlugs = await getContentSlugsForProject(
            projectSlug,
            type,
        );
        return json({ contentSlugs });
    }

    error(400, "Specifică ?content=<tip>&slug=… sau ?project=<slug>&type=<tip>");
};

export const POST: RequestHandler = async ({ cookies, request }) => {
    await requireUser(cookies);

    let body: LinkBody;
    try {
        body = (await request.json()) as LinkBody;
    } catch {
        error(400, "Corp JSON invalid");
    }

    const contentType = parseType(body.contentType);
    const contentSlug = parseSlug(body.contentSlug, "contentSlug");
    const projectSlug = parseSlug(body.projectSlug, "projectSlug");

    if (!(await contentExists(contentType, contentSlug))) {
        error(404, "Conținutul nu există");
    }
    if (!(await projectExists(projectSlug))) {
        error(404, "Proiectul nu există");
    }

    await linkContent(contentType, contentSlug, projectSlug);
    return json({ ok: true });
};

export const PUT: RequestHandler = async ({ cookies, request }) => {
    await requireUser(cookies);

    let body: LinkBody;
    try {
        body = (await request.json()) as LinkBody;
    } catch {
        error(400, "Corp JSON invalid");
    }

    const contentType = parseType(body.contentType);
    const contentSlug = parseSlug(body.contentSlug, "contentSlug");
    if (!Array.isArray(body.projectSlugs)) {
        error(400, "projectSlugs trebuie să fie un array");
    }
    const projectSlugs = body.projectSlugs.map((s) => parseSlug(s, "projectSlug"));

    if (!(await contentExists(contentType, contentSlug))) {
        error(404, "Conținutul nu există");
    }
    for (const slug of projectSlugs) {
        if (!(await projectExists(slug))) {
            error(404, `Proiectul nu există: ${slug}`);
        }
    }

    await setLinksForContent(contentType, contentSlug, projectSlugs);
    return json({ ok: true });
};

export const DELETE: RequestHandler = async ({ cookies, request }) => {
    await requireUser(cookies);

    let body: LinkBody;
    try {
        body = (await request.json()) as LinkBody;
    } catch {
        error(400, "Corp JSON invalid");
    }

    const contentType = parseType(body.contentType);
    const contentSlug = parseSlug(body.contentSlug, "contentSlug");
    const projectSlug = parseSlug(body.projectSlug, "projectSlug");

    await unlinkContent(contentType, contentSlug, projectSlug);
    return json({ ok: true });
};