import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";
import {
    getUserAvatar,
    hasLoginCapableAdmin,
    resolveSession,
} from "$lib/server/auth";

export const load: LayoutServerLoad = async ({ cookies, url }) => {
    // Until an admin who can log in exists, the only useful destination is the
    // bootstrap page.
    if (!(await hasLoginCapableAdmin())) {
        redirect(303, "/setup");
    }

    const user = await resolveSession(cookies);

    if (!user && url.pathname !== "/admin/login") {
        redirect(303, "/admin/login");
    }
    if (user && url.pathname === "/admin/login") {
        redirect(303, "/admin");
    }

    const avatarUrl = user ? await getUserAvatar(user.userId) : null;
    return { user, avatarUrl };
};
