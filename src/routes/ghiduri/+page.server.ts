import type { PageServerLoad } from "./$types";
import { getGuideGroups } from "$lib/server/queries/pages";

export const load: PageServerLoad = async () => {
    const groups = await getGuideGroups();
    return {
        groups,
        seo: {
            title: "Ghiduri și Resurse",
            description:
                "Ghiduri practice, resurse pentru studenți și materiale utile pentru tinerii basarabeni din România.",
        },
    };
};
