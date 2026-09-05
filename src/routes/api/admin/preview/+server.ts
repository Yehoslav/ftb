import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import { stashPreview } from "$lib/server/preview";
import { postCreateSchema } from "$lib/server/validation";

export const POST: RequestHandler = async ({ cookies, request }) => {
    await requireUser(cookies);

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return json({ error: "Corp JSON invalid" }, { status: 400 });
    }

    const parsed = postCreateSchema.safeParse(body);
    if (!parsed.success) {
        return json({ error: "Date articol invalide" }, { status: 400 });
    }

    const slug = parsed.data.slug ?? "previzualizare";
    const token = stashPreview(parsed.data);
    return json({ url: `/noutati/${slug}?preview=${token}` });
};
