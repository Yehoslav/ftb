import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { isReorderable, reorderContent } from "$lib/server/content";
import { isContentType } from "$lib/server/validation";

export const PUT: RequestHandler = async ({ cookies, params, request }) => {
    await requireUser(cookies);
    if (!isContentType(params.type)) error(404, "Tip de conținut necunoscut");
    if (!isReorderable(params.type)) {
        error(400, "Acest tip de conținut nu suportă reordonare");
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        error(400, "Corp JSON invalid");
    }

    const ids = (body as { ids?: unknown } | null)?.ids;
    if (!Array.isArray(ids) || ids.length === 0) {
        error(400, "Listă de ID-uri lipsă");
    }
    if (!ids.every((id) => Number.isInteger(id) && id > 0)) {
        error(400, "ID-uri invalide");
    }
    if (new Set(ids).size !== ids.length) {
        error(400, "ID-uri duplicate");
    }

    await reorderContent(params.type, ids as number[]);
    return json({ ok: true });
};
