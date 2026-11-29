// Creates the first admin ("owner") account without going through the public
// site. This is the recommended way to bootstrap a production database: it
// runs on the server against the configured database, so `/setup` never has to
// be reachable through the proxy.
//
//   read -rs OWNER_PASSWORD && printf '%s' "$OWNER_PASSWORD" \
//     | deno task user:create-owner --username yehoslav \
//         --display-name "Rudenco Yehoslav" --password-stdin
//
//   deno task user:create-owner --username yehoslav --display-name "..." --force
//
// Without --force it refuses once an admin who can log in exists, and it claims
// an existing passwordless account with the same username instead of creating a
// duplicate. `--password` is accepted for automation; prefer stdin so the
// password does not end up in the shell history.

import { createInterface } from "node:readline/promises";
import { createOwner, hasLoginCapableAdmin } from "../lib/server/auth.ts";
import { getClient } from "../lib/server/db.ts";
import { validatePassword, validateUsername } from "../lib/server/users.ts";

function usage(message?: string): never {
    if (message) console.error(`${message}\n`);
    console.error(
        [
            "Usage: deno task user:create-owner --username <name> [options]",
            "",
            "  --username <name>     Account username (required)",
            "  --display-name <name> Display name (defaults to the username)",
            "  --email <address>     Optional email",
            "  --password <value>    Password (prefer --password-stdin)",
            "  --password-stdin      Read the password from stdin",
            "  --force               Replace/promote an existing account",
        ].join("\n"),
    );
    process.exit(2);
}

function parseArgs(args: string[]) {
    const options = {
        username: "",
        displayName: "",
        email: "",
        password: "",
        passwordStdin: false,
        force: false,
    };

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const next = () => {
            const value = args[++index];
            if (!value) usage(`Missing value for ${arg}`);
            return value;
        };
        if (arg === "--username") options.username = next();
        else if (arg === "--display-name") options.displayName = next();
        else if (arg === "--email") options.email = next();
        else if (arg === "--password") options.password = next();
        else if (arg === "--password-stdin") options.passwordStdin = true;
        else if (arg === "--force") options.force = true;
        else usage(`Unknown argument: ${arg}`);
    }

    if (!options.username) usage("Pass --username for the owner account.");
    return options;
}

async function readStdin(): Promise<string> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of process.stdin) {
        chunks.push(
            typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk,
        );
    }
    return new TextDecoder().decode(concat(chunks)).replace(/\r?\n$/, "");
}

function concat(chunks: Uint8Array[]): Uint8Array {
    const total = chunks.reduce((size, chunk) => size + chunk.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

async function promptVisible(label: string): Promise<string> {
    const readline = createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    try {
        return await readline.question(label);
    } finally {
        readline.close();
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2));

    const username = options.username.trim().toLowerCase();
    const usernameError = validateUsername(username);
    if (usernameError) usage(usernameError);

    let password = options.password;
    if (options.passwordStdin) password = await readStdin();
    else if (!password) {
        password = await promptVisible(
            "Parolă (vizibilă; folosește --password-stdin pentru input ascuns): ",
        );
    }

    const passwordError = validatePassword(password);
    if (passwordError) usage(passwordError);

    if (!options.force && (await hasLoginCapableAdmin())) {
        console.error(
            "Există deja un administrator care se poate autentifica. Folosește --force pentru a-l înlocui.",
        );
        process.exit(1);
    }

    const result = await createOwner({
        username,
        displayName: options.displayName,
        email: options.email || null,
        password,
        force: options.force,
    });

    if (!result.ok) {
        console.error(
            result.reason === "username-taken"
                ? `Există deja un cont cu utilizatorul „${username}” și o parolă setată.`
                : "Există deja un administrator care se poate autentifica.",
        );
        process.exit(1);
    }

    console.log(
        `Cont de proprietar creat: ${result.user.username} (${result.user.displayName}).`,
    );
}

try {
    await main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
} finally {
    await getClient().close();
}
