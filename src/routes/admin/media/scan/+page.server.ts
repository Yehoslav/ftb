import type { PageServerLoad } from "./$types";
import { requireUser } from "$lib/server/auth";
import { scanMediaUsage } from "$lib/server/mediaUsage";

export const load: PageServerLoad = async ({ cookies }) => {
    await requireUser(cookies);
    return await scanMediaUsage();
};
