/// <reference lib="deno.ns" />

// Rewrite Atlas media URLs that were stored with an origin into site-relative
// `/media/...` paths. A database filled on a dev machine carries
// `http://127.0.0.1:3001/media/...` in the registry, post content, galleries and
// srcset strings; served from a public origin the browser refuses those (local
// network access) or they simply point at the wrong host.
//
//   deno task media:normalize-urls --dry-run
//   deno task media:normalize-urls
//   deno task media:normalize-urls --to=https://media.example.org
//
// Only strings that contain one of the `--from` origins followed by `/media/`
// are touched, so unrelated text is left alone. The default origins are
// `ATLAS_MEDIA_URL` (when set) and the two loopback Atlas addresses.
//
// Run inside the app container on a server without the checkout:
//
//   docker compose exec -T app deno run -A - < scripts/media-normalize-urls.ts

import { createClient } from "@libsql/client";

const ATLAS_PATH = "/media/";

function parseArgs(argv: string[]): {
    dryRun: boolean;
    origins: string[];
    to: string;
} {
    let dryRun = false;
    let to = "";
    const origins: string[] = [];
    for (const arg of argv) {
        if (arg === "--dry-run") {
            dryRun = true;
        } else if (arg.startsWith("--from=")) {
            origins.push(arg.slice("--from=".length));
        } else if (arg.startsWith("--to=")) {
            const value = arg.slice("--to=".length).replace(/\/+$/, "");
            // `--to` is an origin, so a trailing `/media` is a mistake, not a prefix.
            to = value.endsWith(ATLAS_PATH.slice(0, -1))
                ? value.slice(0, -ATLAS_PATH.slice(0, -1).length).replace(
                    /\/+$/,
                    "",
                )
                : value;
        } else {
            console.error(`Argument necunoscut: ${arg}`);
            Deno.exit(2);
        }
    }
    if (origins.length === 0) {
        const configured = process.env.ATLAS_MEDIA_URL?.trim();
        if (configured) origins.push(configured);
        origins.push("http://127.0.0.1:3001", "http://localhost:3001");
    }
    const unique = [
        ...new Set(
            origins.map((origin) => origin.trim().replace(/\/+$/, "")).filter(
                Boolean,
            ),
        ),
    ];
    if (unique.length === 0) {
        console.error("Niciun origin de înlocuit.");
        Deno.exit(2);
    }
    return { dryRun, origins: unique, to };
}

function quote(identifier: string): string {
    return `"${identifier.replace(/"/g, '""')}"`;
}

const { dryRun, origins, to } = parseArgs(Deno.args);
const url = process.env.TURSO_DATABASE_URL ?? "file:local.db";
const authToken = process.env.TURSO_AUTH_TOKEN;
const client = createClient(authToken ? { url, authToken } : { url });

interface Column {
    table: string;
    column: string;
}

try {
    const tables = await client.execute(
        "select name from sqlite_master where type = 'table' " +
            "and name not like 'sqlite_%' and name != '__drizzle_migrations'",
    );
    const columns: Column[] = [];
    for (const row of tables.rows) {
        const table = String(row.name);
        const info = await client.execute(
            `pragma table_info(${quote(table)})`,
        );
        for (const column of info.rows) {
            const type = String(column.type ?? "").toUpperCase();
            if (type && !type.includes("TEXT") && !type.includes("CHAR")) {
                continue;
            }
            columns.push({ table, column: String(column.name) });
        }
    }

    console.log(
        `${dryRun ? "Dry run" : "Rescriere"} în ${url}\n` +
            `Origins: ${origins.join(", ")}\nÎnlocuiesc cu: ${
                to ? `"${to}"` : '"" (cale relativă)'
            }\n`,
    );

    let total = 0;
    const touched: Array<{ column: Column; rows: number }> = [];

    for (const entry of columns) {
        const expression = quote(entry.column);
        const tableName = quote(entry.table);
        let hits = 0;
        for (const origin of origins) {
            const needle = `${origin}${ATLAS_PATH}`;
            const result = await client.execute({
                sql: `select count(*) as n from ${tableName} where instr(${expression}, ?) > 0`,
                args: [needle],
            });
            hits += Number(result.rows[0]?.n ?? 0);
        }
        if (hits === 0) continue;

        if (!dryRun) {
            for (const origin of origins) {
                await client.execute({
                    sql: `update ${tableName} set ${expression} = replace(${expression}, ?, ?) where instr(${expression}, ?) > 0`,
                    args: [
                        `${origin}${ATLAS_PATH}`,
                        `${to}${ATLAS_PATH}`,
                        `${origin}${ATLAS_PATH}`,
                    ],
                });
            }
        }
        touched.push({ column: entry, rows: hits });
        total += hits;
    }

    if (touched.length === 0) {
        console.log("Nicio valoare de rescris.");
    } else {
        for (const item of touched) {
            console.log(
                `  ${item.column.table}.${item.column.column}: ${item.rows} rânduri`,
            );
        }
        console.log(
            `\n${dryRun ? "De rescris" : "Rescrise"}: ${total} rânduri.`,
        );
    }
} finally {
    client.close();
}
