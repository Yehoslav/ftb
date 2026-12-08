# Media tags and usage metadata

Media carries two kinds of metadata besides the registry row itself:

- **tags** — where an upload came from (system tags) and optional editorial
  labels (user tags);
- **usage** — which content rows reference the asset and in which field.

## Tags

`media_tags` stores `(media_id, tag, kind)`, where `kind` is `system` or
`user`. System tags are written by the app from the upload context; user tags
are edited in the asset detail page.

| Upload context | System tag   | Used by                              |
| -------------- | ------------ | ------------------------------------ |
| `biblioteca`   | `biblioteca` | direct upload from the media library |
| `articol`      | `articol`    | post body (Editor.js image blocks)   |
| `coperta`      | `coperta`    | post/guide/event cover picker        |
| `ghid`         | `ghid`       | guide body                           |
| `eveniment`    | `eveniment`  | event body and description image     |
| `galerie`      | `galerie`    | event gallery                        |
| `profil`       | `profil`     | team/person profile photo            |
| `logo`         | `logo`       | member organisation logo             |

The context is sent by `MediaLibrary`/`ImagePicker`/`GalleryPicker` through the
`uploadContext` prop and stored by `POST /api/admin/media` (and by the URL
import endpoint). Unknown or missing contexts become `biblioteca`.

Existing media can be tagged from where it is currently used:

```sh
deno task media:backfill-tags --dry-run   # preview
deno task media:backfill-tags             # add inferred system tags
deno task media:backfill-tags --reset     # replace system tags first
```

The script reads the current content (post/guide bodies and covers, event
bodies, galleries and images, team/person photos, member logos) and adds every
matching system tag. Assets with no references become `biblioteca`. User tags
are never modified; `--reset` only clears system tags before the run.

User tags are lower-cased, whitespace becomes `-`, and each tag must match
`[\p{L}\p{N}][\p{L}\p{N}-]{0,31}`. System tag names are reserved. Up to 10 user
tags per asset.

`GET /api/admin/media` accepts `tags=a,b` (all listed tags must match) and
returns `tags` facets with counts for the filter chips.

## Usage map

`media_usage` stores `(media_id, entity_type, entity_id, field)` for every
registered content reference. It is maintained by `syncEntityUsage()` after
every create/update in `src/lib/server/content.ts`, and cleared when content is
deleted. `findMediaUsage()` and the asset detail/library usage dialogs read this
table instead of scanning content.

Content saved before this feature has no rows until it is backfilled:

```sh
deno task media:sync-usage
```

The same operation is available in `/admin/media/scan` as **Resincronizează**.

## Scanner as audit

`scanMediaUsage()` still reads the actual content and compares it with
`media_usage`:

- `missing` — a content reference with no stored row;
- `stale` — a stored row with no matching reference;
- `orphanRefs` — Atlas IDs referenced by content but absent from the registry.

The scan page shows the audit counts, per-card `audit` badges, and the
resynchronise action.

## Migration

Schema change is `drizzle/0010_far_morlun.sql` (`media_tags`, `media_usage`).
Apply it with `deno task db:migrate` against the target database, then run
`deno task media:sync-usage` once.
