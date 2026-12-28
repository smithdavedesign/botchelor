# Hosting and ops

> Load when: touching `.do/` specs, scheduled jobs (`app/api/jobs/*`, the daily parts, the lobby), env switches,
> `ops_log`, the Cloudflare edge cache, health checks, deploy timing, 5xx handling, secrets, or an incident.
> Skip for: page styling (frontend-and-design.md), SEO and analytics (growth-and-seo.md), the merge process itself
> (workflow.md), schema changes (database.md).

## What it is

Two DigitalOcean App Platform apps built from `main` on every push: the show (`botchelor.com`, `.do/show.yaml`, one
1 vCPU / 2 GiB instance) and After Dark (`ad.botchelor.com`, `.do/app.yaml`, one 1 GiB instance), both in `sfo` next
to Neon in Oregon. Cloudflare (free plan) fronts both for DNS, WAF, redirects and caching. Scheduled work is a
DigitalOcean job on After Dark's app that calls `/api/jobs/*` with `CRON_SECRET`; the daily job's parts run first on
GitHub Actions. Vercel is gone since 2026-10-30/31. The owner's Mac runs extra launchd jobs (crowd, clips, cast,
marketing, backups) that the site does not need.

## Where the code is

| Path | What |
|---|---|
| `.do/show.yaml`, `.do/app.yaml` | App specs: domains, instance size, health check (`/api/health`), alerts, env (secrets as `CHANGE_ME`), switches commented at defaults. `app.yaml` `jobs:` holds the hourly `lobby` scheduled job and its shell loop |
| `app/api/jobs/lobby/route.ts` | Hourly pass (:20 UTC): airs dates, reveal, ceremonies, house scenes, producer, Discord posts, newsletter, stuck generations, portraits... Each step timed and soft-failed |
| `app/api/jobs/daily/route.ts` | Daily job, one part per request: `?part=upkeep|show|people|growth|resume`; no `?part` runs all four |
| `lib/daily-parts.ts` | `DAILY_PARTS`, `DAILY_HOUR_UTC` (16), `pickResume`, `nextDailyPart`, `claimDailyRun`/`dailyRunClaimed` (runner claim, 90 min) |
| `app/api/jobs/after-dark-daily`, `showcase-check`, `faststart-backfill`, `step-in-notes` | After Dark host jobs (its media is on Bunny) |
| `app/api/jobs/run`, `eval`, `eval-after-dark`, `world-words` | Generation backstop, evals, on-demand passes |
| `lib/jobs.ts` `internalJobAuthorized` | Gate: `Authorization: Bearer $CRON_SECRET` or `x-jobs-token` (`WATCH_ADMIN_TOKEN`), constant time; routes answer 404 otherwise |
| `lib/job-meter.ts` | Step timing, memory peaks, `job_runs` rows, `jobFailures`/`failed_steps`, `jobHeartbeat` |
| `lib/http.ts` | `handle()`, `arrive()` (5xx to 409 for outside callers), `jsonWhenDone` (newline keepalive streams), `platformHostRefusal`, `internalRequest` |
| `lib/ops-log.ts` | `ops_log` table: `boot`, `daily_part`, `daily_runner`, failed dates, date costs; `opsHost`, `recordBoot`, `opsSummary`, 30-day prune |
| `app/admin/OpsPanel.tsx`, `app/api/admin/ops/route.ts` | /admin → Servers: each host's commit, restarts, today's daily parts |
| `app/api/health/route.ts` | Health check for DigitalOcean and monitors (`?db=1`), opts out of 5xx swapping (`keep5xx`) |
| `.github/workflows/daily-job.yml`, `scripts/jobs/{build.mjs,run-job.ts,sync-actions-env.mjs}` | Daily parts on GitHub's runner at 16:03 UTC; `SHOW_JOB_ENV` secret written from the Mac |
| `.github/workflows/smoke-live.yml` | Real pages on both hosts twice an hour |
| `lib/edge-cache.ts`, `lib/edge-vary.ts`, `proxy.ts`, `app/EdgeLanding.tsx` | Edge cache marking (`x-bz-edge: public`), `EDGE_RULE_EXPRESSION` for Cloudflare, landing counted from the browser |
| `lib/deploy.ts`, `lib/site.ts`, `lib/place.ts` | `isProductionDeploy` (`DEPLOY_ENV`), `siteUrl` (`SITE_URL`), visitor country from `cf-ipcountry` with `GEO_HEADERS=cloudflare` |
| `instrumentation.ts` | Schema applied before first request; boot row; Discord gateway (production show only) |
| `scripts/switches.mjs` | Regenerates the tables in `docs/switches.md` |
| `docs/runbooks/*.md` | incident, rollback, restore, rotate-keys, traffic-spike, provider-outage, mac-down, abuse, takedown, data-breach, payments, db-pool |

## How it works

**Deploy.** Merge to `main` → both apps build (`npm run build`) and restart their single instance; about 9 minutes to
`ACTIVE` (the number is kept only in `../hosting.md#deploys`). No preview deploys. Check
`https://botchelor.com/api/health?db=1` and `https://ad.botchelor.com/api/health?db=1` after. `COMMIT_SHA` comes from
`${_self.COMMIT_HASH}`. `npm start` sets `MALLOC_ARENA_MAX=2`.

**Hourly scheduled job** (`.do/app.yaml`, `20 * * * *` UTC, alpine + wget):

```
call botchelor.com lobby
if hour == 16 (or DAILY_MOVE says another hour today):
    for p in upkeep show people growth: call botchelor.com daily?part=$p  (45 s apart)
    call ad.botchelor.com after-dark-daily
else:
    if hour > 16: call botchelor.com daily?part=resume (up to 2, until "resumed":null)
    call ad.botchelor.com showcase-check
a call whose body lacks "ok":true prints FAILED and fails the run; "failed_steps" are printed
```

**Daily job off the web server** (2026-12-09). `daily-job.yml` runs at 16:03 UTC, bundles `run-job.ts` with the
daily route, claims the day (`ops_log` `daily_runner`) and runs the parts in its own process against the same DB. While
the claim is under 90 minutes old, the 16:20 calls answer `{"ok":true,"skipped":"runner"}`. Anything the runner misses
falls back to the resume pass on the show (17:20 to 23:20 UTC, max 3 tries a part a day). Rows carry host
`github-actions`. Re-run `node scripts/jobs/sync-actions-env.mjs` on the Mac after changing a setting or rotating a key
the daily job reads.

**Daily parts survive a deploy.** Each part writes `started`, then `done` or `failed`, to `ops_log` (`notePart`).
`pickResume` finds the first part not done (missed, cut off or failed). Steps inside a part must be safe to run twice.

**Long requests.** Cloudflare drops a response silent for 100 s. Long work streams with `jsonWhenDone` (200 from the
first byte, failure in the body) or runs in `after()`. MCP waits are capped at 30 s.

**5xx never reach outsiders as written.** Cloudflare/App Platform replace 502/503/504 with their own page. `handle()`
→ `arrive()` turns them into 409 with the original code in `x-botchelor-status`, except for internal calls
(`internalRequest`) and `keep5xx` routes. Words meant for a person go out as 4xx (409 not now, 429 used up).

**Edge cache** (2026-12-10). `proxy.ts` marks PG landing pages (`EDGE_PAGES`/`EDGE_PREFIXES`) for cookieless,
query-less, non-bot GETs whose `x-bz-place` stamp matches `cf-ipcountry`/`cf-region-code`. Cloudflare keeps marked 200s
5 minutes per language and place, and strips Set-Cookie. Without the Cloudflare rules nothing is cached. Turn off by
disabling the Cache Rule or Purge Everything. Separately, Cloudflare keeps `/sitemap.xml`, share pictures and home-clip
files for an hour regardless of app headers.

**Platform addresses.** `*.ondigitalocean.app` pages redirect to the real domain; API answers `421 wrong_host`
(`platformHostRefusal`) except `/api/health` and `/api/admin/request-ip`.

**Logs.** Runtime logs last only until the next deploy. Anything that must survive goes to `ops_log` (30 days),
`server_errors` (7 days) or `job_runs`. No paid log service.

## Rules and invariants

- Every job route checks `internalJobAuthorized` and answers 404 when it fails (`tests/admin-job-routes-guard.test.ts`).
- A job answer ends `"ok":true` only when its work is done; soft failures go in `failed_steps`
  (`tests/job-failed-steps.test.ts`, `tests/scheduled-job.test.ts`).
- Steps catch with `soft("<step>", fallback)` from the job meter or `lib/soft.ts`, never a bare `.catch(() => null)`
  (`tests/silent-catch-budget.test.ts`, `tests/job-catches-ratchet.test.ts`).
- Daily part logic and resume rules: `tests/daily-parts.test.ts`, `tests/daily.test.ts`.
- The Actions workflow runs only on schedule and `workflow_dispatch`, never on pull requests, so forks never see
  `SHOW_JOB_ENV` (`tests/run-job.test.ts`).
- After Dark jobs run on After Dark's host (`tests/after-dark-jobs-host.test.ts`).
- Edge cache marks only what `edgeCacheable` allows; never After Dark, accounts, `/api`, gated pages or non-200s
  (`tests/edge-cache.test.ts`). 5xx swap: `tests/edge-swapped-status.test.ts`.
- A route added to a Cloudflare "ignore app headers" cache rule must not read the session (`tests/share-pictures.test.ts`).
- A new env switch: one small reader function, a line where the feature is documented or in `../switches.md`, a
  commented entry in the `.do/` spec, then `node scripts/switches.mjs` (`tests/switches-doc.test.ts`). Ship features
  on with `FEATURE=0` to turn off, or off with `FEATURE=1`.
- Server facts that must outlive a deploy go to `ops_log` via `writeOps`/`keepOps` (`tests/ops-log.test.ts`).
- The repo is public: no secret in code, specs (`CHANGE_ME` only), logs, PRs or issues. Keys live in the Mac keychain
  (`vault/botchelor/<NAME>`) and DigitalOcean encrypted env. Never print one. Rotation: `../runbooks/rotate-keys.md`.
- Agents change no production setting, spend nothing and do not edit DigitalOcean or Cloudflare without the owner.

## Tests and checks

```
npx vitest run --maxWorkers=1 tests/daily-parts.test.ts tests/daily.test.ts tests/scheduled-job.test.ts \
  tests/run-job.test.ts tests/ops-log.test.ts tests/job-heartbeat.test.ts tests/job-failed-steps.test.ts \
  tests/admin-job-routes-guard.test.ts tests/after-dark-jobs-host.test.ts tests/edge-cache.test.ts \
  tests/edge-swapped-status.test.ts tests/switches-doc.test.ts tests/shared-cache.test.ts
node scripts/switches.mjs          # after adding or removing an env name
```

Live: the uptime monitor on `/api/health?db=1`, DigitalOcean alerts (CPU > 90%, memory > 85%, restarts), Live smoke,
"Main is red", the `backup-watch` Worker. See `../runbooks/incident.md` for where each alarm lands.

## Gotchas

- The whole daily job in one request held the one instance for minutes; botchelor.com answered 504 for about 5 and 9
  minutes on 2026-11-11. Keep parts split and heavy work off the web server.
- A deploy kills a running part (people on 2026-11-17, growth on 11-14). That is why parts log and resume.
- About 36 to 80 deploys a day each restart the single instance. Before a launch, hold merges
  (`../runbooks/traffic-spike.md`). Merge windows exist so deploys land clear of the :20 job (workflow.md).
- A deliberate 503 "paused, nothing was charged" reached users as Cloudflare's 504 (2026-11-30).
- MCP waits of 50 s sometimes got a bare 504; 40 s or less never did, hence the 30 s cap.
- Adding a proxied Cloudflare name: add it DNS-only first, let DigitalOcean verify the domain, then proxy it; otherwise
  every visitor gets a 526 (2026-10-30).
- Without Cloudflare's location headers a visitor's country is unknown: the consent banner shows and After Dark stays
  closed. Both are the safe side.
- `/api/mcp` is not wrapped in `handle()`; its one 5xx path sets 409 + `x-botchelor-status: 503` by hand.
- `mac-down.md` says the showcase check runs every other hour; the spec calls it every hour except the daily hour.
- DigitalOcean ends a job run at 30 minutes; nothing in the run may sit idle.
- `step-in-notes` is not scheduled yet; its pass runs from `showcase-check` and `after-dark-daily`.
- A switch absent from a spec runs at its code default; the `.do/` files mirror production, they are not applied by CI.

## Related docs

- Agent docs: workflow.md (merge windows, gate, CI), database.md (schema at startup, pool, read-only prod),
  architecture.md (`proxy.ts`, instrumentation), after-dark.md (its host and processors), growth-and-seo.md (IndexNow
  in the growth part, landing counts), frontend-and-design.md (pages that must stay anonymous for the cache),
  safety-and-moderation.md (CSP and security headers), testing.md.
- Human docs: [hosting.md](../hosting.md), [switches.md](../switches.md), [edge-cache.md](../edge-cache.md),
  [after-dark-hosting.md](../after-dark-hosting.md), [runbooks/](../runbooks/), [mac-down.md](../runbooks/mac-down.md),
  [../../BUILD.md](../../BUILD.md), [../../AGENTS.md](../../AGENTS.md).
