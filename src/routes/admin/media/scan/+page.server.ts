import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { requireUser } from "$lib/server/auth";
import { getAtlasStates, getTrashRetentionDays } from "$lib/server/media";
import { rebuildMediaUsage } from "$lib/server/mediaUsageSync";
import { scanMediaUsage } from "$lib/server/mediaUsage";

export const load: PageServerLoad = async ({ cookies }) => {
    await requireUser(cookies);

    const [scan, trashRetentionDays] = await Promise.all([
        scanMediaUsage(),
        getTrashRetentionDays(),
    ]);

    const atlasIds = scan.items
        .map((item) => item.atlasId)
        .filter((id): id is string => id != null);
    const states = await getAtlasStates(atlasIds);

    return {
        ...scan,
        items: scan.items.map((item) => {
            const atlas = item.atlasId ? states.get(item.atlasId) : undefined;
            return {
                ...item,
                state: atlas?.state ?? null,
                pinned: atlas?.pinned ?? false,
            };
        }),
        trashRetentionDays,
    };
};

export const actions: Actions = {
    resync: async ({ cookies }) => {
        await requireUser(cookies);
        try {
            const result = await rebuildMediaUsage();
            return {
                success:
                    `Sincronizat: ${result.references} referințe din ${result.entities} elemente de conținut.`,
            };
        } catch (err) {
            console.error("media usage rebuild failed:", err);
            return fail(500, {
                message: err instanceof Error
                    ? err.message
                    : "Sincronizarea a eșuat.",
            });
        }
    },
};
