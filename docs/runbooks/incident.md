# Runbook: an incident

_2026-11-22. Something in production is down, slow, wrong or spending. Work down the list; most incidents end at step
2 or 3. Related: [rollback.md](rollback.md), [restore.md](restore.md), [rotate-keys.md](rotate-keys.md),
[traffic-spike.md](traffic-spike.md), [provider-outage.md](provider-outage.md), [mac-down.md](mac-down.md),
[abuse.md](abuse.md), [takedown.md](takedown.md), [data-breach.md](data-breach.md), [payments.md](payments.md)._

## What raises the alarm

Every alarm, where it reaches someone, and where to start. The GitHub issues are found by their exact title
(`.github/scripts/alert-issue.sh`): a repeat failure comments on the open one, and GitHub emails the repo owner about
each new issue and comment.

| Alarm | Watches | Reaches | Start at |
|---|---|---|---|
| **UptimeRobot** | a keyword check every 5 minutes on `https://botchelor.com/api/health?db=1` and `https://ad.botchelor.com/api/health?db=1`, keyword `"db":"ok"` | UptimeRobot's alert contacts | step 1, then step 4 |
| **DigitalOcean's alerts** (set in both `.do/*.yaml`) | a failed deploy or domain; on each web service CPU over 90% for 10 minutes, memory over 85% for 5 minutes, or more than one restart in 5 minutes | email to the DigitalOcean account | steps 2 and 3 |
| **`backup-watch`, scheduled jobs** (Cloudflare Worker, ai-stack `workers/backup-watch`, every two hours) | `https://botchelor.com/api/health?jobs=1`: the hourly lobby last finished well over 180 minutes ago, the daily job over 30 hours ago (or not in two weeks), or the heartbeat didn't answer `ok` | Slack #team-agents, ":alarm_clock: Scheduled jobs (off-Mac watch)", "Runbook: botchelor docs/runbooks/incident.md" | [Scheduled jobs stopped](#scheduled-jobs-stopped); a heartbeat that didn't answer is step 1 |
| **`backup-watch`, backups** (the same Worker, once a day at 14:00 UTC) | the R2 heartbeat over 30 hours old, the newest weekly copy over 8½ days old, R2 over 8 GB | Slack #team-agents, ":floppy_disk: Backups (off-Mac watch)" | [restore.md](restore.md#off-mac-copy-when-the-mac-is-gone-too), [mac-down.md](mac-down.md) |
| **Live smoke** (`.github/workflows/smoke-live.yml`, `scripts/smoke-live.mjs`) | about fifteen real pages on both hosts and the Stripe webhooks' refusal of an unsigned call, at :07 and :37 every hour and after each push to main once both apps run it | GitHub issue "Live smoke check failing" (closed by the next pass) | the failing URL in the issue: step 2 if a deploy just went live, else step 1 |
| **Main is red** (`ci.yml`'s `main-red` job, `pg-races.yml`'s `pg-races-red`) | a typecheck, test, build, e2e or race-suite job failed on a push to main, which DigitalOcean deploys anyway | GitHub issue "Main is red" or "Main is red (PG races)" (each closed by its own workflow's next pass on main) | the live site first, then fix or revert ([rollback.md](rollback.md)); no other merges until main is green (BUILD.md "A red main") |
| **Browser suites** (`.github/workflows/browser-suites.yml`, weekly, Mondays) | the Companion Plan and After Dark browser journeys | GitHub issue "A browser suite is red" | the run's log; not an outage by itself |
| **Clock ahead** (`.github/workflows/clock-ahead.yml`, weekly, Mondays) | the unit suite with the clock 14, 45 and 90 days ahead, and at the next month end, 1st, year end, Sunday night and end of February | GitHub issue "Tests fail with the clock moved ahead" | a test with a fixed date: fix it before the date arrives and every PR fails |
| **RepoHQ's monitor** (on David's Mac) | botchelor.com's `/api/health` every 5 minutes and the deep check (with the cron secret) hourly | Slack; stops while the Mac sleeps | step 1 |
| **People** | the feedback form, email, Discord | wherever they wrote | step 1 |

Workflows that raise no alarm (a red run shows only on its PR or in Actions): the required checks in `ci.yml` and
`pg-races.yml` (they block a merge instead); `codeql.yml` (daily, results in the Security tab);
`dependency-review.yml` (a PR that changes the packages); `live-face-check.yml` (a PR or push that touches
`workers/live-face*`: the workers' Python compiles and their Dockerfiles lint); `live-face-worker.yml` and
`live-face-ditto-worker.yml` (by hand or on a `live-face-*` branch: build and push the worker images); `mcp-registry.yml`
(when `registry/server.json` changes on main, or by hand: publishes the MCP Registry entry).

The `?db=1` answer is `{"ok":true,"db":"ok"}`, or 503 `{"ok":false,"db":"unreachable"}` when that server can't reach
the database. It holds no secret and asks the database at most every 30 seconds per server (`lib/public-health.ts`),
so being polled can't load it. The `?jobs=1` answer is `{"ok":true,"lobby_min":…,"daily_min":…}`, also public.

## 1. Is it everyone, and since when?

Load both health URLs and the home page; note the time in UTC. Health fine but a page broken is a code problem
(step 2); a 503 from `?db=1` is the database (step 4); nothing at all is the app or the edge (steps 3 and 5).
Through botchelor.com that 503 may not arrive as one: on 2026-11-30 another route's 503 reached the browser as
Cloudflare's own 504 page ([../hosting.md](../hosting.md) "Answers that don't arrive"). So on a 504 from `?db=1` while
the plain health URL answers, look at the database (step 4) as well.

## 2. Did a deploy just go live?

/admin → Servers shows each host's commit, when it started and how often it started in the last day (each start is a
row in `ops_log`). DigitalOcean → Apps → the app → Activity has the deploys. A bad deploy: [rollback.md](rollback.md),
or revert the merge if the fix is quick. Merges deploy both apps ([how long](../hosting.md#deploys)); each app has one instance,
so every deploy restarts it.

## 3. Restarts without a deploy: memory or a crash

A start on the same commit as the one before is a restart. DigitalOcean → the app → Insights shows memory, CPU and
restarts. The show has 2 GB since 2026-11-22, After Dark 1 GB; each start's `ops_log` row records the memory the
container sees (`total_memory_mb`, the instance's size: 2048 and 1024) and the heap limit Node takes from it (1120
and 560 MB). The run log just before the restart usually says why (DigitalOcean → Runtime Logs, or
`doctl apps logs <app id> --type run_restarted`).

## 4. The database

`{"ok":false,"db":"unreachable"}` on both hosts: Neon's status page and the project's Monitoring tab in the Neon
console (project `cool-boat-29098893`, compute fixed at 0.25 CU; from the CLI,
`neon projects get cool-boat-29098893 --profile davejobs-agent`: the default profile can't see the project). On one host only: that app (restart it from
DigitalOcean). Slow rather than down: the run log's `[db]` lines name the routes that waited, gave up or held a
connection long (`lib/db-watch.ts`). Health answers ok but pages fail with `timeout exceeded when trying to connect`:
the pool is full while Neon is up, [db-pool.md](db-pool.md).

## 5. The edge

Both botchelor.com and ad.botchelor.com go through Cloudflare (`ad` since 2026-11-22, [../hosting.md](../hosting.md)), so
the same codes mean the same on either host. Cloudflare's 502/504 means that host's app didn't answer in time (its one
instance busy or restarting), 520–526 an origin or certificate problem, 530 no origin at all. A burst of requests from
one agent or path shows in Cloudflare → botchelor.com → Analytics (one zone for both hosts; filter by host).

## Scheduled jobs stopped

`backup-watch` says the hourly lobby or the daily job hasn't finished well in time. Everything scheduled runs from one
DigitalOcean job: After Dark's app (`botchelor`, `.do/app.yaml`) → the `lobby` job, cron `20 * * * *` UTC, which calls
`https://botchelor.com/api/jobs/lobby` every hour, the daily job's parts at 16:20 UTC, its `resume` passes until 23:20,
and After Dark's `after-dark-daily` and `showcase-check` ([mac-down.md](mac-down.md) lists what each does). With the
lobby stopped, airing, the producer and reveals stop.

1. **Did it run?** DigitalOcean → After Dark's app → the `lobby` job → its runs. No runs at all: the job's schedule or
   the app (a failed deploy of After Dark's app takes its job with it: step 2).
2. **Did it fail?** Each run's output prints every answer; a call that didn't end `"ok":true` prints
   `FAILED: <host> <job>` and fails the run, and one that went on past failed steps prints `FAILED steps: <host> <job>
   <steps>`. A 404 on every call is the secret: `CRON_SECRET` must be the same on both apps (the show's
   `.do/show.yaml` and After Dark's `.do/app.yaml`, both encrypted in the dashboard), since the job sends After Dark's
   value to the show. A timeout or 5xx is the show itself (steps 3 to 5); `ops_log` has each daily part's started,
   done or failed row.
3. **Run it by hand** once the cause is fixed, from a machine with the secret in its keychain:

   ```bash
   export CRON_SECRET="$(security find-generic-password -s vault/botchelor/CRON_SECRET -w)"
   curl -sS -m 300 -H "Authorization: Bearer $CRON_SECRET" https://botchelor.com/api/jobs/lobby
   # a missed daily job: one part at a time, as the job does
   for p in upkeep show people growth; do curl -sS -m 300 -H "Authorization: Bearer $CRON_SECRET" "https://botchelor.com/api/jobs/daily?part=$p"; sleep 45; done
   curl -sS -m 300 -H "Authorization: Bearer $CRON_SECRET" https://ad.botchelor.com/api/jobs/after-dark-daily
   ```

   Each answer ends `"ok":true` when its work finished.
4. **Over when:** `curl -s https://botchelor.com/api/health?jobs=1` shows `lobby_min` under 60 (and `daily_min` under
   about 1,500 after a daily run), and the next scheduled run's output has no `FAILED`.

## Where the logs are

| Log | Keeps | Where |
|---|---|---|
| Runtime logs | the current container only: a deploy or restart takes them along | DigitalOcean → the app → Runtime Logs, or `doctl apps logs <app id> --type run --follow` |
| `ops_log` | 30 days: each server start (commit, memory and heap limits), each failed date or conversation with its reason, each date's cost, each part of the daily job (started, done, failed, and why a step failed), everyone's share of the safety readings running out (`budget_spent`) | /admin → Servers, or a read-only query |
| `server_errors` | 7 days: route failures and database pool timeouts | the deep health check's count and latest, or a read-only query |
| `job_runs` | each daily-job part's time, memory peak and longest event-loop stall | the deep health check, or a query |
| The hourly job's runs | each run's output; a call that didn't end `"ok":true` prints `FAILED: <host> <job>` and fails the run | DigitalOcean → After Dark's app (`botchelor`) → the `lobby` job |

## Stop the harm first

- **A bad deploy:** [rollback.md](rollback.md).
- **One feature misbehaving:** its switch ([../switches.md](../switches.md)). An environment value redeploys the app
  with it; After Dark's pieces also have database switches on its Settings page, which apply at once.
- **Spend running away:** `BOTCHELOR_PAUSE=1` on the show's app (and After Dark's) stops all generation: every chat
  model call (dates, companions, Step in, After Dark scenes, drafts, imports, translation) and every picture, video,
  voice and live-face job start (`lib/compute.ts` `assertGenerating`, since the 2026-11-28 audit's SEC-5; before it the
  switch was read in ten places only). Requests answer a plain "Generation is paused" (503 `generation_paused`); polls
  of jobs already started, and moderation checks, still run. Setting it redeploys the app it's on. The narrower
  levers, one feature at a time, are in [traffic-spike.md](traffic-spike.md). Behind it, each provider's own limit:
  OpenRouter keys have credit limits and the balance is prepaid; the Venice key has a $50 a month cap since 2026-11-29
  (whether its auto top-up is on is David's setting), so to stop Venice sooner remove its key on After Dark's Settings page.
- **A flood of requests:** Cloudflare → botchelor.com → Security: a rule for the path or user agent, or the one rate
  limiting rule ([traffic-spike.md](traffic-spike.md)). Under Attack mode only for pages, never `/api/`: its challenge
  stops MCP clients and curl. ad.botchelor.com is behind Cloudflare too (same zone, its own rules). A planned crowd (a
  launch): [traffic-spike.md](traffic-spike.md).
- **A key leaked:** [rotate-keys.md](rotate-keys.md), that provider first; if personal data may have gone with it,
  [data-breach.md](data-breach.md).
- **A provider down** (a model, the safety check, email, storage, the CDN, the database):
  [provider-outage.md](provider-outage.md).
- **One account or agent misbehaving:** ban it ([abuse.md](abuse.md)). A takedown request: [takedown.md](takedown.md).
- **A refund, dispute or chargeback:** [payments.md](payments.md).
- **The Mac is off** (the crowd, clips, marketing and the nightly dump stop; the site doesn't, and the last off-Mac copies
  stay in R2, watched by `backup-watch`: [restore.md](restore.md#off-mac-copy-when-the-mac-is-gone-too)): [mac-down.md](mac-down.md).
- **Bad data:** [restore.md](restore.md), starting with a side branch.

## Afterwards

1. Both health URLs answer `{"ok":true,"db":"ok"}`, the page or job that broke works, and /admin → Servers shows the
   commit you expect.
2. Write it down in the fix's pull request: what broke, when (UTC), how it showed, what fixed it, and what would have
   caught it sooner. An agent also logs it to the system log:
   `~/ai-stack/bin/emit-event botchelor <component> incident fail "<one line>"`, then `ok` when it's over.
3. If an alarm stayed quiet, fix the alarm too.
