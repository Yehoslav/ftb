import type { PageServerLoad } from "./$types";
import {
    getGuideBySlug,
    getPublishedGuides,
    type GuideMeta,
} from "$lib/server/queries/pages";
import { contentToRenderHtml } from "$lib/editorjsConvert";
import { error } from "@sveltejs/kit";
import { getAtlasImageDimensionsByIds } from "$lib/server/mediaDimensions";
import { extractAtlasIds } from "$lib/server/mediaMatch";

export const load: PageServerLoad = async ({ params }) => {
    const guide = await getGuideBySlug(params.slug);
    if (!guide) error(404, "Ghidul nu a fost găsit");

    // Stored content is a block document; render it once so the prose, the
    // reading time and the table of contents all see HTML.
    const imageDimensions = await getAtlasImageDimensionsByIds(
        extractAtlasIds(guide.content),
    );
    const content = contentToRenderHtml(guide.content, imageDimensions);
    const description = guide.description ||
        (content ? content.replace(/<[^>]+>/g, "").slice(0, 160) : undefined);

    const all = await getPublishedGuides().catch(() => []);
    const related: GuideMeta[] = guide.categorie
        ? all.filter((g) =>
            g.slug !== guide.slug && g.categorie === guide.categorie
        ).slice(0, 3)
        : [];

    return {
        page: { ...guide, content },
        related,
        seo: {
            title: guide.title,
            description,
            image: guide.image ?? undefined,
        },
    };
};
