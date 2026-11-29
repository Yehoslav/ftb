import { redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { logout } from "$lib/server/auth";

export const load: PageServerLoad = async () => {
    redirect(303, "/admin");
};

export const actions: Actions = {
    default: async ({ cookies }) => {
        logout(cookies);
        redirect(303, "/admin/login");
    },
};
