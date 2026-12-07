import {
    mkdir,
    readdir,
    readFile,
    rename,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getClient } from "./db";

const BACKUP_FORMAT = 1;
const MANIFEST_NAME = "manifest.json";
const SUMS_NAME = "SHA256SUMS";
const ATLAS_NAME = "atlas.tar";
const DB_NAME = "app-db.sqlite3";
const DEFAULT_TIMEOUT = 300_000;

export type BackupManifest = {
    format_version: number;
    created_at: number;
    atlas?: {
        file: string;
        bytes: number;
        sha256: string;
        created_at: number;
        manifest: Record<string, unknown>;
    };
    database?: {
        file: string;
        bytes: number;
        sha256: string;
        created_at: number;
        integrity: string;
        foreign_key_violations: number;
    };
};

export type BackupSetInfo = {
    name: string;
    dir: string;
    createdAt: number;
    manifest: BackupManifest;
    atlasBytes: number;
    dbBytes: number;
    totalBytes: number;
    shallow: boolean;
};

export type AtlasReady = {
    ok?: boolean;
    version?: string;
    api?: number;
    writable?: boolean;
    free_bytes?: number;
    rendition_widths?: number[];
    formats?: string[];
};

function backupsRoot(): string {
    const configured = process.env.BACKUP_DIR?.trim();
    if (configured) return path.resolve(configured);
    return path.resolve("backups");
}

function resolveDbPath(): string | null {
    const raw = process.env.TURSO_DATABASE_URL ?? "file:local.db";
    if (
        raw.startsWith("libsql://") || raw.startsWith("https://") ||
        raw.startsWith("http://")
    ) {
        return null;
    }
    let p = raw;
    if (p.startsWith("file:")) p = p.slice("file:".length);
    if (!p) return null;
    return path.resolve(p);
}

function atlasConfig() {
    const baseUrl = (process.env.ATLAS_API_URL ?? "http://127.0.0.1:3001")
        .replace(/\/+$/, "");
    const token = process.env.ATLAS_API_TOKEN;
    if (!token) throw new Error("ATLAS_API_TOKEN nu este configurat.");
    return { baseUrl, token };
}

async function sha256File(filePath: string): Promise<string> {
    const hash = new Uint8Array(
        await crypto.subtle.digest("SHA-256", await readFile(filePath)),
    );
    return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

function utcStamp(timestamp: number): string {
    const d = new Date(timestamp * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${
        pad(d.getUTCDate())
    }T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${
        pad(d.getUTCSeconds())
    }Z`;
}

async function atlasFetch(
    baseUrl: string,
    token: string,
    apiPath: string,
    init: RequestInit & { timeoutMs?: number } = {},
) {
    const { timeoutMs = DEFAULT_TIMEOUT, headers, ...rest } = init;
    const resp = await fetch(baseUrl + apiPath, {
        ...rest,
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
            Authorization: `Bearer ${token}`,
            ...(headers ?? {}),
        },
    });
    return resp;
}

async function atlasJson<T>(
    baseUrl: string,
    token: string,
    apiPath: string,
    init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
    const resp = await atlasFetch(baseUrl, token, apiPath, {
        ...init,
        headers: { Accept: "application/json", ...(init.headers ?? {}) },
    });
    const text = await resp.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = null;
    }
    if (!resp.ok) {
        const msg = body?.error?.message || body?.error?.code || text ||
            `HTTP ${resp.status}`;
        throw new Error(`Atlas: ${msg}`);
    }
    return body as T;
}

export async function getAtlasReady(): Promise<AtlasReady | null> {
    try {
        const { baseUrl } = atlasConfig();
        const resp = await fetch(`${baseUrl}/readyz`, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(10_000),
        });
        return (await resp.json()) as AtlasReady;
    } catch {
        return null;
    }
}

async function ensureAtlasReady(baseUrl: string): Promise<AtlasReady> {
    const resp = await fetch(`${baseUrl}/readyz`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
    });
    const ready = (await resp.json().catch(() => ({}))) as AtlasReady;
    if (resp.status !== 200 || !ready.ok) {
        throw new Error(`Atlas nu este gata (HTTP ${resp.status}).`);
    }
    return ready;
}

function safeName(name: string): string {
    const base = path.basename(name);
    if (!base || base === "." || base === ".." || base !== name) {
        throw new Error("Nume de backup invalid.");
    }
    return base;
}

export function getBackupDir(name: string): string {
    return path.join(backupsRoot(), safeName(name));
}

async function snapshotDatabase(
    destination: string,
): Promise<BackupManifest["database"]> {
    const source = resolveDbPath();
    if (!source) {
        throw new Error(
            "Baza de date nu este un fișier local (TURSO_DATABASE_URL remote). " +
                "Fă backup pentru baza remote cu uneltele Turso sau alege doar backup Atlas.",
        );
    }
    const st = await stat(source).catch(() => null);
    if (!st?.isFile()) {
        throw new Error(`Baza de date locală nu există: ${source}`);
    }

    await mkdir(path.dirname(destination), { recursive: true });
    const client = getClient();
    await client.execute(`VACUUM INTO '${destination.replace(/'/g, "''")}'`);

    // verify integrity of the snapshot
    const { createClient } = await import("@libsql/client");
    const snap = createClient({ url: `file:${destination}` });
    try {
        const integ = await snap.execute("PRAGMA integrity_check");
        const integrity = String(
            integ.rows[0]?.[0] ?? integ.rows[0]?.integrity_check ?? "unknown",
        );
        if (integrity !== "ok") {
            throw new Error(
                `Snapshot-ul DB a eșuat integrity_check: ${integrity}`,
            );
        }
        const fk = await snap.execute("PRAGMA foreign_key_check");
        const fkCount = fk.rows.length;
        const bytes = (await stat(destination)).size;
        const sha256 = await sha256File(destination);
        return {
            file: DB_NAME,
            bytes,
            sha256,
            created_at: Math.floor(Date.now() / 1000),
            integrity: "ok",
            foreign_key_violations: fkCount,
        };
    } finally {
        snap.close();
    }
}

async function downloadAtlasArchive(
    baseUrl: string,
    token: string,
    backupId: string,
    destination: string,
): Promise<void> {
    const resp = await atlasFetch(
        baseUrl,
        token,
        `/api/v1/backups/${encodeURIComponent(backupId)}/archive`,
        {
            timeoutMs: 30 * 60_000,
        },
    );
    if (!resp.ok || !resp.body) {
        const text = await resp.text().catch(() => "");
        throw new Error(
            `Descărcarea arhivei Atlas a eșuat (${resp.status}): ${
                text.slice(0, 300)
            }`,
        );
    }
    const tmp = destination + ".part";
    await pipeline(Readable.fromWeb(resp.body as any), createWriteStream(tmp));
    await rename(tmp, destination);
}

async function uploadAtlasArchive(
    baseUrl: string,
    token: string,
    archivePath: string,
): Promise<Record<string, any>> {
    const size = (await stat(archivePath)).size;
    const body = Readable.toWeb(
        createReadStream(archivePath),
    ) as unknown as BodyInit;
    const resp = await fetch(`${baseUrl}/api/v1/backups/restore`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/x-tar",
            "Content-Length": String(size),
            Accept: "application/json",
        },
        body,
        // @ts-ignore - Node/undici duplex for streaming request bodies
        duplex: "half",
        signal: AbortSignal.timeout(30 * 60_000),
    });
    const text = await resp.text();
    let parsed: any = null;
    try {
        parsed = text ? JSON.parse(text) : null;
    } catch {
        parsed = null;
    }
    if (!resp.ok) {
        const msg = parsed?.error?.message || parsed?.error?.code || text ||
            `HTTP ${resp.status}`;
        throw new Error(`Upload Atlas restore a eșuat: ${msg}`);
    }
    return parsed ?? {};
}

export async function listBackupSets(): Promise<BackupSetInfo[]> {
    const root = backupsRoot();
    await mkdir(root, { recursive: true });
    const entries = await readdir(root, { withFileTypes: true });
    const sets: BackupSetInfo[] = [];
    for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
        const dir = path.join(root, entry.name);
        try {
            const manifest = JSON.parse(
                await readFile(path.join(dir, MANIFEST_NAME), "utf8"),
            ) as BackupManifest;
            const atlasBytes = manifest.atlas?.bytes ?? 0;
            const dbBytes = manifest.database?.bytes ?? 0;
            sets.push({
                name: entry.name,
                dir,
                createdAt: manifest.created_at ?? 0,
                manifest,
                atlasBytes,
                dbBytes,
                totalBytes: atlasBytes + dbBytes,
                shallow: Boolean((manifest.atlas?.manifest as any)?.shallow),
            });
        } catch {
            // ignore broken/partial directories
        }
    }
    sets.sort((a, b) =>
        b.createdAt - a.createdAt || b.name.localeCompare(a.name)
    );
    return sets;
}

export async function getBackupSet(
    name: string,
): Promise<BackupSetInfo | null> {
    const dir = getBackupDir(name);
    try {
        const manifest = JSON.parse(
            await readFile(path.join(dir, MANIFEST_NAME), "utf8"),
        ) as BackupManifest;
        const atlasBytes = manifest.atlas?.bytes ?? 0;
        const dbBytes = manifest.database?.bytes ?? 0;
        return {
            name: safeName(name),
            dir,
            createdAt: manifest.created_at ?? 0,
            manifest,
            atlasBytes,
            dbBytes,
            totalBytes: atlasBytes + dbBytes,
            shallow: Boolean((manifest.atlas?.manifest as any)?.shallow),
        };
    } catch {
        return null;
    }
}

export type CreateBackupOptions = {
    includeAtlas: boolean;
    includeDb: boolean;
    shallow: boolean;
    keepRemote?: boolean;
};

export type CreateBackupResult = {
    name: string;
    manifest: BackupManifest;
};

export async function createBackupSet(
    opts: CreateBackupOptions,
): Promise<CreateBackupResult> {
    if (!opts.includeAtlas && !opts.includeDb) {
        throw new Error("Selectează cel puțin o componentă pentru backup.");
    }

    const root = backupsRoot();
    await mkdir(root, { recursive: true });
    const work = path.join(root, `.partial-${process.pid}-${Date.now()}`);
    await mkdir(work, { recursive: false });

    try {
        const manifest: BackupManifest = {
            format_version: BACKUP_FORMAT,
            created_at: Math.floor(Date.now() / 1000),
        };

        // Snapshot DB first (so the Atlas bundle can only contain extra assets).
        if (opts.includeDb) {
            manifest.database = await snapshotDatabase(
                path.join(work, DB_NAME),
            );
        }

        if (opts.includeAtlas) {
            const { baseUrl, token } = atlasConfig();
            const ready = await ensureAtlasReady(baseUrl);
            if (!ready.writable) {
                throw new Error(
                    "Atlas nu este inscriptibil sau nu are spațiu suficient pentru backup.",
                );
            }

            const q = opts.shallow ? "?shallow=true" : "";
            const created = await atlasJson<any>(
                baseUrl,
                token,
                `/api/v1/backups${q}`,
                {
                    method: "POST",
                    timeoutMs: 15 * 60_000,
                },
            );
            const backupId = String(created.id);
            const atlasPath = path.join(work, ATLAS_NAME);
            await downloadAtlasArchive(baseUrl, token, backupId, atlasPath);

            const bytes = (await stat(atlasPath)).size;
            const expected = Number(created.bytes ?? 0);
            if (expected && bytes !== expected) {
                throw new Error(
                    `Dimensiunea arhivei Atlas nu corespunde (${bytes} != ${expected}).`,
                );
            }

            manifest.atlas = {
                file: ATLAS_NAME,
                bytes,
                sha256: await sha256File(atlasPath),
                created_at: Number(
                    created.created_at ?? Math.floor(Date.now() / 1000),
                ),
                manifest: (created.manifest ?? {}) as Record<string, unknown>,
            };

            if (!opts.keepRemote) {
                await atlasFetch(
                    baseUrl,
                    token,
                    `/api/v1/backups/${encodeURIComponent(backupId)}`,
                    {
                        method: "DELETE",
                    },
                ).catch(() => null);
            }
        }

        const manifestPath = path.join(work, MANIFEST_NAME);
        await writeFile(
            manifestPath,
            JSON.stringify(manifest, null, 2) + "\n",
            "utf8",
        );
        const sumLines: string[] = [];
        if (manifest.atlas) {
            sumLines.push(`${manifest.atlas.sha256}  ${ATLAS_NAME}`);
        }
        if (manifest.database) {
            sumLines.push(`${manifest.database.sha256}  ${DB_NAME}`);
        }
        await writeFile(
            path.join(work, SUMS_NAME),
            sumLines.join("\n") + "\n",
            "utf8",
        );

        const stamp = utcStamp(manifest.created_at);
        let name = `backup-${stamp}`;
        let dest = path.join(root, name);
        try {
            await stat(dest);
            name = `backup-${stamp}-${Date.now() % 100000}`;
            dest = path.join(root, name);
        } catch {
            // ok
        }
        await rename(work, dest);
        return { name, manifest };
    } catch (err) {
        await rm(work, { recursive: true, force: true }).catch(() => null);
        throw err;
    }
}

async function verifyDatabaseFile(filePath: string): Promise<void> {
    const { createClient } = await import("@libsql/client");
    const c = createClient({ url: `file:${filePath}` });
    try {
        const integ = await c.execute("PRAGMA integrity_check");
        const integrity = String(
            integ.rows[0]?.[0] ?? integ.rows[0]?.integrity_check ?? "unknown",
        );
        if (integrity !== "ok") {
            throw new Error(`Integritatea DB eșuată: ${integrity}`);
        }
    } finally {
        c.close();
    }
}

async function replaceLocalDatabase(
    snapshotPath: string,
): Promise<{ target: string }> {
    const target = resolveDbPath();
    if (!target) {
        throw new Error(
            "Restaurarea DB locală nu este disponibilă pentru TURSO_DATABASE_URL remote. " +
                "Restaurează baza remote cu uneltele Turso.",
        );
    }
    await stat(snapshotPath);
    await verifyDatabaseFile(snapshotPath);

    // Safety: refuse if WAL is non-empty (app likely running against it).
    const wal = target + "-wal";
    const walStat = await stat(wal).catch(() => null);
    if (walStat && walStat.isFile() && walStat.size > 0) {
        throw new Error(
            `Fișierul WAL ${
                path.basename(wal)
            } nu este gol; oprește aplicația înainte de restore (sau folosește restore pe host).`,
        );
    }

    await mkdir(path.dirname(target), { recursive: true });
    const tmp = target + ".restoring";
    await rm(tmp, { force: true }).catch(() => null);
    await pipeline(createReadStream(snapshotPath), createWriteStream(tmp));
    await rename(tmp, target);
    // remove stale sidecars
    await rm(target + "-wal", { force: true }).catch(() => null);
    await rm(target + "-shm", { force: true }).catch(() => null);
    return { target };
}

export type RestoreOptions = {
    restoreAtlas: boolean;
    restoreDb: boolean;
};

export type RestoreResult = {
    atlas?: { assets?: number; renditions?: number; warnings?: string[] };
    database?: { target: string };
};

export async function restoreBackupSet(
    name: string,
    opts: RestoreOptions,
): Promise<RestoreResult> {
    if (!opts.restoreAtlas && !opts.restoreDb) {
        throw new Error("Selectează cel puțin o componentă pentru restaurare.");
    }
    const dir = getBackupDir(name);
    const manifest = JSON.parse(
        await readFile(path.join(dir, MANIFEST_NAME), "utf8"),
    ) as BackupManifest;
    const result: RestoreResult = {};

    // Restore Atlas first, then DB (matches script ordering).
    if (opts.restoreAtlas) {
        if (!manifest.atlas) {
            throw new Error("Acest backup nu conține arhiva Atlas.");
        }
        const atlasPath = path.join(dir, manifest.atlas.file || ATLAS_NAME);
        const actualSha = await sha256File(atlasPath);
        if (manifest.atlas.sha256 && actualSha !== manifest.atlas.sha256) {
            throw new Error(
                "Checksum Atlas invalid: arhiva este coruptă sau incompletă.",
            );
        }
        const { baseUrl, token } = atlasConfig();
        await ensureAtlasReady(baseUrl);
        const report = await uploadAtlasArchive(baseUrl, token, atlasPath);
        const uploadId = report?.upload_id;
        if (!uploadId) {
            throw new Error("Atlas nu a returnat un upload_id pentru restore.");
        }

        const applied = await atlasJson<any>(
            baseUrl,
            token,
            `/api/v1/backups/restore/${encodeURIComponent(uploadId)}/apply`,
            {
                method: "POST",
                timeoutMs: 15 * 60_000,
            },
        );
        result.atlas = {
            assets: Number(
                applied?.counts?.assets ?? report?.counts?.assets ?? 0,
            ),
            renditions: Number(
                applied?.counts?.renditions ?? report?.counts?.renditions ?? 0,
            ),
            warnings: Array.isArray(applied?.warnings)
                ? applied.warnings
                : undefined,
        };
    }

    if (opts.restoreDb) {
        if (!manifest.database) {
            throw new Error(
                "Acest backup nu conține snapshotul bazei de date.",
            );
        }
        const dbPath = path.join(dir, manifest.database.file || DB_NAME);
        const actualSha = await sha256File(dbPath);
        if (
            manifest.database.sha256 && actualSha !== manifest.database.sha256
        ) {
            throw new Error(
                "Checksum DB invalid: snapshotul este corupt sau incomplet.",
            );
        }
        const { target } = await replaceLocalDatabase(dbPath);
        result.database = { target };
    }

    return result;
}

export async function deleteBackupSet(name: string): Promise<void> {
    const dir = getBackupDir(name);
    // ensure it looks like a backup set
    await readFile(path.join(dir, MANIFEST_NAME), "utf8");
    await rm(dir, { recursive: true, force: false });
}

export async function readBackupFile(
    name: string,
    file: "atlas" | "db" | "manifest",
): Promise<{ path: string; filename: string; contentType: string } | null> {
    const set = await getBackupSet(name);
    if (!set) return null;
    if (file === "manifest") {
        const p = path.join(set.dir, MANIFEST_NAME);
        return {
            path: p,
            filename: `${name}-${MANIFEST_NAME}`,
            contentType: "application/json",
        };
    }
    if (file === "atlas") {
        if (!set.manifest.atlas) return null;
        const p = path.join(set.dir, set.manifest.atlas.file || ATLAS_NAME);
        return {
            path: p,
            filename: `${name}-${ATLAS_NAME}`,
            contentType: "application/x-tar",
        };
    }
    if (file === "db") {
        if (!set.manifest.database) return null;
        const p = path.join(set.dir, set.manifest.database.file || DB_NAME);
        return {
            path: p,
            filename: `${name}-${DB_NAME}`,
            contentType: "application/x-sqlite3",
        };
    }
    return null;
}

export function formatBytes(value: number): string {
    const units = ["B", "KiB", "MiB", "GiB", "TiB"];
    let v = value;
    for (const unit of units) {
        if (Math.abs(v) < 1024 || unit === "TiB") {
            return unit === "B"
                ? `${Math.round(v)} B`
                : `${v.toFixed(1)} ${unit}`;
        }
        v /= 1024;
    }
    return `${v.toFixed(1)} TiB`;
}

export function getBackupRuntimeInfo() {
    return {
        dbPath: resolveDbPath(),
        dbIsLocal: resolveDbPath() !== null,
        atlasConfigured: Boolean(
            process.env.ATLAS_API_URL && process.env.ATLAS_API_TOKEN,
        ),
        atlasBaseUrl: (process.env.ATLAS_API_URL ?? "").replace(/\/+$/, "") ||
            null,
        backupsDir: backupsRoot(),
    };
}

export async function listBackupSetFiles(
    name: string,
): Promise<{ filename: string; path: string; size: number }[]> {
    const set = await getBackupSet(name);
    if (!set) throw new Error("Backup inexistent.");
    const files: { filename: string; path: string; size: number }[] = [];
    const add = async (filename: string, p: string) => {
        const st = await stat(p).catch(() => null);
        if (st?.isFile()) files.push({ filename, path: p, size: st.size });
    };
    if (set.manifest.database) {
        await add(
            set.manifest.database.file || DB_NAME,
            path.join(set.dir, set.manifest.database.file || DB_NAME),
        );
    }
    if (set.manifest.atlas) {
        await add(
            set.manifest.atlas.file || ATLAS_NAME,
            path.join(set.dir, set.manifest.atlas.file || ATLAS_NAME),
        );
    }
    await add(MANIFEST_NAME, path.join(set.dir, MANIFEST_NAME));
    await add(SUMS_NAME, path.join(set.dir, SUMS_NAME));
    return files;
}

const TAR_BLOCK = 512;

function tarHeader(
    name: string,
    size: number,
    mtimeSeconds: number,
): Uint8Array {
    const buf = new Uint8Array(TAR_BLOCK);
    const enc = new TextEncoder();
    const write = (value: string, offset: number, length: number) => {
        buf.set(enc.encode(value).subarray(0, length), offset);
    };
    write(name, 0, 100);
    write("0000644\0", 100, 8);
    write("0000000\0", 108, 8);
    write("0000000\0", 116, 8);
    write(`${size.toString(8).padStart(11, "0")}\0`, 124, 12);
    write(
        `${Math.floor(mtimeSeconds).toString(8).padStart(11, "0")}\0`,
        136,
        12,
    );
    buf.fill(0x20, 148, 156);
    write("0", 156, 1);
    write("ustar\0", 257, 6);
    write("00", 263, 2);
    let checksum = 0;
    for (let i = 0; i < TAR_BLOCK; i++) checksum += buf[i];
    write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8);
    return buf;
}

function tarPadding(size: number): number {
    return (TAR_BLOCK - (size % TAR_BLOCK)) % TAR_BLOCK;
}

export function backupSetTarSize(files: { size: number }[]): number {
    return files.reduce(
        (total, f) => total + TAR_BLOCK + f.size + tarPadding(f.size),
        0,
    ) + TAR_BLOCK * 2;
}

export async function* backupSetTarStream(
    name: string,
    files: { filename: string; path: string; size: number }[],
) {
    for (const file of files) {
        const st = await stat(file.path);
        yield tarHeader(`${name}/${file.filename}`, st.size, st.mtimeMs / 1000);
        let written = 0;
        for await (
            const chunk of createReadStream(file.path, {
                highWaterMark: 1024 * 1024,
            })
        ) {
            const buffer = chunk as Uint8Array;
            written += buffer.byteLength;
            yield new Uint8Array(buffer);
        }
        const pad = tarPadding(written);
        if (pad > 0) yield new Uint8Array(pad);
    }
    yield new Uint8Array(TAR_BLOCK * 2);
}
