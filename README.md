# FTB România

SvelteKit frontend and first-party CMS for the Federația Tinerilor Basarabeni.
Public content is served from the Turso database through
`src/lib/server/queries/`; admin auth is local and media is stored in Atlas.
WordPress has been retired from the runtime.

## Requirements

- [Nix](https://nixos.org) with flakes enabled. `nix develop` provides Deno,
  Node, SQLite, the Turso CLI, the Svelte language server, and `alejandra`.
- The Deno version is pinned in [`.dvmrc`](.dvmrc) and used by CI and the
  container build. `deno task check:versions` verifies they agree.

## Setup

```sh
nix develop
cp .env.example .env      # fill in credentials
deno task dev            # applies pending DB migrations at startup
```

## Local copies of Turso

Do not point experiments at the remote Turso database. Create a read-only
snapshot as a private local SQLite file, then explicitly select it:

```sh
turso auth login                         # once, if the Turso CLI is not logged in
deno task db:copy:turso REMOTE_DB test-a
TURSO_DATABASE_URL=file:.local-db/test-a.db TURSO_AUTH_TOKEN= deno task dev
```

Create another independent copy with a different name (for example `test-b`).
Copies live under ignored `.local-db/`, are permission-restricted, and are never
overwritten by the helper. Each copy arrives with its migration journal
baselined, so `deno task db:migrate` applies only what is still pending. Details
and local migration commands are in
[docs/local-database.md](docs/local-database.md).

## Commands

| Command                    | What it does                            |
| -------------------------- | --------------------------------------- |
| `deno task dev`            | Development server, with `.env` loaded  |
| `deno task build`          | Production build                        |
| `deno task preview`        | Preview the production build            |
| `deno task check`          | `svelte-check` type checking            |
| `deno task check:versions` | Toolchain version consistency           |
| `deno task db:*`           | Migrations, seeds, and one-time imports |

`package.json` scripts delegate to the same tasks, so `npm run dev` behaves
identically; `deno task` is the documented entry point.

## Deployment

See [docs/deployment.md](docs/deployment.md) for the container baseline and
[docs/boundaries-and-migration.md](docs/boundaries-and-migration.md) for the
runtime, media, and CMS boundaries. Contributor conventions are in
[AGENTS.md](AGENTS.md).
