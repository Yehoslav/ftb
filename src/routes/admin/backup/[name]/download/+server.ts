import { error } from "@sveltejs/kit";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { RequestHandler } from "./$types";
import { requireAdmin } from "$lib/server/auth";
import {
    backupSetTarSize,
    backupSetTarStream,
    listBackupSetFiles,
    readBackupFile,
} from "$lib/server/backup";

function safeFilename(name: string): string {
    return name.replace(/[^A-Za-z0-9._-]/g, "_");
}

export const GET: RequestHandler = async ({ cookies, params, url }) => {
    await requireAdmin(cookies);
    const file = url.searchParams.get("file");

    if (file === "all") {
        let files;
        try {
            files = await listBackupSetFiles(params.name);
        } catch {
            error(404, "Backup-ul nu există.");
        }
        if (files.length === 0) error(404, "Backup-ul nu conține fișiere.");
        const body = Readable.toWeb(
            Readable.from(backupSetTarStream(params.name, files)),
        ) as unknown as ReadableStream;
        return new Response(body, {
            headers: {
                "Content-Type": "application/x-tar",
                "Content-Length": String(backupSetTarSize(files)),
                "Content-Disposition": `attachment; filename="${
                    safeFilename(params.name)
                }.tar"`,
            },
        });
    }

    if (file !== "atlas" && file !== "db" && file !== "manifest") {
        error(400, "Parametru file invalid.");
    }
    const info = await readBackupFile(params.name, file);
    if (!info) error(404, "Fișierul de backup nu există.");
    const st = await stat(info.path).catch(() => null);
    if (!st?.isFile()) error(404, "Fișierul de backup nu există.");

    const stream = Readable.toWeb(
        createReadStream(info.path),
    ) as unknown as ReadableStream;
    return new Response(stream, {
        headers: {
            "Content-Type": info.contentType,
            "Content-Length": String(st.size),
            "Content-Disposition": `attachment; filename="${
                safeFilename(info.filename)
            }"`,
        },
    });
};
