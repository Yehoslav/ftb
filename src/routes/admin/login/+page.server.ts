import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { hasLoginCapableAdmin, login } from "$lib/server/auth";

export const load: PageServerLoad = async () => {
    if (!(await hasLoginCapableAdmin())) redirect(303, "/setup");
    return {};
};

function clientKey(getClientAddress: () => string): string {
    try {
        return getClientAddress();
    } catch {
        // Behind a proxy without a trusted address header, fall back to a
        // shared bucket instead of failing the login.
        return "unknown";
    }
}

export const actions: Actions = {
    default: async ({ request, cookies, getClientAddress }) => {
        const form = await request.formData();
        const username = String(form.get("username") ?? "").trim();
        const password = String(form.get("password") ?? "");
        const values = { username };

        if (!username || !password) {
            return fail(400, {
                message: "Completează utilizatorul și parola.",
                values,
            });
        }

        const result = await login(cookies, {
            username,
            password,
            clientKey: clientKey(getClientAddress),
        });

        if (!result.ok) {
            if (result.reason === "throttled") {
                return fail(429, {
                    message: `Prea multe încercări. Reîncearcă în ${
                        result.retryAfter ?? 60
                    } secunde.`,
                    values,
                });
            }
            return fail(400, {
                message: "Utilizator sau parolă incorectă.",
                values,
            });
        }

        redirect(303, "/admin");
    },
};
