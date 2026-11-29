import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import {
    createOwner,
    hasLoginCapableAdmin,
    startSession,
} from "$lib/server/auth";
import { validatePassword, validateUsername } from "$lib/server/users";
import { db, schema } from "$lib/server/db";
import { isNull } from "drizzle-orm";

export const load: PageServerLoad = async () => {
    // The bootstrap is only open while nobody can log in as an admin.
    if (await hasLoginCapableAdmin()) {
        error(404, "Instalarea este deja finalizată.");
    }

    // Prefill the username of a WordPress-era account that has no password yet,
    // so the owner claims that row instead of creating a duplicate.
    const candidates = await db
        .select({ username: schema.users.username })
        .from(schema.users)
        .where(isNull(schema.users.passwordHash))
        .limit(2);

    return {
        suggestion: candidates.length === 1 ? candidates[0].username : "",
    };
};

export const actions: Actions = {
    default: async ({ request, cookies }) => {
        if (await hasLoginCapableAdmin()) {
            return fail(409, {
                message: "Instalarea este deja finalizată.",
                values: { username: "", displayName: "", email: "" },
            });
        }

        const form = await request.formData();
        const username = String(form.get("username") ?? "").trim()
            .toLowerCase();
        const displayName = String(form.get("displayName") ?? "").trim();
        const email = String(form.get("email") ?? "").trim();
        const password = String(form.get("password") ?? "");
        const confirm = String(form.get("confirm") ?? "");

        const values = { username, displayName, email };

        const usernameError = validateUsername(username);
        if (usernameError) return fail(400, { message: usernameError, values });

        const passwordError = validatePassword(password);
        if (passwordError) return fail(400, { message: passwordError, values });

        if (password !== confirm) {
            return fail(400, {
                message: "Parolele nu coincid.",
                values,
            });
        }

        const result = await createOwner({
            username,
            displayName,
            email: email || null,
            password,
        });

        if (!result.ok) {
            return fail(409, {
                message: result.reason === "username-taken"
                    ? "Există deja un cont cu acest nume. Alege alt utilizator."
                    : "Instalarea este deja finalizată.",
                values,
            });
        }

        await startSession(cookies, result.user);
        redirect(303, "/admin");
    },
};
