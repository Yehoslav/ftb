import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { requireUser } from "$lib/server/auth";
import {
    type AtlasAssetDetails,
    atlasKindFor,
    deleteMedia,
    getAtlasAssetDetails,
    getMediaById,
    getTrashRetentionDays,
    regenerateMediaRenditions,
    removeMediaRegistryRow,
    restoreMedia,
    setMediaPinned,
    updateMediaMetadata,
} from "$lib/server/media";
import {
    getMediaTags,
    listUserTags,
    replaceUserTags,
} from "$lib/server/mediaTags";
import { findMediaUsage } from "$lib/server/mediaUsageSync";

const MAX_ALT_LENGTH = 500;
const MAX_CAPTION_LENGTH = 1000;

function mediaId(params: { id: string }): number {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) error(400, "ID invalid");
    return id;
}

export const load: PageServerLoad = async ({ cookies, params }) => {
    await requireUser(cookies);
    const id = mediaId(params);

    const item = await getMediaById(id);
    if (!item) error(404, "Fișierul nu există");

    const kind = atlasKindFor(item.type);
    const [usages, atlas, trashRetentionDays, tags, userTagSuggestions] =
        await Promise.all([
            findMediaUsage(item),
            item.atlasId
                ? getAtlasAssetDetails(item.atlasId, kind)
                : Promise.resolve<AtlasAssetDetails>({
                    asset: null,
                    originalUrl: null,
                }),
            getTrashRetentionDays(),
            getMediaTags(id),
            listUserTags(),
        ]);

    return {
        item,
        kind,
        usages,
        atlas,
        trashRetentionDays,
        tags,
        userTagSuggestions,
    };
};

export const actions: Actions = {
    save: async ({ request, cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);
        const form = await request.formData();
        const alt = String(form.get("alt") ?? "").trim();
        const caption = String(form.get("caption") ?? "").trim();

        if (alt.length > MAX_ALT_LENGTH) {
            return fail(400, {
                message:
                    `Textul alternativ este prea lung (max. ${MAX_ALT_LENGTH} caractere).`,
            });
        }
        if (caption.length > MAX_CAPTION_LENGTH) {
            return fail(400, {
                message:
                    `Descrierea este prea lungă (max. ${MAX_CAPTION_LENGTH} caractere).`,
            });
        }

        const updated = await updateMediaMetadata(id, { alt, caption });
        if (!updated) {
            return fail(404, { message: "Fișierul nu există." });
        }
        return { success: "Metadatele au fost salvate." };
    },

    pin: async ({ request, cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);
        const form = await request.formData();
        const pinned = String(form.get("pinned") ?? "") === "true";

        const result = await setMediaPinned(id, pinned);
        if (!result.ok) {
            return fail(result.status, {
                message: result.message ?? "Operațiunea a eșuat.",
            });
        }
        return {
            success: pinned
                ? "Fișierul este fixat: nu este eliminat automat din coș."
                : "Fixarea a fost anulată.",
        };
    },

    trash: async ({ request, cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);
        const form = await request.formData();
        const force = form.get("force") === "on";

        const item = await getMediaById(id);
        if (!item) {
            return fail(404, { message: "Fișierul nu există." });
        }

        if (!force) {
            const usages = await findMediaUsage(item);
            if (usages.length > 0) {
                return fail(409, {
                    message: `Fișierul este folosit în ${usages.length} ${
                        usages.length === 1 ? "loc" : "locuri"
                    }. Bifează „Mută în coș oricum” pentru a continua.`,
                });
            }
        }

        const result = await deleteMedia(id);
        if (!result.ok) {
            return fail(result.status, {
                message: result.message ?? "Ștergerea a eșuat.",
            });
        }
        if (!item.atlasId) {
            // Legacy rows are removed from the registry, so this page no
            // longer exists.
            redirect(303, "/admin/media");
        }
        return { success: "Fișierul a fost mutat în coșul Atlas." };
    },

    restore: async ({ cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);

        const result = await restoreMedia(id);
        if (!result.ok) {
            return fail(result.status, {
                message: result.message ?? "Restaurarea a eșuat.",
            });
        }
        return { success: "Fișierul a fost restaurat din coș." };
    },

    forget: async ({ cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);

        const result = await removeMediaRegistryRow(id);
        if (!result.ok) {
            return fail(result.status, {
                message: result.message ?? "Eliminarea rândului a eșuat.",
            });
        }
        redirect(303, "/admin/media");
    },

    renditions: async ({ cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);

        const result = await regenerateMediaRenditions(id);
        if (!result.ok) {
            return fail(result.status, {
                message: result.message ?? "Regenerarea a eșuat.",
            });
        }
        const added = result.added?.length ?? 0;
        return {
            success: added > 0
                ? `Renditions adăugate: ${added} (generația ${result.generation}).`
                : "Nu lipsește nicio rendition configurată.",
        };
    },

    saveTags: async ({ request, cookies, params }) => {
        await requireUser(cookies);
        const id = mediaId(params);
        const form = await request.formData();
        const raw = String(form.get("tags") ?? "");
        const tags = raw.split(",").map((tag) => tag.trim()).filter(Boolean);

        const saved = await replaceUserTags(id, tags);
        return {
            success: saved.length > 0
                ? `Etichete salvate (${saved.length}).`
                : "Etichetele utilizatorului au fost șterse.",
        };
    },
};
