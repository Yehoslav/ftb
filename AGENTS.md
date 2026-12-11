# FTB România — SvelteKit Frontend with First-Party CMS

## Project identity

**FTB România** (Federația Tinerilor Basarabeni) is a non-profit NGO website built with SvelteKit. Public content is served from the local database/admin CMS, admin auth is local, and media lives in Atlas. WordPress has been retired from the runtime; migration tooling under `scripts/` is kept for the eventual database rebuild. See `docs/boundaries-and-migration.md`.

Production: https://ftbromania.ro
Staging (headless WP backend): https://ftbromania.ro/incubator

## Tech stack

| Layer        | Technology                                                                                                                                                                                                                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework    | Svelte 5 (runes mode) + SvelteKit 2                                                                                                                                                                                                                                                                |
| Language     | TypeScript (strict)                                                                                                                                                                                                                                                                                |
| CSS          | Tailwind CSS v4 (`@theme` directives, `@tailwindcss/vite` plugin)                                                                                                                                                                                                                                  |
| Icons        | Font Awesome 7.2 (brands, solid, regular) — minimal CSS in `/static/fa/css/fa-bare.min.css` with only the icons used on the site (19: brands + UI incl. chevron-down/up); full webfonts in `/static/fa/webfonts/`                                                                                  |
| Font         | Rubik (self-hosted woff2 in `/static/fonts/`, `@font-face` in `layout.css`)                                                                                                                                                                                                                        |
| Runtime      | Deno (Node compat via `deno.json`); keep runtime-specific code at the edges for a future Node migration                                                                                                                                                                                            |
| Build        | Vite 7                                                                                                                                                                                                                                                                                             |
| Adapter      | `@deno/svelte-adapter`                                                                                                                                                                                                                                                                             |
| VCS          | Jujutsu (jj) for the developer — repo is a colocated `jj` working copy (`.jj` + `.git`), so `git` works too and shows `(no branch)` on the working copy; git branches mirror jj bookmarks. The designer (Valeria) uses plain `git` via feature branches. See "Collaboration & Git workflow" below. |
| Backend      | First-party CMS in this app (Turso DB + `/admin`); no external CMS runtime                                                                                                                                                                                                                         |
| Data layer   | Turso/SQLite DB is the source of truth for public content; Google Sheets API supplies homepage stats (Info tab) only                                                                                                                                                                               |
| Media        | Atlas owns bytes/renditions and public URLs; the app owns editorial metadata and stable asset references                                                                                                                                                                                           |
| Contact form | Native frontend stub; message-delivery backend pending                                                                                                                                                                                                                                             |

## Commands

- `deno task dev` — start dev server
- `deno task build` — production build
- `deno task check` — run `svelte-check` for type-checking (uses `tsconfig.json` — do not change)
- `deno task test` — run the unit tests (password hashing, session tokens)
- `deno task db:generate` — generate a new committed SQL migration from schema changes (review and commit it)
- `deno task db:migrate` — apply pending migrations to the configured database
- `deno task db:baseline` — record the matching snapshot when a database has a schema but no journal (see `docs/local-database.md`)
- `deno task db:seed:mock-events` — seed future mock events into a **local file** database only (refuses remote URLs)
- `deno task db:seed:taxonomy` — apply the editorial categories and tags to posts in a **local file** database only
- `deno task user:create-owner` — create the first admin account (see `docs/auth.md`)
- `deno task check:versions` — assert `.dvmrc`, the Dockerfile, and CI agree on the Deno version
- `nix flake check` — evaluate the dev shell and formatter after changing `flake.nix`
- `deno task preview` — preview production build

## Collaboration & Git workflow

Two people work on this repo with different tooling. It is a colocated Jujutsu
working copy, so both `jj` and `git` operate on the same commits.

**Who uses what**

- **Developer (you):** Jujutsu. Works on jj change graph; `master` is a jj
  bookmark that maps to GitHub's `master`. History is published to GitHub with
  `jj git push --bookmark master` (after `jj git import`).
- **Designer (Valeria, macOS):** plain `git`. Collaborates only through feature
  branches + Pull Requests. Her branch/branching rules live in
  `AGENTS-designer.md` and are enforced by the `design` agent (opencode).

**Branch model**

```
master  →  design/valeria  →  vb/<feature>  ──(direct merge)──▶  design/valeria  →(dev PR)→  master
```

- `master` — canonical branch on GitHub; the developer pushes jj work here.
- `design/valeria` — the designer's long-lived integration branch, always kept in
  sync with `master`. All her feature work accumulates here, so it is never lost
  between tasks.
- `vb/<feature>` — short-lived feature branches the designer creates from
  `design/valeria` and merges **directly** back into `design/valeria` (no merge
  requests/PRs for that step — the designer merges them herself to reduce GitHub
  friction).

The only pull requests are the ones the **developer** opens from
`design/valeria` into `master` and reviews. The developer is responsible for the
final `design/valeria` → `master` merge and for keeping jj's `master` bookmark
in sync (`jj git fetch --remote origin && jj git import`, then push).

If you are the **developer agent** (jj workflow), do not follow the designer's
git rules below — keep using jj. If you are the **design agent**
(`design` agent / Valeria), follow `AGENTS-designer.md` strictly.

## Working rules

- **Kill processes by PID, not by regex.** When you need to stop a spawned
  process, terminate it by its specific PID. Never use broad patterns/regexes
  (`pkill -f`, `killall`, matching on command lines) that could kill processes
  the developer or designer started themselves (e.g. a running dev server).
- **Schema changes go through generated migrations, never `db:push`.** Use
  `deno task db:generate` to commit a SQL migration and update the journal, then
  `deno task db:migrate` (or the dev server's startup migration) to apply it.
  `deno task db:push` rewrites the live schema without recording the journal in
  `__drizzle_migrations`, so the next startup sees stale journal rows and
  replays old migrations against a newer schema — e.g. `no such column:
  proiect_slug`. If a push already happened, re-baseline the database so the
  journal matches the schema: run `deno task db:baseline` (details in
  `docs/local-database.md`).
- **Design mode must not touch the backend.** Changes made in Design mode are
  frontend/UI-only and must never modify backend code, data, or infrastructure.
  If a task genuinely requires touching the backend, stop and ask for explicit
  approval first, explaining why the backend change is needed.
- **Never start implementing a plan without explicit user approval.** After
  laying out a plan, wait for the user to approve it before writing any code.
  Due to context compaction, implementation may begin immediately after the plan
  is presented — do not let that slip through; hold for approval.
- **Keep runtime-specific code at the edges.** Prefer Web APIs and Node-compatible
  libraries in app code. `Deno.*` APIs belong in scripts, task configuration,
  adapter/deployment files, and isolated runtime modules—not in components,
  routes, types, or ordinary data queries.
- **No external CMS runtime dependencies.** New public content must come from
  local DB queries/admin CMS, and media goes through Atlas. There is no
  WordPress runtime integration to extend.
- **Ownership boundary:** the app owns editorial content, metadata, relationships,
  and media references; Atlas owns media bytes and renditions. Keep Atlas tokens
  server-side and reference assets by stable ID, not only by generated URL.
- Follow `docs/boundaries-and-migration.md` for the current content/media/runtime
  migration boundaries. Update that document before making a change that crosses
  one of those boundaries.

## Project structure

```
src/
├── lib/
│   ├── components/       # Reusable UI components
│   │   ├── Counter.svelte
│   │   ├── Footer.svelte
│   │   ├── Header.svelte
│   │   └── Seo.svelte
│   ├── data/             # Types, helpers and remaining fallbacks
│   │   ├── echipa.ts      # Team types + helpers, fallback for the "Echipa" tab
│   │   ├── membre.ts      # Member types + fallback for the "Membri" tab
│   │   └── evenimente.ts  # Event types + sorting helpers (data lives in the DB)
│   ├── server/
│   │   ├── googleSheets.ts # Google Sheets API client (doar tab-ul "Info" — statistici homepage, cu cache)
│   │   ├── auth.ts         # Local accounts, login and session checks
│   │   ├── password.ts     # PBKDF2 hashing for local accounts
│   │   ├── session.ts      # Signed session cookie
│   │   ├── users.ts        # Admin account management
│   │   ├── media.ts        # Atlas media adapter + local media registry
│   │   ├── schema.ts       # Drizzle schema (the CMS source of truth)
│   │   └── queries/        # DB queries (posts, pages, events, members/team)
│   └── types/
│       ├── seo.ts
│       └── content.ts
├── routes/
│   ├── +layout.svelte     # Root layout (Header, Footer, SEO)
│   ├── layout.css          # Global styles + Tailwind theme
│   ├── +page.svelte        # Homepage
│   ├── contact/
│   ├── echipa/
│   ├── membre/             → now at /organizatii-membre
│   ├── noutati/            # News listing + [slug] article view
│   ├── evenimente/         # Events listing + [slug] detail
│   ├── admin/              # CMS admin (auth): postari, echipa, membri, media, login
│   ├── api/                # API routes (posts, cache revalidate, admin content/media/auth)
│   └── sitemap.xml/
└── app.html                # Root HTML template
```

## Brand colors (from `src/routes/layout.css` — do not change)

```css
--color-cerry: oklch(0.5048 0.1938 27.86); /* #BA1818 */
--color-red: oklch(0.6048 0.215 28.87); /* #E63429 */
--color-oxford: oklch(0.3848 0.141 273.69); /* #2F378D */
--color-blue: oklch(0.5349 0.1375 247.85); /* #1071B8 */
--color-sunglow: oklch(0.8764 0.1657 91.03); /* #FFD136 */
--color-orange: oklch(0.7459 0.1616 62.51); /* #F39222 */
--color-cerry-light: oklch(0.65 0.18 27.86);
--color-cerry-dark: oklch(0.40 0.18 27.86);
--color-oxford-light: oklch(0.50 0.10 273.69);
--color-bg: oklch(0.97 0.01 90);
--color-bg-alt: oklch(0.94 0.01 90);
--color-text: oklch(0.15 0.02 273.69);
--color-text-muted: oklch(0.45 0.02 273.69);
```

Always use these semantic color names (`text-oxford`, `bg-cerry`, `border-bg-alt`, etc.) — never hardcode hex values.

## UI & accessibility standards

### General principles

- All UI must meet **WCAG 2.1 AA** minimum.
- Responsive design: mobile-first, breakpoints at `sm:640` `md:768` `lg:1024` `xl:1280`.
- Use semantic HTML elements (`<nav>`, `<main>`, `<section>`, `<article>`, `<h1>`-`<h6>`, `<ul>`/`<ol>`).
- Every interactive element must be keyboard accessible.

### Accessibility checklist

- All images must have `alt` text (use `alt=""` for decorative images).
- Buttons and links must have discernible text or `aria-label`.
- Color is never the sole indicator of state (e.g., active nav links use background color AND text changes).
- Focus indicators must be visible (use Tailwind's `focus-visible:` ring utilities).
- Form inputs must have associated `<label>` elements.
- Use `aria-current="page"` on current navigation items.
- Ensure sufficient color contrast (4.5:1 for normal text, 3:1 for large text).
- Mobile hamburger menu must have `aria-label` and `aria-expanded` state.

### Svelte 5 runes conventions

- Use `$state()` for reactive local state.
- Use `$derived()` for computed values.
- Use `$effect()` for side effects.
- Use `$props()` for component props with TypeScript interfaces.
- Use `$bindable()` for two-way binding props.
- Use Svelte 5 snippets (`{#snippet}` / `{@render}`) over slots.

### Component conventions

- One component per file, named `PascalCase.svelte`.
- Props defined via TypeScript `interface Props` at the top of `<script>`.
- Destructure props with `$props()` default values inline.
- Scoped styles within `<style>` block; use Tailwind utilities primarily.

### Data flow

- Server load functions in `+page.server.ts` / `+layout.server.ts`.
- Data passed to page components via `data` prop typed with `PageProps`.
- Public content comes from DB queries in `src/lib/server/queries/` (posts, pages, events, members, team, people).
- `posts.content` and `pages.content` hold Editor.js block JSON. Block JSON is the only supported format: there is no HTML storage and no on-open conversion. Convert legacy HTML with `deno task content:to-blocks` (see `docs/content-blocks.md`).
- `PostView`/`PageView` in `src/lib/types/content.ts` are the view shapes produced from DB rows.
- Media URLs are stored site-relative (`/media/{id}/w720?g=1`) everywhere, including content JSON, galleries and srcset strings. Keep `ATLAS_MEDIA_URL` empty; the dev server and the deployed proxy both answer `/media` from Atlas. `deno task media:normalize-urls` strips an origin that leaked into a database filled elsewhere.
- News taxonomy lives on `posts.category` and `posts.tags` (JSON array, 1–3 tags); category labels and order are in `src/lib/data/postCategories.ts`.
- No runtime calls leave the app for content, auth or media except Atlas (media) and Google Sheets (homepage stats).
- Google Sheets API calls in `src/lib/server/googleSheets.ts` (read-only via `GOOGLE_SHEETS_API_KEY`; doar tab-ul `Info` pentru statisticile de pe homepage — echipa/membri au fost retrase din Sheets după importul unic).
- Static/hardcoded data in `src/lib/data/` is fallback only (team/members); the event module holds types and helpers. Do not add new `wp-content/uploads` URLs.

## Current status / known TODOs

- [x] **Team photos** — `foto` column în foaia "Echipa"; placeholder initials dacă lipsește
- [x] **Despre Noi** — removed; `/org` is the single organisation entry point
- [x] **Projects removed** — public routes, admin screens, project links and the `projects` / `project_links` tables were removed; migration `0008` drops them
- [x] **Member orgs data** — DB (Turso), administrate în `/admin/membri` (import unic din Sheets `deno task db:import:sheets`; fallback în `src/lib/data/membre.ts`)
- [ ] **Student-friendly orgs page** — `/organizatii-membre` e focusată pe structura internă a federației (fondatori/activi/candidați). Mută conținutul ei pe `/structura-organizatie` și face un `/organizatii-membre` orientat pe beneficiul studentului (descoperire pe oraș). Această nouă pagină ar trebui să includă și organizații care NU sunt membre FTB dar pot ajuta studenții care aleg anumite orașe (date de confirmat cu colegii)
- [x] **Homepage stats** — Google Sheets "Info" tab (migrat din Grist; fallback hardcoded în `googleSheets.ts`)
- [x] **Team data** — DB (Turso), administrate în `/admin/echipa`. O persoană = un rând, cu mai multe **funcții** `functii: Array<{ functie, categorie: 'birou' \| 'extinsa' }>` (o persoană poate fi Vicepreședinte + Coordonator imagine). Import unic din Sheets face merge pe `nume` și șterge rândurile duplicate (funcții helper: `areFunctieIn`, `functiiDin`, `listaFunctii` în `src/lib/data/echipa.ts`; fallback în `drizzle` migrat cu 0001)
- [x] **Event listing/detail** — DB-driven `/evenimente/` (timeline listing + `[slug]` detail) and article sidebar
- [x] **News taxonomy** — low-cardinality categories plus 1–3 tags per post; backfill via `deno task db:seed:taxonomy`
- [x] **Pagination** — "Încarcă X articole" batching on noutati, with loaded/total count
- [ ] **Automatic pre-migration backup** — startup migrations run before serving, but take and verify a DB backup before applying them once Deployd and in-app updates are integrated
- [ ] **Favicon** — currently the default Svelte logo; replace with FTB brand favicon
- [ ] **Contact form backend** — native page stub implemented; connect message delivery when the backend approach is chosen
- [ ] **Atlas SVG support** — the two decorative logos in the `platforme-digitale` guide (Be.Live, StreamYard) are served from `static/legacy-media/` because Atlas answers `415` for `image/svg+xml` on both collections. Move them to Atlas once it gains an SVG `SourceFormat`, then delete that directory

### 🔴 Security

- [x] **Auth on `/api/revalidate`** — Bearer token via `REVALIDATE_TOKEN` env var
- [x] **Local admin auth** — accounts, PBKDF2 passwords, signed sessions and first-run owner creation (`docs/auth.md`); no external auth provider
- [x] **`rel="noopener noreferrer"`** — added to Footer + member org external links

### 🟠 Performance

- [x] **Font Awesome JS → webfont CSS** — JS bundles replaced with CSS + woff2 webfonts (~84KB vs ~1.7MB)
- [x] **FA CSS minimal subset** — `fa-bare.min.css` includes only the 15 used icons (2.4KB vs 75KB for full CSS)
- [ ] **FA woff2 subsetting** — `pyftsubset` or `glyphhanger` can trim the 3 webfonts (currently 244KB) to only the codepoints in `fa-bare.min.css`; worth doing when icon set is stable

### 🟡 Accessibility

- [x] **Skip-to-content link** — first focusable element, slides in on Tab
- [x] **Header dropdown keyboard navigation** — Arrow keys, Home/End, Escape, focusout close

### 🟢 UX / Housekeeping

- [x] **Custom `+error.svelte`** — branded error page with 404 detection, nav links back to homepage / noutati
- [x] **Dead resource tags on homepage** — stale `href="#"` replaced with real `/ghiduri#` links
- [x] **Unused `wpEvents` fetch** — removed orphaned GraphQL query + `EventsQueryResult` type

### 📄 Ghiduri (pages)

- [x] **Ghiduri în DB + admin CRUD** — `pages` table: `image` column (migration `0002`); `/admin/ghiduri` (listare, `new`, `[id]` edit; `GuideForm.svelte` cu EditorJs + MediaLibrary); card activ în dashboard + nav
- [x] **Listing & layout DB-driven** — `/ghiduri` + sidebar + `[slug]` article vin din `getPublishedGuides`/`getGuideBySlug`/`getGuideGroups` (queries în `src/lib/server/queries/pages.ts`); `src/lib/data/resurse.ts` redus la categorii + tipul `Volatility`
- [x] **`/admitere`, `/student-in-romania`, sitemap** — consumă ghidurile din DB (nu mai e hardcodat)

## QA notes

- When creating new features, keep the data strategy in mind:
  1. **Turso/SQLite DB via `src/lib/server/queries/`** for public content (the first-party CMS source of truth)
  2. **Google Sheets API** for homepage `Info` stats only (with caching + fallback)
  3. **Hardcoded TypeScript** only as temporary fallback
- No external content client or cache exists: public content comes from the DB and media from Atlas.
- Never commit API keys or secrets. See `docs/boundaries-and-migration.md` before crossing an auth, media, content, or runtime boundary.
