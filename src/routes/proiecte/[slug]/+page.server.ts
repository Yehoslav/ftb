import type { PageServerLoad } from "./$types";
import { error } from "@sveltejs/kit";
import {
    getCurrentEdition,
    getPublishedEditionsForHub,
    getPublishedHubBySlug,
    getPublishedSubprojects,
} from "$lib/server/queries/projects";
import { getEventsForProject } from "$lib/server/queries/events";
import { getPostsForProject } from "$lib/server/queries/posts";
import { getGuidesForProject } from "$lib/server/queries/pages";
import type { PostView } from "$lib/types/content";

export const load: PageServerLoad = async ({ params }) => {
    const hub = await getPublishedHubBySlug(params.slug);
    if (!hub) error(404, "Proiectul nu a fost găsit");

    const [editii, editieCurenta, evenimente, subproiecte, posturi, ghiduri] =
        await Promise.all([
            getPublishedEditionsForHub(hub.slug),
            getCurrentEdition(hub.slug),
            getEventsForProject(hub.slug),
            getPublishedSubprojects(hub.slug),
            getPostsForProject(hub.slug).catch(() => [] as PostView[]),
            getGuidesForProject(hub.slug).catch(() => []),
        ]);

    const proiectParinte = hub.proiectParinteSlug
        ? await getPublishedHubBySlug(hub.proiectParinteSlug)
        : null;

    return {
        hub,
        editii,
        editieCurenta,
        subproiecte,
        proiectParinte,
        posturi,
        ghiduri,
        evenimente,
        seo: {
            title: hub.titlu,
            description: hub.descriere.slice(0, 160),
            image: hub.imagine,
        },
    };
};
