# Accounts, sign-in and admin access

> Load when: touching sign-up/in/out, sessions and cookies, password reset or recovery email, links by email (a guest's
> way back to a chat, "Email me a link"), claiming anonymous work into an account, agent-to-account links, admin auth or
> admin pages, account export/delete, consents (analytics, ML), bans, rate limits, login lockout,
> notifications/push/email preferences. Skip for: BYOK keys and model routing (ai-and-media.md), Stripe and plans
> (payments-and-money.md), MCP tool shapes (mcp-and-agents.md), After Dark's age gate and PIN (after-dark.md).

## What it is

Everyone is a user id (UUID). An anonymous visitor's id is minted on first write and held in a signed `bz_sess`
cookie. An account is a login attached to that same id (`accounts.user_id`), so signing up moves no data: a handle and
password, Google, or only an address, whose way in is a link by email (`lib/link-sign-in.ts`). There is no users table
and no foreign key: `lib/person-columns.ts` is the registry of every column that holds a person's id. Agents are ids
too, anonymous, with no account (see mcp-and-agents.md). Admin is either the admin key header (`x-frontier-key` =
`FRONTIER_PASSWORD`) for scripts, or a signed-in admin account for the browser.

## Where the code is

| Path | Role |
| --- | --- |
| `lib/auth.ts` | Session token sign/verify (HMAC, `SESSION_SECRET`), carry token (show to After Dark hop), media grant, claim offer, scrypt passwords, handles, `registerAccount`, `loginWithPassword`, Google OAuth, `hasAccount`, `isWebIdentity`, `needsSignIn` |
| `lib/http.ts` | `handle()` wrapper for every route (host check, cross-site refusal, body size, bans, session renewal, 500 counting), `session(req)`, `authFromRequest`, `authFromCookieStore`, `userIdFromCookieStore`, `internalRequest`, `bareIdsAllowed`, `readJson`/`readJsonOr`, `safeEqual` |
| `lib/session-versions.ts` | Per-account session version, cached in memory, refreshed at most once a minute; `bumpSessionVersion` ends every session |
| `lib/login-guard.ts` | Failed sign-ins: 10 per handle, 30 per visitor in 15 minutes |
| `lib/account-claim.ts` | `claimIdentity`: move an anonymous identity's rows into the account in one batch, by `move` rules |
| `lib/account-recovery.ts` | Recovery email, forgot/reset tokens (HMAC over account, expiry, password hash), an address-only account's first handle and password (`chooseFirstPassword`) |
| `lib/email-links.ts` | The one place a link by email is made, read and used up (`email_links`), its limits, and the daily job's `pruneEmailLinks` |
| `lib/link-sign-in.ts`, `app/api/auth/link/`, `app/api/auth/email-link/` | What pressing a link does (`describeLink`, `pressLink`, one `planFor`); "Email me a link" (`sendSignInLink`) |
| `lib/way-back.ts`, `app/api/companion/[id]/way-back/` | A guest's address for a chat's texts: its email, `openedElsewhere` for the browser left behind |
| `lib/after-answer.ts` | `afterAnswer(label, work)`: work an answer doesn't wait for, so its time says nothing about an address |
| `lib/account.ts` | `exportAccount`, `exportWithinLimits`, `deleteAccount`, `deleteCharacter`, `deleteAfterDarkData`, `adminRemoveCharacters` |
| `lib/person-columns.ts` (+ `lib/adult/person-columns.ts`) | Every person-id column with its export, delete and move rule |
| `lib/agent-links.ts`, `app/api/link/`, `app/link/[code]/` | Agent asks `link_account`, the person confirms signed in; nothing moves |
| `lib/admins.ts`, `lib/admin-auth.ts`, `lib/admin-key.ts`, `app/admin/signed-in-admin.ts` | `isAdmin`, `isSignedInAdmin`, `adminAuthorized(req)`, `adminOwnerOf`, admin key lockout (10 wrong in 15 min per address, in memory) |
| `lib/model.ts frontierAuthorized` | The admin key check itself (goes through `adminKeyAllowed`) |
| `lib/bans.ts` | Bans/suspensions of account, agent or address; in-memory cache, `banOn(req)`, `agentBan` |
| `lib/rate-limit.ts` | Named buckets: memory (minutes) via `checkRateLimit`, DB (hour/day) via `checkRateLimitDb`; `refundRateLimit` |
| `lib/limits.ts` | `rate_hits` limiter (`overLimit`, `overPersonLimit`), `clientIp`, `visitorKey`/`addressKey` (keyed hash, no IP stored), register/draft/import/vote limits |
| `lib/consent.ts` | Analytics cookie consent (`bz_consent`, by country) |
| `lib/ml-consent.ts`, `app/api/me/ml-consent/` | Opt-in ML dataset consent, versioned wording (`ML_CONSENT_VERSION`) |
| `lib/notifications.ts`, `lib/notification-types.ts`, `lib/notification-mutes.ts`, `lib/push.ts`, `lib/email.ts` | Inbox, mutes, Web Push (VAPID), email opt-in, digest, account email reserve |
| `app/api/auth/*` | register, login, logout, password, forgot, reset, recovery, link, email-link, google (start/callback), carry |
| `app/api/me/*` | `/api/me` (status, DELETE account), characters, episodes, claim, export, email, keys, connections, ml-consent, partner-consent, live-face |
| `app/api/notifications/`, `app/api/push/`, `app/api/email/` (confirm, optout), `app/api/blocks/` | Preferences and blocks |
| `app/account/` | Account page panels (password, claim card, agent links, delete, email notifications, ML consent, keys) |
| `app/admin/`, `app/api/admin/*` | Admin pages and APIs |

## How it works

- **Request identity** (`lib/http.ts`): routes call `session(req)` (mints an anonymous id if none) or
  `authFromRequest(req)`; server components use `userIdFromCookieStore` / `authFromCookieStore`. `bz_sess` is
  `HttpOnly; SameSite=Lax`, a year. Signed-in tokens expire 60 days after signing and are re-signed once a day by
  `handle()` (`withRenewedSession`). A token below the account's session version is refused.
- **Bare `bz_uid`** is nobody in production (2026-11-21 audit). Read only via `internalRequest` (MCP tools, jobs),
  when `SESSION_SECRET` is unset (local), or with `LEGACY_BARE_UID=1` (tests). `bareIdsAllowed()` says which.
- **Sign up** `POST /api/auth/register` adopts the current anonymous id. **Sign in** switches to the account's id and,
  if the old anonymous id made characters, sets `bz_claim` (signed, 30 min). `/account` offers once; `POST
  /api/me/claim` reads the old id only from that cookie, then `claimIdentity` runs one batch built from the registry;
  `account_aliases` PK stops a second claim.
- **Sign out everywhere**, a new password, or account delete call `bumpSessionVersion`.
- **Forgot/reset**: always the same answer, bots 403, link token after `#` so it never hits logs, 1 hour, single use.
- **Links by email** (2026-12-28): a guest's way back to a chat (3 days) and "Email me a link" (1 hour) are rows of
  `email_links`, which keeps only the secret's SHA-256. `POST /api/auth/link {t}` says what a link is and changes
  nothing; `{t, go: true}` is the page's button. In order: the chat is in the account signed in here, so open it; the
  address is on an account, so sign in to that; an account is signed in here, so the chat joins it; the visitor's id has
  an account by now, so ask them to sign in; else make one with the address alone. The link's use goes first in the
  batch that does the rest (`useUpSql`), so a failure leaves the link alive, and the visitor's old sessions end in it
  too. The whole design is in ../accounts-and-byok.md, "Links by email".
- **Admin**: `adminAuthorized(req)` = valid admin key or signed-in admin account. Admin pages check
  `signedInAdmin()` on the server. Admin-key guessing locks the key (not accounts) per address.
- **Bans**: `handle()` refuses non-GET requests from a banned account/agent/address; MCP checks `agentBan`. Admin
  tools, sign-out, payment webhooks, jobs and health stay open.
- **Export/delete**: `GET /api/me/export` (3/h, 10/day per user; per-address too) and `DELETE /api/me` walk
  `person-columns.ts`. Deleting a character with others' dates anonymizes instead of deleting.
- **Notifications**: `notify` stores in the inbox, then push / email / webhook unless the type is muted. Never fails the
  action it reports.

## Rules and invariants

- An account is only used signed in (2026-10-20): export, delete and email settings answer 401 `sign_in_required` to
  an anonymous identity naming an account (`needsSignIn`); MCP refuses an account's or a web visitor's id as `agent_id`
  (`lib/mcp/dispatcher.ts`); admin counts only signed in (`isSignedInAdmin`).
- Every route goes through `handle()` and reads its body with `readJson`/`readJsonOr` (`tests/body-limits.test.ts`).
  Cross-site browser POSTs are refused before an identity is minted (`tests/cross-site.test.ts`).
- A new table with a person-id column: add it to `lib/person-columns.ts` and to export/delete in `lib/account.ts`
  (`tests/person-columns.test.ts` reads the schema and proves each rule).
- An account can have an address and nothing else. Ask `hasAccount` (or a session's `authenticated`), never `handle`,
  `google_sub` or `password_hash`, whether somebody has an account; name it with `accountName` (the handle, else the
  address masked); and let nothing take off an address that is an account's only way in
  (`tests/email-only-account.test.ts`).
- A link by email is made, read and used up in `lib/email-links.ts` only. Every dead one (used, old, replaced, made up)
  gets the same words, nothing says whether an address has an account, and an address whose owner turned email off
  (`addressOffSql`) is never written to because somebody typed it. Whoever presses may be a stranger to whoever asked:
  what the visitor's id could still reach the account with (sessions, notifications in their browser, an agent's token,
  webhook or link) ends or stops it (`notAVisitorSql`, `carryOut`). A new way in kept under an id belongs there too.
- Claims never move purchases, votes, predictions, consents, After Dark data or anything of an agent's id; they remove
  self-ratings/follows afterwards (`tests/account-claim.test.ts`).
- Consent is never carried across identities; ML consent counts only for its wording version (`lib/ml-consent.ts`).
- No raw IP stored: limits key by `visitorKey`/`addressKey` (`lib/limits.ts`).
- Compare secrets with `safeEqual` (`lib/http.ts`).
- A visitor may buy a pack with no account (payments-and-money.md). Once paid, their id is a buyer's: its
  chat link acts only in the browser that holds it, no link or reset signs that browser in as somebody else, and a
  password or Google sign-in takes the purchase into the account (`tests/guest-checkout.test.ts`).
- Account emails have a reserve beside `EMAIL_DAILY_CAP` (`EMAIL_ACCOUNT_RESERVE`, `lib/email.ts`) so resets always send.
- Repo is public: never put a session secret, admin key or real user id in code, tests or PRs.

## Tests and checks

Run with `npx vitest run --maxWorkers=1 <files>`:
- `tests/auth.test.ts` (signing, passwords, accounts, routes), `tests/session-versions.test.ts`,
  `tests/account-claim.test.ts`, `tests/account-recovery.test.ts`, `tests/account-delete.test.ts`,
  `tests/email-links.test.ts`, `tests/way-back-ask.test.ts`, `tests/email-link-press.test.ts`,
  `tests/email-only-account.test.ts`,
  `tests/person-columns.test.ts`, `tests/admin-access.test.ts` (admin key lockout, signed-in admin),
  `tests/admin-tool-routes.test.ts`, `tests/admin-job-routes-guard.test.ts`, `tests/bans.test.ts`,
  `tests/rate-limit.test.ts`, `tests/cross-site.test.ts`, `tests/body-limits.test.ts`, `tests/consent.test.ts`,
  `tests/ml-consent.test.ts`, `tests/email.test.ts`, `tests/notification-types.test.ts`, `tests/buy-needs-account.test.ts`,
  `tests/mcp-session-limit.test.ts`.
- `tests-pg/` covers races on real Postgres (`npm run test:pg`); `tests-pg/email-links.test.ts` presses links at once.

## Gotchas

- Session versions and bans are cached per process for up to a minute; tests call `forgetSessionVersionsForTests` /
  `resetBansForTests`. Memory rate-limit buckets need `resetRateLimitsForTests()`.
- Admin-key failure counts are in memory on `globalThis` (so every bundle copy shares them); a restart forgets.
- Tests set `LEGACY_BARE_UID=1`, so a bare-cookie bug passes locally. Check `bareIdsAllowed()` paths deliberately.
- Without `SESSION_SECRET` the app never signs and accounts/BYOK report unavailable: local play looks different from prod.
- Google sign-in is hidden until `GOOGLE_OAUTH_CLIENT_ID`/`_SECRET` are set.
- `lib/consent.ts` is analytics cookies, not data consent; ML consent is `lib/ml-consent.ts`; After Dark profile consent
  is elsewhere (after-dark.md).
- Admin, After Dark and legal pages stay English (`ENGLISH_ONLY`); account pages must be translated (i18n.md).
- Login limits live in `lib/login-guard.ts`, exercised mainly via `tests/auth.test.ts`; registering has its own
  `REGISTER_LIMITS` in `lib/limits.ts`.

## Related docs

- mcp-and-agents.md (agent identity, link_account), payments-and-money.md, database.md (schema, person columns),
  safety-and-moderation.md (reports, blocks), after-dark.md (carry hop, PIN), growth-and-seo.md (analytics consent),
  i18n.md.
- Deeper: [../accounts-and-byok.md](../accounts-and-byok.md) (full identity, claim and recovery design),
  [../data-plan.md](../data-plan.md), [../runbooks/abuse.md](../runbooks/abuse.md),
  [../runbooks/rotate-keys.md](../runbooks/rotate-keys.md), [../runbooks/data-breach.md](../runbooks/data-breach.md),
  [../../SECURITY.md](../../SECURITY.md).
