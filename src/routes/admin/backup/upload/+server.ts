import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireAdmin } from "$lib/server/auth";
import { receiveBackupArchive } from "$lib/server/backup";

export const POST: RequestHandler = async ({ request, cookies, url }) => {
    await requireAdmin(cookies);

    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
        error(403, "Cerere din altă origine.");
    }

    const contentType = (request.headers.get("content-type") ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
    if (
        contentType &&
        contentType !== "application/x-tar" &&
        contentType !== "application/octet-stream"
    ) {
        error(415, "Trimite arhiva ca application/x-tar.");
    }
    if (!request.body) {
        error(400, "Lipsește arhiva de backup.");
    }

    try {
        const { name, manifest } = await receiveBackupArchive(request.body);
        return json(
            {
                name,
                format: manifest.format_version,
                legacy: !manifest.app,
            },
            { status: 201 },
        );
    } catch (err) {
        error(400, err instanceof Error ? err.message : "Importul a eșuat.");
    }
};
