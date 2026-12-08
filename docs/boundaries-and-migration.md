# Boundaries and migration rules

Status: **WordPress has been retired from the runtime.** Content is stored as
Editor.js blocks, admin auth is local, and media lives in Atlas. The migration
was proven against a sandbox copy of the content database; deploying it to the
new database is a later step.

This document settles the boundaries for three changes that happened in stages:

1. keep Deno as the current runtime while avoiding runtime lock-in;
2. move media from WordPress to Atlas;
3. replace WordPress with a first-party CMS inside this app.

These were separate migrations and were not combined into a single rewrite.

## Runtime boundary

Deno stays the runtime for now. Its future governance and hosting story are in
flux, but that is not a reason to rewrite the app today.

Rules:

- Application code must prefer standard Web APIs and runtime-neutral libraries.
- Do not introduce `Deno.*` APIs into `src/lib/components`, `src/routes`,
  `src/lib/types`, or ordinary data-access code.
- Runtime-specific code belongs in scripts, `deno.json` tasks, adapter
  configuration, and future Docker/deployment files.
- A future Node runtime migration should require changing configuration and
  edge adapters, not the content model or page components.
- `fetch`, `crypto.subtle`, `File`, `FormData`, and similar Web APIs are
  preferred because they work across Deno and Node.

This is a portability rule, not a ban on the current runtime.

## Data and content ownership

The local database is the only source of truth for public content. There is no
WordPress content backend and no runtime WordPress read anywhere in the app.

The database owns:

- posts (`posts`) and published article content;
- guides/pages (`pages`);
- events (`events`);
- member organisations (`members`) and team/people data (`team`, `people`,
  `people_roles`);
- the media registry (`media`);
- local admin users and sessions (`users`, plus signed cookies).

Google Sheets is read-only and limited to homepage statistics from the `Info`
tab. Team and members were imported once and are no longer read from Sheets at
runtime.

Rules:

- New public content features must read from local database queries in
  `src/lib/server/queries/`.
- Do not add a runtime content import from another CMS. If data must move, use a
  one-off script and the SQL/JSON tools in `scripts/`.
- Preserve existing public URLs and SEO metadata. If a URL changes, add an
  explicit redirect.

## Content format

`posts.content` and `pages.content` hold Editor.js block JSON. The WordPress-era
HTML was converted once with `deno task content:to-blocks`; the editor opens
block documents only and does not convert markup on open.

Treat block JSON as the only supported format: new content, imports, and scripts
must write blocks. See `docs/content-blocks.md`.

## Media boundary

Atlas owns file bytes and generated renditions. The FTB app owns editorial
meaning.

Atlas owns:

- original file bytes;
- image renditions and their generations (new uploads generate WebP only;
  existing assets keep earlier formats until re-rendered);
- asset lifecycle state (active/deleted/purged);
- public media URLs.

The FTB app owns:

- stable Atlas asset IDs referenced from content;
- alt text, captions, titles, and filenames used editorially;
- which content item uses which asset;
- system and editorial tags on assets;
- gallery positions, featured-image selection, and reference checks;
- authorization for CMS users.

Rules:

- The Atlas API token stays server-side. Browser uploads go through an FTB
  server route.
- Store Atlas asset IDs, not only generated URLs, in content records and media
  registry rows.
- Do not treat a generated URL as the identity of an asset.
- Do not allow permanent purge of an Atlas asset before checking whether content
  references it.
- Keep the Atlas data directory in backups alongside the application database;
  backing up one without the other is incomplete.
- Atlas is the only media provider. Unsupported types fail with an error; there
  is no second provider to fall back to.
- The rendition widths in `atlas.toml` (`variant_widths = [320, 400, 720, 1100,
  1280]`) mirror `ATLAS_RENDITION_WIDTHS` in `src/lib/utils/atlasImage.ts`.
  Change both together; existing assets gain missing widths only through
  `POST /api/v1/images/{id}/renditions`, and Atlas does not delete renditions
  from removed widths.

### WordPress originals

The migration copied assets into Atlas; it never moved or deleted the WordPress
originals. They remain available as a safety net for the reliability period.

- The `media` registry keeps the explicit WordPress ID → Atlas asset ID mapping
  (`wp_id` beside `atlas_id`) for audit and retries.
- Do not purge WordPress media as part of the cutover. Retire it only after Atlas
  references, backups, restores, and public delivery have been verified and the
  fallback period is explicitly ended.

## Authentication boundary

Admin authentication is local.

- `src/lib/server/auth.ts` — login, sessions, owner bootstrap.
- `src/lib/server/password.ts` — PBKDF2 password hashing.
- `src/lib/server/session.ts` — signed cookie.
- `src/lib/server/users.ts` — admin account management.

Accounts live in `users` (`password_hash`, `token_version`). The first admin is
created with `deno task user:create-owner` or, while no admin can log in, at
`/setup`. See `docs/auth.md`.

Rules:

- Do not call an external CMS from components or client-side code.
- New admin code must use the local session helpers (`requireAdmin`,
  `requireUser`, `resolveSession`).
- Local CMS users and roles are the authority. `wp_user_id` remains on existing
  rows as provenance only and is not read at runtime.

## Remaining WordPress artifacts

There is no WordPress runtime code, configuration, or dependency. The only
remnants are historical:

- `media.wp_id` and `users.wp_user_id` — provenance columns. Dropping them is a
  schema change for the new database.
- `scripts/media-inventory.ts`, `scripts/import-media.ts`, and
  `scripts/rewrite-media-references.ts` — one-off migration tools. They now talk
  only to Atlas and are kept for the eventual database rebuild.
- `static/legacy-media/be-live.svg` and `streamyard.svg` — the two SVGs Atlas
  cannot accept yet (`0.1.0-alpha.5` answers `415` for `image/svg+xml`, and
  `SourceFormat` has no svg variant). The `platforme-digitale` guide references
  them locally; move them to Atlas once SVG support exists, then delete the
  directory.

## Configuration

Runtime variables:

- `AUTH_SECRET` / `REVALIDATE_TOKEN` — local signed sessions and revalidation.
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` — local database.
- `ATLAS_API_URL`, `ATLAS_MEDIA_URL`, `ATLAS_API_TOKEN` — media storage.
- `ORIGIN` — public origin, used by the Deno adapter to rewrite request URLs
  behind a TLS-terminating proxy (CSRF checks, canonical/share links).
- `GOOGLE_SHEETS_API_KEY`, `GOOGLE_SHEETS_ID` — homepage stats/imports only.

There are no `WP_*` variables. Never commit secret values.

## First-party CMS direction

The admin screens are the first-party CMS:

- `/admin/postari`
- `/admin/ghiduri`
- `/admin/evenimente`
- `/admin/echipa`
- `/admin/membri`
- `/admin/media`
- `/admin/utilizatori`
- `/api/admin/content/*`
- `/api/admin/media/*`

The CMS model must eventually own:

- content types and relationships;
- drafts and publishing;
- slug history/redirects;
- SEO metadata;
- users, roles, and audit/history;
- media references and deletion safety.

Start with one content type at a time. Do not redesign every admin screen in the
same change.

## Migration sequence

What happened, in order:

1. **Boundaries** — this document and the project rules.
2. **Container deployment** — reproducible image, Compose contract, health
   probes. VPS rehearsal remains for the new database rollout.
3. **Atlas client and media transition** — server-side uploads, stable Atlas
   IDs, a Compose profile.
4. **Content migration** — the WordPress library imported into Atlas and every
   content reference rewritten, against a sandbox copy of the database.
5. **Content format** — HTML converted to Editor.js blocks; the on-open
   conversion removed.
6. **Auth decoupling** — local accounts, first-run owner, user management.
7. **WordPress retirement** — runtime code, configuration and dependencies
   removed.
8. **Projects retirement** — project routes, admin screens, content links,
   queries, and the `projects` / `project_links` tables removed by migration
   `0008`.

Verified locally on 2026-11-29 against Atlas `0.1.0-alpha.4` (API 1) with the
shared client `0.1.1`, using a sandbox copy of the content database:

- 307 assets imported, identified by Atlas asset ID; a production-derived asset
  (WordPress media ID 4251, `Paula-Bodlev-scaled-1.jpg`, 2560×1703) produced
  Atlas asset `ih7wq4zu4kmx529qty` recorded in `media.atlas_id` beside `wp_id`;
- renditions at 320/640/960/1280 px in avif, jpeg, jxl, and webp served publicly
  from the media route;
- Atlas-backed deletion refused with a conflict rather than removing the asset;
- content converted to blocks (39 rows) and media references rewritten; the two
  SVGs now point at `static/legacy-media/`.

Still pending, deliberately deferred:

- the new database (schema changes, data migration);
- staging/production deployment of Atlas and the `/media/` reverse proxy;
- Atlas SVG support.

## Asset import and reference migration

Measured on 2026-11-29 against a sandbox copy of the content database and the
source tree:

- 508 distinct WordPress upload URLs, collapsing to 311 distinct originals once
  WordPress size variants (`-300x300`, `-1170x658`, …) are removed;
- 233 jpg, 29 jpeg, 22 webp, 20 png, 5 heic, and 2 svg;
- references in `posts` (27 featured images, 19 inline), `projects` (10 covers,
  4 galleries), `events` (8 covers, 7 galleries), `pages` (4 inline), `team` and
  `people` (1 photo each), `media` (2 rows), plus the hardcoded URLs in the seed
  modules and homepage (since removed).

Order of work, as executed:

1. **Inventory** — a read-only tool that groups size variants, lists every
   referencing table and column, and flags dead links and Atlas-ineligible
   types. Documented in [media-import.md](media-import.md).
2. **Import** — resumable and idempotent, writing `atlas_id` beside `wp_id` in
   `media`; WordPress originals are never deleted.
3. **Reference rewrite** — per content type, using Atlas asset IDs and
   renditions rather than generated URLs. External hosts are skipped; the two
   SVGs map to `/legacy-media/`.
4. **Auth decoupling** — local accounts, so no admin path needs WordPress
   credentials.

The migration tools remain in `scripts/` for the eventual rebuild against the
new database.
