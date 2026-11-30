import type { PageServerLoad } from "./$types";
import { getPublishedGuides } from "$lib/server/queries/pages";

export const load: PageServerLoad = async () => {
    const resurse = await getPublishedGuides()
        .then((g) => g.filter((x) => x.categorie === "admitere"))
        .catch(() => []);

    return {
        resurse,
        seo: {
            title: "Admitere în România",
            description:
                "Ghid pas-cu-pas pentru elevii și studenții din Republica Moldova care vor să-și continue studiile în România: înscriere, viză, acte de ședere.",
        },
    };
};
