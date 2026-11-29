import { env } from "$env/dynamic/public";
import type { Handle } from "@sveltejs/kit";

export const handle: Handle = async ({ event, resolve }) => {
    const response = await resolve(event);
    if (["1", "true", "TRUE"].includes(env.PUBLIC_DEMO ?? "")) {
        response.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return response;
};
