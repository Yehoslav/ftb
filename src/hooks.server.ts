import { env } from "$env/dynamic/public";
import type { Handle, ServerInit } from "@sveltejs/kit";
import { getClient } from "$lib/server/db";
import { ensureMigrations } from "$lib/server/migrations";

/**
 * Apply pending database migrations before the first request. A deploy that
 * ships code expecting a newer schema therefore either migrates or fails
 * visibly instead of serving 500s.
 */
export const init: ServerInit = async () => {
    await ensureMigrations(getClient());
};

export const handle: Handle = async ({ event, resolve }) => {
    const response = await resolve(event);
    if (["1", "true", "TRUE"].includes(env.PUBLIC_DEMO ?? "")) {
        response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return response;
};
