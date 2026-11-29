import type { PageServerLoad } from "./$types";
import { getEchipa, getInfo, getMembri } from "$lib/server/googleSheets";
import { getRecentPosts } from "$lib/server/queries/posts";
import {
    getCurrentEdition,
    getPublishedEditions,
    getPublishedHubs,
} from "$lib/server/queries/projects";
import type { ProiectEditie, ProiectHub } from "$lib/data/proiecte";

export const load: PageServerLoad = async () => {
    const info = await getInfo().catch(() => null);
    const membri = await getMembri();
    const echipa = await getEchipa();

    const orase = [...new Set(membri.map((m) => m.oras))];

    const [posts, hubs, editii] = await Promise.all([
        getRecentPosts(3).catch(() => []),
        getPublishedHubs().catch(() => [] as ProiectHub[]),
        getPublishedEditions().catch(() => [] as ProiectEditie[]),
    ]);

    const huburiBySlug = new Map(hubs.map((h) => [h.slug, h]));

    /* Featured project — the flagship, currently AdmiteRO during admission season */
    const featuredHub = huburiBySlug.get("admiteri");
    const featuredEditie = featuredHub
        ? await getCurrentEdition(featuredHub.slug)
        : null;
    const featuredProject = featuredHub && featuredEditie
        ? {
            hub: featuredHub,
            editie: featuredEditie,
            imagine: featuredEditie.imagine || featuredHub.imagine,
        }
        : null;

    /* Momentum — the other projects currently in progress or next up (excluding featured) */
    const otherProjects = editii
        .filter((e) => e.stare === "in-desfasurare" || e.stare === "planificat")
        .sort((a, b) => a.an - b.an)
        .map((editie) => ({
            editie,
            hub: huburiBySlug.get(editie.proiectSlug),
        }))
        .filter((x): x is { editie: ProiectEditie; hub: ProiectHub } =>
            x.hub !== undefined
        )
        .filter((x, i, arr) =>
            arr.findIndex((y) => y.hub.slug === x.hub.slug) === i
        )
        .filter((x) => x.hub.slug !== (featuredProject?.hub.slug ?? "__none__"))
        .slice(0, 3);

    return {
        info,
        posts,
        membri,
        echipa,
        featuredProject,
        otherProjects,
        membreStats: {
            total: membri.length,
            orase: orase.length,
            oraseList: orase.sort(),
        },
        seo: {
            title: "Acasă",
            description:
                "Federația Tinerilor Basarabeni — reunește asociațiile de studenți și tineri basarabeni din România.",
        },
    };
};
