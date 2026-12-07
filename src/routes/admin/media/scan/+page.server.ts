import type { PageServerLoad } from "./$types";
import { requireUser } from "$lib/server/auth";
import { getAtlasStates, getTrashRetentionDays } from "$lib/server/media";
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
