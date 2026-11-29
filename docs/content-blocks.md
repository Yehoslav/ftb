# Content format: Editor.js blocks

Public article and guide content is stored as an **Editor.js block document**.
The WordPress-era HTML was converted once, and the editor no longer converts
markup when it opens a row.

## Why it is blocks only

The editor was originally built to edit WordPress content locally, so it
converted stored HTML into blocks on open. That made the database hold two
formats indefinitely:

- the editor could not tell an HTML row from a block row without trying to
  parse it;
- guide pages rendered `{@html content}`, so a converted guide published raw
  JSON;
- saving a row silently rewrote it, and Editor.js **sanitizes block data on
  save**, so anything the sanitizer did not allow (images inside paragraphs,
  nested lists, `style` attributes) disappeared on the first edit.

Converting everything once removes the ambiguity: the storage format no longer
depends on whether a row has been edited since the WordPress import.

## The one-time conversion

`scripts/convert-content-to-blocks.ts`, run once per database:

```sh
deno task content:to-blocks --db .local-db/<copy>.db            # dry run
deno task content:to-blocks --db .local-db/<copy>.db --apply
deno task content:to-blocks --db .local-db/<copy>.db --only platforme-digitale
```

It never touches a remote database. `--sql-out <path>` writes the `UPDATE`
statements if the conversion has to be pushed to Turso by hand.

The converter (`scripts/lib/html-to-blocks.ts`) is script-only and uses
`linkedom`; the app no longer carries an HTML → blocks path.

### Sanitizer-stable output

Editor.js runs the sanitizer over every block when it saves. The converter
therefore produces output that survives that pass unchanged:

- images become `image`/`gallery` blocks, never paragraph text;
- runs of images separated only by whitespace or `<br>` become one gallery;
- nested lists become the List tool's `{content, meta, items}` shape;
- inline text keeps only `b i u s strong em mark code br a`, and links keep
  `href` plus an exact `target="_blank"` / `rel="nofollow noopener noreferrer"`;
- every other inline tag is unwrapped and `style`/`script` are dropped, matching
  what the sanitizer would have done anyway.

Before writing, every row is checked: visible text must survive, the image count
must match, and no block text may contain a tag the sanitizer would strip. A
failing row aborts the run.

## What the conversion changes

- Images inside Elementor paragraphs become image or gallery blocks.
- Layout CSS (Elementor `<style>` blocks, columns, the toggle/accordion widget)
  is not representable in blocks and is dropped. Text, headings, lists, tables,
  links, and images are preserved.
- WordPress widget-default CSS disappears; the site's own styles take over.

## Reading and editing

- `parseBlocks(content)` detects a block document.
- `blocksToHtml(blocks)` renders it for the public site.
- `contentToRenderHtml(content)` is what routes call: block JSON → HTML, with
  passthrough only as a guard for a row that was somehow never converted.
- `EditorJsEditor.svelte` opens a block document and shows a warning instead of
  converting anything if the content does not parse.

## Importing HTML

The old WordPress importer has been removed. If a future import writes HTML into
`content`, convert it before editing:

```sh
deno task content:to-blocks --db <database> --apply
```

Otherwise those rows open as empty documents in the editor.

## Reference copy

Before converting a database, keep the raw HTML:

```sh
sqlite3 -readonly <db> "select 'post' kind, id, slug, content from posts
  union all select 'page', id, slug, content from pages" > content.json
```

The local `.migration/legacy-content.json` used for this migration is
gitignored; the authoritative copy of the original content remains on Turso and
on WordPress until the decoupling is finished.
