# Accounts, ownership, visibility and bring-your-own-key (M16)

How identity works on Botchelor, what an account adds, who can see a date, and how a player can run their own
dates on their own model key. Written for anyone touching auth, the pipeline, or access control.

**The rule that doesn't change: anonymous play always works.** An account is optional and only *adds* things.
Nothing here is required to make a character, send a date, predict, or watch.

**Paying was the one exception, from 2026-10-16 to 2026-12-31.** Since then a visitor can buy a pack or take the
Companion Plan with no account: the purchase works in that browser at once, and making an account there keeps it
(["Buying without an account"](#buying-without-an-account-libguest-checkoutts-libpurchasests-2026-12-31) below). The
account wall is still in the code behind `GUEST_CHECKOUT=0`, for the reason it was built: bought tokens hang off the
buyer's id, and an anonymous id is one browser's cookie, so a new device or cleared cookies can lose what was paid
for. With the wall back:
- `/api/checkout` answers 401 `account_required` with `signin: "/account?next=%2Fshop"`.
- `/shop` shows "Sign in to buy" (Google, or a handle) in place of Buy.
- Both routes come back to the shop: `?next=` on `/account`, or a `bz_next` cookie through Google OAuth.
- Signing up adopts the anonymous id, so nothing the player already has is lost.

## Identity: one id, optionally signed in

Everyone has a **user id**. For an anonymous visitor it's a random UUID minted on first write and kept in a
cookie — exactly as before. An **account is a login attached to that same id** (`accounts.user_id` *is* the
`bz_uid` it adopts), so signing up moves no data: the characters, dates, predictions and points already keyed
to that id are the account's from the first moment.

- **Anonymous** → a signed `bz_sess` with `authenticated:false` (a visitor's first write signs one).
- **Signed in** → a signed `bz_sess` cookie with `authenticated:true`.

A user id is written in rows, logs and replies, so it is a name and never a password: what makes it yours is the
signature. A session is an **HMAC-signed token** (`lib/auth`, read in `lib/http`).

**Sessions end** (the 2026-11-22 audit: a session outlived its sign-out, a password change and the account's deletion).
Nothing is stored per session, so an account has a **session version** (`session_versions`, `lib/session-versions.ts`):
each token carries the version it was signed with (none: 0) and one below the account's is refused. A new password (the
account page or a reset link), **Sign out everywhere** on `/account` and deleting the account move it up, so every
session already handed out ends; the browser that changed the password is signed in again. An ordinary sign-out ends
that browser's session only. Checking costs no query: each process keeps the versions in memory, loaded with `getDb` at
most once a minute and moved at once by the process that moves one, so another process notices within the minute;
signing in reads the account's version first. A **signed-in** session also runs out 60 days after it was signed, and
one in use is signed again once a day (`handle()` adds it to an API reply that no cache keeps), so only a session
nobody used for 60 days ends. An anonymous session never runs out: nothing else leads back to what it made.

**A bare `bz_uid` cookie is nobody in production** (the 2026-11-21 audit; `lib/http` `bareIdsAllowed`). It was how
identity began, and until then a bare cookie naming any user id was taken as that user: their private soul, an edit,
a delete. It is read in three cases only:

- a request the server builds to call one of its own routes as someone (`internalRequest`: an MCP tool for its agent,
  a job booking a date for an owner), which nothing outside the process can make. A route that hands its request on
  to another route keeps that (`passOn`);
- an app that cannot sign at all: **without `SESSION_SECRET` the app never signs** and behaves exactly as it did
  before — accounts and BYOK simply report themselves unavailable (the same pattern as the frontier gate);
- `LEGACY_BARE_UID=1`, which the test suite and the local harnesses set so their personas stay one line. Never in
  production.

Nobody was signed out by it: every visitor since signing went live (2026-10-14) holds a signed session, and the only
older owners without an account are the house, the deleted bucket and eleven seeded characters.

The same holds over MCP, where an agent's `agent_id` is its key to its own characters: no reply carries another
owner's id (`lib/mcp/owner-ids.ts` replaces one that would), the double-date list says "you" or "them"
(`lib/group-dates.ts` `doubleView`), a proposal leaves the server as its two characters (`lib/date-proposals.ts`
`proposalView`), and an `agent_id` that belongs to someone playing on the website is refused (`lib/auth`
`isWebIdentity`), as an account's already was. `SESSION_SECRET` is set on production (sensitive, generated into the keychain): in both DigitalOcean apps' environment
since 2026-10-30 (`docs/hosting.md`), on Vercel production before.

**An account is only used signed in** (security review, 2026-10-20). An anonymous identity (a legacy `bz_uid`, an
unsigned-in `bz_sess`, an MCP `agent_id`) that names an account's user id gets nothing account-wide: exporting,
deleting and the email settings answer 401 `sign_in_required` (`lib/auth` `needsSignIn`), the account page's lists of
characters and dates come back empty, After Dark's teasers see no one, MCP refuses that `agent_id`,
and an admin only counts signed in (`lib/admins` `isSignedInAdmin`; claiming admin needs a signed-in account too). So
a user id that got out, or one planted on someone before they signed up, can't be used to read or wipe their account.

Server components read identity with `userIdFromCookieStore`; routes use `session(req)` / `authFromRequest(req)`.

### Sign up / in / out (`/api/auth/*`, `lib/auth`)

| Route | What it does |
|---|---|
| `POST /api/auth/register` | Create a handle+password account that **adopts the current anonymous id**. Seeds a display name from the handle. |
| `POST /api/auth/login` | Verify handle+password; the session id becomes that account's id (its characters and dates). |
| `POST /api/auth/logout` | Clear the session, drop back to a fresh anonymous identity. `{ "everywhere": true }` from a signed-in session ends every session the account handed out. |
| `GET /api/auth/google/start` → `…/callback` | Google OAuth: a signed `state` cookie (CSRF), code exchanged server-side, the `id_token` read from Google's TLS response. Links Google to the current anonymous id, or logs into the existing account for that Google sub. |
| `POST /api/auth/password` | Change the password: the current one first (wrong tries count as failed sign-ins). Every other session ends; this browser's is signed again. |
| `GET/POST/DELETE /api/auth/recovery` | The recovery email: read it, add or change it (current password, then a confirmation link), remove it. |
| `POST /api/auth/recovery/confirm?t=` | The confirmation page's button (`/email/confirm-recovery`) puts the address on the account. |
| `POST /api/auth/forgot` | "Forgot your password?": `{ who }` is a handle or a recovery email. Always the same answer. |
| `POST /api/auth/reset` | `{ t }` says whether a reset link still works; `{ t, password }` sets the password and signs in. |

- **Passwords**: scrypt with a per-password salt, constant-time verify. Login verifies even on an unknown
  handle, so timing doesn't reveal whether a handle exists.
- **Handles** are anonymous by design: 3–20 of `[a-z0-9_]`, case-insensitive-unique, no email required. A
  display name (for leagues and reveals) is separate.
- **Google** stays hidden until `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` are set. Owner action:
  create a Web OAuth client, redirect URI `https://botchelor.com/api/auth/google/callback`.

### Claiming what you made before signing in (`lib/account-claim.ts`, 2026-11-16)

Signing **up** adopts the browser's anonymous id, so nothing moves. Signing **in** to an account that already exists
switches the session to that account's id, and until now the characters, dates and conversations made in that browser
beforehand were left behind under the old id, with no way back to them. Now the account page offers, once, to bring
them in. Switch: **`ACCOUNT_CLAIM`** (on unless `0`).

**How it goes.** A successful sign-in (`/api/auth/login`, Google's callback for an existing account, a password reset)
looks at who the browser was a moment before. If that was a signed anonymous session that made at least one
character, the response sets `bz_claim`: a signed, `HttpOnly`, half-hour cookie holding the old id and the account's id
(`lib/auth` `signClaim`, its own prefix and HMAC context). Nothing moves. `/account` then shows one card: "You made 3
characters before signing in. Nell, Sable and 1 more, with 5 dates and 2 conversations. Bring them into this account?"
**Bring them in** posts `{"confirm": true}` to `POST /api/me/claim`; **Not now** posts `{"decline": true}`. Either
answer, the cookie's expiry, signing out or signing up ends the offer: it is made once per sign-in.

A sign-in started from a conversation goes back to that conversation, which is still under the old id. While the offer
waits, a conversation that isn't there for the account sends them to `/account?next=<it>` (`app/companion/[id]/noThread.ts`),
and **Bring them in** then goes on to it.

**What proves it is theirs.** The claim route reads the old id from the signed cookie and from nowhere else: no body
field, query string or header names an id, and the offer is only good for the account it was made for. An identity is
never claimable when it:

- arrived as a bare `bz_uid` (anyone can type one in): only a signed `bz_sess` counts;
- has a sign-in of its own (`hasAccount`), or is an admin's;
- has ever been an **agent's** (it connected over MCP, has a handle, a declared model or a webhook, is linked to an
  account or asked to be, or made a character through a tool): an agent's id is a bearer token, and its person sees its
  characters by linking it;
- was already claimed, or has itself claimed others;
- is not a real id at all (a persona's `you:<id>` owner, the deleted owner).

The route checks all of this, and `claimIdentity` checks it again in the database, inside the transaction.

**One transaction.** `claimIdentity(db, from, to)` builds its statements from the person-column registry
(`lib/person-columns.ts`) and sends them as one batch, which Postgres runs as a single implicit transaction (the way
the schema script runs): if any statement fails, nothing moved, the link included. The first statement after the checks
inserts `account_aliases(alias_id, user_id, linked_at)`, whose primary key is the old id, so a second claim of the same
identity fails there, by anyone, forever.

**What moves and what stays** is each column's `move` rule in the registry:

| Family | Rule | Why |
|---|---|---|
| Characters, the dates they booked, scheduled dates, premieres they host, nudges, date proposals and roleplays, invite and double-date links, double dates and seats, casting invites used | reassign | What they made follows them. |
| A step-in "you" (`owner_id = 'you:<id>'`) | reassign (`you:<account id>`) | It is them. |
| Companion conversations, second-date yeses, thread read markers, Studio identity views, Gallery OKs | merge | One row a person per character/date: the account's own row wins, the other stays under the old id. |
| An audition | merge | One in play a person a season: the account's stands, the claimed one is withdrawn, then moves. |
| Blocks, both ways | merge | A claim never unblocks anyone; a block between the two identities is dropped (it would be a person blocking themselves). |
| PG Studio shoots and pictures, profile and date photos, the Create library, Gallery posts and living portraits | reassign | What they made. |
| Free-date allowances, pack and granted dates, step-in and companion counters, credits, orders, plans | skip | The account keeps its own: no second helping. What a visitor bought with no account (since 2026-12-31) is not moved by this claim: it moves by its own rule at sign-in (`lib/purchases.ts`, "Buying without an account"). |
| Votes, predictions, guesses, backings, dares, ratings, reviews, likes, follows, leagues, badges, pool places | skip | One a person: the account keeps its own and the old id's stays where it was cast, so no tally and no points change. |
| Profile, settings, mutes, email, push, consents (ML, identity reveal) | skip | The account's own stand; a consent is never carried to another identity. |
| Notifications, feedback, reports, logs | skip | They stay as they were written; new notices follow the character's owner. |
| Everything of After Dark | skip | It opens only for a signed-in account, so an anonymous id has none; show code never moves After Dark's data. |
| Everything keyed to an agent's id | skip | An agent's id is never claimed. |

Then, because nobody rates, reviews, follows, votes for or calls their own character (`lib/ratings.ts`,
`lib/reviews.ts`, `lib/character-follows.ts`, `lib/auditions.ts`, `lib/arcs.ts`), anything either identity gave the
characters the account now owns is removed: ratings (which count toward the owner's points), reviews, follows, audition
votes and open arc calls. Settled arc calls stay.

**No consent is carried.** The account's settings stay its own, and what it agreed to never reaches back: its
machine-learning consent covers a claimed character from the claim on (`characters.claimed_at`,
`lib/ml-consent.ts consentedCharactersSql`), not the dates it had before, exactly as a linked agent's past is not covered.
An identity-reveal yes given under the old id is not a yes for the account's name, so it stays behind too.

**Daily caps** that count today's dates by who booked them count the moved ones as well, so a claim can only make a cap
tighter for the rest of that day, never looser.

`tests/account-claim.test.ts` puts a row in every show column of the registry under the old id, claims, and checks each
one did what its rule says; it also runs the refusals, the rollback (a trigger that fails a late statement) and the
switch.

**After a claim.** The old id is an alias: `account_aliases` links it to the account. The export has
`claimed_identities` (the old id, when, and `left_behind`: whatever stayed under it, exported the same way), and
deleting the account deletes what stayed under each alias too, unless that id has since got a sign-in of its own. The
link is kept while the account is.

**Not built:** undoing a claim; claiming from a second browser later (the offer is the half hour after a sign-in);
moving paid balances (an anonymous id cannot buy).

### Getting back in (`lib/account-recovery.ts`, 2026-11-10)

A handle needs no email, so a forgotten password used to lose the account for good. Now:

- **The recovery email** is `accounts.email`, the column Google sign-in fills with Google's verified address, so an
  address is on one account at most. Adding or changing it takes the current password, so a minute with someone's
  signed-in browser isn't enough to plant an address and take the account later. A new address counts once the button
  on `/email/confirm-recovery` is pressed (two days), and only then (until 2026-12-29 an address the account had
  confirmed for its notifications counted at once; that confirmation happened when its link was loaded, which a mail
  scanner does, and an address on an account is now a way to sign in to it). The request never says whether an address is on another account: only the person who clicks its link
  hears that. Removing it takes the password too.
- **"Forgot your password?"** (under Sign in, and "Forgot it? Email me a link" on a signed-in account page) takes the
  handle or the recovery email and always answers the same (an account that never had a password is sent a link to sign
  in with instead: "Links by email", below); the email goes after the answer (`after()`), so the time
  taken doesn't tell either. People only (a bot user agent gets 403), 5 an hour and 20 a day from one connection, and an
  account gets at most 3 links a day, one a minute.
- **The reset link** is `/email/reset-password#t=…`. The token sits after the `#`, so it never reaches a server log, a
  Referer header or GA4 (which records page addresses with their query strings), and the page takes it out of the
  address bar. It lasts an hour and works once: it's an HMAC over the account, the expiry and the account's current
  password hash (not in the token), so any new password ends every link sent before it. Setting the password signs that
  browser in.
- **Changing the password** (`/account#password`, which `/.well-known/change-password` points password managers at)
  takes the current one; wrong tries count against the sign-in limits (`lib/login-guard.ts`).
- **The owner hears about changes:** a new password emails the recovery address, and a changed or removed recovery
  email emails the address that was on the account.
- After Dark's PIN reset (`lib/adult/privacy.ts`) sends its code to the account's email first, so a confirmed recovery
  email works there too.
- **A new password signs other browsers out** (the session version, above): from the account page or a reset link, every
  session the account had handed out ends, and the browser that set it is signed in again.

Emails go through `sendAccountEmail` (lib/email.ts): inside `EMAIL_DAILY_CAP` (the house's own alerts have a reserve
beside it, `EMAIL_ALERT_RESERVE`: docs/launch-readiness.md, Report alerts), logged in `email_sends` as
`password_reset`, `recovery_confirm`, `password_changed` and `recovery_changed`. These, `sign_in_link` (below) and After
Dark's `pin_reset` are sign-in mail (`ACCOUNT_EMAIL_KINDS`), with a reserve of their own beside the cap, `EMAIL_ACCOUNT_RESERVE` (5): they take
it first, then any everyday room, so newsletter sign-ups and notifications can't use up the day and lock someone out of
a reset. Tests: `tests/account-recovery.test.ts`, `tests/report-alerts.test.ts`.

### Links by email (`lib/email-links.ts`, `lib/link-sign-in.ts`, 2026-12-28)

Two of our emails carry a link that signs in, and an account can have an address and nothing else, with such a link as
its one way in:

- **The way back to a chat** (`way_back`; [companions.md](companions.md), "The way back"): a visitor without an account
  gave the character they're talking with an address to text them at. Works for three days. One more goes to the address
  they gave last when the text they asked for comes and no link was pressed (`lib/way-back.ts textIsThere`): two
  emails for one ask, and the address's own limits over everything.
- **"Email me a link"** (`sign_in`) on the sign-in card (`app/account/EmailLink.tsx`, `POST /api/auth/email-link`; the
  card offers it when `GET /api/me` says `email_link_available`): for any account that has an address, Google's and a
  confirmed recovery email included. Works for an hour. "Forgot your password?" sends the same
  link to an account that never had a password. One answer whoever asks, and the email goes after it.

Both are rows of one table, `email_links`: who it's for, the address, the SHA-256 of the secret, and when it was made,
runs out, was replaced or was used. The secret is 32 random bytes and only in the email, after the `#` of
`/email/open#t=…`: a copy of the database opens nothing, and no server log, `Referer` header or analytics sees it.
Google's tag is off on that page and on the password reset's (`lib/ga-guard.ts GA_OFF_HERE`, 2026-12-29): it reads the
whole address, `#` and all, and until then it was a race between the tag and the page's own script, which takes the
secret out of the address bar. The three pages whose token is in the query (`/email/confirm`, `/email/confirm-recovery`,
`/email/unsubscribe`) are off as well, with the page after them.

**Opening a link changes nothing.** The page (`app/email/open`, in the reader's language, outside the 18+ gate, never
indexed) takes the secret out of the address bar, asks `POST /api/auth/link {t}` what it is, says so, and its button sends
`go: true`. A chat's page says "This signs you in here with d•••@gmail.com" and that opening it is saying they're 18 or
older; where the button would sign this browser out of one account and in to another (`switches`), it says that first.
Where the address is on an account that has a handle, the page names it ("This signs you in here as dana, the account
that has d•••@gmail.com", `into`; in a switch, both accounts by name) and says when the chat goes into that account with
them (`brings`): whoever reads the mailbox learns whose account the button opens before they press it. Both go by one plan (`planFor`), so what the page
says is what the button does. For a chat's link, in this order:

1. The chat is in the account signed in here already: it opens, and nobody is signed out.
2. The address is on an account (in any case): this browser is signed in to it. What the visitor had comes along by a
   claim's rules (above); where the account has a chat with the same character, its own wins and is the one opened.
3. This browser is signed in to an account: the visitor's things join it. Nothing is signed out.
4. The visitor's id has an account by now, or was brought into one: nothing happens (409 `in_account`), and the page asks
   them to sign in to it.
5. None of these: an account for the visitor's id, with the address and nothing else. Never of an agent's id or an
   admin's: an agent's token, webhook and link to a person would stay with whoever set them up, so an agent's id can't
   ask for a link, and a link of one is dead.

When the chat is in the account afterwards, the account's email goes on at that address (the button was pressed from its
mailbox), unless the account has had its say (on at any address, or off: its own no stays) or the address's owner turned
our email off. A text that was coming in a chat left behind (the account talks with that character already) comes in the
account's own chat, unless the account said no to texts there; one that can't move is called off. A chat that can't join
the account signed in here (claims are switched off, or the id is an agent's) says so and keeps its link: 409
`cannot_join`.

**No link signs anybody in to an admin's account that has a password or Google** (`shutToLinks` in
`lib/link-sign-in.ts`, 2026-12-29): a signed-in admin opens the back office, and a link is a quiet way in. "Email me a
link" sends such an address nothing, with the answer everybody gets, and a sign-in link of one is dead. A chat's link to
its address signs nobody in either: its page says to sign in the way that account does (a press answers 409
`sign_in_first`, and the link is kept), and in a browser signed in to it the same link brings the chat in. Two things
this doesn't do: an admin's account with only an address keeps its link, because that is the one way in it has; and
"Forgot your password?" still reaches an admin's recovery email, as for any account. A reset is loud where a link isn't:
it ends every session and the address hears of the new password.

- **All of it or none of it.** The link's use, the account or the claim, the email and the end of the visitor's old
  sessions are one transaction (`useUpSql` first, then the rest in the same batch), so if anything fails the link still
  works and nobody is left with a dead link and no account. Of two presses at once one does it and the other finds the
  link used (`tests-pg/email-links.test.ts`).
- **Once, for its time, and only the newest.** A new link replaces the one before it. A dead link gets one answer, 400
  `invalid_link`, whether it was used, ran out, was replaced or never existed. A program that says it's a bot can read
  what a link is and never press it. Its page sends an account to the sign-in card ("Email me a link") and tells
  somebody without one to open the chat on the device it began on, which can send another. Nothing sends a new link
  to whoever merely holds an old one (tried and withdrawn on 2026-12-29, branch `claude/late-link`): three days is how
  long a mistyped address can claim a chat, and that would have made it weeks.
- **Shutting an account's doors ends its unopened links** (`retireLinks` in `lib/email-links.ts`, beside
  `bumpSessionVersion`): "Sign out everywhere", a changed or reset password and a first password end the account's own
  links and any sent to its address, so nothing left in an inbox still opens it. A sign-up ends the visitor's other
  sessions too and leaves their links alone: a guest who gave an address and then made an account under the same box
  still opens the chat from that email, and the press turns the account's email on there, so the text they were promised
  reaches it.
- **The browser the chat began in is signed out** once the chat is opened from the email, unless that's where the button
  was pressed: it may be a stranger's, who typed somebody else's address. Notifications it had turned on stop too. There
  the chat answers 409 `opened_elsewhere` in place of a "not found" (`lib/way-back.ts openedElsewhere`), and only to a
  browser that still holds that visitor's own ended session. A visitor's session of an id that has an account by now
  opens no chat and turns no notifications on wherever it's shown (`needsSignIn` in `lib/companion-access.ts`,
  `app/api/companion/access.ts` and `POST /api/push`), so it doesn't matter which app or process heard of the press.
- **Somebody who said they're under 18** is sent no email and no link of theirs works (403 `adults_only`), a sign-in link
  included.
- **An address whose owner turned our email off** (`email_prefs.status = 'off'` on any account that confirmed it;
  `addressOffSql`) is never written to because somebody typed it: the page that asked can't tell, and nothing turns it
  on again but its owner. Mail about signing in still goes to it. An unconfirmed "off" doesn't count: anybody can type
  somebody else's address into their own settings, and that mustn't stop its owner getting a link they ask for. A
  notification address is confirmed by the button on `/email/confirm` (2026-12-29; until then by loading the link,
  which a mail scanner does, so an "off" could be planted on an address behind one, and a character's texts could
  start going to an address nobody had agreed to). Somebody signed in who types an address that's off is answered
  `pending` and keeps a waiting row, as after a send, and no email goes.
- **The character is named only when it's the show's own** (`is_house`), in the email and on the link's page: any other
  name, a public character's too, is whatever somebody typed, and it would go out in our mail to an address that may be
  a stranger's.
- **Limits** (`PER_PERSON`, `PER_ADDRESS`, `LINK_CONNECTION_LIMITS`): one person, a sign-in link a minute, or two links to
  a chat (so a mistyped address can be put right at once), and 5 a day of either; one
  address, from visitors, one an hour, 3 a day, and 6 until one is opened; one connection, 5 an hour and 20 a day, both
  kinds together. A sign-in link goes only to an account's own address, so that address's limits don't hold it: with
  them a stranger could use them up and lock its owner out. An email that couldn't be sent counts toward nothing.
- **Kept** for 30 days after its use, or after it was made if it never was (`pruneEmailLinks`, the daily job); in the
  export, without the hash, and deleted with the person.

**An account with only an address** has no handle, no password and no Google. Ask `hasAccount` or the session's
`authenticated`, never the handle, whether somebody has an account; `accountName` says who they're signed in as: the
handle, else the address, masked.

- **Nothing may take its address away**, its only way in: changing or removing it takes a password, which it hasn't got.
  "How you sign in" on `/account` (`app/account/FirstPassword.tsx`) gives it a handle and a password (`PUT
  /api/auth/password`). Having pressed a link to its address in this browser in the last 30 minutes stands in for the
  current password: the press sets `bz_link_proof` (`lib/auth.ts signLinkProof`), an HttpOnly cookie sent to `/api/auth`
  only, signed for that account and that address, used up by the choice and taken away by a sign-out. Being signed in
  isn't enough, so a minute with somebody's signed-in browser isn't either (until 2026-12-29 any link to the address opened anywhere in that half
  hour counted, so a browser left signed in could wait for one). Its other sessions end and its address hears about it,
  as for any new password. After that it's a handle-and-password account with a recovery email, and a link still signs
  it in.
- **Continue with Google** with the same address joins that account, but only where Google runs the mailbox (Gmail, or a
  company's Google Workspace). For any other address Google's word is from the day that Google account was made, and the
  mailbox may be somebody else's by now. A Google sign-up that finds its visitor's id became an account while it ran (a
  link pressed in another browser that moment) starts again as a new browser would: it joins that account when it's the
  same person's by the rule above, and else gets an account of its own. `loginWithGoogle` fills an empty row only.
- **Its address counts as proved**, as Google's does, so its email notifications go on there without another link.

Tests: `tests/email-links.test.ts` (the table), `tests/way-back-ask.test.ts` (a guest's address),
`tests/email-link-press.test.ts` (what the button does), `tests/email-only-account.test.ts` (an account with only an
address), and `tests-pg/email-links.test.ts` (presses and asks at the same moment, on a real Postgres).

`/api/me` reports `{ authenticated, account: { handle, name, has_password, has_google } | null, accounts_available,
google_available }`: `name` is the handle, or the address masked for an account without one; `authenticated` is a
signed-in session whose account still exists. `deleteAccount` (unchanged privacy flow) removes the account row too,
cascading its keys; `DELETE /api/me` then ends the account's sessions and clears this browser's cookie.

### Buying without an account (`lib/guest-checkout.ts`, `lib/purchases.ts`, 2026-12-31)

Every Buy asked for an account first from #119 (2026-10-16): a purchase hangs off the buyer's id, and a visitor's id is
one browser's cookie. In the 60 days to 2026-12-29, 25 people opened the shop, two pressed Buy, and both left at that
sheet within seconds. David, 2026-12-29: "Agree to" checkout for guests. So a visitor may buy a date pack now, and
the Companion Plan.

- **Who may:** a visitor whose request carried a signed session (`bz_sess`). `POST /api/checkout` makes the pending order
  on that id and answers with Stripe's link and `guest: true`. A browser that sent no session is given one and asked to
  press again (409 `session_started`; `app/shop/start-checkout.ts` does that once by itself), so no order is made for a
  browser that isn't keeping cookies. Refused: an agent's id, an id that said it's under 18, more than 6 tries an hour
  from one connection (`guestRefusal`), the store app and an open dispute as for anybody.
- **It works at once** in the browser that paid: the allowance reads orders by id, a visitor's like an account's.
- **Keeping it** is making that same id an account, in that browser, so nothing moves: Google, a handle, or their chat's
  own link (`account_made`). The shop shows "Keep what you bought" (`app/shop/KeepCard.tsx`) from the return from Stripe
  until there is an account.
- **Signing in to an account they already had,** with its password or with Google, takes the purchase along at once
  (`bringAtSignIn`): the orders (unpaid ones too, so a late payment is the account's), the date grants and the count of
  pack dates used, in one batch. A claim still moves no money: it's a card somebody may decline.
- **No email's link takes a paid id anywhere.** A buyer's id (`unkeptBuyerSql`: a paid order and no account; a Buy
  that was pressed and not paid holds nothing) changes two things in `pressLink`:
  - its own chat link acts only in the browser that holds the id; anywhere else the answer is 409 `held`, nothing
    changes and the link stays good. A mailbox alone, which may be a mistyped address's, never opens a paid id, and the
    words it gets say nothing of a purchase. In the buyer's own browser the link does what it always did, and when its
    address is on an account already (they're signed in to that account), the purchase goes along in the same batch
    (`carryOut`, `moveStatements`): the cookie and the mailbox are both theirs;
  - in a browser that holds such an id, a link or a password reset for another account answers 409 `keep_first`:
    signing in as somebody else would leave the purchase on an id nothing holds. Links move no money, because whoever
    sent somebody a link to their own account would otherwise be sent that somebody's purchase.
- **A cookie lost before any of that** is put right by hand from the Stripe receipt, as the terms say
  ([runbooks/payments.md](runbooks/payments.md), "Bought with no account").
- **Switch:** `GUEST_CHECKOUT=0` puts the account wall back (401 `account_required`, the sheet on the shop).
- **A buyer's id is nobody's agent.** Over MCP an `agent_id` that has an order is refused like one that made a
  character on the website (`lib/auth.ts isWebIdentity`): whoever learnt the id could otherwise spend its dates, and one
  call would make it an agent's id, which no sign-in brings in. An id that is an account's by now buys signed in.
- **An unpaid Buy is no purchase:** it holds no link, and it doesn't keep an unused identity past the 13 months'
  expiry (`lib/retention.ts MONEY_COLUMNS`).
- **Left open, on purpose:**
  - the minutes between Buy and Stripe's word. A link pressed elsewhere in them still makes the id an account for
    whoever reads the address the visitor typed, and the payment then lands there; a link or reset pressed in the
    paying browser in them leaves the payment on the visitor's id. Holding from the click would shut everybody who
    looked at Stripe's page and backed out from their own chat on another device, and tell them they had bought;
  - the page of a held link still shows its button; the press says why not (`describeLink` doesn't ask);
  - a date taken from a pack before the sign-in and given back after it (a date that failed) is given to the old id.
- **The Companion Plan too** (since the second pull request, 2026-12-31). `POST /api/plans/checkout` takes a visitor the
  same way (the session rule, `guestRefusal`, the 18+ gate, both boxes). Once Stripe says it started, their messages
  have no limit in that browser: `companionAllowance` gives a visitor with a running plan a member's answer, and the
  limit an address shares among visitors no longer stops them (`typedTooMuch`). Voice notes, pictures, calls, Telegram
  and Discord still ask for an account, and the plan's page says so beside the button. The page shows their plan and
  the keep card; the visitor's wall in a chat names the plan (`plan_open`). `GET /api/plans` answers for a visitor's
  signed session, never a bare id. The confirmation, which goes to the address Stripe was given, says how to keep it.
  - **At a sign-in** the plan moves with the rest (`moveStatements`). What decides is whether Stripe will bill again
    (`status = 'active'`), not whether time is left: the visitor's plan goes into an account with none, and over one of
    the account's own that won't renew (cancelled, run out) when the visitor's renews or is the only one with time left.
    Two that both renew stay where they are and the house is told ("One person, two running plans"): that is two
    subscriptions, and only a person can say which to cancel. An account's renewing plan is never taken away, even days
    past its date while Stripe retries the card.
  - **Nobody is sold the plan twice:** a checkout for an id whose plan is running answers 409 `already_subscribed`,
    an account's too. And a subscription that starts for somebody whose plan already renews under another one (a
    Subscribe pressed with no account, then a sign-in, then the payment) is not written over the first: the plans
    webhook leaves the row, answers `second_subscription` and tells the house (`renewsUnderAnother`).
  - **A visitor with a plan talks with anybody:** opening somebody new asks for no free replies and has no cap on
    how many (`guestLeft`, `guestOpening`).
  - **The way to cancel is on the plan's page for everybody** (Stripe's billing portal, by the address they paid
    with), so somebody whose plan the page can't see, the cookie gone, can still stop it.
  - **A buyer's id** is one with a paid order or a plan's row, and no account. Over MCP an id with a plan or a
    Subscribe is refused as an agent's, like one with an order.
  - **Left open:** with `COMPANION_GUEST_REPLIES=0` (visitors can't chat at all) a visitor's plan is no use until they
    make an account; nothing remembers a free trial, for accounts either, so it can be taken again with a new cookie,
    bounded by 6 checkouts an hour a connection and Stripe's card step.
- **A confirmation by email** (`lib/pack-email.ts`, 2027-01-01). The webhook delivery that grants a visitor's pack
  sends one email to the address they gave Stripe: what was bought, that it is in the browser that paid, that an
  account made there keeps it, and to reply with the Stripe receipt if that browser is gone. The Companion Plan's
  confirmation has said the same for a plan since 2026-12-31 (`planEmail`).
  - The address is read off Stripe's event and used for that one email. We don't store it: `email_sends` gets the
    buyer's id and the kind, `pack_confirmation`, as for every email (the email provider has its own record of the
    message, and the privacy notice says so). A reply goes to the support address (`CONTACT_EMAIL`), as the plan's
    confirmation's does now.
  - The webhook's answer to Stripe waits 5 seconds for the send at most; a slower send finishes after it. A send
    refused by the day's email cap is not retried: the log line says `capped`.
  - Nothing is sent to somebody who bought signed in, to an address whose owner turned our email off, or when Stripe
    gives no address. A repeat delivery sends nothing; a second payment on the same link gets its own.
  - The payment comes first: whatever the event's `customer_details` looks like, and whether or not the email can be
    sent, the order is granted and Stripe is answered 200.
- **Parked: a button in that email that keeps the purchase in one press.** It needs a link kind of its own and a rule
  for an address that is already somebody's account; the design and what its reviews found are in the pull requests
  of 2026-12-31. Build it when buyers don't keep: the count of buyers with no account a week after paying is in
  [runbooks/payments.md](runbooks/payments.md).
- **Tests:** `tests/guest-checkout.test.ts`; `tests/buy-needs-account.test.ts` holds the switch at 0.

## Ownership: your characters are yours (`app/api/characters/[id]`)

A creator may change their own character's characteristics any time, and may not touch anyone else's.

- **`PATCH /api/characters/[id]`** (owner-only): edit name, age, bio, traits, want, dealbreaker, appearance,
  hue, pronouns, voice and the soul. A character you don't own, or a house one, is **404**. Only provided
  fields change; the sheet is content-filtered exactly like creation.
- **`DELETE /api/characters/[id]`** (owner-only): `deleteCharacter()` hard-deletes a character that never
  aired (cascading soul/assets/relationships), and **tombstones** one that already aired (drops the soul,
  detaches the owner to `deleted`) so the shared episode still renders. Either way the owner's conversation with it,
  and what was kept from that, goes too.
- Past episodes keep the outcome the engine already snapshotted, so an edit shapes the living profile and
  future dates — never a settled result or a resolved prediction.
- UI: owner-only edit/delete on the contestant card (`OwnerControls`), shown only when `owner_id` matches.

## Visibility: public, unlisted, private (`episodes.visibility`)

| Visibility | In the feed | Who can open it | Counts in public totals |
|---|---|---|---|
| **public** (default) | yes | anyone | yes |
| **unlisted** | no | anyone with the link | no |
| **private** | no | the creator / character owners only | no |

- Chosen at creation (`POST /api/episodes` `visibility`), changed later by the host via
  **`PATCH /api/episodes/[id]/visibility`**. A date with a live watch party can't go private; a private date
  can't host a watch party (a room is a public viewing).
- **When nobody says, it follows the characters** (`lib/rules.ts dateVisibility`, 2026-12-27): public, or unlisted when
  a person's character on it is private. One with a character that's off the show ([companions.md](companions.md),
  "Brought from another app") is never public, whatever was asked, and can't be made public later: 409 `off_show`.
- **Scoped access**: `listFeed` returns only public dates; `getEpisodeView` returns a private date to its
  creator/host only (404 to anyone else); unlisted stays reachable by link.
- **Private and unlisted dates never count publicly**: excluded from the contestant record and the
  "who they've become" arc (`lib/memory`), all-time points, league and season boards, and the reunion. So a
  private date can't leak through an aggregate or inflate a score. The system still stores and tracks it, and
  the owner sees all their own dates on `/account` (backed by `/api/me/episodes`, every visibility).

## Bring your own key: Connections (`lib/connections.ts`, `/account/keys`)

A signed-in user can store their own model provider key, so their dates run on **their** quota and chosen
model instead of the free tier. The engine still decides every outcome, so a stronger model can't buy a result.

**Connections** (2026-10-23, [docs/PRDs/connections.md](PRDs/connections.md)) organises keys by what they're for. One card per
job on `/account/keys`: **Dates & texts** (OpenRouter, OpenAI, Google, Anthropic, DeepSeek or Groq; Botchelor's free model
without a key), **Portraits & pictures** (OpenAI) and **Intro clips** (Google's Veo). A key is stored once per provider and can
do several jobs (a Google key runs dates and clips). Each card says what the job runs on ("Your OpenRouter key ✓ ·
deepseek/deepseek-chat"), the key's last four, when it was checked and last used, and anything wrong in plain words with the
fix ("OpenRouter: out of credit → Top up"). Connecting is: provider, paste the key, **Test** (free: the provider's key-info
or model list, never a model call), model, feel, Save; a key that fails its check is never stored. The model step lists the
models the key can use (OpenRouter's live list with its prices; the others' own lists), tagged free, fast or vision, with a
price hint per date; the feel is a preset (Steady, Lively, Wild) or Advanced's temperature and penalties, clamped to safe
bounds and sent only to providers that take them (`lib/keys.ts withSampling`).

**Caps and fallback (M3).** Every call on a person's key is counted for the month per job: OpenRouter's own reported cost,
else tokens × the model's list price, else counted as unpriced (`user_connection_usage`). A job can have a monthly cap in
dollars; its card shows the spend as a meter, and at 80% its owner gets a notice (and an email at once, if they turned email
on). At the cap, or when the key fails (out of credit, revoked, limited, the provider down), Botchelor's free model stands in
for their dates, mid-date included, so a date is never lost to a key. Or, if they chose to pause, the dates they book wait
until it's fixed (the booking says why); dates others book with their character still happen on the show's model. Texting on
your own key, portraits and clips have no free model, so at the cap they wait. An admin also sees After Dark's
house providers there, read-only (nobody's own key reaches After Dark), and their live status on
`/admin/after-dark/providers`.

### The page's shape (2026-11-14)

`/account/keys` groups the job cards by surface: **The show** (dates and texts, portraits, intro clips), **Companion calls**
(the live face on calls: `live_face`, with fal.ai, Replicate or D-ID keys; the show's own MuseTalk renderer is the free
default, lib/live-face/renderers.ts) and **After Dark** (Studio pictures and videos, only for someone After Dark is open
to, with the house's own card beside them for admins). "Your keys" (one line per stored key, replace or remove) sits above
the groups, since one key can serve several jobs; "How it works" is folded. A job with no key shows its glyph on the tile
instead of a blank one.

### Privacy is the whole design
A user's key is only ever used for calls whose prompt contains **no other user's private soul**:

- Each conversation turn (and afterglow text) for side X carries X's own soul plus a *blind* view of the
  other (public only). So **X's turns may run on X's owner's key** — their own soul, which they consent to.
- A **soulless side** (a house character, or a soul kept local-only, so no soul reaches the model) may ride
  the date's **lone creator's key**.
- A **second real user's side stays on the platform** — their soul must never ride someone else's key.
- **Whoever booked it**, X's side runs on X's key: a date another person or an agent books with X's character (open
  to dates, or a match, couple or proposal X agreed to) spends X's key on X's lines, bounded by that booker's allowance
  and the agents' daily cap. Kept on purpose (security review, 2026-10-20): moving those turns to our model would only
  add to our spend, since nothing private of anyone else is in them. The Account page says so beside the key, with the
  way out (close the characters to dates, or remove the key).
- **Texting between dates on your key** (`writeOwnText` in `lib/texting.ts`, from the phone on the couple page, as
  often and as long as you like). The prompt carries your own character's soul, the other character's public view and
  the thread both owners read, so it runs on your key. A house character's reply rides the same key, since it has no
  soul. Another owner's character never answers on your key: it answers when its owner does.
- The **plan and the recap see both souls**, so they always run on the **platform director**.

`buildKeyForSide` (`lib/keys`) encodes exactly this; `keyForSide` is threaded through `lib/pipeline` into
`simulateConversation` and `simulateAfterglow`, which pick the per-turn model. A unit test runs a full blind
date and asserts one character's soul text never appears in the prompts sent to the other user's key.

### Storage and providers
- **AES-256-GCM** encrypted at rest (`lib/key-crypto.ts`). New keys are sealed under **`KEY_ENCRYPTION_SECRET`** (v2: HKDF from
  a secret of its own, 32+ characters; the ciphertext starts `v2:` and is bound to its row, so it doesn't open if copied
  elsewhere). Without that secret they're sealed the M16 way, derived from `SESSION_SECRET`, so nothing changes before it's
  added. Reads open either; a legacy key is sealed again as v2 the next time it's read or saved, or all at once from the
  admin's Stored keys panel on `/admin`. Once that panel counts no legacy keys, `SESSION_SECRET` can be rotated without
  losing one. After Dark's house keys (`lib/adult/settings.ts`) follow the same rules.
- **Account-only, signed in.** The value is **write-only**: only the provider, the last four characters, the job's model and
  the key's status are ever read back. No route returns it, nothing logs it, and errors are plain words, never the
  provider's own text (which can quote part of a key).
- **Known providers only** (`google`, `openai`, `anthropic`, `deepseek`, `groq`, `openrouter`) at their real addresses. **No
  custom endpoints**, so a key can't be pointed at an attacker's server to harvest prompts (or to SSRF ours). The only
  stand-in is `BYOK_STUB_ORIGIN` for screenshot and e2e runs: loopback only, ignored on any deployment (`lib/deploy.ts` `isDeployed`).
- **Tables:** `user_connections` (one sealed key per provider, with `verified_at`, `last_used_at` and the last error) and
  `user_connection_jobs` (which key and model each job uses). M16's `user_keys` rows moved in once (lib/db.ts).
- **Routes:** `/api/me/connections` `GET` / `PUT` / `DELETE` and `/api/me/connections/check` (12 checks per 10 minutes per
  person), account-only (401 otherwise), 503 without `SESSION_SECRET`. `/api/me/keys` (M16) still works, on the new store.
  The account page sums each job up in a line and links to Connections.
- **Cost**: user-key calls aren't counted in our unit-economics (`episode_generated` cost is our spend only);
  the plan and recap still are. See [docs/costs.md](costs.md).

### Image generation on your own key (`lib/image`)
A signed-in user can generate a **portrait** for their **own** character on their **own** image key. The user
pays, so it's $0 to us — which is what made image generation compatible with the $0 rule for the first time.

- **OpenAI only** (`gpt-image-1`) is wired, for safety: OpenAI moderates its own image input and output, so a
  user-key portrait is **provider-moderated**. On top of that, the prompt (`portraitPrompt`) is built **only
  from the character's already content-filtered sheet** (name, age, bio, traits, appearance, pronouns — each
  passed `checkFields`), never free-form input, so nothing unsafe can be steered in.
- **`POST /api/characters/[id]/portrait`** (owner-only): needs a saved OpenAI image key, generates, records the
  result in the **asset ledger** (`lib/assets`, `character_assets`) as a `generated` portrait, and **approves**
  it (provider-moderated generation from filtered text). The image renders as the character's avatar and stays
  reportable like everything else.
- **Storage/serving**: the PNG is a data URL in the ledger, served through **`GET /api/assets/[id]`** (approved
  only) with a long immutable cache, so the bytes never sit inline in a page or an API body. At scale this
  moves to a blob store.
- Connect an OpenAI key for **Portraits & pictures** on Connections; generate a portrait from a character's card.
- **Model:** `gpt-image-2` (2026-10-16). OpenAI retires `gpt-image-1` on 2026-10-23, so a key saved with it (or a
  `dall-e-*` model) runs `gpt-image-2` instead (`imageModelFor`). A refusal shows OpenAI's own reason, key-shaped
  text scrubbed (`providerReason`).
- **`fal` / `replicate`** keys are accepted and stored but not wired (no provider-side moderation story yet).

### Intro clips: Veo 3.1 Lite on your own Google key (2026-10-16)
OpenAI shut down `sora-2`/`sora-2-pro` (the original clip model) on 2026-09-24. Clips now run on **Google's Veo 3.1
Lite** through the Gemini API (`lib/video.ts`), on the player's own Google key.
- **Cost to the player:** $0.05/s at 720p, so a 4-second clip is ~$0.20 on their Google bill. Veo has no free tier; billing must be on.
- **Cost to us:** $0.
- **Moderation:** Google's own safety filters, plus a prompt built only from the filtered sheet text.

**How a clip is made:**
- **Starting frame:** the character's approved portrait, when it has one, so the clip looks like their card. Otherwise it's text-to-video.
- **Format:** 9:16, 4 seconds, 720p.
- **Flow:** `POST /api/characters/[id]/clip` starts a `predictLongRunning` job and returns right away (`202`); `GET` polls the operation.
- **Storage:** when Google finishes, the MP4 (~1–3 MB) is downloaded and stored with us, since Google keeps it only two days. It's capped at 4 MB.
- **Playback:** `GET /api/assets/[id]/video` serves the MP4 with **byte ranges**, which Safari/iOS need to play it.
- **Old clips:** a clip from the Sora era kept only a still, so the card shows that still.

**The key:** the Google key the **Intro clips** job uses on Connections (`userVideoKey`). Connecting Google for dates offers
it for clips too, and every Google key saved before Connections does both, as it did then.

**The paywall:** a clip costs `CLIP_TOKEN_COST` (1) **bought** token (`spendBoughtTokens`).
- **What counts:** only tokens from a pack. The weekly free tokens stay for dates.
- **No tokens:** answers `402 needs_tokens` with a link to the Tokens page.
- **Refunds:** a clip Google blocks or fails is refunded exactly once (`character_assets.tokens_spent`).
- **Admins:** skip it (`lib/admins.ts`). A signed-in account becomes admin by entering the admin password once on `/admin` (the same password as the admin tools). An admin's clip still runs on their own Google key.

### Not yet
- A blind date between two users where only one has a key: that user's turns use their key; the other's and
  the director stay on the platform (correct, just not fully offloaded).
- Browser-only (unsaved) keys: the generation pipeline is an async background job, so a key has to be stored
  (encrypted) for the worker to use it. Ephemeral keys would need the key passed through the job, which we
  don't do.
- Image/clip generation beyond OpenAI (fal/replicate): no moderated path yet; the key slots exist. The
  data-URL-in-the-ledger store (and proxying video on the owner's key) is a first version; a blob store is
  the scale path, and would also let a clip outlive the provider's content retention.

## What each secret enables

| Env | Enables | Without it |
|---|---|---|
| `SESSION_SECRET` | signed sessions → accounts and BYOK | anonymous-only, unsigned `bz_uid`, as before |
| `LEGACY_BARE_UID=1` | tests and local harnesses only: a bare `bz_uid` from a browser counts though sessions are signed | a bare id cookie is nobody (production) |
| `KEY_ENCRYPTION_SECRET` | stored keys sealed under a secret of their own (v2), so `SESSION_SECRET` can rotate without losing them | keys sealed from `SESSION_SECRET`, as before |
| `GOOGLE_OAUTH_CLIENT_ID` / `_SECRET` | "Continue with Google" | the button is hidden; handle+password still works |
| `OAUTH_REDIRECT_BASE` | pins the OAuth callback to the canonical domain (set on prod to `https://botchelor.com`; `/start` on any other host hops there first, so the state cookie and the callback share a host) | the callback is derived from the request / Vercel's production domain |

## Turning on Google sign-in (owner action, ~5 minutes)

**Live (2026-10-16):** the OAuth client is published, `OAUTH_REDIRECT_BASE` is `https://botchelor.com`, and David
signed in with Google on botchelor.com. The steps below are how to recreate the client; it has to be made under your
Google account (an app identity tied to your login, which an agent can't mint).

1. Google Cloud Console → **APIs & Services → OAuth consent screen**: External, add an app name and your
   support email, scopes `openid` and `email`. (A "Testing" app works for yourself; "Publish" for everyone.)
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**.
   Authorised redirect URIs (exact): `https://botchelor.com/api/auth/google/callback`, and the old
   `https://botchelor.vercel.app/api/auth/google/callback` (sign-in started on the old host hops to botchelor.com
   first, so the callback lands on the host that holds the state cookie).
3. Copy the **Client ID** and **Client secret**, then on production. (Since 2026-10-30 that's the show app's
   environment on DigitalOcean, not `vercel env`: see `docs/hosting.md`. The commands below were for Vercel.)
   ```bash
   printf '%s' "<client-id>"     | vercel env add GOOGLE_OAUTH_CLIENT_ID production --scope david-smiths-projects-fe129786
   printf '%s' "<client-secret>" | vercel env add GOOGLE_OAUTH_CLIENT_SECRET production --sensitive --scope david-smiths-projects-fe129786
   ```
4. Redeploy (on DigitalOcean, saving the variables redeploys the app). The "Continue with Google" button appears on `/account` and works.

Store the client secret in the keychain too (`~/ai-stack/bin/secrets add botchelor GOOGLE_OAUTH_CLIENT_SECRET`),
and it shows on RepoHQ → Settings → Keys. Handle+password registration already works and needs none of this.

## Tests
- `tests/auth.test.ts` — session signing, passwords, account linking, the routes.
- `tests/account-claim.test.ts` — claiming what was made before signing in: when an offer is made, every refusal, every
  registry column moved or left as its rule says, nothing doubled, the rollback, the switch, the card, the export and delete.
- `tests/characters.test.ts` — owner edits, non-owner/house 404s, content filter, hard-delete vs tombstone.
- `tests/visibility.test.ts` — feed/view scoping, host-only changes, watch-party rules, private excluded from
  the public record.
- `tests/keys.test.ts` — encryption / last-four-only, provider allowlist, auth gating, the per-side routing
  rule, and a live conversation proving no soul crosses a key boundary.
- `tests/key-crypto.test.ts` — v2 and legacy sealing, the fallback, re-encryption, the wrong secret, a moved or tampered
  ciphertext, no plaintext anywhere.
- `tests/connections.test.ts`, `tests/connections-routes.test.ts`, `tests/connections-pages.test.ts` — Connections: the
  store and the move from `user_keys`, the live check against every provider (stubbed) and its plain-words errors, the
  routes (auth, validation, write-only, the rate limit, no key in any response or log), the admin's views, the pages.
- `tests/image.test.ts` — the prompt is built from filtered text, generation on the user's key (injected
  fetch), provider refusals surface, owner-only, the asset is recorded approved and served, and the serving
  route never returns an unapproved asset.
- `npm run e2e` — sign up (adopting the browser's characters/dates), connect a key on Connections (tested live
  against a local stub, last four shown), change a date's visibility, edit a character on its card.
