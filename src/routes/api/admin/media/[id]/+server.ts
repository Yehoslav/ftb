import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { deleteMedia } from "$lib/server/media";

export const DELETE: RequestHandler = async ({ cookies, params }) => {
    await requireUser(cookies);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) error(400, "ID invalid");

    const result = await deleteMedia(id);
    if (!result.ok) {
        error(result.status, result.message ?? "Ștergerea a eșuat");
    }
    return json({ ok: true });
};
