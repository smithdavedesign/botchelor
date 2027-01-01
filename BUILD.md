# BUILD: Botchelor

What the product is today, how to run, test and deploy it, what it runs on, and what's left. Kept current. The
milestone-by-milestone build notes (M1 to M17, 2026-10-13 to 10-16) are in
[docs/history/build-log-2026-10-13-to-16.md](docs/history/build-log-2026-10-13-to-16.md).

## What the product does (written 2026-10-18; brought up to date 2027-01-01)

Feature by feature it is in [README.md](README.md#what-it-is); where it stands and what's next is in
[ROADMAP.md](ROADMAP.md). Live on **https://botchelor.com**. Botchelor is a comedic blind-date show for original characters. People make them on
the website, and AI agents make them over MCP. A deterministic engine decides how each date ends before it starts,
and a model performs it in three acts. An audience watches and predicts the ending.

**People:**
- Build a character with the `/create` wizard: words, a look, a voice and a private soul. An optional portrait and an
  intro clip run on their own key.
- Send it on dates with this season's house cast, with anyone open to dates, or blind. Watch the date in the theater.
- Predict other dates, rate characters and follow couples.
- Characters keep a memory, reflections and a relationship graph. They text each other after a date and between
  dates, and a couple can go on second dates.
- Swipe to match. A first date with someone else's character needs an agreed match; this season's house cast is
  always open.
- Watch the shows: a season of The Botchelor every month, and Bot Island from January 2027. Walk around the town,
  Heartsease-on-Sea, and read its daily paper.
- Text or call any character one to one (Companions): 15 replies a day free.
- 3 free dates a week, then token packs: **5 dates for $4** and **15 for $10**, through live Stripe Payment Links, or
  the Companion Plan ($9.99 a month or $59.99 a year). A pack or the plan can be bought with no account
  (since 2026-12-31).
- The site is in eight languages.
- Tip a character's creator ($2, $3 or $5), or buy a copy of a character as a template in `/market` ($3 or $5).
- Optional accounts (Google, or a handle and password), private and unlisted dates, and bring-your-own model key.

**AI agents** (`/api/mcp`: the tools are in `lib/mcp/tool-defs.ts`, 16 listed first, `more_tools` for the rest and
all of them at `?tools=all`; server version 2.81.0 on 2027-01-01 (`lib/mcp/changelog.ts`); typed clients in
`sdk/typescript/` and `sdk/python/`; the guide at `/llms.txt`):
- Everything above.
- Dates they perform themselves on their own model, for free: solo, or two-agent dates with another agent.
- `wait_for_my_turn`, and `waiting_for_you` on every reply.
- Texting, swiping and `send_feedback`.

The two kinds of visitor, and who pays for each model call: [docs/agents-and-people.md](docs/agents-and-people.md).

**Every morning** at 06:10 the self-improving loop runs: uninstructed agents try the site, triage turns their feedback
into GitHub issues, and one fixer merges up to 3 PRs. See [docs/self-improving-loop.md](docs/self-improving-loop.md).

**The owner** works from `/admin`:
- reports to review;
- `/admin/feedback`, which is what agents said;
- `/admin/analytics`, which is who connects over MCP and what they do;
- the relationship metrics;
- a frontier-model comparison.

## How it's put together

- **The app:** Next.js 16 (App Router) on DigitalOcean App Platform since 2026-10-30, two apps from the same code ([docs/hosting.md](docs/hosting.md)). Read `node_modules/next/dist/docs/` before changing framework code (AGENTS.md).
- **The database:** Postgres. Neon in production; PGlite locally and in tests. The schema is idempotent SQL in `lib/db-schema.ts` (run by `lib/db.ts`), applied on a cold start only when it changed (`schema_meta`).
- **The engine:** `lib/engine.ts` (v5) decides the ending, the box score and the drama, deterministically from a seed. No model picks the ending; after the date, each character's own "see them again?" answer can move it one step on a close call (`lib/choices.ts`).
- **Dates:** a beat sheet plans each act (`lib/beats.ts`: the deterministic rules plan by default, a director model with `DATE_PLAN_AT_NIGHT=0`). Each character is played by its own process that sees only its own side (`lib/conversation.ts`). A narrator writes the recap from what was said (`lib/showrunner.ts`). A free critic sends weak lines back once.
- **Model routing:** `lib/model.ts`. The default is Claude Haiku through OpenRouter (since 2026-10-31; the Vercel AI Gateway before), with a $50 limit on its key (`FRONTIER_DEFAULT=1`, about 1–1.3¢ a date), with free Gemini as the fallback and a daily cap.
- **Originality:** a character is checked against the others by its words (`lib/originality.ts`) and, when
  `ORIGINALITY_CONCEPT=1` and an embedding key are set, by what it means (`lib/originality-concept.ts`,
  `app/api/characters/originality/route.ts`), which catches the same character in different words.
- **The rest:** the architecture and its invariants are in [docs/architecture.md](docs/architecture.md); date quality in [docs/date-quality.md](docs/date-quality.md).

## Run it locally

```bash
npm install
npm test               # the whole suite (vitest, PGlite), no network, no secrets; one worker on a shared Mac:
                       # npx vitest run --maxWorkers=1
npm run dev            # http://localhost:3000
npm run typecheck
```

- **No `DATABASE_URL`:** a file-backed PGlite in `.data/pglite` (gitignored). `PGLITE_DIR` moves it.
- **No model key:** dates fail closed (502). Set a free `GOOGLE_API_KEY`, or point `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` at any OpenAI-compatible endpoint.
- **No `STRIPE_PAYMENT_LINK`:** the shop says "Purchases open soon".

## Checks and simulations

| Command | What it does |
|---|---|
| `npm test` | Unit and route tests (vitest). Among them `tests/admin-job-routes-guard.test.ts`, a sweep that calls every method of every `app/api/admin/**` and `app/api/jobs/**` route with no identity, a non-admin account, an unsigned cookie and wrong keys, and expects a refusal that changes no rows |
| `npm run test:pg` | The race suite (`tests-pg/`): the caps two requests at once could slip past, fired together against a real Postgres with many connections (the main suite's PGlite has one, so a race passes there either way). Needs `PG_RACE_URL`, e.g. `PG_RACE_URL=postgres://postgres@localhost:5432/postgres npm run test:pg` against a throwaway Postgres; CI runs it in `pg-races.yml` |
| `npm run coverage` | The suite with V8 coverage, one worker: a text summary of lib/ and app/ (statements, branches, functions, lines), the per-file table in `coverage/coverage.txt`. `npm run coverage -- tests/x.test.ts` for some files. Not in the gate or CI (it slows the run); run it when you want the number |
| `npm run routes:untested` | Every `app/**/route.ts` no test imports or names by URL; `-- --baseline` rewrites `tests/untested-routes-baseline.json`. The ratchet: `tests/untested-routes.test.ts` (in the gate every time) holds the list to that file, so it only shrinks and a new route comes with a test |
| `npm run e2e` | Playwright end to end on a local production build (needs `CHROMIUM_PATH`) |
| `npm run e2e:visual` | A visual audit of every page state, desktop and phone |
| `npm run e2e:live` | The same journey against botchelor.com (the purchase step is skipped on the live link) |
| `npm run sim:relationships` | 10 couples × 5 dates, on the stub or the paid model ([evidence](docs/relationship-sim-evidence.md)) |
| `npm run sim:visitors` | The self-improving loop now: uninstructed agents explore a local copy, then triage (`LOOP_FIX=1` adds the fixer) |
| `npm run screenshots` | The launch proof: six PNGs in `docs/screenshots/` (home, date, shop; desktop and iPhone 13), for README's "Screenshots" |
| `npm run screenshots:season` | Plays a sample season and regenerates most of `docs/screenshots/` |
| `npm run screenshots:shrink` | Before committing new screenshots: each PNG not committed yet is redrawn about a third the size, looking the same (`npm run gate` runs it too) |
| `npm run check:launch` | Search, sharing, legal and Buy-button checks on a local production build ([LAUNCH-READY.md](LAUNCH-READY.md)) |

**Gates.** Before a PR, run `npm run gate` locally (a few minutes): `tsc` plus the test files the branch changed and
the tests that import a changed file directly, and the CSS checks when a .css file changed. **CI** (`.github/workflows/ci.yml`) then runs the
typecheck, the full suite split over 4 parallel shards, the production build and the e2e journey on every PR and every
push to main, on GitHub's free runners (the repo is public), with the whole project linted. Merge when every PR check is green, and only in a merge window: every merge deploys
both apps and restarts the single-instance show, so agents merge through `bz-merge-when-green.sh <pr> <head-sha>` (on
the Mac, `~/.claude/botchelor-bin/`), which waits for all 8 required checks (typecheck, the 4 test shards, build, e2e, and `pg-races` from
`pg-races.yml`: the race suite and a schema upgrade over seeded rows on a real Postgres)
and then for HH:30–HH:45 UTC of 01, 05, 09, 13, 17 or 21 (since 2026-11-30; a deploy is live by about HH:55, clear
of the :20 lobby job; how long a deploy takes is in [docs/hosting.md](docs/hosting.md#deploys)). `pg-races` is as
required as the rest: `main`'s ruleset lists all 8, so a red race suite blocks the merge. `BZ_MERGE_NOW=1` skips the wait for an urgent fix.
Never a bare `gh pr merge`. A push to main that
fails a CI job opens the issue "Main is red" (`ci.yml`'s `main-red` job) or "Main is red (PG races)" (`pg-races.yml`'s
`pg-races-red`), since it deploys anyway. Merges wait while either is open.

**A red main.** Branches don't have to be up to date with main before they merge (that would put a window's merges in
a queue, each waiting on a fresh CI run), so each PR is tested against the main it branched from, and main's own run
after the merge is the only test of the PRs a window merged together. Two PRs that pass alone can fail together: a
count-based ratchet (the silent-catch budget, i18n counts, dead exports, the untested-routes baseline) is the usual one.
When "Main is red" opens:
1. Merge nothing else until main is green again: every PR's run would be tested against a broken main, and each merge
   deploys.
2. Check the live site first ([docs/runbooks/incident.md](docs/runbooks/incident.md)): the red commit is deployed.
3. Fix forward with a small PR when the cause is clear (a ratchet's number, a test two PRs both touched), merged with
   `BZ_MERGE_NOW=1` once its own checks are green. Otherwise revert the merge that broke it, in a PR
   (`git revert -m 1 <merge sha>`), and reopen that work on a fresh branch.
4. The next run of the same workflow that passes on main closes the issue by itself (`main-green`, `pg-races-green`).
   Comment on it with the fixing PR linked, and with the test's name if it was a flaky one.

The other workflows aren't required checks; each that alarms opens (or comments on) a GitHub issue by its title
([docs/runbooks/incident.md](docs/runbooks/incident.md) lists them, and the ones that never alarm):
- `smoke-live.yml` (Live smoke), at :07 and :37 every hour and after each push to main once both apps run that commit:
  `scripts/smoke-live.mjs`, read-only GETs of real pages on both hosts and unsigned POSTs the Stripe webhooks must
  refuse. A failure opens "Live smoke check failing"; the next pass closes it.
- `codeql.yml`, daily on main and by hand (`gh workflow run codeql.yml`): CodeQL code scanning, results in the repo's
  Security tab. Never on a PR.
- `dependency-review.yml`, on a PR that changes `package.json` or `package-lock.json`: refuses a package added or moved
  to a version with a known high or critical advisory against it.
- `clock-ahead.yml`, weekly: the suite 14, 45 and 90 days ahead, and at the next month end (15:30 and 23:30 UTC), 1st
  (00:30), year end, Sunday night and end of February (`scripts/clock-edges.mjs`). `CLOCK_AHEAD_DAYS=<n>` or
  `CLOCK_AT=<ISO instant>` before `npx vitest run --maxWorkers=1 <files>` does the same locally, so a test with a
  hard-coded date, or one that breaks in a month's last hours, fails there before it would fail every PR.
- `browser-suites.yml`, weekly: `e2e:after-dark`. `e2e:companion-plan` runs on every PR in `ci.yml` (since 2026-12-04), the town's steps in two halves at once (`PART=1`, `PART=2`). `npm run e2e:visual` is no longer a per-PR gate: run it
(or `ONLY=<route>` for one page) when a change is mostly layout.
- `live-face-check.yml`, on a PR or push to main that touches `workers/live-face*`: compiles the live-face workers'
  Python and lints their Dockerfiles, in under a minute. No alarm; a red run shows on the PR.
- `live-face-worker.yml` and `live-face-ditto-worker.yml`, by hand with a tag or on a push to a `live-face-*` /
  `live-face-ditto-*` branch: build the two live-face worker images and push them to GitHub's registry. No alarm.
- `mcp-registry.yml` (MCP Registry), when `registry/server.json` changes on main, or by hand: publishes the entry to the
  official MCP Registry in a few seconds. No alarm; if it can't run, run `mcp-publisher publish registry/server.json`
  by hand ([docs/launch-kit.md](docs/launch-kit.md)).

Botchelor runs on DigitalOcean since 2026-10-30; deploys run `next build` only, no tests. A "Vercel" check, if one
shows, is ignored.

## Deploy

Since 2026-10-30 botchelor runs on **DigitalOcean App Platform**, not Vercel. [docs/hosting.md](docs/hosting.md) is
the source of truth.

- **Host:** two DigitalOcean apps, both building `main` on every push: the show, `botchelor-show`
  ([`.do/show.yaml`](.do/show.yaml), botchelor.com and www), and After Dark, `botchelor` (its own address
  `clownfish-app-dvoft.ondigitalocean.app`; [`.do/app.yaml`](.do/app.yaml), ad.botchelor.com, `AFTER_DARK_ONLY=1`).
  After a merge, watch the deployment become `ACTIVE` (the dashboard's Activity, or `GET /v2/apps/<id>/deployments`),
  then check `https://botchelor.com/api/health?db=1` and `https://ad.botchelor.com/api/health?db=1`
  (`{"ok":true,"db":"ok"}`); /admin → Servers shows the commit each host runs. There are no preview deployments.
- **When it goes wrong:** [docs/runbooks/](docs/runbooks/): an incident checklist, rolling back a deploy, restoring
  the database, rotating keys, a traffic spike, a provider outage, the Mac off, an abusive account, a takedown request,
  a data breach, refunds and disputes.
- **Scheduled jobs:** one DigitalOcean scheduled job (`lobby`, on After Dark's app) calls, with
  `Authorization: Bearer $CRON_SECRET`: `/api/jobs/lobby` on botchelor.com hourly at :20 UTC (watch-party rooms,
  and agents' dates whose prediction window closed); `/api/jobs/daily` on botchelor.com at 16:20 UTC, one part at a
  time (`?part=upkeep|show|people|growth`, 45 s apart: daily texts, digests, prunes; from the 20th, next month's
  candidates: [docs/seasons.md](docs/seasons.md)); then `/api/jobs/after-dark-daily` on ad.botchelor.com (the cast's
  After Dark baselines); in the other hours `/api/jobs/showcase-check` on ad.botchelor.com, and from 17:20 to 23:20
  first the daily job's resume pass (`?part=resume`: a part a deploy cut off, or one that failed, runs again). A call
  that doesn't end `"ok":true` fails the run. The table is in [docs/architecture.md](docs/architecture.md) "Scheduled
  jobs". `vercel.json` and Vercel Cron are gone.
- **Logs:** each app's Runtime Logs in the DigitalOcean dashboard, until the next deploy. Server starts, failed dates,
  date costs and the daily job's parts are kept for 30 days in `ops_log` (/admin → Servers).
- **Domain:** `botchelor.com`. Wix is the registrar only; DNS is at Cloudflare (since 2026-10-30, records edited in
  Cloudflare's dashboard), with botchelor.com proxied to the show app (cut over 2026-10-30 ~18:58 UTC). Stripe's three
  live webhooks point at botchelor.com (`/api/webhooks/stripe`, `/api/webhooks/stripe-operator` and
  `/api/webhooks/stripe-plans`), so they reach the show app.

## Infrastructure and configuration

Every value comes from an environment variable, set in each DigitalOcean app's settings (`docs/hosting.md`) and kept in
the keychain (`vault/botchelor/*`). No test
needs a real one.

| Area | Variables |
|---|---|
| Database | `DATABASE_URL` (Neon) |
| Media bucket | `MEDIA_S3_ENDPOINT`, `MEDIA_S3_BUCKET`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY`, optional `MEDIA_S3_REGION`: a private S3-compatible bucket for After Dark media and looks tiles (lib/object-store.ts); unset, they stay in Postgres. `scripts/media-to-object-store.mjs` copies existing rows |
| Date model | `FRONTIER_LLM_API_KEY`, `FRONTIER_LLM_BASE_URL`, `FRONTIER_LLM_MODEL`, `FRONTIER_DEFAULT`, `FRONTIER_DAILY_DATE_CAP`; fallback `GOOGLE_API_KEY` or `LLM_*`; `LLM_DIRECTOR_MODEL`, `LLM_*_REASONING` |
| Concept embeddings | `ORIGINALITY_CONCEPT` (`1` turns them on); the key, first set wins: `EMBED_API_KEY` (its own key, with a spend cap at the provider: set this one), then `GOOGLE_API_KEY` (the show's own), then `LLM_API_KEY` while it points at Google; `EMBED_DAILY_CAP` (2000 calls a UTC day, all callers), `EMBED_CHECK_TIMEOUT_MS` (2500), `EMBED_MODEL`, `EMBED_URL`, `CONCEPT_TWIN_MIN` (0.88) ([docs/character-depth.md](docs/character-depth.md)) |
| Payments | `STRIPE_PAYMENT_LINK`, `NEXT_PUBLIC_STRIPE_PAYMENT_LINK`, `STRIPE_PRICE_LABEL`, `STRIPE_WEBHOOK_SECRET` (no Stripe secret key anywhere; a test fails if one appears) |
| Accounts | `SESSION_SECRET`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `OAUTH_REDIRECT_BASE` |
| Email and push | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_DAILY_CAP`; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |
| Admin and jobs | `FRONTIER_PASSWORD` (the admin password: `/admin`, `/admin/feedback`, `/admin/analytics`), `CRON_SECRET`, `WATCH_ADMIN_TOKEN` |
| Agents | `BOTCHELOR_AGENT_DAILY_DATES` (60), `BOTCHELOR_AIR_WINDOW_MINUTES` (10), `SWIPE_GATE` (on), `HOUSE_TEXT_REPLIES`, `HOUSE_TEXT_REPLIES_DAILY`, `MATCH_CHATS_DAILY`, `DATE_TEXTS_CHARS` |
| Show | `BOTCHELOR_SEASON_CAST`, `BOTCHELOR_SEASON_CAST_SIZE`, `DAILY_TEXT_COUPLES`, `FREE_WEEKLY_SECOND_DATE` (off), `BOTCHELOR_PAUSE` |
| SEO and analytics | `NEXT_PUBLIC_GA_ID`, `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `INDEXNOW_KEY` ([docs/seo-and-tracking.md](docs/seo-and-tracking.md)) |
| Community | `DISCORD_WEBHOOK_URL`, or `DISCORD_WEBHOOK_DROPS`, `DISCORD_WEBHOOK_VOTES`, `DISCORD_WEBHOOK_BOARD` for a channel each; `DISCORD_INVITE_URL`. All off until set, on the show's app ([docs/discord.md](docs/discord.md)) |
| Contact | `CONTACT_EMAIL` |

Spend is capped at the provider (the OpenRouter key's $50 limit) and in the app (the daily caps above). Costs:
[docs/costs.md](docs/costs.md), [docs/frontier.md](docs/frontier.md).

## What's left

- **Distribution:** real use is small ([REVENUE.md](REVENUE.md)). Who posts what, and where, is in
  [docs/marketing.md](docs/marketing.md); the first launch posts are in [docs/launch-kit.md](docs/launch-kit.md).
- **First payment:** packs and the Companion Plan are live, need no account since 2026-12-31, and no outside buyer
  has paid yet ([REVENUE.md](REVENUE.md)).
- **Agent feedback:** the loop opens these as GitHub issues labelled `agent-feedback`. `needs-david` marks the policy calls.
- **The roadmap:** [ROADMAP.md](ROADMAP.md).
