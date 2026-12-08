import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import {
    getPostBySlug,
    getRecentPosts,
    toPostView,
} from "$lib/server/queries/posts";
import { getAuthorForPost } from "$lib/server/queries/people";
import { getPublishedEvents } from "$lib/server/queries/events";
import { readPreview } from "$lib/server/preview";
import { contentToRenderHtml } from "$lib/editorjsConvert";
import { getAtlasImageDimensionsByIds } from "$lib/server/mediaDimensions";
import { extractAtlasIds } from "$lib/server/mediaMatch";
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
        tags: Array.isArray(stashed.tags)
            ? stashed.tags.filter((tag): tag is string =>
                typeof tag === "string"
            )
            : [],
        authorId: null,
        authorPersonId: null,
        date,
        createdAt: date,
        updatedAt: date,
    };
}

export const load: PageServerLoad = async ({ params, url, parent }) => {
    // Session (resolved in the root layout; used for previews and the
    // floating admin menu).
    const { user } = await parent();

    // Preview mode: ?preview=<token> + valid admin session → render the
    // stashed (unsaved) form content. Anything else falls back to the DB row.
    const previewToken = url.searchParams.get("preview");
    let previewPost = null;
    if (previewToken) {
        const stashed = user ? readPreview(previewToken) : null;
        if (stashed) previewPost = toPostView(previewRow(stashed));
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
    const imageDimensions = await getAtlasImageDimensionsByIds(
        extractAtlasIds(post.content),
    );
    post.content = contentToRenderHtml(post.content, imageDimensions);

    const description = post.excerpt
        ? post.excerpt.replace(/<[^>]+>/g, "").slice(0, 160)
        : undefined;

    const azi = new Date();
    const evenimenteVitoare = sorteazaEvenimente(
        toateEvenimentele.filter((e) => !esteTrecut(e, azi)),
    ).slice(0, 3);

    const related = latest.filter((p) => p.slug !== post.slug).slice(0, 2);

    const author = post.dbId ? await getAuthorForPost(post.dbId) : null;

    // Editor entry point for the floating admin menu. On previews the
    // originating post id travels in the ?from= param.
    let editUrl: string | null = null;
    if (user) {
        if (previewPost) {
            const from = Number(url.searchParams.get("from"));
            if (Number.isInteger(from) && from > 0) {
                editUrl = `/admin/postari/${from}`;
            }
        } else if (post.dbId) {
            editUrl = `/admin/postari/${post.dbId}`;
        }
    }

    return {
        post,
        featuredPost,
        evenimente: evenimenteVitoare,
        related,
        author,
        isPreview: previewPost !== null,
        editUrl,
        seo: {
            title: post.title,
            description,
            image: post.featuredImage?.node?.sourceUrl,
        },
    };
};
