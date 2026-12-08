import path from "node:path";
import { readFile } from "node:fs/promises";
import type { Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

let pending: Promise<void> | null = null;

interface JournalEntry {
    tag: string;
    when: number;
}

interface Snapshot {
    tables?: Record<string, { columns?: Record<string, unknown> }>;
}

export interface BaselineResult {
    baselined: boolean;
    tag?: string;
    pending: string[];
}

/**
 * Folder with the committed Drizzle migrations. The Docker image copies
 * `drizzle/` next to the server entry point, so the default resolves inside
 * the container; `MIGRATIONS_DIR` overrides it for unusual layouts.
 */
export function migrationsFolder(): string {
    return process.env.MIGRATIONS_DIR?.trim() || path.resolve("drizzle");
}

export async function readJournal(
    folder = migrationsFolder(),
): Promise<JournalEntry[]> {
    const journal = JSON.parse(
        await readFile(path.join(folder, "meta", "_journal.json"), "utf8"),
    ) as { entries?: JournalEntry[] };
    return journal.entries ?? [];
}

/** Timestamp of the newest recorded migration, or null without a journal. */
async function lastJournalAt(client: Client): Promise<number | null> {
    const table = await client.execute(
        "select name from sqlite_master where type = 'table' and name = '__drizzle_migrations'",
    );
    if (table.rows.length === 0) return null;
    const last = await client.execute(
        "select created_at from __drizzle_migrations order by created_at desc limit 1",
    );
    const value = last.rows[0]?.created_at;
    return value == null ? null : Number(value);
}

async function sha256Hex(value: string): Promise<string> {
    const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(value),
    );
    return Array.from(
        new Uint8Array(digest),
        (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
}

/** Tables and their columns as they exist in the database right now. */
async function databaseShape(
    client: Client,
): Promise<Map<string, Set<string>>> {
    const shape = new Map<string, Set<string>>();
    const tables = await client.execute(
        "select name from sqlite_master where type = 'table' " +
            "and name not like 'sqlite_%' and name != '__drizzle_migrations'",
    );
    for (const row of tables.rows) {
        const name = String(row.name);
        const quoted = name.replace(/"/g, '""');
        const columns = await client.execute(`PRAGMA table_info("${quoted}")`);
        shape.set(name, new Set(columns.rows.map((c) => String(c.name))));
    }
    return shape;
}

async function snapshotShape(
    folder: string,
    tag: string,
): Promise<Map<string, Set<string>> | null> {
    const file = path.join(folder, "meta", `${tag.slice(0, 4)}_snapshot.json`);
    try {
        const snapshot = JSON.parse(
            await readFile(file, "utf8"),
        ) as Snapshot;
        const shape = new Map<string, Set<string>>();
        for (const [name, table] of Object.entries(snapshot.tables ?? {})) {
            shape.set(name, new Set(Object.keys(table.columns ?? {})));
        }
        return shape;
    } catch {
        return null;
    }
}

function sameShape(
    a: Map<string, Set<string>>,
    b: Map<string, Set<string>>,
): boolean {
    if (a.size !== b.size) return false;
    for (const [table, columns] of a) {
        const other = b.get(table);
        if (!other || other.size !== columns.size) return false;
        for (const column of columns) {
            if (!other.has(column)) return false;
        }
    }
    return true;
}

async function recordBaseline(
    client: Client,
    folder: string,
    entry: JournalEntry,
): Promise<void> {
    const hash = await sha256Hex(
        await readFile(path.join(folder, `${entry.tag}.sql`), "utf8"),
    );
    await client.execute(
        "CREATE TABLE IF NOT EXISTS __drizzle_migrations (" +
            "id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)",
    );
    await client.execute({
        sql: "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
        args: [hash, entry.when],
    });
}

/**
 * Repair a database whose recorded migrations are missing or behind its
 * schema (created before the journal existed, restored from a snapshot,
 * copied from a server, or pushed with drizzle-kit push). The newest
 * committed snapshot that exactly matches the live tables and columns is
 * recorded as applied, so the migrator applies only what is genuinely
 * pending. Pass an explicit `tag` when the schema has drifted from every
 * snapshot.
 */
export async function baselineMigrations(
    client: Client,
    folder = migrationsFolder(),
    tag?: string,
): Promise<BaselineResult> {
    const journal = await readJournal(folder);
    if (journal.length === 0) {
        throw new Error("Jurnalul de migrări este gol.");
    }
    const recorded = await lastJournalAt(client);

    let baselineIndex = -1;
    if (tag) {
        baselineIndex = journal.findIndex((entry) => entry.tag === tag);
        if (baselineIndex === -1) {
            throw new Error(`Migrarea „${tag}” nu există în jurnal.`);
        }
    } else {
        const shape = await databaseShape(client);
        if (shape.size === 0) {
            return {
                baselined: false,
                pending: journal.map((entry) => entry.tag),
            };
        }
        for (let index = journal.length - 1; index >= 0; index--) {
            const snapshot = await snapshotShape(folder, journal[index].tag);
            if (snapshot && sameShape(shape, snapshot)) {
                baselineIndex = index;
                break;
            }
        }
        if (baselineIndex === -1) {
            throw new Error(
                "Schema bazei de date nu corespunde niciunui snapshot de migrare. " +
                    "Rulează `deno task db:baseline <tag>` cu migrarea corectă.",
            );
        }
    }

    const entry = journal[baselineIndex];
    if (recorded !== null && recorded >= entry.when) {
        return { baselined: false, pending: [] };
    }
    await recordBaseline(client, folder, entry);
    return {
        baselined: true,
        tag: entry.tag,
        pending: journal.slice(baselineIndex + 1).map((item) => item.tag),
    };
}

/** Apply every migration the database has not recorded yet. */
export async function applyMigrations(
    client: Client,
    folder = migrationsFolder(),
): Promise<void> {
    const baseline = await baselineMigrations(client, folder);
    if (baseline.baselined) {
        console.warn(
            `[migrations] jurnalul de migrări era gol sau în urmă; marcat la ${baseline.tag}. ` +
                `În așteptare: ${baseline.pending.join(", ") || "niciuna"}.`,
        );
    }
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
