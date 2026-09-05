import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { deleteMedia, getMediaById } from "$lib/server/media";
import { findMediaUsage } from "$lib/server/mediaUsage";

export const DELETE: RequestHandler = async ({ cookies, params, url }) => {
    await requireUser(cookies);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) error(400, "ID invalid");

    const force = url.searchParams.get("force") === "true";

    const item = await getMediaById(id);
    if (!item) error(404, "Fișierul nu există");

    // Report references before deleting: media used in articles/pages/events
    // would silently break those pages if the file were removed.
    if (!force && item.url) {
        const usage = await findMediaUsage(item.url);
        if (usage.length > 0) {
            return json(
                {
                    ok: false,
                    used: true,
                    usage,
                },
                { status: 409 },
            );
        }
    }

    const result = await deleteMedia(id);
    if (!result.ok) {
        return json(
            { ok: false, error: result.message ?? "Ștergerea a eșuat" },
            { status: result.status },
        );
    }
    return json({ ok: true });
};