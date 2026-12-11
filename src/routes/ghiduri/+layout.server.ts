import type { LayoutServerLoad } from "./$types";
import { getGuideGroups } from "$lib/server/queries/pages";

export const load: LayoutServerLoad = async () => {
    return {
        groups: await getGuideGroups(),
    };
};
