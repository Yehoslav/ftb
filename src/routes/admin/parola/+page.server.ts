import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { changePassword, requireUser } from "$lib/server/auth";
import { validatePassword } from "$lib/server/users";

export const load: PageServerLoad = async ({ cookies }) => {
    await requireUser(cookies);
    return {};
};

export const actions: Actions = {
    default: async ({ request, cookies }) => {
        await requireUser(cookies);

        const form = await request.formData();
        const current = String(form.get("current") ?? "");
        const next = String(form.get("next") ?? "");
        const confirm = String(form.get("confirm") ?? "");

        if (!current) {
            return fail(400, { message: "Introdu parola actuală." });
        }

        const passwordError = validatePassword(next);
        if (passwordError) return fail(400, { message: passwordError });

        if (next !== confirm) {
            return fail(400, { message: "Parolele nu coincid." });
        }
        if (next === current) {
            return fail(400, {
                message: "Alege o parolă diferită de cea actuală.",
            });
        }

        const result = await changePassword(cookies, { current, next });
        if (!result.ok) {
            return fail(400, { message: "Parola actuală este incorectă." });
        }

        return {
            success:
                "Parola a fost schimbată. Celelalte sesiuni au fost deconectate.",
        };
    },
};
