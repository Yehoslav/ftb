import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { importMediaFromUrl } from "$lib/server/media";
import { z } from "zod";

// One request imports a small batch so a slow image conversion cannot outlive a
// proxy timeout. The driver script repeats until the manifest is exhausted.
const MAX_BATCH = 20;

const importSchema = z.object({
    items: z.array(z.object({
        url: z.url(),
        filename: z.string().min(1).max(255).optional(),
        alt: z.string().max(1000).optional(),
        title: z.string().max(1000).optional(),
        wpId: z.number().int().positive().optional(),
        context: z.string().max(40).optional(),
    })).min(1).max(MAX_BATCH),
});

export const POST: RequestHandler = async ({ request, cookies }) => {
    const user = await requireUser(cookies);

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return json({ error: "Corp JSON invalid" }, { status: 400 });
    }

    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
        return json({
            error: `Listă de import invalidă (maximum ${MAX_BATCH} elemente)`,
        }, { status: 400 });
    }

    const imported: Record<string, unknown>[] = [];
    const reused: Record<string, unknown>[] = [];
    const failed: { sourceUrl: string; error: string }[] = [];

    for (const item of parsed.data.items) {
        try {
            const result = await importMediaFromUrl(
                item.url,
                user.username,
                item,
            );
            const entry = { sourceUrl: item.url, ...result.row };
            (result.reused ? reused : imported).push(entry);
        } catch (err) {
            failed.push({
                sourceUrl: item.url,
                error: err instanceof Error ? err.message : "Eroare la import",
            });
        }
    }

    return json({ imported, reused, failed });
};
