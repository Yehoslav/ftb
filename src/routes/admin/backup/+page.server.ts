import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { requireAdmin } from "$lib/server/auth";
import {
    createBackupSet,
    deleteBackupSet,
    formatBytes,
    getAtlasReady,
    getBackupRuntimeInfo,
    listBackupSets,
    restoreBackupSet,
} from "$lib/server/backup";

export const load: PageServerLoad = async ({ cookies }) => {
    await requireAdmin(cookies);
    let sets: Awaited<ReturnType<typeof listBackupSets>> = [];
    let backupsError: string | null = null;
    try {
        sets = await listBackupSets();
    } catch (err) {
        backupsError = err instanceof Error
            ? `Directorul de backup nu este disponibil: ${err.message}`
            : "Directorul de backup nu este disponibil.";
    }
    const [atlas, runtime] = await Promise.all([
        getAtlasReady(),
        Promise.resolve(getBackupRuntimeInfo()),
    ]);
    return {
        backupsError,
        sets: sets.map((s) => ({
            name: s.name,
            createdAt: s.createdAt,
            atlasBytes: s.atlasBytes,
            dbBytes: s.dbBytes,
            totalBytes: s.totalBytes,
            totalLabel: formatBytes(s.totalBytes),
            atlasLabel: formatBytes(s.atlasBytes),
            dbLabel: formatBytes(s.dbBytes),
            hasAtlas: Boolean(s.manifest.atlas),
            hasDb: Boolean(s.manifest.database),
            shallow: s.shallow,
            legacy: !s.manifest.app,
            appVersion: s.manifest.app?.version ?? null,
        })),
        atlas,
        runtime,
    };
};

export const actions: Actions = {
    create: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const includeAtlas = form.get("includeAtlas") === "on";
        const includeDb = form.get("includeDb") === "on";
        const shallow = form.get("shallow") === "on";
        try {
            const result = await createBackupSet({
                includeAtlas,
                includeDb,
                shallow,
            });
            return { success: `Backup creat: ${result.name}.` };
        } catch (err) {
            return fail(400, {
                message: err instanceof Error ? err.message : "Backup eșuat.",
            });
        }
    },

    restore: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const name = String(form.get("name") ?? "");
        const restoreAtlas = form.get("restoreAtlas") === "on";
        const restoreDb = form.get("restoreDb") === "on";
        const acknowledgeLegacy = form.get("acknowledgeLegacy") === "on";
        const confirm = String(form.get("confirm") ?? "");
        if (confirm !== name) {
            return fail(400, {
                message: "Confirmarea nu corespunde numelui backup-ului.",
            });
        }
        try {
            const result = await restoreBackupSet(name, {
                restoreAtlas,
                restoreDb,
                acknowledgeLegacy,
            });
            const parts: string[] = [];
            if (result.atlas) {
                parts.push(
                    `Atlas restaurat (${result.atlas.assets ?? "?"} assets, ${
                        result.atlas.renditions ?? "?"
                    } renditions)`,
                );
            }
            if (result.database) {
                parts.push(`DB restaurată (${result.database.target})`);
            }
            const warnings = [
                ...(result.warnings ?? []),
                ...(result.atlas?.warnings ?? []),
            ];
            const warn = warnings.length
                ? ` Atenție: ${warnings.join("; ")}`
                : "";
            return { success: `${parts.join(". ")}.${warn}` };
        } catch (err) {
            return fail(400, {
                message: err instanceof Error
                    ? err.message
                    : "Restaurare eșuată.",
            });
        }
    },

    delete: async ({ request, cookies }) => {
        await requireAdmin(cookies);
        const form = await request.formData();
        const name = String(form.get("name") ?? "");
        try {
            await deleteBackupSet(name);
            return { success: `Backup șters: ${name}.` };
        } catch (err) {
            return fail(400, {
                message: err instanceof Error
                    ? err.message
                    : "Ștergerea a eșuat.",
            });
        }
    },
};
