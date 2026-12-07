import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { setMediaPinned } from "$lib/server/media";

export const PUT: RequestHandler = async ({ cookies, params, request }) => {
    await requireUser(cookies);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) error(400, "ID invalid");

    let body: { pinned?: unknown };
    try {
        body = await request.json();
    } catch {
        error(400, "Corp JSON invalid");
    }
    if (typeof body.pinned !== "boolean") {
        error(400, "Câmpul „pinned” trebuie să fie boolean");
    }

    const result = await setMediaPinned(id, body.pinned);
    if (!result.ok) {
        return json(
            { ok: false, error: result.message ?? "Operațiunea a eșuat" },
            { status: result.status },
        );
    }
    return json({ ok: true, pinned: result.pinned });
};
