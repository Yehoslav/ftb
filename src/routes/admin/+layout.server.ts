import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";
import { hasLoginCapableAdmin, resolveSession } from "$lib/server/auth";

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

    return { user };
};
