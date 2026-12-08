/**
 * Baseline a database whose migration journal is empty or behind its schema,
 * so `db:migrate` (and the startup migration) can continue from the right
 * point. Matches the live tables and columns against the committed snapshots
 * and writes nothing but the journal row.
 *
 *   deno task db:baseline                # match the schema to a snapshot
 *   deno task db:baseline 0009_post_tags  # explicit when it has drifted
 */
import { createClient } from "@libsql/client";
import {
    baselineMigrations,
    migrationsFolder,
} from "../src/lib/server/migrations.ts";

const url = process.env.TURSO_DATABASE_URL ?? "file:local.db";
const authToken = process.env.TURSO_AUTH_TOKEN;
const client = createClient(authToken ? { url, authToken } : { url });

try {
    const result = await baselineMigrations(
        client,
        migrationsFolder(),
        Deno.args[0],
    );
    if (result.baselined) {
        console.log(
            `Jurnal marcat la ${result.tag}. În așteptare: ${
                result.pending.join(", ") || "niciuna"
            }.`,
        );
    } else if (result.pending.length === 0) {
        console.log("Jurnalul este deja la zi; nimic de făcut.");
    } else {
        console.log(
            `Fără baseline. În așteptare: ${result.pending.join(", ")}.`,
        );
    }
} finally {
    client.close();
}
