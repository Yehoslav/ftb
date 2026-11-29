import type { RequestHandler } from "./$types";
import { getClient } from "$lib/server/db";

export const GET: RequestHandler = async () => {
    try {
        await getClient().execute("SELECT 1");
        return Response.json(
            { ok: true },
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch {
        return Response.json(
            { ok: false },
            {
                status: 503,
                headers: { "Cache-Control": "no-store" },
            },
        );
    }
};
