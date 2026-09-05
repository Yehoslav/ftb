import type { LayoutServerLoad } from "./$types";
import { getSessionUser } from "$lib/server/auth";

export const load: LayoutServerLoad = async ({ cookies }) => {
    const user = await getSessionUser(cookies);
    return {
        user: user
            ? { displayName: user.displayName, role: user.role }
            : null,
    };
};