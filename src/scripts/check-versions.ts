// Checks that every place declaring the Deno version agrees with `.dvmrc`.
//
// `.dvmrc` is the single source of truth: CI reads it through
// `denoland/setup-deno`'s `deno-version-file`, and the Dockerfile takes its
// default from `ARG DENO_VERSION`. This script fails when one of those drifts,
// and when the Deno running the script is a different version (which is how a
// nixpkgs bump in `flake.nix` shows up).
//
//   deno task check:versions
//
// Uses `node:fs` and `process` rather than Deno APIs so `svelte-check` can
// type-check it against the app's Node-compatible configuration.

import { readFileSync } from "node:fs";

const normalize = (version: string) => version.trim().replace(/^v/, "");

const expected = normalize(readFileSync(".dvmrc", "utf8"));
const problems: string[] = [];

const dockerfile = readFileSync("Dockerfile", "utf8");
const pin = dockerfile.match(/^ARG DENO_VERSION=(\S+)$/m);
if (!pin) {
    problems.push("Dockerfile: no `ARG DENO_VERSION=<version>` line");
} else if (normalize(pin[1]) !== expected) {
    problems.push(
        `Dockerfile: ARG DENO_VERSION=${pin[1]}, expected ${expected}`,
    );
}

const workflow = readFileSync(".github/workflows/image.yml", "utf8");
if (!/deno-version-file:\s*\.dvmrc/.test(workflow)) {
    problems.push("workflow: does not read the version from `.dvmrc`");
}
if (/deno-version:\s*v?\d/.test(workflow)) {
    problems.push(
        "workflow: hardcodes a `deno-version`, use `deno-version-file`",
    );
}

// `process.versions.deno` is set when Deno provides Node compatibility; it is
// undefined under Node, where this script never runs.
const running = process.versions.deno;
if (running && normalize(running) !== expected) {
    problems.push(
        `running Deno ${running}, but .dvmrc pins ${expected}; update .dvmrc ` +
            "and the Dockerfile, then re-run `nix flake update` if the dev " +
            "shell is behind",
    );
}

if (problems.length > 0) {
    console.error("Toolchain version mismatch:");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
}

console.log(
    `Deno ${expected} is consistent across .dvmrc, Dockerfile, and CI.`,
);
