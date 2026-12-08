import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import {
    deleteMedia,
    getMediaById,
    removeMediaRegistryRow,
} from "$lib/server/media";
import { findMediaUsage } from "$lib/server/mediaUsageSync";

export const DELETE: RequestHandler = async ({ cookies, params, url }) => {
    await requireUser(cookies);

    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) error(400, "ID invalid");

    const force = url.searchParams.get("force") === "true";
    // Registry cleanup is only for rows whose Atlas asset no longer exists;
    // normal deletion moves the asset to Atlas's trash.
    const registryOnly = url.searchParams.get("registry") === "true";

    const item = await getMediaById(id);
    if (!item) error(404, "Fișierul nu există");

    // Report references before deleting: media used in articles/pages/events
    // would silently break those pages if the file were removed.
    if (!force) {
        const usage = await findMediaUsage(item);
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

    const result = registryOnly
        ? await removeMediaRegistryRow(id)
        : await deleteMedia(id);
    if (!result.ok) {
        return json(
            { ok: false, error: result.message ?? "Ștergerea a eșuat" },
            { status: result.status },
        );
    }
    return json({ ok: true });
};
