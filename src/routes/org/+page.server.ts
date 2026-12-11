import type { PageServerLoad } from "./$types";
import { areFunctieIn } from "$lib/data/echipa";
import { getEchipa, getInfo, getMembri } from "$lib/server/googleSheets";

export const load: PageServerLoad = async () => {
    const membri = await getMembri();
    const echipa = await getEchipa();
    const info = await getInfo().catch(() => null);

    const orase = [...new Set(membri.map((m) => m.oras))];
    const birou = echipa.filter((m) => areFunctieIn(m, "birou"));
    const membre = membri.filter((m) =>
        m.categorii.includes("fondator") || m.categorii.includes("activ")
    );

    return {
        membri,
        echipa,
        info,
        stats: {
            membre: membre.length,
            orase: orase.length,
            birou: birou.length,
        },
        seo: {
            title: "Organizație · Structură & Transparență",
            description:
                "Identitatea profesională a Federației Tinerilor Basarabeni: structura organizației, conducerea, parteneriatele și transparența.",
        },
    };
};
