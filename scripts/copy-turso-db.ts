/// <reference lib="deno.ns" />

// Standalone Deno tool; keep runtime APIs outside SvelteKit's TypeScript project.
const LOCAL_DB_DIR = ".local-db";
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const DRIZZLE_DIR = "drizzle";
const JOURNAL_PATH = `${DRIZZLE_DIR}/meta/_journal.json`;

function usage(): never {
    console.error(
        "Usage: deno task db:copy:turso <turso-database-name> <local-copy-name>",
    );
    Deno.exit(2);
}

function validateName(value: string | undefined, label: string): string {
    if (!value || !SAFE_NAME.test(value)) {
        console.error(
            `${label} must start with a letter or number and contain only letters, numbers, '_' or '-'.`,
        );
        usage();
    }
    return value;
}

async function requireCommand(
    command: string,
    args: string[],
): Promise<void> {
    try {
        const result = await new Deno.Command(command, {
            args,
            stdin: "null",
            stdout: "null",
            stderr: "null",
        }).output();
        if (!result.success) {
            throw new Error(`'${command} ${args.join(" ")}' failed`);
        }
    } catch (cause) {
        if (cause instanceof Deno.errors.NotFound) {
            throw new Error(
                `Required command '${command}' was not found. Enter the Nix dev shell and retry.`,
                { cause },
            );
        }
        throw cause;
    }
}

async function runSqlite(
    databasePath: string,
    sql: string,
): Promise<string> {
    const result = await new Deno.Command("sqlite3", {
        args: ["-batch", "-bail", databasePath, sql],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
    }).output();

    const stdout = new TextDecoder().decode(result.stdout).trim();
    const stderr = new TextDecoder().decode(result.stderr).trim();
    if (!result.success) {
        throw new Error(stderr || "sqlite3 validation failed");
    }
    return stdout;
}

async function removeIfPresent(path: string): Promise<void> {
    try {
        await Deno.remove(path);
    } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error;
    }
}

interface JournalEntry {
    tag: string;
    when: number;
}

async function readJournal(): Promise<JournalEntry[]> {
    const journal = JSON.parse(await Deno.readTextFile(JOURNAL_PATH)) as {
        entries?: JournalEntry[];
    };
    const entries = journal.entries ?? [];
    if (entries.length === 0) {
        throw new Error(`${JOURNAL_PATH} declares no migrations`);
    }
    return entries;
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

// Applies one migration inside a transaction and rolls it back, so the copy
// only serves as a probe: success means the migration is still pending, failure
// means its objects are already present. A failed probe leaves an open
// transaction that SQLite discards when the process exits.
async function migrationApplies(
    databasePath: string,
    migrationPath: string,
): Promise<boolean> {
    const sql = await Deno.readTextFile(migrationPath);
    const child = new Deno.Command("sqlite3", {
        args: ["-batch", "-bail", databasePath],
        stdin: "piped",
        stdout: "null",
        stderr: "piped",
    }).spawn();

    const writer = child.stdin.getWriter();
    await writer.write(new TextEncoder().encode(`BEGIN;\n${sql}\nROLLBACK;\n`));
    await writer.close();

    const stderrPromise = new Response(child.stderr).text();
    const status = await child.status;
    await stderrPromise;
    return status.success;
}

// The remote database has schema changes that were never recorded in
// `__drizzle_migrations`, so a copied journal is empty and `db:migrate` would
// replay every migration and fail. Record the newest migration already present
// in the schema so the copy applies only what is genuinely pending.
async function baselineJournal(databasePath: string): Promise<string> {
    const journalTable = await runSqlite(
        databasePath,
        "SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name = '__drizzle_migrations';",
    );
    if (journalTable === "0") {
        return "no __drizzle_migrations table; baseline skipped";
    }

    const recorded = Number(
        await runSqlite(
            databasePath,
            "SELECT count(*) FROM __drizzle_migrations;",
        ),
    );
    if (recorded > 0) {
        return `copied journal already records ${recorded} migration(s); left unchanged`;
    }

    const journal = await readJournal();
    let firstPending = -1;
    for (let index = 0; index < journal.length; index++) {
        const path = `${DRIZZLE_DIR}/${journal[index].tag}.sql`;
        if (await migrationApplies(databasePath, path)) {
            firstPending = index;
            break;
        }
    }

    if (firstPending === 0) {
        return "schema is empty; nothing baselined and every migration is pending";
    }

    const baselineIndex = firstPending === -1
        ? journal.length - 1
        : firstPending - 1;
    const entry = journal[baselineIndex];
    const hash = await sha256Hex(
        await Deno.readTextFile(`${DRIZZLE_DIR}/${entry.tag}.sql`),
    );
    await runSqlite(
        databasePath,
        `INSERT INTO __drizzle_migrations (id, hash, created_at) VALUES (1, '${hash}', ${entry.when});`,
    );

    const pending = journal.slice(baselineIndex + 1).map((item) => item.tag);
    const detail = pending.length > 0
        ? `db:migrate will apply ${pending.join(", ")}`
        : "no migrations pending";
    return `journal baselined at ${entry.tag}; ${detail}`;
}

const [sourceNameArg, copyNameArg, ...extraArgs] = Deno.args;
if (extraArgs.length > 0) usage();
const sourceName = validateName(sourceNameArg, "Turso database name");
const copyName = validateName(copyNameArg, "Local copy name");
const destination = `${LOCAL_DB_DIR}/${copyName}.db`;

await requireCommand("turso", ["--version"]);
await requireCommand("sqlite3", ["--version"]);
await Deno.mkdir(LOCAL_DB_DIR, { recursive: true, mode: 0o700 });
await Deno.chmod(LOCAL_DB_DIR, 0o700);

try {
    await Deno.stat(destination);
    throw new Error(
        `Local copy already exists: ${destination}. Choose a new name; this tool never overwrites copies.`,
    );
} catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
}

const temporaryPath = await Deno.makeTempFile({
    dir: LOCAL_DB_DIR,
    prefix: `.${copyName}-`,
    suffix: ".db",
});
await Deno.chmod(temporaryPath, 0o600);

try {
    const turso = new Deno.Command("turso", {
        args: ["db", "shell", sourceName, ".dump"],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
    }).spawn();
    const sqlite = new Deno.Command("sqlite3", {
        args: ["-batch", "-bail", temporaryPath],
        stdin: "piped",
        stdout: "piped",
        stderr: "piped",
    }).spawn();

    const tursoStderrPromise = new Response(turso.stderr).text();
    const sqliteStdoutPromise = new Response(sqlite.stdout).text();
    const sqliteStderrPromise = new Response(sqlite.stderr).text();
    let pipeError: unknown;
    try {
        await turso.stdout.pipeTo(sqlite.stdin);
    } catch (error) {
        pipeError = error;
    }

    const [tursoStatus, sqliteStatus, tursoStderr, sqliteStdout, sqliteStderr] =
        await Promise.all([
            turso.status,
            sqlite.status,
            tursoStderrPromise,
            sqliteStdoutPromise,
            sqliteStderrPromise,
        ]);

    if (!tursoStatus.success) {
        throw new Error(
            tursoStderr.trim() ||
                `Turso export failed with exit code ${tursoStatus.code}.`,
        );
    }
    if (pipeError) {
        throw new Error(
            `Could not stream the Turso dump locally: ${pipeError}`,
        );
    }
    if (!sqliteStatus.success) {
        throw new Error(
            sqliteStderr.trim() ||
                `SQLite import failed with exit code ${sqliteStatus.code}.`,
        );
    }
    if (sqliteStdout.trim()) {
        console.warn(sqliteStdout.trim());
    }

    const integrity = await runSqlite(temporaryPath, "PRAGMA integrity_check;");
    if (integrity !== "ok") {
        throw new Error(`SQLite integrity check failed: ${integrity}`);
    }

    const foreignKeyErrors = await runSqlite(
        temporaryPath,
        "PRAGMA foreign_key_check;",
    );
    if (foreignKeyErrors) {
        throw new Error(`SQLite foreign-key check failed: ${foreignKeyErrors}`);
    }

    const tableCount = await runSqlite(
        temporaryPath,
        "SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%';",
    );
    const fileInfo = await Deno.stat(temporaryPath);
    const baseline = await baselineJournal(temporaryPath);

    // Linking publishes the completed file atomically and fails rather than
    // replacing a copy created by another process after the earlier check.
    await Deno.link(temporaryPath, destination);
    await Deno.chmod(destination, 0o600);

    console.log(`Created local database copy: ${destination}`);
    console.log(
        `Integrity: ok; foreign keys: ok; tables: ${tableCount}; size: ${fileInfo.size} bytes.`,
    );
    console.log(`Migrations: ${baseline}.`);
    console.log(
        "The export is local-only. Point app commands at this file and clear TURSO_AUTH_TOKEN before experimenting.",
    );
} finally {
    await removeIfPresent(temporaryPath);
    await removeIfPresent(`${temporaryPath}-journal`);
    await removeIfPresent(`${temporaryPath}-wal`);
    await removeIfPresent(`${temporaryPath}-shm`);
}
