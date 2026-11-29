import { json } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import { clearSheetsCache } from "$lib/server/googleSheets";

export async function POST({ request }) {
    const token = env.REVALIDATE_TOKEN;
    const auth = request.headers.get("authorization");
    if (!token || auth !== `Bearer ${token}`) {
        return new Response("Unauthorized", { status: 401 });
    }
    clearSheetsCache();
    return json({ ok: true });
}
