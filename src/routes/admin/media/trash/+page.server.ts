import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { requireUser } from "$lib/server/auth";
import {
    listTrashMedia,
    removeMediaRegistryRow,
    restoreAtlasAsset,
    setAtlasAssetPinned,
} from "$lib/server/media";
import type { AssetKind } from "@atlas-media/client";

const ATLAS_ID = /^[a-z0-9]{12,24}$/i;

function readTarget(form: FormData):
    | { ok: true; atlasId: string; kind: AssetKind }
    | { ok: false } {
    const atlasId = String(form.get("atlasId") ?? "");
    const kind = String(form.get("kind") ?? "");
    if (!ATLAS_ID.test(atlasId)) return { ok: false };
    if (kind !== "image" && kind !== "document") return { ok: false };
    return { ok: true, atlasId, kind };
}

export const load: PageServerLoad = async ({ cookies }) => {
    await requireUser(cookies);
    try {
        return await listTrashMedia();
    } catch (err) {
        console.error("Atlas trash listing failed:", err);
        return {
            items: [],
            retentionDays: null,
            error: err instanceof Error
                ? err.message
                : "Coșul Atlas nu a putut fi citit.",
        };
    }
};

export const actions: Actions = {
    restore: async ({ request, cookies }) => {
        await requireUser(cookies);
        const target = readTarget(await request.formData());
        if (!target.ok) {
            return fail(400, { message: "Asset invalid." });
        }
        try {
            const result = await restoreAtlasAsset(
                target.atlasId,
                target.kind,
            );
            if (!result.ok) {
                return fail(result.status, {
                    message: result.message ?? "Restaurarea a eșuat.",
                });
            }
            return { success: "Fișierul a fost restaurat din coș." };
        } catch (err) {
            return fail(500, {
                message: err instanceof Error
                    ? err.message
                    : "Restaurarea a eșuat.",
            });
        }
    },

    pin: async ({ request, cookies }) => {
        await requireUser(cookies);
        const form = await request.formData();
        const target = readTarget(form);
        if (!target.ok) {
            return fail(400, { message: "Asset invalid." });
        }
        const pinned = String(form.get("pinned") ?? "") === "true";
        try {
            const result = await setAtlasAssetPinned(
                target.atlasId,
                target.kind,
                pinned,
            );
            if (!result.ok) {
                return fail(result.status, {
                    message: result.message ?? "Operațiunea a eșuat.",
                });
            }
            return {
                success: pinned
                    ? "Fișierul este fixat: nu va fi eliminat definitiv."
                    : "Fixarea a fost anulată.",
            };
        } catch (err) {
            return fail(500, {
                message: err instanceof Error
                    ? err.message
                    : "Operațiunea a eșuat.",
            });
        }
    },

    forget: async ({ request, cookies }) => {
        await requireUser(cookies);
        const form = await request.formData();
        const mediaId = Number(String(form.get("mediaId") ?? ""));
        if (!Number.isInteger(mediaId) || mediaId <= 0) {
            return fail(400, { message: "Fișier invalid." });
        }
        try {
            const result = await removeMediaRegistryRow(mediaId);
            if (!result.ok) {
                return fail(result.status, {
                    message: result.message ??
                        "Eliminarea rândului a eșuat.",
                });
            }
            return { success: "Rândul a fost eliminat din registrul media." };
        } catch (err) {
            return fail(500, {
                message: err instanceof Error
                    ? err.message
                    : "Eliminarea rândului a eșuat.",
            });
        }
    },
};
