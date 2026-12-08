import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import {
    applyMigrations,
    migrationsFolder,
    readJournal,
} from "../src/lib/server/migrations.ts";

test("applies the committed migrations once and is idempotent", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "ftb-migrations-"));
    const client = createClient({ url: `file:${path.join(dir, "test.db")}` });
    try {
        await applyMigrations(client, migrationsFolder());

        const journal = await client.execute(
            "select count(*) as n from __drizzle_migrations",
        );
        const applied = Number(journal.rows[0]?.n ?? 0);
        assert.ok(applied > 0);

        const tables = await client.execute(
            "select name from sqlite_master where type = 'table' " +
                "and name in ('posts', 'media', 'media_tags', 'media_usage', 'users') " +
                "order by name",
        );
        assert.deepEqual(
            tables.rows.map((row) => row.name),
            ["media", "media_tags", "media_usage", "posts", "users"],
        );

        await applyMigrations(client, migrationsFolder());
        const again = await client.execute(
            "select count(*) as n from __drizzle_migrations",
        );
        assert.equal(Number(again.rows[0]?.n ?? 0), applied);
    } finally {
        client.close();
        await rm(dir, { recursive: true, force: true });
    }
});

test("baselines a schema whose migration journal was lost", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "ftb-migrations-"));
    const client = createClient({ url: `file:${path.join(dir, "test.db")}` });
    try {
        const folder = migrationsFolder();
        await applyMigrations(client, folder);

        // Simulate the server case: schema present, journal empty, and the
        // newest migration's tables missing.
        await client.execute("delete from __drizzle_migrations");
        await client.execute("drop table media_tags");
        await client.execute("drop table media_usage");

        await applyMigrations(client, folder);

        const tables = await client.execute(
            "select name from sqlite_master where type = 'table' " +
                "and name in ('media_tags', 'media_usage') order by name",
        );
        assert.deepEqual(
            tables.rows.map((row) => row.name),
            ["media_tags", "media_usage"],
        );

        const journal = await readJournal(folder);
        const last = await client.execute(
            "select created_at from __drizzle_migrations order by created_at desc limit 1",
        );
        assert.equal(
            Number(last.rows[0]?.created_at),
            journal[journal.length - 1].when,
        );
    } finally {
        client.close();
        await rm(dir, { recursive: true, force: true });
    }
});

test("repairs a journal that is behind the schema instead of replaying", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "ftb-migrations-"));
    const client = createClient({ url: `file:${path.join(dir, "test.db")}` });
    try {
        const folder = migrationsFolder();
        await applyMigrations(client, folder);

        // Simulate the atlas-trial.db case: schema at the latest migration,
        // journal stuck on 0002. A replay would fail with "already exists".
        const journal = await readJournal(folder);
        await client.execute("update __drizzle_migrations set created_at = ?", [
            journal[2].when,
        ]);

        await applyMigrations(client, folder);

        const last = await client.execute(
            "select created_at from __drizzle_migrations order by created_at desc limit 1",
        );
        assert.equal(
            Number(last.rows[0]?.created_at),
            journal[journal.length - 1].when,
        );
    } finally {
        client.close();
        await rm(dir, { recursive: true, force: true });
    }
});
