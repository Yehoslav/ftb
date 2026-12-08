# Safe local database copies

Use local SQLite copies for experiments, migrations, and test data changes.
The copy command makes a **read-only export** from Turso; it does not create an
embedded replica and cannot send local writes back to Turso.

## Create a snapshot

Enter the Nix development shell, authenticate the Turso CLI if needed, and
create a copy using the remote database name and a unique local name:

```sh
nix develop
turso auth login
deno task db:copy:turso REMOTE_DB_NAME migration-test
deno task db:copy:turso REMOTE_DB_NAME media-import-test
```

The helper runs Turso's read-only `.dump` command and streams it into SQLite.
It checks `PRAGMA integrity_check` and `PRAGMA foreign_key_check` before
publishing the completed copy. It refuses to overwrite an existing name.

The helper also baselines the copied migration journal. The remote database
already contains schema changes that were never recorded in
`__drizzle_migrations`, so the copied journal is empty and `drizzle-kit migrate`
would replay every migration and fail. When the copied journal is empty, the
helper probes each migration against the copy inside a rolled-back transaction,
records the newest one already reflected in the schema, and reports what remains
pending. A copy that already has journal rows, or that has no schema at all, is
left unchanged.

Copies are written to `.local-db/<name>.db`. The directory is ignored by Git
and restricted to the current user (`0700`); each database file is restricted
to the current user (`0600`). The copy includes CMS content and user/account
records, so keep it private. These files are not encrypted by this workflow.

To refresh data, create a new name rather than replacing a snapshot that may be
used by a test. Remove an old local copy manually only after confirming it is
not in use.

## Keeping the journal in sync

Changing a table means generating a migration, not pushing the schema:

```sh
deno task db:generate   # writes drizzle/00XX_*.sql and updates meta/_journal.json
deno task db:migrate    # applies it to the database selected above
```

Commit both the generated `.sql` file and the `drizzle/meta/` snapshot/journal
changes. Run `db:migrate` with the same `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`
overrides described below so it hits the intended local file.

`deno task db:push` updates the live schema **without** recording
anything in `__drizzle_migrations`, so `drizzle-kit migrate` (also run by the
dev server at startup) still believes the old migrations are pending and
replays them. The replay fails on the first statement that touches a column or
table a push already changed or dropped — typically `SQLITE_ERROR: no such
column: ...` — and nothing in that batch is applied.

If a push (or a manual schema edit) already happened, re-baseline so the
journal matches reality:

```sh
# inspect what the journal currently claims (compare with drizzle/meta/_journal.json)
sqlite3 -readonly .local-db/<name>.db \
  "select id, hash, created_at from __drizzle_migrations order by created_at;"

# record the newest snapshot the schema still matches:
deno task db:baseline
```

`deno task db:baseline` records the newest committed snapshot whose tables and
columns match the database, so subsequent migrations apply only what is really
pending. Pass an explicit tag (`deno task db:baseline 0010_far_morlun`) only
when the schema has drifted from every snapshot.

## Run commands against a copy

Set the local file URL and explicitly clear the Turso token on **every**
database-writing command:

```sh
TURSO_DATABASE_URL=file:.local-db/migration-test.db \
TURSO_AUTH_TOKEN= deno task dev

TURSO_DATABASE_URL=file:.local-db/migration-test.db \
TURSO_AUTH_TOKEN= deno task db:migrate
```

The shell environment takes precedence over `.env`, preventing the remote URL
or token in that file from being used by these commands. Verify the selected
path before running any migration. Do not run `deno task db:migrate` or
`deno task dev` without these overrides when `.env` points at Turso: the dev
server applies pending migrations at startup too.

Because the copy arrives baselined, `deno task db:migrate` applies only the
migrations that are still pending. Confirm the target first:

```sh
sqlite3 -readonly .local-db/migration-test.db \
  "select count(*) from __drizzle_migrations;"
```

This isolates database changes only. Other integrations still use their
configured credentials: for example, WordPress authentication and media
uploads can still contact WordPress if those credentials are present in `.env`.
