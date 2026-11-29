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
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/api/health
```

`/healthz` is a liveness check and does not depend on Turso. `/api/health` is
the Deployd application probe: it returns `200` only when the app can reach its
content database, otherwise it returns a generic `503` without exposing
database details. The Compose healthcheck uses liveness; Deployd can use
`/api/health` as its release gate.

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
on port `3000`. The existing reverse proxy can continue to send FTB requests to
`127.0.0.1:3000`. Turso remains external: this Compose project does not migrate,
back up, or roll back the content database.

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

Image rollback does not undo a Turso migration. Take and verify a database
backup before any schema change that is not backward-compatible, and keep its
recovery procedure separate from Deployd.

## Atlas and WordPress media

The FTB server adapter supports the published `@atlas-media/client`. Atlas is
an opt-in Compose profile so the existing app-only deployment remains unchanged.
The Atlas image has its own version pin in `versions.env`; its named volume
stores both the SQLite database and media files.

For staging, copy `atlas.env.example` to the private `atlas.env` file and set
its token to the same value as `ATLAS_API_TOKEN` in the app's `.env`. Keep both
files operator-only. The FTB container reaches Atlas at `http://atlas:3000`;
host-run local development should override `ATLAS_API_URL` to
`http://127.0.0.1:3001`.

Start the staging stack with the Atlas profile:

```sh
docker compose --env-file versions.env \
  --profile atlas up -d app atlas
docker compose --env-file versions.env \
  --profile atlas ps
curl -fsS http://127.0.0.1:3001/readyz
```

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
and its bearer token must remain private. `ATLAS_MEDIA_URL=""` makes the app
generate same-origin `/media/...` URLs.

Before enabling Atlas uploads, confirm the Atlas health check is healthy, the
media route returns public assets, and a backup/restore rehearsal covers both
the database and files on `atlas-data`. The service profile does not change the
default media provider; staging must explicitly set `MEDIA_PROVIDER=atlas`.

`MEDIA_PROVIDER=atlas` sends accepted image/document formats to Atlas.
Unsupported formats use WordPress as a compatibility fallback; a connection,
readiness, or compatibility failure from Atlas is reported rather than silently
switching storage providers. Existing WordPress media remains unchanged.
Atlas-backed deletion through FTB's media library is disabled until the CMS has
a corresponding trash/restore flow.

The Atlas migration copies WordPress media into Atlas and records an explicit
WP media ID → Atlas asset ID mapping. WordPress originals and delivery remain
available as fallback throughout the migration and reliability period. Do not
purge WordPress assets during import or reference cutover.

Cloudflare in front of the admin area is planned separately; see
`docs/cloudflare.md` for the ordered steps and the origin-lockdown prerequisite.
