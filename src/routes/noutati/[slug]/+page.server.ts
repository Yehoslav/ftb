import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import {
    getPostBySlug,
    getRecentPosts,
    toWPPost,
} from "$lib/server/queries/posts";
import { getPublishedEvents } from "$lib/server/queries/events";
import { getSessionUser } from "$lib/server/auth";
import { readPreview } from "$lib/server/preview";
import { contentToRenderHtml } from "$lib/editorjsConvert";
import type { Post } from "$lib/server/schema";
import { esteTrecut, sorteazaEvenimente } from "$lib/data/evenimente";

/** Build a Post row from stashed preview form data (no DB involved). */
function previewRow(stashed: Record<string, unknown>): Post {
    const date = stashed.date instanceof Date ? stashed.date : new Date();
    return {
        id: 0,
        wpId: null,
        slug: typeof stashed.slug === "string" && stashed.slug
            ? stashed.slug
            : "previzualizare",
        title: typeof stashed.title === "string" ? stashed.title : "Fără titlu",
        content: typeof stashed.content === "string" ? stashed.content : "",
        excerpt: typeof stashed.excerpt === "string" ? stashed.excerpt : "",
        featuredImageUrl: typeof stashed.featuredImageUrl === "string"
            ? stashed.featuredImageUrl
            : null,
        featuredImageAlt: typeof stashed.featuredImageAlt === "string"
            ? stashed.featuredImageAlt
            : null,
        featuredImageSrcset: null,
        featuredImageSizes: null,
        featuredImageWidth: null,
        featuredImageHeight: null,
        status: "published",
        category: typeof stashed.category === "string"
            ? stashed.category
            : "actualitati",
        authorId: null,
        date,
        createdAt: date,
        updatedAt: date,
    };
}

export const load: PageServerLoad = async ({ cookies, params, url }) => {
    // Preview mode: ?preview=<token> + valid admin session → render the
    // stashed (unsaved) form content. Anything else falls back to the DB row.
    const previewToken = url.searchParams.get("preview");
    let previewPost = null;
    if (previewToken) {
        const user = await getSessionUser(cookies);
        const stashed = user ? readPreview(previewToken) : null;
        if (stashed) previewPost = toWPPost(previewRow(stashed));
    }

    const [savedPost, featuredPost, latest, toateEvenimentele] = await Promise
        .all([
            previewPost ? Promise.resolve(null) : getPostBySlug(params.slug),
            getPostBySlug(
                "federatia-tinerilor-basarabeni-din-romania-aniverseaza-trei-ani-de",
            ),
            getRecentPosts(4),
            getPublishedEvents(),
        ]);

    const post = previewPost ?? savedPost;
    if (!post) error(404, "Articolul nu a fost găsit");

    // Content may be Editor.js block JSON (saved by the new editor) or
    // legacy HTML — normalize to HTML for rendering.
    post.content = contentToRenderHtml(post.content);

    const description = post.excerpt
        ? post.excerpt.replace(/<[^>]+>/g, "").slice(0, 160)
        : undefined;

    const azi = new Date();
    const evenimenteVitoare = sorteazaEvenimente(
        toateEvenimentele.filter((e) => !esteTrecut(e, azi)),
    ).slice(0, 3);

    const related = latest.filter((p) => p.slug !== post.slug).slice(0, 2);

    return {
        post,
        featuredPost,
        evenimente: evenimenteVitoare,
        related,
        isPreview: previewPost !== null,
        seo: {
            title: post.title,
            description,
            image: post.featuredImage?.node?.sourceUrl,
        },
    };
};
