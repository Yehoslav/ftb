# FTB România — SvelteKit Frontend with First-Party CMS

## Project identity

**FTB România** (Federația Tinerilor Basarabeni) is a non-profit NGO website built with SvelteKit. Public content is served from the local database/admin CMS. WordPress remains only as a legacy media provider and one-time migration source; it is being retired incrementally. See `docs/boundaries-and-migration.md`.

Production: https://ftbromania.ro
Staging (headless WP backend): https://ftbromania.ro/incubator

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Svelte 5 (runes mode) + SvelteKit 2 |
| Language | TypeScript (strict) |
| CSS | Tailwind CSS v4 (`@theme` directives, `@tailwindcss/vite` plugin) |
| Icons | Font Awesome 7.2 (brands, solid, regular) — minimal CSS in `/static/fa/css/fa-bare.min.css` with only the icons used on the site (19: brands + UI incl. chevron-down/up); full webfonts in `/static/fa/webfonts/` |
| Font | Rubik (self-hosted woff2 in `/static/fonts/`, `@font-face` in `layout.css`) |
| Runtime | Deno (Node compat via `deno.json`); keep runtime-specific code at the edges for a future Node migration |
| Build | Vite 7 |
| Adapter | `@deno/svelte-adapter` |
| VCS | Jujutsu (jj) for the developer — repo is a colocated `jj` working copy (`.jj` + `.git`), so `git` works too and shows `(no branch)` on the working copy; git branches mirror jj bookmarks. The designer (Valeria) uses plain `git` via feature branches. See "Collaboration & Git workflow" below. |
| Backend | First-party CMS in this app (Turso DB + `/admin`); WordPress is legacy media/migration only |
| Data layer | Turso/SQLite DB is the source of truth for public content; Google Sheets API supplies homepage stats (Info tab) only |
| Media | WordPress media library today; Atlas will own bytes/renditions while the app owns editorial metadata and references |
| Contact form | Native frontend stub; message-delivery backend pending |

## Commands

- `deno task dev` — start dev server
- `deno task build` — production build
- `deno task check` — run `svelte-check` for type-checking (uses `tsconfig.json` — do not change)
- `deno task test` — run the unit tests (password hashing, session tokens)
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
- **Do not add new runtime WordPress dependencies.** New public content must come
  from local DB queries/admin CMS. WordPress auth, media, and GraphQL migration
  code are legacy adapters to be replaced, not patterns to extend.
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
│   │   ├── proiecte.ts    # Project/edition types + helpers (data lives in the DB)
│   │   └── evenimente.ts  # Event types + sorting helpers (data lives in the DB)
│   ├── server/
│   │   ├── googleSheets.ts # Google Sheets API client (doar tab-ul "Info" — statistici homepage, cu cache)
│   │   ├── auth.ts         # Local accounts, login and session checks
│   │   ├── password.ts     # PBKDF2 hashing for local accounts
│   │   ├── session.ts      # Signed session cookie
│   │   ├── users.ts        # Admin account management
│   │   ├── media.ts        # Legacy WP media adapter + local media registry
│   │   ├── schema.ts       # Drizzle schema (the CMS source of truth)
│   │   └── queries/        # DB queries (posts, pages, projects, events, members/team)
│   └── types/
│       ├── seo.ts
│       └── wp.ts
├── routes/
│   ├── +layout.svelte     # Root layout (Header, Footer, SEO)
│   ├── layout.css          # Global styles + Tailwind theme
│   ├── +page.svelte        # Homepage
│   ├── contact/
│   ├── despre-noi/
│   ├── echipa/
│   ├── membre/             → now at /organizatii-membre
│   ├── noutati/            # News listing + [slug] article view
│   ├── evenimente/         # Events listing + [slug] detail
│   ├── proiecte/
│   ├── admin/              # CMS admin (auth): postari, echipa, membri, media, login
│   ├── api/                # API routes (posts, cache revalidate, admin content/media/auth)
│   └── sitemap.xml/
└── app.html                # Root HTML template
```

## Brand colors (from `src/routes/layout.css` — do not change)

```css
--color-cerry:      oklch(0.5048 0.1938 27.86);  /* #BA1818 */
--color-red:        oklch(0.6048 0.215 28.87);   /* #E63429 */
--color-oxford:     oklch(0.3848 0.141 273.69);  /* #2F378D */
--color-blue:       oklch(0.5349 0.1375 247.85); /* #1071B8 */
--color-sunglow:    oklch(0.8764 0.1657 91.03);  /* #FFD136 */
--color-orange:     oklch(0.7459 0.1616 62.51);  /* #F39222 */
--color-cerry-light:  oklch(0.65 0.18 27.86);
--color-cerry-dark:   oklch(0.40 0.18 27.86);
--color-oxford-light: oklch(0.50 0.10 273.69);
--color-bg:            oklch(0.97 0.01 90);
--color-bg-alt:        oklch(0.94 0.01 90);
--color-text:          oklch(0.15 0.02 273.69);
--color-text-muted:    oklch(0.45 0.02 273.69);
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
- Public content comes from DB queries in `src/lib/server/queries/` (posts, pages, projects, events, members, team, people, links).
- `posts.content` and `pages.content` hold Editor.js block JSON. Block JSON is the only supported format: there is no HTML storage and no on-open conversion. Convert legacy HTML with `deno task content:to-blocks` (see `docs/content-blocks.md`).
- `WPPost`/`WPPage` in `src/lib/types/wp.ts` are legacy view shapes produced from DB rows; do not add new WordPress runtime reads.
- WordPress REST/GraphQL usage is limited to legacy media (`src/lib/server/media.ts`) and the one-time import script (`src/scripts/migrate-wp.ts`).
- Google Sheets API calls in `src/lib/server/googleSheets.ts` (read-only via `GOOGLE_SHEETS_API_KEY`; doar tab-ul `Info` pentru statisticile de pe homepage — echipa/membri au fost retrase din Sheets după importul unic).
- Static/hardcoded data in `src/lib/data/` is fallback only (team/members); project and event modules hold types and helpers. Do not add new `wp-content/uploads` URLs.

## Current status / known TODOs

- [x] **Team photos** — `foto` column în foaia "Echipa"; placeholder initials dacă lipsește
- [ ] **Despre Noi** — hardcoded text; move into the first-party CMS when its content type is designed
- [x] **Projects data** — two-tier model (hub + editions) in DB with `/admin/proiecte`; no WordPress ACF migration planned
- [x] **Project pages** — hub `/proiecte/[slug]`, edition `/proiecte/[slug]/[editieSlug]`, archive `/proiecte/[slug]/arhiva`, filtering on `/proiecte`, subprojects via `proiectParinteSlug` (e.g. Târgul Universităților → AdmiteRO; parent hub aggregates subproject events/posts) (Phases 1–5)
- [x] **Member orgs data** — DB (Turso), administrate în `/admin/membri` (import unic din Sheets `deno task db:import:sheets`; fallback în `src/lib/data/membre.ts`)
- [ ] **Student-friendly orgs page** — `/organizatii-membre` e focusată pe structura internă a federației (fondatori/activi/candidați). Mută conținutul ei pe `/structura-organizatie` și face un `/organizatii-membre` orientat pe beneficiul studentului (descoperire pe oraș). Această nouă pagină ar trebui să includă și organizații care NU sunt membre FTB dar pot ajuta studenții care aleg anumite orașe (date de confirmat cu colegii)
- [x] **Homepage stats** — Google Sheets "Info" tab (migrat din Grist; fallback hardcoded în `googleSheets.ts`)
- [x] **Team data** — DB (Turso), administrate în `/admin/echipa`. O persoană = un rând, cu mai multe **funcții** `functii: Array<{ functie, categorie: 'birou' \| 'extinsa' }>` (o persoană poate fi Vicepreședinte + Coordonator imagine). Import unic din Sheets face merge pe `nume` și șterge rândurile duplicate (funcții helper: `areFunctieIn`, `functiiDin`, `listaFunctii` în `src/lib/data/echipa.ts`; fallback în `drizzle` migrat cu 0001)
- [x] **Event listing/detail** — DB-driven `/evenimente/` (timeline listing + `[slug]` detail) and article sidebar
- [x] **Pagination** — "older articles" + "newer articles" buttons on noutati
- [ ] **Favicon** — currently the default Svelte logo; replace with FTB brand favicon
- [ ] **Contact form backend** — native page stub implemented; connect message delivery when the backend approach is chosen
- [ ] **Atlas SVG support** — the two decorative logos in the `platforme-digitale` guide (Be.Live, StreamYard) are served from `static/legacy-media/` because Atlas answers `415` for `image/svg+xml` on both collections. Move them to Atlas once it gains an SVG `SourceFormat`, then delete that directory

### 🔴 Security
- [x] **Auth on `/api/revalidate`** — Bearer token via `REVALIDATE_TOKEN` env var
- [x] **Local admin auth** — accounts, PBKDF2 passwords, signed sessions and first-run owner creation (`docs/auth.md`); WordPress app passwords are no longer used to sign in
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

### 🔗 Proiecte ↔ conținut (junction)
- [x] **`project_links` junction (migrations `0003`+`0004`)** — many-to-many proiect (hub sau ediție) ↔ conținut (`post`/`page`/`event`); coloanele `events.proiect_slug`/`proiect_editie_slug` au fost migrate și șterse; backfill: `deno task db:seed:links` (idempotent)
- [x] **Agregare publică pe familie** — `getPostsForProject`/`getGuidesForProject`/`getEventsForProject` (queries) folosesc slug-urile familiei de proiecte; hub afișează „Din noutăți”, „Ghiduri utile” și evenimente; homepage featured projects din DB
- [x] **Atribuire bidirecțională în CMS** — API `/api/admin/content/links` (GET/POST/PUT/DELETE, `requireUser`); `ProjectPicker.svelte` (chips multi-select) în `PostForm`/`GuideForm`/`EventForm`; `ProjectContentManager.svelte` pe `/admin/proiecte/[id]` (asociază/detasează articole, ghiduri, evenimente)
- [x] **Panouri CMS `/admin/proiecte` + `/admin/evenimente`** — `ProjectForm.svelte` (hub/ediție, statistici/materiale/activități/galerie), `EventForm.svelte`; ștergerea/slug-change propagă în junction (vezi `content.ts`)

## QA notes

- When creating new features, keep the data strategy in mind:
  1. **Turso/SQLite DB via `src/lib/server/queries/`** for public content (the first-party CMS source of truth)
  2. **Google Sheets API** for homepage `Info` stats only (with caching + fallback)
  3. **Hardcoded TypeScript** only as temporary fallback
- WordPress GraphQL is used only by the one-time import script; there is no runtime WP content client/cache.
- Never commit API keys or secrets. See `docs/boundaries-and-migration.md` before crossing an auth, media, content, or runtime boundary.

## Project System Plan (two-tier: hub + editions)

### Data model

**`ProiectHub`** — umbrella/parent (e.g., "Admiteri")
| Field | Type | Notes |
|---|---|---|
| `slug` | `string` | URL: `/proiecte/admiteri` |
| `titlu` | `string` | |
| `categorie` | `"anuale" \| "singulare"` | |
| `descriere` | `string` | Evergreen text |
| `imagine` | `string` | Hero image URL |
| `culoare` | `string` | Brand color (e.g. `#BA1818`) |
| `domenii` | `string[]` | Thematic tags (educație, cultură, civic) |
| `website` | `string` (optional) | External link |
| `proiectParinteSlug` | `string` (optional) | Parent hub slug for subprojects (e.g. Târgul Universităților → `admiteri`). Events/posts of a parent aggregate its subprojects' content. |

**`ProiectEditie`** — one per year (e.g., "Admitere 2026")
| Field | Type | Notes |
|---|---|---|
| `slug` | `string` | URL: `/proiecte/admiteri/admitere-2026` |
| `titlu` | `string` | "Admitere 2026" |
| `an` | `number` | 2026 |
| `proiectSlug` | `string` | Reference to parent hub |
| `perioada` | `string` | "Mai — Octombrie 2026" |
| `descriere` | `string` | Year-specific vision |
| `finantator` | `string` (optional) | |
| `activitati` | `string[]` | |
| `beneficiari` | `string` (optional) | |
| `voluntari` | `string` (optional) | |
| `parteneri` | `string` (optional) | |
| `imagine` | `string` | Cover image for this edition |
| `galerie` | `string[]` | Photo gallery |
| `statistici` | `Array<{ label, value }>` | Structured stats |
| `materiale` | `Array<{ label, url }>` | PDFs, brochures, PR kit |
| `stare` | `"planificat" \| "in-desfasurare" \| "finalizat"` | |
| `registrationUrl` | `string` (optional) | CTA link |

### URL structure

```
/proiecte                              → Listing (categorii: anuale, singulare)
/proiecte/[slug]                       → Hub page (/proiecte/admiteri)
/proiecte/[slug]/[editieSlug]          → Edition page (/proiecte/admiteri/admitere-2026)
/proiecte/[slug]/arhiva                → Archive of past editions
```

### Content relationships (news + events)

- **Current:** `project_links` is the many-to-many junction between a project family (hub/edition) and posts, guides/pages, and events.
- **Do not reintroduce:** WordPress taxonomies, ACF CPTs, or hardcoded post/event slug maps. The first-party CMS owns these relationships.

### First-party CMS schema (current)

- `projects` — hub/edition rows with `type`, `proiectSlug`, `proiectParinteSlug`, statistics, materials, gallery, and status.
- `project_links` — project ↔ content links for `post`, `page`, and `event`.
- `/api/admin/content/links` and `ProjectPicker.svelte` — bidirectional assignment in the CMS.

### Implementation phases

| Phase | What | Depends on | Status |
|---|---|---|---|
| **1** | Expand TypeScript types (`ProiectHub`, `ProiectEditie`), restructure `proiecte.ts` | — | ✅ done |
| **2** | Route `[slug]/` — hub page: hero, description, current edition, related posts & events | Phase 1 | ✅ done |
| **3** | Route `[slug]/[editieSlug]` — edition page: gallery, stats, materials, team, CTA | Phase 2 | ✅ done |
| **4** | Route `[slug]/arhiva` — archive of past editions by year | Phase 3 | ✅ done |
| **5** | Filtering on listing page (`/proiecte`) — by category, year, status, domenii | Phase 4 | ✅ done |
| **6** | WP/ACF migration — retired; the first-party CMS schema/admin is the replacement | — | ❌ superseded by `docs/boundaries-and-migration.md` |
