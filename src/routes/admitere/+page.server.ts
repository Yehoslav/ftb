import type { PageServerLoad } from "./$types";
import {
    getCurrentEdition,
    getPublishedHubBySlug,
} from "$lib/server/queries/projects";
import { getPublishedGuides } from "$lib/server/queries/pages";

export const load: PageServerLoad = async () => {
    const hub = await getPublishedHubBySlug("admiteri").catch(() => null);
    const editie = hub
        ? await getCurrentEdition(hub.slug).catch(() => null)
        : null;
    const resurse = await getPublishedGuides()
        .then((g) => g.filter((x) => x.categorie === "admitere"))
        .catch(() => []);

    return {
        hub,
        editie,
        resurse,
        seo: {
            title: "Admitere în România",
            description:
                "Ghid pas-cu-pas pentru elevii și studenții din Republica Moldova care vor să-și continue studiile în România: înscriere, viză, acte de ședere.",
        },
    };
};
