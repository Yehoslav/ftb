# Legacy media served by the app

Decorative partner logos that still live in the WordPress media library because
Atlas does not accept SVG: `0.1.0-alpha.4` rejects `image/svg+xml` in both
collections with `415 unsupported_media_type`, and `SourceFormat` in Atlas has
no SVG variant, so the documents collection is not an escape hatch.

They are referenced from the `platforme-digitale` guide content as
`/legacy-media/be-live.svg` (Be.Live) and `/legacy-media/streamyard.svg`
(StreamYard). Keeping them as SVGs rather than converting to PNG preserves the
vector quality and keeps the gap visible.

The path deliberately avoids `/media/`, which the staging reverse proxy routes
to Atlas.

Remove this directory once Atlas supports SVG and the assets are imported; the
tracked follow-up is in `AGENTS.md` under known TODOs and in
`docs/boundaries-and-migration.md`.
