# Admin authentication

Admin accounts are owned by this app. WordPress is no longer consulted for
login, and no WordPress password or application password is needed to sign in.

## Model

- `users` rows carry a `password_hash` and a `token_version`. A row with no
  password cannot log in; WordPress-era rows start that way and are kept only
  as provenance (`wp_user_id` is no longer read).
- Two roles: `admin` and `editor`. Only `admin` can open `/admin/utilizatori`
  and manage accounts.
- The first admin is the **owner**. There is no separate owner flag: the owner is
  simply the first account with role `admin` and a password.

## Creating the owner

### On a server (recommended)

This does not require `/setup` to be reachable through the proxy:

```sh
read -rs OWNER_PASSWORD
printf '%s' "$OWNER_PASSWORD" \
  | deno task user:create-owner \
      --username yehoslav \
      --display-name "Rudenco Yehoslav" \
      --password-stdin
```

The task uses `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` from `.env`, so run it
where those point at the target database. It claims an existing passwordless
account with the same username instead of creating a duplicate. Without
`--force` it refuses once an admin who can log in exists.

`--force` replaces or promotes an account, which is also the recovery path for
a lost password:

```sh
printf '%s' "$NEW_PASSWORD" | deno task user:create-owner --username yehoslav --force --password-stdin
```

### Through the browser

`/setup` is available only while no admin can log in. It creates the owner and
signs them in. Once an admin exists the route returns 404, so the window is
limited to the first boot.

Because the check is "no login-capable admin", a fresh deployment is claimable
by whoever reaches `/setup` first. Prefer the CLI, or create the owner
immediately after the first deploy.

## After setup

- Log in at `/admin/login`.
- Add other accounts at `/admin/utilizatori` (username, display name, optional
  email, role, initial password). Only admins see this page.
- Rotate your own password at `/admin/parola`.

The last login-capable admin cannot be demoted, deleted, or left without a
password; the operations are refused with an explanation.

## Sessions

- Signed HMAC cookie (`ftb_session`), `httpOnly`, `sameSite=lax`, `secure` in
  production, 7-day lifetime.
- The cookie payload carries `userId`, `tokenVersion` and display fields.
- Public pages read it statelessly (for the admin bar). Every admin route and
  admin API call re-reads the account and compares `tokenVersion`, so a
  password reset, role change or deletion revokes issued cookies.
- Changing your own password bumps `tokenVersion` and re-issues the cookie for
  the current browser; other devices are signed out.

## Passwords

PBKDF2-HMAC-SHA256 through WebCrypto, 16-byte random salt, 600 000 iterations,
stored as `pbkdf2-sha256$<iterations>$<salt>$<hash>`. Minimum length is 12
characters. Unknown usernames still cost a full derivation, so response time
does not reveal whether an account exists.

## Login throttling

Five failures for the same username + client address within 15 minutes block
that combination for 60 seconds. The counters live in process memory: a restart
clears them, and a second instance would keep its own. Revisit if the app is
scaled out.

## Environment

- `AUTH_SECRET` — signs session cookies. Required; no fallback to WordPress.
  (`REVALIDATE_TOKEN` is still accepted as a legacy fallback.)
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` — the account store.
- `ATLAS_API_URL`, `ATLAS_MEDIA_URL`, `ATLAS_API_TOKEN` — media storage.
  `ATLAS_MEDIA_URL` is only for serving media from another origin; leave it
  empty so stored `/media/...` paths stay site-relative.

## Migration notes

Migration `0007_local_auth` adds `users.password_hash` and
`users.token_version`. Existing rows keep `wp_user_id` for provenance but have
no password, so they cannot sign in until an admin sets one at
`/admin/utilizatori` or via the CLI.
