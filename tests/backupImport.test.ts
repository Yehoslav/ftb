import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readFile,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// Keep the lazily-created app DB client out of the repository.
process.env.TURSO_DATABASE_URL = `file:${
    path.join(tmpdir(), `ftb-backup-test-${process.pid}.db`)
}`;

const BACKUP_MODULE = "../src/lib/server/backup.ts";

function sha256(data: Buffer): string {
    return createHash("sha256").update(data).digest("hex");
}

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
    const dir = await mkdtemp(path.join(tmpdir(), "ftb-backup-"));
    const previous = process.env.BACKUP_DIR;
    process.env.BACKUP_DIR = path.join(dir, "backups");
    try {
        await fn(dir);
    } finally {
        if (previous === undefined) delete process.env.BACKUP_DIR;
        else process.env.BACKUP_DIR = previous;
        await rm(dir, { recursive: true, force: true });
    }
}

async function writeSet(dir: string, manifest: Record<string, unknown>) {
    const db = Buffer.from("fake sqlite snapshot");
    const atlas = Buffer.from("fake atlas tar");
    const full = {
        format_version: 2,
        created_at: 1796650583,
        ...manifest,
        database: {
            file: "app-db.sqlite3",
            bytes: db.length,
            sha256: sha256(db),
            created_at: 1796650583,
            integrity: "ok",
            foreign_key_violations: 0,
        },
        atlas: {
            file: "atlas.tar",
            bytes: atlas.length,
            sha256: sha256(atlas),
            created_at: 1796650583,
            manifest: {},
        },
    };
    const manifestPath = path.join(dir, "manifest.json");
    const dbPath = path.join(dir, "app-db.sqlite3");
    const atlasPath = path.join(dir, "atlas.tar");
    await writeFile(manifestPath, JSON.stringify(full));
    await writeFile(dbPath, db);
    await writeFile(atlasPath, atlas);
    await writeFile(
        path.join(dir, "SHA256SUMS"),
        `${sha256(db)}  app-db.sqlite3\n${sha256(atlas)}  atlas.tar\n`,
    );
    return [
        { filename: "manifest.json", path: manifestPath },
        { filename: "app-db.sqlite3", path: dbPath },
        { filename: "atlas.tar", path: atlasPath },
        { filename: "SHA256SUMS", path: path.join(dir, "SHA256SUMS") },
    ];
}

async function writeTarFromSet(setDir: string, tarPath: string) {
    const { backupSetTarStream } = await import(BACKUP_MODULE);
    const { readdir, stat: statFile } = await import("node:fs/promises");
    const files = [];
    for (const filename of await readdir(setDir)) {
        const p = path.join(setDir, filename);
        files.push({ filename, path: p, size: (await statFile(p)).size });
    }
    const chunks: Buffer[] = [];
    for await (const chunk of backupSetTarStream("backup-source", files)) {
        chunks.push(Buffer.from(chunk));
    }
    await writeFile(tarPath, Buffer.concat(chunks));
}

function tarEntry(name: string, content: Buffer): Buffer {
    const header = Buffer.alloc(512);
    header.write(name, 0, 100, "utf8");
    header.write("0000644\0", 100);
    header.write("0000000\0", 108);
    header.write("0000000\0", 116);
    header.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124);
    header.write(
        `${Math.floor(Date.now() / 1000).toString(8).padStart(11, "0")}\0`,
        136,
    );
    header.fill(0x20, 148, 156);
    header.write("0", 156);
    header.write("ustar\0", 257);
    header.write("00", 263);
    let checksum = 0;
    for (const byte of header) checksum += byte;
    header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148);
    const padding = (512 - (content.length % 512)) % 512;
    return Buffer.concat([header, content, Buffer.alloc(padding)]);
}

test("imports an uploaded set tar and names it from the manifest", async () => {
    await withTempDir(async (dir) => {
        const source = path.join(dir, "source");
        await mkdir(source);
        await writeSet(source, {
            app: {
                version: "sha-test",
                migration_count: 9,
                migration_last_at: 1000,
            },
        });
        const tarPath = path.join(dir, "set.tar");
        await writeTarFromSet(source, tarPath);

        const { importBackupArchive } = await import(BACKUP_MODULE);
        const imported = await importBackupArchive(tarPath);
        assert.equal(imported.name, "backup-20261207T133623Z");
        assert.equal(imported.manifest.format_version, 2);
        const restoredDb = await readFile(
            path.join(process.env.BACKUP_DIR!, imported.name, "app-db.sqlite3"),
        );
        assert.equal(restoredDb.toString(), "fake sqlite snapshot");
    });
});

test("rejects path traversal and unexpected entries", async () => {
    await withTempDir(async (dir) => {
        const { importBackupArchive } = await import(BACKUP_MODULE);
        const evil = path.join(dir, "evil.tar");
        await writeFile(
            evil,
            Buffer.concat([
                tarEntry("../escape/manifest.json", Buffer.from("{}")),
                Buffer.alloc(1024),
            ]),
        );
        await assert.rejects(importBackupArchive(evil), /Cale nesigură/);
        assert.equal(
            await stat(path.join(dir, "escape", "manifest.json")).catch(
                () => null,
            ),
            null,
        );

        const unknown = path.join(dir, "unknown.tar");
        await writeFile(
            unknown,
            Buffer.concat([
                tarEntry("backup-x/manifest.json", Buffer.from("{}")),
                tarEntry("backup-x/evil.sh", Buffer.from("#!/bin/sh")),
                Buffer.alloc(1024),
            ]),
        );
        await assert.rejects(importBackupArchive(unknown), /neașteptat/);
    });
});

test("rejects a set whose checksum does not match the manifest", async () => {
    await withTempDir(async (dir) => {
        const source = path.join(dir, "source");
        await mkdir(source);
        const files = await writeSet(source, {
            app: {
                version: "sha-test",
                migration_count: 9,
                migration_last_at: 1000,
            },
        });
        // Corrupt the DB file after the manifest recorded its hash.
        await writeFile(
            files[1].path,
            Buffer.from("tampered sqlite snapshot"),
        );
        const tarPath = path.join(dir, "set.tar");
        await writeTarFromSet(source, tarPath);

        const { importBackupArchive } = await import(BACKUP_MODULE);
        await assert.rejects(importBackupArchive(tarPath), /Checksum invalid/);
        const leftovers = (await import("node:fs/promises")).readdir(
            process.env.BACKUP_DIR!,
        ).catch(() => [] as string[]);
        assert.deepEqual(await leftovers, []);
    });
});

test("refuses a DB backup whose schema differs from the running app", async () => {
    const { assessBackupCompatibility } = await import(BACKUP_MODULE);
    const manifest = {
        format_version: 2,
        created_at: 1,
        app: { version: "v1", migration_count: 9, migration_last_at: 1000 },
        database: {
            file: "app-db.sqlite3",
            bytes: 1,
            sha256: "x",
            created_at: 1,
            integrity: "ok",
            foreign_key_violations: 0,
        },
    };
    const current = {
        appVersion: "v1",
        migrations: { count: 9, lastAt: 1000 },
        atlas: null,
    };
    assert.equal(
        assessBackupCompatibility(manifest as any, current).refusal,
        null,
    );

    const older = assessBackupCompatibility(manifest as any, {
        ...current,
        migrations: { count: 10, lastAt: 2000 },
    });
    assert.match(older.refusal ?? "", /mai vechi/);

    const newer = assessBackupCompatibility(manifest as any, {
        ...current,
        migrations: { count: 8, lastAt: 500 },
    });
    assert.match(newer.refusal ?? "", /mai nou/);
});

test("warns for legacy manifests and Atlas configuration drift", async () => {
    const { assessBackupCompatibility } = await import(BACKUP_MODULE);
    const legacy = assessBackupCompatibility(
        { format_version: 1, created_at: 1 } as any,
        { appVersion: "v1", migrations: null, atlas: null },
    );
    assert.equal(legacy.legacy, true);
    assert.equal(legacy.refusal, null);
    assert.equal(legacy.warnings.length, 1);

    const drift = assessBackupCompatibility(
        {
            format_version: 2,
            created_at: 1,
            app: {
                version: "v1",
                migration_count: 9,
                migration_last_at: 1000,
            },
            atlas: {
                file: "atlas.tar",
                bytes: 1,
                sha256: "x",
                created_at: 1,
                rendition_widths: [320, 640],
                formats: ["webp"],
                manifest: {},
            },
        } as any,
        {
            appVersion: "v1",
            migrations: { count: 9, lastAt: 1000 },
            atlas: { rendition_widths: [320, 400, 720], formats: ["webp"] },
        },
    );
    assert.equal(drift.refusal, null);
    assert.ok(drift.warnings.some((w: string) => /Rendition widths/.test(w)));
});
