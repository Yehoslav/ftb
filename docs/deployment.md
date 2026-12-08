# Container deployment baseline

The default container baseline runs the existing FTB app only. It does not
change the CMS, Turso, WordPress authentication, or WordPress media operations.
An opt-in Atlas profile is available for staging, separately version-pinned
from the FTB app; it must be configured and rehearsed before enabling Atlas
uploads.

## Build and run locally

Build the app image from the repository root:

```sh
docker build -t ghcr.io/yehoslav/ftb:local .
cp versions.env.example versions.env
```

Replace the example `FTB_VERSION` with `local`, copy `.env.example` to `.env`,
and set the required values for the environment. Set `PUBLIC_DEMO=1` in `.env`
for colleague-facing staging; build with `--build-arg PUBLIC_DEMO=1` as well
if the rendered robots meta tag is needed. Keep `.env` private; it contains
credentials and secrets. Then run:

```sh
docker compose --env-file versions.env up -d
docker compose --env-file versions.env ps
curl -fsS http://127.0.0.1:3200/healthz
curl -fsS http://127.0.0.1:3200/api/health
```

`/healthz` is a liveness check and does not depend on Turso. `/api/health` is
the Deployd application probe: it returns `200` only when the app can reach its
content database, otherwise it returns a generic `503` without exposing
database details. The Compose healthcheck uses liveness; Deployd can use
`/api/health` as its release gate.

## Public origin

`@deno/svelte-adapter` 0.2.2 and later read `ORIGIN` at startup and rewrite every
request URL to that origin. Set it whenever the public scheme or host differs
from what the app sees — the normal case behind an HTTPS-terminating proxy:

```dotenv
ORIGIN="https://ftbromania.ro"
```

This is what makes SvelteKit's CSRF check pass: the browser sends
`Origin: https://ftbromania.ro`, and the app compares it with the rewritten
request origin. It also makes `page.url.origin` correct for canonical metadata
and share links. Without it, the app uses the URL Deno builds from the `Host`
header — `http://` behind a plain-HTTP proxy — which does not match the
browser's `https://` origin.

Leave `ORIGIN` empty for local development. Do not rewrite the `Origin` header
in the proxy and do not set `kit.csrf.trustedOrigins`; `ORIGIN` is the single
trusted value. Because the app treats every request as arriving at `ORIGIN`,
keep the app port on loopback (Compose publishes `127.0.0.1:3200`) and never
expose it directly.

## Toolchain versions

`.dvmrc` is the single source of truth for the Deno version:

- CI installs it with `denoland/setup-deno`'s `deno-version-file: .dvmrc`.
- The Dockerfile defaults `ARG DENO_VERSION` to the same value, and CI passes
  `DENO_VERSION` as a build argument, so the image is built with the exact
  version CI type-checked.
- `nix develop` provides Deno from the locked `nixpkgs` input.

`deno task check:versions` fails when those disagree, including when the Deno
running the task is not the pinned one — which is how a `nixpkgs` bump that
moves Deno shows up. Run it after changing `.dvmrc`, the Dockerfile, or
`flake.lock`. Bump `.dvmrc` and the Dockerfile together, then run
`nix flake update` and confirm `nix develop` reports the same version.

Node is not used to build or serve the app; Deno resolves npm packages itself.
The dev shell keeps Node (and `package.json` declares `engines.node`) only for
`node_modules/.bin` scripts run by hand.

CI installs the upstream Deno binary and the dev shell uses the nixpkgs build of
the same version. They are separate artifacts, so `check:versions` is what keeps
them aligned; run `nix flake check` too when `flake.nix` changes.

## VPS layout and secrets

Keep the checkout/Compose project directory stable, for example
`/srv/ftb/`. Store `versions.env` and `.env` in that directory with
operator-only permissions. `versions.env` contains image pins and is managed by
Deployd; `.env` contains application secrets and stays outside version control.
Do not put secrets in image tags, Compose labels, or the Deployd request queue.

The app listens on container port `8000`, published only to the host loopback
on port `3200`. The reverse proxy should send FTB requests to
`127.0.0.1:3200` and set `ORIGIN` in `.env` to the public origin. Turso remains
external: the app applies pending Drizzle migrations at startup (the `init`
server hook, before the first request), but this Compose project does not back
up or roll back the content database.

## Deployd trial

The GitHub Actions workflow builds and publishes images to
`ghcr.io/yehoslav/ftb` on `master` pushes and version-tag pushes. Commit
versions are tagged `sha-<full-commit>`, so staging can pin an immutable build;
version tags are also published as their exact tag name. Pull requests build
but do not publish.

Use the `ftb` Compose project and the `app` service. Bootstrap Deployd with:

```sh
deployd project add ftb /srv/ftb \
  --project ftb \
  --compose compose.yaml \
  --versions-file versions.env \
  --env-file .env \
  --default app
deployd status ftb
deployd plan ftb
```

This baseline has no FTB queue writer or daemon cutover yet, so keep existing
deployment operations authoritative. Add and trial the single queue writer
before enabling Deployd's daemon as the release path. Do not make Deployd
authoritative until a staging deploy, failed-health rollback, and manual
rollback have been rehearsed.

The app applies pending migrations at startup, so a Deployd rollout brings the
database schema up to date without an operator shell on the server. Generate
those migrations with `deno task db:generate` and commit them; never use
`drizzle-kit push` (`deno task db:push`) against a database the app migrates —
it changes the schema without recording `__drizzle_migrations`, and the next
startup replays old migrations against the new schema and fails. When the
database has a schema but its `__drizzle_migrations` is empty or behind (a
restored dump, a copy from another server), startup records the newest
committed snapshot that matches the live tables and columns before migrating;
when nothing matches it fails and points at `deno task db:baseline <tag>`. If
the migration fails, the `init` hook fails and the server does not answer: the
container stays unhealthy and Deployd rolls the image back. Because that
automatic step can run destructive migrations, take and verify a database
backup before shipping any schema change that is not backward-compatible, and
keep its recovery procedure separate from Deployd. Image rollback does not undo
a Turso migration.

## Atlas and WordPress media

The FTB server adapter supports the published `@atlas-media/client`. Atlas is
an opt-in Compose profile so the existing app-only deployment remains unchanged.
The Atlas image has its own version pin in `versions.env`; its named volume
stores both the SQLite database and media files.

The app pins `@atlas-media/client` `0.2.x`, which requires the Atlas API marker
`2` (`0.1.0-alpha.5` or newer). Keep `ATLAS_VERSION` at `0.1.0-alpha.5` or later
for this app image; the media adapter refuses a readiness response from an older
Atlas. Alpha.5 seeds its first stored API token from `ATLAS_API_TOKEN` on the
first start and stores only its hash afterwards, so keep the existing
`atlas.env` in place for the upgrade. Later starts may omit the variable, and
token rotation happens through `/api/v1/tokens`.

For staging, copy `atlas.env.example` to the private `atlas.env` file and set
its token to the same value as `ATLAS_API_TOKEN` in the app's `.env`. Keep both
files operator-only. Every non-secret setting lives in the committed
`atlas.toml`; the container reads it through `ATLAS_CONFIG=/etc/atlas/atlas.toml`
and mounts the file read-only. The FTB container reaches Atlas at
`http://atlas:3000`; host-run local development should override `ATLAS_API_URL`
to `http://127.0.0.1:3001`.

Start the staging stack with the Atlas profile:

```sh
docker compose --env-file versions.env \
  --profile atlas up -d app atlas
docker compose --env-file versions.env \
  --profile atlas ps
curl -fsS http://127.0.0.1:3001/readyz
```

Atlas generates WebP renditions only, configured by
`rendition_formats = ["webp"]` in the committed `atlas.toml`. Uploads may still
be JPEG, PNG, JXL or HEIC; Atlas converts them to WebP. Existing assets keep
the renditions they already have until each asset is re-rendered
(`POST /api/v1/images/{id}/renditions`), and `/readyz` reports the active set
under `formats`. Recreate the container after changing `atlas.toml`
(`up -d --force-recreate atlas`) so the new value is applied.

Before deploying an app image that includes the Atlas registry column, apply
Drizzle migration `0006_complex_kulan_gath` to the **staging** Turso database.
The app writes `atlas_id` in the media registry even when WordPress remains the
selected provider. Back up the target database first and explicitly verify the
staging database URL.

The staging database already contains the earlier migrations, but its
`__drizzle_migrations` journal is empty, so `drizzle-kit migrate` would replay
them and fail. Record the newest migration already reflected in the schema
before migrating. Check the journal first; this insert must run once:

```sh
turso db shell <staging-db> "select count(*) from __drizzle_migrations;"
turso db shell <staging-db> \
  "insert into __drizzle_migrations (id, hash, created_at) values (1, '$(sha256sum drizzle/0005_messy_toad.sql | cut -d' ' -f1)', 1789039690281);"
turso db shell <staging-db> "select count(*) from __drizzle_migrations;"
```

Then apply the pending migration:

```sh
deno run -A --env-file=.env.staging npm:drizzle-kit migrate
```

Verify `atlas_id` exists in `PRAGMA table_info(media)` before starting the new
app image. Do not use the production `.env` for this staging migration.

Atlas's API port is bound to host loopback only. Configure the staging HTTPS
reverse proxy to route public `/media/` requests to `http://127.0.0.1:3001`,
preserving path case. Do not proxy `/api/v1/`, `/healthz`, or `/readyz`; the API
and its bearer token must remain private.

Media paths are stored relative to the site origin (`/media/{id}/w720?g=1`) in
the registry, post content, galleries and srcset strings, so one database can
move between a dev machine and a server. `ATLAS_MEDIA_URL` stays empty on a
deployed instance; the dev server proxies `/media` to Atlas the same way
(`vite.config.ts`). A database that was filled while `ATLAS_MEDIA_URL` pointed
at a host origin — a copied dev database is the usual case — still carries those
absolute URLs; rewrite them in place:

```sh
deno task media:normalize-urls --dry-run   # counts per table/column
deno task media:normalize-urls             # strips the origin
```

On a server without the checkout, pipe the same script into the app container:
`docker compose exec -T app deno run -A - < scripts/media-normalize-urls.ts`.

Before enabling Atlas uploads, confirm the Atlas health check is healthy, the
media route returns public assets, and a backup/restore rehearsal covers both
the database and files on `atlas-data`.

Atlas is the only media provider. Accepted image/document formats are stored in
Atlas; unsupported formats fail with a clear error instead of falling back to
another provider. A connection, readiness, or compatibility failure is reported
rather than silently switching storage. Deleting media moves the Atlas asset to
its trash; `/admin/media/trash` restores it with the same asset ID, so public
`/media/...` URLs keep working. Pinned assets are skipped by Atlas's purge and
survive the retention window. Each asset has a detail page
(`/admin/media/<id>`) with its usage, CMS and Atlas metadata, rendition
inventory, and quick actions (pin, trash/restore, missing-rendition refresh,
alt/caption editing). A registry row whose Atlas asset is missing or purged can
be removed from that page or from the trash view; the action warns when content
still references it.

Existing WordPress media was copied into Atlas and never moved or deleted. The
`media` registry keeps the WP media ID → Atlas asset ID mapping. WordPress
originals and delivery remain available as a safety net during the reliability
period; do not purge them as part of cutover.

## Backing up Atlas and the app database

Atlas owns media bytes; the app database owns the `media` registry that points
at Atlas asset IDs. A useful backup therefore pairs both halves from the same
moment. `scripts/atlas-backup.py` (Python 3 standard library only) drives
Atlas's first-party backup API and snapshots the local SQLite database into one
transferable backup set:

```
backups/atlas-backup-<utc>/
├── atlas.tar        # Atlas bundle: atlas.sqlite3 + assets/ + trash/
├── app-db.sqlite3   # consistent VACUUM-style snapshot of the app database
├── manifest.json    # sizes, SHA-256, timestamps for both halves
└── SHA256SUMS       # verify with: sha256sum -c SHA256SUMS
```

The database is snapshotted **before** Atlas, so the bundle can only contain
extra assets, never miss one the database references. On restore, Atlas is
applied first, then the database is installed, so every `atlas_id` resolves.
Atlas preserves asset IDs, so public `/media/...` URLs stay stable.

The token and URL come from `--token`/`--url`, then `ATLAS_API_TOKEN`/
`ATLAS_API_URL`, then the nearest `atlas.env`. The default URL is
`http://127.0.0.1:3001`.

### Dev machine → test server

On the source machine, create the set (full bundle by default):

```sh
./scripts/atlas-backup.py backup
# optional: a smaller set without renditions
./scripts/atlas-backup.py backup --shallow
```

Atlas stores a bundle inside its own volume while it is created; the script
deletes that stored copy after a verified download unless `--keep-remote` is
given. Transfer the **whole set directory** with Transfer Kitty (or any
transfer tool), then on the test server, with the app stopped so nothing holds
the database open:

```sh
docker compose stop app
./scripts/atlas-backup.py restore backups/atlas-backup-<utc> \
  --db /srv/ftb/data/ftb.sqlite3
docker compose start app
```

`restore` verifies the checksums and the SQLite integrity, uploads and
validates the Atlas bundle without changing anything, and only applies after
the interactive `restore` confirmation (or `--yes`). Use `--validate-only` to
stop before the swap and keep the upload ID for a later `apply`.

The Compose stack mounts `./data` at `/data` in the app container, so a test
server that is not on Turso uses that host directory as its database. Set:

```sh
# .env on the test server
TURSO_DATABASE_URL="file:/data/ftb.sqlite3"
TURSO_AUTH_TOKEN=""
ORIGIN="https://<public-test-host>"
```

and restore to the matching host path `/srv/ftb/data/ftb.sqlite3` (Compose is
run from `/srv/ftb`). Create `data/` once and give it to the container user:

```sh
mkdir -p /srv/ftb/data
sudo chown 1993:1993 /srv/ftb/data
```

The app container runs as the `deno` user (UID/GID `1993`), so the database
file must be readable and writable by that user. After a restore on the host:

```sh
sudo chown 1993:1993 /srv/ftb/data/ftb.sqlite3
```

The script refuses to overwrite a database whose `-wal` file is non-empty,
because that usually means the app is still running; `--force` overrides it
only when you are certain. `--skip-db` restores Atlas alone, `--db-only`
replaces only the database, and `--atlas-only` on `backup` skips the database
entirely. A remote `libsql://`/Turso URL is rejected: back up Turso with its own
tooling and do not mix it with a local-file restore.

Run `./scripts/atlas-backup.py status` to check readiness and stored bundles,
and `list` / `delete <id>` to manage bundles Atlas still holds.

### Admin UI: import a set from another server

`/admin/backup` creates, lists, downloads, restores and deletes sets stored in
`BACKUP_DIR` (default `backups/`; Compose sets `/data/backups` so sets live on
the host-mounted data volume and survive container recreation). A set downloaded from another server with
„Descarcă toate” can be uploaded back through the same page; the tar is streamed
to disk (bounded by `BACKUP_UPLOAD_MAX_BYTES`, 8 GiB by default), extracted with
only the known set files, and verified against the manifest's SHA-256 values
before it is registered.

Manifests since format 2 record `app.version` (`FTB_VERSION`), the applied
Drizzle migration count and timestamp, and Atlas `version`/`api`/`schema_version`
plus its rendition widths and formats. Restoring a DB whose migration state
differs from the running app is refused in both directions: migrate the backup
with the appropriate tooling first. Older manifests without this metadata are
shown as `legacy` and require an explicit acknowledgement before restore. Atlas
configuration drift (widths/formats) is reported as a warning, not a refusal.

Cloudflare in front of the admin area is planned separately; see
`docs/cloudflare.md` for the ordered steps and the origin-lockdown prerequisite.
