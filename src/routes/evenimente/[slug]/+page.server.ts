import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { getEventBySlug, getEventsForProject } from "$lib/server/queries/events";
import type { Eveniment } from "$lib/data/evenimente";
import type { ProiectHub } from "$lib/data/proiecte";
import { getProjectSlugsForContent } from "$lib/server/queries/links";
import { getHubForProjectSlug } from "$lib/server/queries/projects";

export const load: PageServerLoad = async ({ params }) => {
    const { slug } = params;

    const ev = await getEventBySlug(slug).catch(() => null);
    if (!ev) error(404, "Evenimentul nu a fost găsit");

    let proiect: ProiectHub | null = null;
    let siblingEvents: Eveniment[] = [];
    try {
        const projectSlugs = await getProjectSlugsForContent("event", slug);
        for (const projectSlug of projectSlugs) {
            proiect = await getHubForProjectSlug(projectSlug);
            if (proiect) break;
        }
        if (proiect) {
            const all = await getEventsForProject(proiect.slug);
            siblingEvents = all
                .filter((e) => e.slug !== slug)
                .sort((a, b) =>
                    new Date(a.date).getTime() - new Date(b.date).getTime()
                );
        }
    } catch {
        // DB indisponibil — pagina evenimentului se randează fără proiect asociat
    }

    return {
        event: ev,
        proiect,
        siblingEvents,
        seo: { title: ev.title, description: ev.description },
    };
};