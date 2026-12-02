# Cloudflare integration plan

Status: **plan only, nothing configured**. This document records what to change
at Cloudflare for the admin area, in what order, and what has to be true before
each step is safe. No application code change is required for the core steps;
the app-side items are listed separately and stay deferred until needed.

Scope: Cloudflare in front of `ftbromania.ro`, with the existing HTTPS reverse
proxy sending requests to the app on port 3000. Paths in scope:

| Path                     | What it is                                    | Exposure                                   |
| ------------------------ | --------------------------------------------- | ------------------------------------------ |
| `/admin*`                | CMS pages                                     | owner/admin + editors                      |
| `/admin/login`, `/setup` | credential entry, first-run owner creation    | public until login / until an owner exists |
| `/api/admin/*`           | content, media and link APIs (session cookie) | authenticated                              |
| `/logout`                | session termination                           | authenticated                              |
| `/media/*`               | Atlas image delivery                          | public                                     |
| everything else          | public site                                   | public                                     |

## Goals

- Keep the public site fast and unauthenticated.
- Put a coarse, network-level gate in front of the admin entry points, on top
  of the in-app password hashing and login throttle.
- Never cache or challenge authenticated JSON.
- Make the origin unreachable except through Cloudflare, so the rules cannot be
  bypassed by hitting the VPS IP directly.

## Non-goals

- Replacing the in-app login, sessions or throttle.
- Changing the public site's caching or bot behaviour.
- Adding a CAPTCHA to the public site.

## Current facts to design around

- Admin auth is local (`docs/auth.md`); `/setup` exists only while no admin can
  log in, then returns 404.
- The login throttle is in process memory and keyed by
  `username + getClientAddress()`.
- The app must run with `ORIGIN` set to the public HTTPS origin behind the
  proxy; otherwise form POSTs fail SvelteKit's CSRF check. See
  [deployment.md](deployment.md#public-origin).
- `@deno/svelte-adapter` derives `getClientAddress()` from the **TCP peer**, not
  from `CF-Connecting-IP` or `X-Forwarded-For`. Behind Cloudflare + the reverse
  proxy this is the proxy address, so the throttle currently behaves as a
  per-username global lock rather than per visitor. Cloudflare-side rules are
  unaffected because Cloudflare sees the real client.
- The media import script (`deno task media:import`) posts to
  `/api/admin/media/import` with an admin session cookie. Anything that gates
  `/api/admin/*` must account for this non-browser client.
- `/media/` will be proxied to Atlas; it must stay public.

## Phase 0 — Verify the starting point

Before changing anything:

1. Confirm the DNS record is proxied (orange cloud) and the site is served
   through Cloudflare, not direct-to-origin.
2. Confirm TLS mode is **Full (strict)**.
3. From an external network, check whether the origin IP answers on 80/443
   directly. If it does, stop: Phase 1 is mandatory before any WAF rule is
   worth adding.
4. Record current response headers for `/`, `/admin`, `/media/<sample>` and
   `/api/admin/content/posts` (status, cache headers, `Set-Cookie`).
5. Note which Cloudflare features the plan includes (rate limiting rules,
   Access users, Bot Management). Mark anything unavailable rather than
   assuming.

Exit criteria: a short note of what Cloudflare sees and whether the origin is
reachable directly.

## Phase 1 — Lock the origin to Cloudflare

Pick one:

- **Firewall allowlist**: accept 80/443 only from Cloudflare's published IP
  ranges (updated automatically, or refreshed on a schedule).
- **Cloudflare Tunnel**: the origin makes an outbound connection and has no
  public inbound port at all.

Acceptance:

- Requesting the origin IP directly fails from outside.
- The public site and `/media/` still work through the hostname.
- The reverse proxy still sets/forwards what the app needs (Host, scheme).

## Phase 2 — Cache bypass for authenticated paths

Cache Rule → _Bypass cache_:

```
(starts_with(http.request.uri.path, "/admin"))
or (starts_with(http.request.uri.path, "/api/admin"))
or (http.request.uri.path in {"/setup" "/logout"})
```

Rationale: responses already carry `Set-Cookie` and are not cached by default,
but an APO/"Cache Everything" rule must never be able to cache an admin page.
Do not touch `/media/*` caching here.

Acceptance: `curl -I` against `/admin` shows no `cf-cache-status: HIT`; the
public site's caching is unchanged.

## Phase 3 — Security headers for the admin area

Transform Rule (Response Header Modification) scoped to `/admin*`:

- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: same-origin`
- optional `Content-Security-Policy` once the admin's inline styles/scripts are
  inventoried

Acceptance: headers present on `/admin` documents; absent/unchanged on public
pages unless deliberately added there too.

## Phase 4 — WAF rate limiting

Two rules, deliberately different:

| Rule             | Expression                                           | Suggested              | Action         |
| ---------------- | ---------------------------------------------------- | ---------------------- | -------------- |
| Credential entry | `http.request.uri.path in {"/admin/login" "/setup"}` | ~10 req/min per IP     | Block 5–10 min |
| Admin API        | `starts_with(http.request.uri.path, "/api/admin")`   | 120–300 req/min per IP | Block (short)  |

Notes:

- Cloudflare counts per client IP, so this is real per-visitor limiting even
  though the app currently sees the proxy address.
- Do **not** use a browser challenge here; a challenge response is HTML and
  would break the admin UI's `fetch` calls.
- Thresholds must leave room for normal editing (media listing, content saves,
  link syncing). Measure a normal session before choosing the API ceiling.

Acceptance: a scripted burst from one IP is blocked at the edge; a normal admin
session is unaffected; the media import still fits under the API rule (or is
covered by Phase 5's service token).

## Phase 5 — Cloudflare Access (recommended end state)

Self-hosted Access application covering:

```
ftbromania.ro/admin*
ftbromania.ro/setup
ftbromania.ro/api/admin*
ftbromania.ro/logout
```

Policy: allow only the owner's email (OTP/Google/GitHub), session ~24 h.
Result: the login page and the APIs are not reachable by the public at all.

Before enabling:

1. Create a **service token** for the media import script and any future
   automation, and add its headers to that script (`CF-Access-Client-Id`,
   `CF-Access-Client-Secret`). This is the only code change in this phase.
2. Confirm browser `fetch` calls to `/api/admin/*` carry the Access cookie
   (they do, same origin).
3. Keep `/media/*` outside the Access application.

Acceptance:

- Logged-out browser hitting `/admin` gets the Access login, not the app login.
- After Access, the app's own login still works.
- The import script succeeds with the service token and fails without it.
- Public pages and `/media/` are unaffected.

Rollback: remove the application; the app's own auth is still in place.

## Phase 6 — Optional: challenge high-risk admin traffic

Only if Access is not adopted:

```
(starts_with(http.request.uri.path, "/admin") or http.request.uri.path eq "/setup")
and cf.threat_score gt 10
```

Managed Challenge on HTML routes only. Do not challenge `/api/admin/*`.
Verify the score field is available on the plan.

## Phase 7 — Turnstile (only if Access is not used)

Adds a CAPTCHA-like check to `/admin/login` and `/setup`. Requires a widget and
server-side `siteverify` integration, so it is a code change, not a dashboard
toggle. Prefer Access; keep this as the fallback for plans without it.

## App-side follow-ups (deferred)

Not needed for Phases 1–6, but they close the loop:

1. **Trusted client IP.** Read `CF-Connecting-IP` (Cloudflare) or a configured
   `X-Forwarded-For` hop instead of `getClientAddress()` in the login action,
   gated by a `TRUSTED_IP_HEADER` setting and documented with the Phase 1
   firewall requirement. Without it, the in-app throttle stays global per
   username.
2. **Service token support** in `scripts/import-media.ts` for Phase 5.
3. **`Cache-Control: no-store`** on `/admin`, `/setup`, `/logout` responses in
   `hooks.server.ts`, so the app and Cloudflare agree.
4. **Security headers in the app** (instead of Phase 3's Transform Rule), if we
   want them enforced in every environment, not only behind Cloudflare.

## Things not to do

- Do not enable **Under Attack Mode**: it is global and would degrade the
  public site.
- Do not enable **Bot Fight Mode** globally without testing the media import and
  any other non-browser client.
- Do not challenge or cache `/api/admin/*` or `/media/*`.
- Do not rely on WAF rules while the origin IP is reachable directly.

## Verification checklist

- [ ] Origin unreachable except through Cloudflare.
- [ ] `/admin` has no `cf-cache-status: HIT`.
- [ ] Admin security headers present.
- [ ] Login/setup rate limit blocks a burst and ignores normal use.
- [ ] Admin API rate limit does not break a normal editing session.
- [ ] Access (if enabled) gates `/admin*`, `/setup`, `/api/admin*`, `/logout`,
      and leaves `/media/*` and the public site alone.
- [ ] Import script works with the service token.
- [ ] Rollback path documented: disable the rule/application, keep the origin
      firewall in place.

## Open questions

- Does the production plan include WAF rate limiting rules and Access seats?
- Is the admin served at the root (`/admin`) or under a prefix?
- Is a static IP available as a fallback allowlist?
- Will anything else call `/api/admin/*` besides the browser and the import
  script?
