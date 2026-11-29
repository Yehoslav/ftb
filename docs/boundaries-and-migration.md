# Boundaries and migration rules

Status: agreed direction; container baseline is in place, the Atlas Compose
profile is prepared, and staging rehearsal is pending.

This document settles the boundaries for three changes that will happen in stages:

1. keep Deno as the current runtime while avoiding runtime lock-in;
2. move media from WordPress to Atlas;
3. replace WordPress with a first-party CMS inside this app.

These are separate migrations. They must not be combined into a single rewrite.

## Runtime boundary

Deno stays the runtime for now. Its future governance and hosting story are in flux, but that is not a reason to rewrite the app today.

Rules:

- Application code must prefer standard Web APIs and runtime-neutral libraries.
- Do not introduce `Deno.*` APIs into `src/lib/components`, `src/routes`, `src/lib/types`, or ordinary data-access code.
- Runtime-specific code belongs in scripts, `deno.json` tasks, adapter configuration, and future Docker/deployment files.
- A future Node runtime migration should require changing configuration and edge adapters, not the content model or page components.
- `fetch`, `crypto.subtle`, `File`, `FormData`, and similar Web APIs are preferred because they work across Deno and Node.

This is a portability rule, not a ban on the current runtime.

## Data and content ownership

The local database is the source of truth for public content. WordPress is no longer the runtime content backend for the main public routes.

Today the database owns:

- posts (`posts`) and published article content;
- guides/pages (`pages`);
- projects and editions (`projects`), including hub/edition relationships;
- events (`events`);
- project-to-content links (`project_links`);
- member organisations (`members`) and team/people data (`team`, `people`, `people_roles`);
- the media registry (`media`);
- local admin users and sessions (`users`, plus signed cookies).

Google Sheets is read-only and limited to homepage statistics from the `Info` tab. Team and members were imported once and are no longer read from Sheets at runtime.

Rules:

- New public content features must read from local database queries in `src/lib/server/queries/`.
- Do not add new runtime reads from the WordPress GraphQL endpoint.
- Types named `WPPost`/`WPPage` are legacy transport shapes. They may be renamed gradually; do not build new public APIs around them.
- Keep WordPress available until each content type has been verified in the first-party CMS.
- Preserve existing public URLs and SEO metadata. If a URL changes, add an explicit redirect.

## Media boundary

Atlas will own file bytes and generated renditions. The FTB app will own editorial meaning.

Atlas owns:

- original file bytes;
- image renditions and their generations;
- asset lifecycle state (active/deleted/purged);
- public media URLs.

The FTB app owns:

- stable Atlas asset IDs referenced from content;
- alt text, captions, titles, and filenames used editorially;
- which content item uses which asset;
- gallery positions, featured-image selection, and reference checks;
- authorization for CMS users.

Rules:

- The Atlas API token stays server-side. Browser uploads must go through an FTB server route unless Atlas upload grants are implemented later.
- Store Atlas asset IDs, not only generated URLs, in content records and media
  registry rows.
- Do not treat a generated URL as the identity of an asset.
- Do not allow permanent purge of an Atlas asset before checking whether content references it.
- Keep the Atlas data directory in backups alongside the application database; backing up one without the other is incomplete.

### WordPress-to-Atlas transition

WordPress remains available as the source and fallback for existing media during
the Atlas migration. The initial migration copies assets from WordPress into
Atlas; it does not move or delete the WordPress originals.

- Keep an explicit WordPress media ID → Atlas asset ID mapping in FTB so imports
  can be retried and content references can be migrated without relying on
  filenames or generated URLs. New Atlas assets have an Atlas ID and no WP ID;
  imported WP assets retain both IDs during the fallback period.
- Switch media references and delivery incrementally. Keep the WordPress
  originals and their delivery path available throughout the reliability
  period; do not purge them as part of import or cutover.
- Retire WordPress media only after Atlas references, backups, restores, and
  public delivery have been verified and the fallback period is explicitly
  ended.

## Authentication boundary

Admin login currently validates WordPress username/application-password pairs and maps WordPress roles to local `admin`/`editor` roles. The app then issues its own signed session cookie.

Rules:

- Keep WordPress authentication behind a small server-side adapter until the CMS has local identity and credentials.
- Do not call WordPress from components or client-side code.
- New admin code must use the existing local session helpers (`requireUser`, `getSessionUser`).
- Local CMS users and roles are the eventual authority. `wpUserId` is a legacy link, not a permanent identity model.

## WordPress dependency inventory

### 1. Content migration — one-time script

- `src/scripts/migrate-wp.ts`
- Uses `WP_GRAPHQL_ENDPOINT`.
- Fetches all `actualitati` posts and selected guide pages from WP GraphQL.
- Upserts into `posts` and `pages`.
- Invoked via `deno task db:seed:wp` and `deno task db:seed`.

Status: build/import-time only. Not part of public rendering.

The importer writes HTML as WordPress returns it, so a re-import must be
followed by `deno task content:to-blocks` before those rows can be edited. See
`docs/content-blocks.md`.

### 1a. Content storage format

`posts.content` and `pages.content` hold Editor.js block JSON. The WordPress-era
HTML was converted once with `deno task content:to-blocks`; the editor opens
block documents only and no longer converts markup on open. Treat block JSON as
the only supported format: new content, imports, and scripts must write blocks.

### 2. Admin authentication

Local, no WordPress call.

- `src/lib/server/auth.ts` — login, sessions, owner bootstrap.
- `src/lib/server/password.ts` — PBKDF2 password hashing.
- `src/lib/server/session.ts` — signed cookie.
- `src/lib/server/users.ts` — admin account management.

Accounts live in `users` (`password_hash`, `token_version`). The first admin is
created with `deno task user:create-owner` or, while no admin can log in, at
`/setup`. See `docs/auth.md`.

`wp_user_id` remains on existing rows as provenance but is no longer read.

### 3. Media library

- `src/lib/server/media.ts`
- Uses `WP_URL`, `WP_USER`, and `WP_APP_PASSWORD`.
- Uploads to `/wp-json/wp/v2/media`.
- Deletes with `/wp-json/wp/v2/media/{id}?force=true`.
- Maintains the local `media` registry with `wpId`.

Atlas integration: the published `@atlas-media/client` is used server-side by
the same FTB adapter. `MEDIA_PROVIDER=wordpress` remains the default; staging
can explicitly opt into Atlas with server-only credentials. Accepted media is
uploaded to Atlas and records `atlasId`; types Atlas does not accept use the WP
fallback, while Atlas outages fail the request rather than silently changing
providers. Alt text, captions, and editorial titles remain in FTB. Atlas-backed
deletion is disabled until FTB has a trash/restore flow; existing WP media
behavior is unchanged.

### 4. Media reference detection

- `src/lib/server/mediaMatch.ts`
- `src/lib/server/mediaUsage.ts`
- Matches WordPress filename variants such as `-300x200` and `-scaled` inside stored content.

Replacement: treat this as legacy normalization. Move toward explicit asset-ID references for new content, but keep URL/reference matching until old content is converted.

### 5. Legacy WordPress formatting

- `src/lib/components/Article.svelte` styles `.wp-block-*` markup.
- `src/lib/editorjsConvert.ts` renders block JSON to HTML; it no longer converts
  WordPress markup into blocks.
- `src/lib/utils/html.ts` normalizes WP excerpts.

Replacement: keep the remaining CSS/excerpt normalization until the last
WordPress-flavoured markup is gone. The on-open HTML → blocks conversion was
removed with the one-time content conversion.

### 6. Legacy hardcoded media URLs

Resolved. The project and event seed arrays that carried 62 `wp-content/uploads`
URLs were removed, along with `src/scripts/migrate-data.ts` and the
`db:seed:data` task; the homepage no longer overrides the featured image or
preloads an unused file. The project/event modules now hold only types and
helpers, and the database is the source of truth.

Do not add new `wp-content/uploads` URLs to code. Media references belong in
database content, written through the CMS.

### 7. Legacy type names

- `src/lib/types/wp.ts`
- `src/lib/index.ts`
- `src/lib/server/queries/posts.ts`
- `src/lib/server/queries/pages.ts`
- `src/routes/noutati/+page.svelte`

`WPPost` and `WPPage` are currently local view shapes produced from database rows. Rename them gradually to CMS-neutral names; no new WordPress runtime dependency is implied.

### 8. Configuration

Runtime/import variables still referencing WordPress:

- `WP_GRAPHQL_ENDPOINT` — one-time migration script only.
- `WP_URL`, `WP_USER`, `WP_APP_PASSWORD` — legacy media upload adapter only.
- `AUTH_SECRET` / `REVALIDATE_TOKEN` — local signed sessions and revalidation.
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` — local database.
- `GOOGLE_SHEETS_API_KEY`, `GOOGLE_SHEETS_ID` — homepage stats/imports only.

Never commit secret values.

## First-party CMS direction

The existing admin screens are the beginning of the first-party CMS, not temporary scripts:

- `/admin/postari`
- `/admin/ghiduri`
- `/admin/evenimente`
- `/admin/proiecte`
- `/admin/echipa`
- `/admin/membri`
- `/admin/media`
- `/api/admin/content/*`
- `/api/admin/media/*`

The CMS model must eventually own:

- content types and relationships;
- drafts and publishing;
- slug history/redirects;
- SEO metadata;
- users, roles, and audit/history;
- media references and deletion safety.

Start with one content type at a time. Do not redesign every admin screen in the same change.

## Migration sequence

These are the allowed dependencies between the larger work items:

1. **Boundaries** — this document and the project rules (done).
2. **Container deployment** — in progress: reproducible image, Compose contract, and health probes are in place; VPS rehearsal remains.
3. **Atlas client and media transition** — in progress: the shared client is
   wired for server-side media uploads and stable Atlas IDs are recorded. An
   opt-in Compose profile is prepared.

   Verified locally on 2026-11-29 against Atlas `0.1.0-alpha.4` (API 1) with the
   shared client `0.1.1`, using a sandbox copy of the content database:

   - a production-derived asset (WordPress media ID 4251,
     `Paula-Bodlev-scaled-1.jpg`, 2560×1703) uploaded through
     `/api/admin/media` with `MEDIA_PROVIDER=atlas`, producing Atlas asset
     `ih7wq4zu4kmx529qty` recorded in `media.atlas_id` beside `wp_id` — the
     explicit WordPress → Atlas mapping;
   - renditions at 320/640/960/1280 px in avif, jpeg, jxl, and webp, plus a
     ready-made srcset, served publicly from the media route;
   - Atlas-backed deletion refused with a conflict rather than removing the
     asset;
   - an unreachable Atlas reported a server error instead of silently falling
     back to WordPress;
   - the WordPress original kept serving throughout.

   Still open: staging deployment, the public `/media/` reverse-proxy route,
   backup/restore on the staging host, and the asset import/reference migration.
   Keep WordPress as the default provider and preserve existing WP media.
   The asset import/reference migration slice is now open; see
   "Asset import and reference migration" below.
4. **CMS foundation** — schema, auth, publishing, and shared editor patterns.
5. **One content type** — migrate and verify one type end to end.
6. **Remaining content** — migrate types incrementally.
7. **WordPress retirement** — only after content, auth, and media no longer need it.

Do not start a later step by quietly changing an earlier boundary. If a step needs a boundary change, update this document first.

## Asset import and reference migration

Decoupling from WordPress media means importing every referenced original into
Atlas and rewriting the references. Measured on 2026-11-29 against a sandbox
copy of the content database and the source tree:

- 508 distinct WordPress upload URLs, collapsing to 311 distinct originals once
  WordPress size variants (`-300x300`, `-1170x658`, …) are removed;
- 233 jpg, 29 jpeg, 22 webp, 20 png, 5 heic, and 2 svg;
- references in `posts` (27 featured images, 19 inline), `projects` (10 covers,
  4 galleries), `events` (8 covers, 7 galleries), `pages` (4 inline),
  `team` and `people` (1 photo each), `media` (2 rows), plus the hardcoded URLs
  in the seed modules and homepage (since removed).

Order of work:

1. **Inventory** — a read-only tool that groups size variants, lists every
   referencing table and column, and flags dead links and Atlas-ineligible
   types. Documented in [media-import.md](media-import.md).
2. **Import** — resumable and idempotent, writing `atlas_id` beside `wp_id` in
   `media`; WordPress originals are never deleted.
3. **Reference rewrite** — per content type, smallest first, using Atlas asset
   IDs and renditions rather than generated URLs.
4. **Auth decoupling** — local accounts, so no admin path needs WordPress
   credentials.

Rules for this slice:

- Every step stays reversible until all references are migrated; WordPress keeps
  serving the originals throughout the fallback period.
- Atlas accepts jpeg, png, webp, avif, jxl, and heic but not svg: `0.1.0-alpha.4`
  answers `415 unsupported_media_type` for `image/svg+xml` on both collections,
  and `SourceFormat` has no svg variant. The two referenced svgs are the Be.Live
  and StreamYard logos inlined in the `platforme-digitale` guide; they are served
  from `static/legacy-media/` as svg rather than converted, so the missing Atlas
  support stays visible until it is added and they are imported.
- Do not purge WordPress media as part of the import.

## Still out of scope for the initial Atlas integration

This slice does not:

- import the existing WordPress media library;
- rewrite existing content URLs or public media delivery;
- propagate Atlas IDs from the media registry into rich-text image blocks,
  featured images, galleries, and other content references;
- provide FTB trash/restore management for Atlas assets;
- retire WordPress media or auth.

These require separate, reversible steps before production media cutover.
