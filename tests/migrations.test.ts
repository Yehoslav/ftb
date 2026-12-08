import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { applyMigrations, migrationsFolder } from "../src/lib/server/migrations.ts";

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
