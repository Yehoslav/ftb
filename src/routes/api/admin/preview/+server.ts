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
    // Optional id of the post being edited — lets the preview page link
    // back to the editor ("continuă editarea").
    const from = (body as { from?: unknown }).from;
    const fromParam =
        typeof from === "number" && Number.isInteger(from) && from > 0
            ? `&from=${from}`
            : "";
    return json({ url: `/noutati/${slug}?preview=${token}${fromParam}` });
};
