import type { PageServerLoad } from "./$types";
import { getMembri } from "$lib/server/googleSheets";
import { getRecentPosts } from "$lib/server/queries/posts";
import { getPublishedEvents } from "$lib/server/queries/events";
import { getGuideBySlug, type GuideMeta } from "$lib/server/queries/pages";
import { esteTrecut, sorteazaEvenimente } from "$lib/data/evenimente";

const SLUGURI_GHIZI = [
    "aplica-pentru-acte-de-sedere-temporara",
    "rute-transport",
    "romanian-courses",
    "viziteaza-romania",
] as const;

export const load: PageServerLoad = async () => {
    const membri = await getMembri();

    const [posts, toateEvenimentele, ghizi] = await Promise.all([
        getRecentPosts(3).catch(() => []),
        getPublishedEvents().catch(() => []),
        Promise.all(SLUGURI_GHIZI.map((slug) => getGuideBySlug(slug))),
    ]);

    const ghiziStudenti: GuideMeta[] = ghizi.filter(
        (g): g is NonNullable<typeof g> => g !== null,
    );

    const azi = new Date();
    const evenimenteVitoare = sorteazaEvenimente(
        toateEvenimentele.filter((e) => !esteTrecut(e, azi)),
    ).slice(0, 3);

    return {
        membri,
        posts,
        evenimenteVitoare,
        ghiziStudenti,
        seo: {
            title: "Student în România",
            description:
                "Te-ai înscris deja? Ghiduri practice, comunități pe orașe și oportunități de implicare pentru studenții basarabeni în România.",
        },
    };
};
