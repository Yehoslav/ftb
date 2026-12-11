# Current state — 2026-11-30

Reference snapshot taken before simplifying the public information architecture.
Commit at capture time: `4b9cd266` (`refactor: retire the wordpress runtime`).

> **Superseded later on 2026-11-30:** project routes, admin screens, queries and
> the `projects` / `project_links` tables were removed by migration `0008`.

## Purpose

This file records what the site contains today so the removed or deferred pieces
can be recovered later. The immediate direction is to keep **News, Guides, and
Events** as the public content areas, while retaining **team** and **member
organisations** at the data level.

## Public pages

| Area                 | Routes                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Home                 | `/`                                                                                                                                                          |
| News                 | `/noutati`, `/noutati/[slug]`                                                                                                                                |
| Guides               | `/ghiduri`, `/ghiduri/[slug]`                                                                                                                                |
| Events               | `/evenimente`, `/evenimente/[slug]`                                                                                                                          |
| Projects             | `/proiecte`, `/proiecte/[slug]`, `/proiecte/[slug]/[editieSlug]`, `/proiecte/[slug]/arhiva`                                                                  |
| Organisation         | `/org`, `/org/structura-organizatie`, `/org/transparenta`, `/org/manual`, `/org/manual/[slug]`                                                               |
| People               | `/echipa`                                                                                                                                                    |
| Member organisations | `/organizatii-membre`, `/organizatii-studentesti`                                                                                                            |
| Admission            | `/admitere`                                                                                                                                                  |
| Student life         | `/student-in-romania`                                                                                                                                        |
| Contact              | `/contact`                                                                                                                                                   |
| Partners             | `/parteneri`                                                                                                                                                 |
| Legacy aliases       | `/actualitati` → `/noutati`, `/events` → `/evenimente`, `/resurse` → `/ghiduri`, `/transparenta` → `/org/transparenta`, `/admitere-in-romania` → `/admitere` |

## Navigation before this change

Desktop and mobile navigation used three dropdown groups:

- **Organizație** — Despre noi, Organizație, Structura organizației,
  Transparență, Organizații studențești.
- **Activități** — Proiecte, Noutăți, Evenimente.
- **Resurse** — Admitere, Student în România, plus links to the guide categories
  Ghiduri, Admitere, and Resurse generale.

Direct links were Acasă and Contact. A separate red CTA linked to `/contact`
with the label “Vreau să mă implic”.

## Content and data model

The Turso/SQLite database is the source of truth for public content:

| Table           | Role                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------- |
| `posts`         | News articles, stored as Editor.js block JSON                                            |
| `pages`         | Guides and other page content, stored as Editor.js block JSON                            |
| `projects`      | Project hubs and yearly editions, including statistics, materials, galleries, and status |
| `events`        | Event listing/detail content                                                             |
| `project_links` | Many-to-many links between a project family and posts, pages, or events                  |
| `members`       | Member organisations                                                                     |
| `team`          | Team members and their roles                                                             |
| `people`        | People records used by the team/member views                                             |
| `people_roles`  | Multiple roles per person                                                                |
| `media`         | Media registry with Atlas asset IDs and legacy WordPress provenance                      |
| `users`         | Local admin accounts and password hashes                                                 |

Media bytes and renditions live in Atlas. Homepage statistics are the only
Google Sheets read. Admin authentication is local, with PBKDF2 passwords and
signed session cookies.

## Admin CMS

The admin area currently covers:

- `/admin/postari` — news
- `/admin/ghiduri` — guides
- `/admin/evenimente` — events
- `/admin/proiecte` — project hubs and editions
- `/admin/echipa` — team
- `/admin/membri` — member organisations
- `/admin/media` — Atlas media library
- `/admin/utilizatori` — local admin accounts

## Notable pages and components

- The homepage includes admission and student-life entry points, a project
  showcase, news, and an organisation/mission section.
- `/org` is the terse organisational identity page: stats, links to structure
  and transparency, a Manual card, partnership information, and impact
  placeholders.
- `/org/manual` is a prototype knowledge base for members and volunteers.
- `/ghiduri` groups published guides by the categories in
  `src/lib/data/resurse.ts` and links each card to `/ghiduri/[slug]`.
- `/despre-noi` is a separate warm/student-facing history and mission page.

## Current direction recorded at this date

Keep the public feature set focused on:

1. News
2. Guides
3. Events

Team and member-organisation data remain in the CMS and database even if their
public presentation changes.

The first identified step is the navigation cleanup and the removal of the
standalone `/despre-noi` page. No other routes or database tables were removed
in that pass. Further simplification should be done one slice at a time, with a
new dated snapshot if the data model changes.
