# FTB România

SvelteKit frontend and first-party CMS for the Federația Tinerilor Basarabeni.
Public content is served from the Turso database through
`src/lib/server/queries/`; WordPress remains only as a legacy auth/media
provider and a one-time migration source.

## Requirements

- [Nix](https://nixos.org) with flakes enabled. `nix develop` provides Deno,
  Node, the Svelte language server, and `alejandra`.
- The Deno version is pinned in [`.dvmrc`](.dvmrc) and used by CI and the
  container build. `deno task check:versions` verifies they agree.

## Setup

```sh
nix develop
cp .env.example .env      # fill in credentials
deno task db:migrate      # local SQLite via TURSO_DATABASE_URL="file:local.db"
deno task dev
```

## Commands

| Command | What it does |
| --- | --- |
| `deno task dev` | Development server, with `.env` loaded |
| `deno task build` | Production build |
| `deno task preview` | Preview the production build |
| `deno task check` | `svelte-check` type checking |
| `deno task check:versions` | Toolchain version consistency |
| `deno task db:*` | Migrations, seeds, and one-time imports |

`package.json` scripts delegate to the same tasks, so `npm run dev` behaves
identically; `deno task` is the documented entry point.

## Deployment

See [docs/deployment.md](docs/deployment.md) for the container baseline and
[docs/boundaries-and-migration.md](docs/boundaries-and-migration.md) for the
runtime, media, and CMS boundaries. Contributor conventions are in
[AGENTS.md](AGENTS.md).
