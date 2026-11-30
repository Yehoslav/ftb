import type { PageServerLoad } from "./$types";
import { getEchipa, getInfo, getMembri } from "$lib/server/googleSheets";
import { getRecentPosts } from "$lib/server/queries/posts";
import { getPublishedEvents } from "$lib/server/queries/events";
import { esteTrecut, sorteazaEvenimente } from "$lib/data/evenimente";

export const load: PageServerLoad = async () => {
    const info = await getInfo().catch(() => null);
    const membri = await getMembri();
    const echipa = await getEchipa();

    const orase = [...new Set(membri.map((m) => m.oras))];

    const [posts, evenimente] = await Promise.all([
        getRecentPosts(3).catch(() => []),
        getPublishedEvents().catch(() => []),
    ]);

    const upcomingEvents = sorteazaEvenimente(
        evenimente.filter((event) => !esteTrecut(event)),
    ).slice(0, 4);

    return {
        info,
        posts,
        membri,
        echipa,
        upcomingEvents,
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
