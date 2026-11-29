/// <reference lib="deno.ns" />

// One-off conversion of legacy HTML content into Editor.js block JSON.
//
//   deno task content:to-blocks --db .local-db/<copy>.db            # dry run
//   deno task content:to-blocks --db .local-db/<copy>.db --apply
//   deno task content:to-blocks --db .local-db/<copy>.db --only platforme-digitale
//
// Reads posts.content and pages.content rows that do not parse as a block
// document, converts them, and (with --apply) writes the JSON back. Nothing is
// written on a dry run. The remote database is never touched: only a local
// SQLite file is accepted, and --sql-out can emit the statements for a manual
// push.
//
// Every row is verified before it is written: text must survive, the image
// count must match, and the block text must contain only tags Editor.js keeps
// when it sanitizes a save. A failing row aborts the run instead of producing
// content that would lose data on the next edit.

import { htmlToBlocks } from "./lib/html-to-blocks.ts";
import { blocksToHtml } from "../src/lib/editorjsConvert.ts";

const TABLES = ["posts", "pages"] as const;

const ALLOWED_TEXT_TAGS = new Set([
    "b",
    "strong",
    "i",
    "em",
    "u",
    "s",
    "mark",
    "code",
    "br",
    "a",
]);

interface Row {
    id: number;
    slug: string;
    content: string;
}

function usage(message?: string): never {
    if (message) console.error(`${message}\n`);
    console.error(
        [
            "Usage: deno task content:to-blocks --db <path> [options]",
            "",
            "  --db <path>        SQLite database to convert (required)",
            "  --table <name>     Only posts or pages (default: both)",
            "  --only <slug>      Only this slug",
            "  --apply            Write the converted JSON (default: dry run)",
            "  --sql-out <path>   Write the UPDATE statements to a file",
        ].join("\n"),
    );
    Deno.exit(2);
}

function parseArgs(args: string[]) {
    let db = "";
    let table = "";
    let only = "";
    let apply = false;
    let sqlOut = "";

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const next = () => {
            const value = args[++index];
            if (!value) usage(`Missing value for ${arg}`);
            return value;
        };
        if (arg === "--db") db = next();
        else if (arg === "--table") table = next();
        else if (arg === "--only") only = next();
        else if (arg === "--apply") apply = true;
        else if (arg === "--sql-out") sqlOut = next();
        else usage(`Unknown argument: ${arg}`);
    }

    if (!db) usage("Pass --db with the database to convert.");
    if (table && !(TABLES as readonly string[]).includes(table)) {
        usage(`--table must be one of: ${TABLES.join(", ")}`);
    }
    if (/^(libsql|http|https):/i.test(db)) {
        usage("Only a local SQLite file can be converted.");
    }
    return { db, table, only, apply, sqlOut };
}

async function runSqlite(
    databasePath: string,
    sql: string,
): Promise<Record<string, unknown>[]> {
    const result = await new Deno.Command("sqlite3", {
        args: ["-readonly", "-json", databasePath, sql],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
    }).output();

    const stdout = new TextDecoder().decode(result.stdout).trim();
    const stderr = new TextDecoder().decode(result.stderr).trim();
    if (!result.success) {
        throw new Error(stderr || `sqlite3 failed: ${sql.slice(0, 80)}`);
    }
    if (!stdout) return [];
    return JSON.parse(stdout) as Record<string, unknown>[];
}

async function applySqlite(databasePath: string, sql: string): Promise<void> {
    const child = new Deno.Command("sqlite3", {
        args: ["-batch", "-bail", databasePath],
        stdin: "piped",
        stdout: "piped",
        stderr: "piped",
    }).spawn();

    const writer = child.stdin.getWriter();
    await writer.write(new TextEncoder().encode(sql));
    await writer.close();

    const stderrPromise = new Response(child.stderr).text();
    const status = await child.status;
    const stderr = (await stderrPromise).trim();
    if (!status.success) {
        throw new Error(stderr || "sqlite3 write failed");
    }
}

/** Visible text, ignoring markup and the style/script bodies. */
function textOf(html: string): string {
    return html
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&[a-z#0-9]+;/gi, " ")
        .replace(/[\s\u00a0\u200b]+/g, " ")
        .trim();
}

function countImages(html: string): number {
    return (html.match(/<img\b/gi) ?? []).length;
}

function collectText(
    blocks: Array<{ type: string; data: Record<string, unknown> }>,
): string[] {
    const texts: string[] = [];
    const visitItem = (item: unknown) => {
        if (typeof item === "string") {
            texts.push(item);
            return;
        }
        if (!item || typeof item !== "object") return;
        const node = item as { content?: unknown; items?: unknown };
        if (typeof node.content === "string") texts.push(node.content);
        if (Array.isArray(node.items)) node.items.forEach(visitItem);
    };

    for (const block of blocks) {
        const data = block.data;
        if (typeof data.text === "string") texts.push(data.text);
        if (Array.isArray(data.items)) data.items.forEach(visitItem);
        if (Array.isArray(data.content)) {
            for (const row of data.content) {
                if (Array.isArray(row)) {
                    for (const cell of row) {
                        if (typeof cell === "string") texts.push(cell);
                    }
                }
            }
        }
    }
    return texts;
}

/** Tags the editor's sanitizer would strip from block text. */
function sanitizerIssues(
    blocks: Array<{ type: string; data: Record<string, unknown> }>,
): string[] {
    const issues: string[] = [];
    for (const text of collectText(blocks)) {
        for (const match of text.matchAll(/<\/?([a-z0-9]+)\b/gi)) {
            const tag = match[1].toLowerCase();
            if (!ALLOWED_TEXT_TAGS.has(tag)) {
                issues.push(`unsupported tag <${tag}>`);
            }
        }
        if (/<img\b/i.test(text)) issues.push("image inside block text");
        if (/\sstyle\s*=/i.test(text)) issues.push("style attribute");
    }
    return [...new Set(issues)];
}

const options = parseArgs(Deno.args);

try {
    await Deno.stat(options.db);
} catch {
    usage(`Database not found: ${options.db}`);
}

const tables = options.table ? [options.table] : [...TABLES];

console.log(`Database: ${options.db}`);
console.log(
    options.apply ? "Mode: APPLY" : "Mode: dry run (pass --apply to write)",
);

const statements: string[] = [];
const failures: string[] = [];
let converted = 0;
let skipped = 0;

for (const table of tables) {
    const exists = await runSqlite(
        options.db,
        `SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name = '${table}';`,
    );
    if (Number(exists[0]?.n ?? 0) === 0) {
        console.log(`\n${table}: table missing, skipped`);
        continue;
    }

    const where = [
        "content IS NOT NULL",
        "trim(content) <> ''",
        "trim(content) NOT LIKE '{%'",
    ];
    if (options.only) {
        where.push(`slug = '${options.only.replace(/'/g, "''")}'`);
    }

    const rows = await runSqlite(
        options.db,
        `SELECT id, slug, content FROM "${table}" WHERE ${
            where.join(" AND ")
        } ORDER BY id;`,
    ) as unknown as Row[];

    console.log(`\n${table}: ${rows.length} legacy HTML row(s)`);

    for (const row of rows) {
        const { data, warnings } = htmlToBlocks(row.content);
        const rendered = blocksToHtml(data);
        const before = textOf(row.content);
        const after = textOf(rendered);
        const ratio = before.length === 0 ? 1 : after.length / before.length;
        const imagesBefore = countImages(row.content);
        const imagesAfter = countImages(rendered);
        const issues = sanitizerIssues(data.blocks);

        const ok = ratio >= 0.97 && imagesAfter === imagesBefore &&
            issues.length === 0;

        const types = data.blocks.reduce<Record<string, number>>(
            (acc, block) => {
                acc[block.type] = (acc[block.type] ?? 0) + 1;
                return acc;
            },
            {},
        );

        console.log(
            `${ok ? "  ok" : "  !!"} ${row.slug.slice(0, 38).padEnd(38)} ` +
                `blocks=${String(data.blocks.length).padStart(3)} ` +
                `text=${(ratio * 100).toFixed(1)}% ` +
                `img=${imagesBefore}->${imagesAfter}`,
        );
        console.log(
            `       ${
                Object.entries(types).map(([type, n]) => `${type}:${n}`).join(
                    " ",
                )
            }`,
        );
        for (const warning of warnings) console.log(`       warn: ${warning}`);
        for (const issue of issues) console.log(`       issue: ${issue}`);

        if (!ok) {
            failures.push(`${table}.${row.slug}`);
            continue;
        }

        converted++;
        if (options.apply) {
            const json = JSON.stringify(data);
            statements.push(
                `UPDATE "${table}" SET content = '${
                    json.replace(/'/g, "''")
                }' WHERE id = ${row.id};`,
            );
        }
    }

    skipped += rows.filter((row) =>
        failures.includes(`${table}.${row.slug}`)
    ).length;
}

console.log(
    `\nConverted: ${converted}, failed: ${failures.length}, skipped: ${skipped}`,
);
if (failures.length > 0) {
    console.error(`\nRefusing to write. Payload would lose data for:`);
    for (const failure of failures) console.error(`  - ${failure}`);
    Deno.exit(1);
}

if (!options.apply) {
    console.log("Nothing written. Re-run with --apply to convert.");
    Deno.exit(0);
}
if (converted === 0) {
    console.log("Nothing to convert: no legacy HTML rows found.");
    Deno.exit(0);
}

if (options.sqlOut) {
    await Deno.writeTextFile(
        options.sqlOut,
        `BEGIN;\n${statements.join("\n")}\nCOMMIT;\n`,
    );
    console.log(`SQL written to ${options.sqlOut}`);
}

await applySqlite(
    options.db,
    `BEGIN;\n${statements.join("\n")}\nCOMMIT;\n`,
);
console.log(`Applied ${statements.length} row(s).`);
