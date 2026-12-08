import path from "node:path";
import type { Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

let pending: Promise<void> | null = null;

/**
 * Folder with the committed Drizzle migrations. The Docker image copies
 * `drizzle/` next to the server entry point, so the default resolves inside
 * the container; `MIGRATIONS_DIR` overrides it for unusual layouts.
 */
export function migrationsFolder(): string {
    return process.env.MIGRATIONS_DIR?.trim() || path.resolve("drizzle");
}

/** Apply every migration the database has not recorded yet. */
export async function applyMigrations(
    client: Client,
    folder = migrationsFolder(),
): Promise<void> {
    await migrate(drizzle(client), { migrationsFolder: folder });
}

/**
 * Apply migrations once per process. The app calls this from the `init`
 * server hook, so a deploy either migrates before serving or fails loudly;
 * a failed run is not cached, letting a later attempt retry.
 */
export function ensureMigrations(
    client: Client,
    folder = migrationsFolder(),
): Promise<void> {
    pending ??= applyMigrations(client, folder).catch((err) => {
        pending = null;
        throw err;
    });
    return pending;
}
