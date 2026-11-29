# Importing WordPress media into Atlas

Two steps: inventory every WordPress reference, then import the referenced
originals into Atlas. Both work against a local database copy and a local Atlas
instance first; the same commands apply to staging once it exists.

## 1. Inventory

```sh
nix develop
deno task media:inventory --db .local-db/<copy>.db --check-links
```

Writes `.migration/media-manifest.json` (ignored by Git) with every reference,
grouped into originals: table, row, column, size variants, extension, and
whether Atlas accepts the type. It separates our media from references to other
WordPress installs, which stay as external links.

`--check-links` requests each original once and reports dead references — a dead
link cannot be imported and needs its content fixed instead.

## 2. Import

Start Atlas and the app with Atlas as the provider, using a local copy of the
content database:

```sh
docker compose --profile atlas up -d atlas

TURSO_DATABASE_URL=file:.local-db/<copy>.db TURSO_AUTH_TOKEN= \
MEDIA_PROVIDER=atlas ATLAS_API_URL=http://127.0.0.1:3001 \
ATLAS_MEDIA_URL=http://127.0.0.1:3001 ATLAS_API_TOKEN=<token> \
deno task dev
```

Log in at `/admin/login` and keep the session cookie in a private file, then:

```sh
deno task media:import \
  --cookie-file /tmp/ftb-cookie.txt \
  --wp-url https://ftbromania.ro/incubator \
  --batch 10
```

`--wp-url` is optional: it reads the public WordPress media listing to record
each asset's WordPress ID as provenance. Only about half the referenced files
still have an attachment row; the rest are files WordPress still serves but no
longer lists. `--limit` and `--only` bound a trial run.

Progress is written to `.migration/media-import.json` after every batch, so an
interrupted run resumes and only failed entries are retried. A failed entry
carries the error; the command exits non-zero when anything failed.

## Guarantees

- The import never writes to WordPress. The server refuses to run unless the
  provider is Atlas, and it does not fall back to WordPress for types Atlas does
  not accept — those are reported as failures.
- Files over 40 MB, empty responses, and non-Atlas types fail per asset without
  stopping the run.
- Repeat imports are cheap. Atlas identifies an asset by its bytes and returns
  the existing asset, and the registry refuses to insert a second row for the
  same Atlas ID.
- Imported rows carry the Atlas ID and, when it could be resolved, the WordPress
  ID. WordPress originals are never deleted or modified.

## Verify

```sh
sqlite3 -readonly .local-db/<copy>.db \
  "select count(*), count(wp_id), count(atlas_id) from media;"

curl -I "$(sqlite3 -readonly .local-db/<copy>.db \
  "select url from media where atlas_id is not null limit 1;")"
```

Every imported row should have an Atlas ID and a serving URL. Renditions at
320/640/960/1280 are generated for images.

## 3. Rewrite the references

```sh
deno task media:rewrite --db .local-db/<copy>.db            # dry run
deno task media:rewrite --db .local-db/<copy>.db --apply
deno task media:rewrite --db .local-db/<copy>.db --table events --apply
```

Swaps stored WordPress URLs for the Atlas asset of the same file, mapping each
WordPress size variant to the nearest rendition width. Covers the structured
columns: post cover and its `srcset`, project cover and gallery, event cover and
gallery, guide image, team/people photos, and the image URLs inside the
Editor.js block documents in `posts.content` and `pages.content`. It reports
unmapped URLs instead of guessing, and refuses to run against anything but a
local file.

The media base comes from the registry rows unless `--media-base` is given. Use
`--media-base ""` for same-origin `/media/...` delivery, which is what a
deployed instance uses with `ATLAS_MEDIA_URL=""`.

Dry run first, then apply per table, smallest first: events, projects, posts,
team/people.

## Not covered yet

- The two SVG logos in `platforme-digitale` (`be-live.svg`, `streamyard.svg`).
  Atlas rejects `image/svg+xml`, so the rewrite can't map them; they should
  point at `static/legacy-media/` until Atlas gains SVG support.
- The 21 hardcoded WordPress URLs in `src/lib/data/` and the homepage, which are
  code changes rather than database rows.
- External media (`igi.mai.gov.ro` PDFs, Google-hosted images) is intentionally
  left alone; it is not ours to migrate.
