import type { PageServerLoad } from "./$types";
import { getGuideBySlug, getPublishedGuides, type GuideMeta } from "$lib/server/queries/pages";
import { error } from "@sveltejs/kit";

export const load: PageServerLoad = async ({ params }) => {
    const guide = await getGuideBySlug(params.slug);
    if (!guide) error(404, "Ghidul nu a fost găsit");

    const description = guide.description || (guide.content
        ? guide.content.replace(/<[^>]+>/g, "").slice(0, 160)
        : undefined);

    const all = await getPublishedGuides().catch(() => []);
    const related: GuideMeta[] = guide.categorie
        ? all.filter((g) => g.slug !== guide.slug && g.categorie === guide.categorie).slice(0, 3)
        : [];

    return {
        page: guide,
        related,
        seo: {
            title: guide.title,
            description,
            image: guide.image ?? undefined,
        },
    };
};