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

Copies are written to `.local-db/<name>.db`. The directory is ignored by Git
and restricted to the current user (`0700`); each database file is restricted
to the current user (`0600`). The copy includes CMS content and user/account
records, so keep it private. These files are not encrypted by this workflow.

To refresh data, create a new name rather than replacing a snapshot that may be
used by a test. Remove an old local copy manually only after confirming it is
not in use.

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
path before running any migration. Do not run `deno task db:migrate` without
these overrides when `.env` points at Turso.

This isolates database changes only. Other integrations still use their
configured credentials: for example, WordPress authentication and media
uploads can still contact WordPress if those credentials are present in `.env`.
