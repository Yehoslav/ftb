import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { restoreMedia } from "$lib/server/media";

export const POST: RequestHandler = async ({ cookies, params }) => {
    await requireUser(cookies);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) error(400, "ID invalid");

    const result = await restoreMedia(id);
    if (!result.ok) {
        return json(
            { ok: false, error: result.message ?? "Restaurarea a eșuat" },
            { status: result.status },
        );
    }
    return json({ ok: true });
};
