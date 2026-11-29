import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { requireAdmin } from "$lib/server/auth";
import {
    createUser,
    deleteUser,
    listUsers,
    resetUserPassword,
    updateUser,
} from "$lib/server/users";

export const load: PageServerLoad = async ({ cookies }) => {
    await requireAdmin(cookies);
    return { users: await listUsers() };
};

function idOf(form: FormData): number | null {
    const id = Number(form.get("id"));
    return Number.isInteger(id) && id > 0 ? id : null;
}

function roleOf(form: FormData): "admin" | "editor" {
    return form.get("role") === "admin" ? "admin" : "editor";
}

export const actions: Actions = {
    create: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const result = await createUser({
            username: String(form.get("username") ?? ""),
            displayName: String(form.get("displayName") ?? ""),
            email: String(form.get("email") ?? ""),
            role: roleOf(form),
            password: String(form.get("password") ?? ""),
        });
        if (!result.ok) return fail(400, { message: result.error });
        return { success: "Utilizatorul a fost creat." };
    },

    update: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const id = idOf(form);
        if (!id) return fail(400, { message: "Utilizator invalid." });

        const result = await updateUser({
            id,
            displayName: String(form.get("displayName") ?? ""),
            email: String(form.get("email") ?? ""),
            role: roleOf(form),
        });
        if (!result.ok) return fail(400, { message: result.error });
        return { success: "Modificările au fost salvate." };
    },

    reset: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const id = idOf(form);
        if (!id) return fail(400, { message: "Utilizator invalid." });

        const result = await resetUserPassword(
            id,
            String(form.get("password") ?? ""),
        );
        if (!result.ok) return fail(400, { message: result.error });
        return {
            success:
                "Parola a fost resetată. Sesiunile vechi au fost deconectate.",
        };
    },

    delete: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const id = idOf(form);
        if (!id) return fail(400, { message: "Utilizator invalid." });

        const result = await deleteUser(id);
        if (!result.ok) return fail(400, { message: result.error });
        return { success: "Utilizatorul a fost șters." };
    },
};
