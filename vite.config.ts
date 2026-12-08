import tailwindcss from "@tailwindcss/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

// Media paths are stored relative to the site origin (`/media/{id}/w720`), so
// the dev and preview servers answer them from Atlas exactly like the deployed
// reverse proxy does.
const atlasUrl = process.env.ATLAS_API_URL ?? "http://127.0.0.1:3001";
const mediaProxy = {
    "/media": {
        target: atlasUrl,
        changeOrigin: false,
    },
};

export default defineConfig({
    plugins: [tailwindcss(), sveltekit()],
    server: {
        allowedHosts: ["renter-engulf-spout.ngrok-free.dev"],
        proxy: mediaProxy,
        watch: {
            ignored: [
                "**/node_modules/**",
                /vite\.config\.ts\.timestamp-.+\.mjs$/,
                /local\.db-.+$/,
                /(^|[\/\\])\../,
            ],
        },
    },
    preview: {
        proxy: mediaProxy,
    },
});
