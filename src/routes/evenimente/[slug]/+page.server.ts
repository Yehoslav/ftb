import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { getEventBySlug, getPublishedEvents } from "$lib/server/queries/events";
import { esteTrecut, sorteazaEvenimente } from "$lib/data/evenimente";

export const load: PageServerLoad = async ({ params }) => {
    const { slug } = params;

    const [ev, all] = await Promise.all([
        getEventBySlug(slug).catch(() => null),
        getPublishedEvents().catch(() => []),
    ]);
    if (!ev) error(404, "Evenimentul nu a fost găsit");

    const otherEvents = sorteazaEvenimente(
        all.filter((event) => event.slug !== slug && !esteTrecut(event)),
    ).slice(0, 4);

    return {
        event: ev,
        otherEvents,
        seo: { title: ev.title, description: ev.description },
    };
};
