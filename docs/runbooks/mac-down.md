# Runbook: the Mac is off

_2026-11-28. David's Mac is off, asleep for long, out of power or away. The site doesn't need it: both apps, their
hourly and daily jobs and the database are in the cloud. What stops is the work the Mac does for the show: the house
crowd, new clips and cast, the marketing loop, the off-site backup and one monitor._

## What keeps working

- **Both sites**, on DigitalOcean (`.do/show.yaml`, `.do/app.yaml`), and the database at Neon.
- **The scheduled jobs**, from After Dark's app's `lobby` job (`.do/app.yaml`, cron `20 * * * *` UTC), which calls the
  show with `CRON_SECRET`:
  - every hour: `/api/jobs/lobby` (reveals, the next day's beat, character tags, the Discord digest, newsletter sends,
    away answers, house scenes, clean-up);
  - the daily job at 16:20 UTC (`/api/jobs/daily`, its parts `upkeep`, `show`, `people`, `growth`, then After Dark's
    `after-dark-daily`), and `resume` passes until 23:20 UTC for a part that failed or was cut off
    (`lib/daily-parts.ts`);
  - the showcase check every other hour.
- **The crowd's fallback:** the hourly job likes back and answers matches the house crowd hasn't reached within an
  hour (`lib/away.ts` `backUpTheCrowd`).
- **Alarms** ([incident.md](incident.md) lists them all): UptimeRobot (every 5 minutes, `?db=1`), DigitalOcean's
  alerts, the `backup-watch` Worker (the scheduled jobs every two hours, the backups daily), and GitHub's: Live smoke
  (`.github/workflows/smoke-live.yml`, real pages on both hosts twice an hour, an issue "Live smoke check failing" when
  it fails), "Main is red" from `ci.yml`, and the weekly browser-suite and clock-ahead runs. None of them runs on the
  Mac.
- **Backups at Neon:** point in time for 7 days and daily snapshots ([restore.md](restore.md)).

## What stops

launchd jobs in `~/Library/LaunchAgents` (times are the Mac's own clock). A calendar job missed while the Mac sleeps
runs once when it wakes; one missed while it's off doesn't run at all.

| Job (label) | When | What it does | While the Mac is off | When it's back |
|---|---|---|---|---|
| `com.user.botchelor-crowd` | every 30 min | The house crowd (`scripts/crowd/`, on the Mac's local model): its dates' turns, likes, matches, texts; the night's bot dates on the first pass after 19:00 UTC | The bots don't text or play their dates; no bot dates that night. Likes and match answers fall back to the hourly job after an hour. | Picks up open dates and threads; a missed night's bot dates are lost. |
| `com.user.botchelor-clip` | daily 17:00 | `scripts/clips/daily-clip.mjs`: the day's clip and the home page's loop (`/api/admin/home-clip`); Sundays also `weekly-recap.mjs` for /week | No new clip; the home clip goes stale. No /week recap that Sunday. | Not made up. Run the recap by hand: `node scripts/clips/weekly-recap.mjs --week <Monday> --upload --release`. |
| `com.user.botchelor-daily-cast` | every 16 min | `~/.botchelor-daily/`: new cast characters with portraits, at most 30 a day | No new characters. | Starts on that day's quota; missed days are lost. |
| `com.user.botchelor-ad-nightly` | daily 01:13 | A few After Dark Studio shoots of the pilot cast | No new After Dark pictures. | Resumes its rotation. |
| `com.user.botchelor-loop` | daily 06:10 | The nightly loop (`scripts/loop/`): a local build, simulated visitors, issues and fix PRs | No issues, fixes or visitor ratings that day. | Skips the day. |
| `com.user.idea-market`, `com.user.idea-market-inbox` | every 30 min; on a new approval | The marketing loop (idea-factory): posts on Bluesky, X, Threads, Reddit, the daily Shorts and Reels, and approvals sent from the phone | Nothing posted; approvals wait. | Its queue catches up; with no clip, no video that day. |
| `com.localai.db-backup` | daily 03:40 | `~/ai-stack/bin/db-backup botchelor`: the nightly dump to `~/backups/botchelor/`, plus the off-Mac copy in the private R2 bucket `botchelor-db-backups` (a heartbeat every night, the dump in 256 MB parts on Sundays; [restore.md](restore.md#off-mac-copy-when-the-mac-is-gone-too)) | No dump and no heartbeat that night; R2 keeps the last weekly copies. | Not made up: run `~/ai-stack/bin/db-backup botchelor` by hand. |
| `com.user.system-events` | every 5 min | The RepoHQ collector: both sites' `/api/health` every 5 minutes, the deep check hourly, the backup's age, Slack alerts | No Slack alerts and no deep check. | Resumes. |
| `com.user.botchelor-crowd-report` | Mondays 08:00 | The crowd's weekly report (`scripts/crowd/weekly-report.mjs`) | Internal only. | Run by hand if wanted. |
| `com.repohq.factory.worker`, `com.repohq.factory.deploy`, `com.repohq.crons` | always; every 10 min; every 4 h | The factory that opens and merges PRs, RepoHQ's syncs | No automated PRs from this Mac. | Resumes. |
| `com.localai.media-gen` | every 2 min | The local picture queue (ComfyUI) | No local pictures. | Resumes. |

Also on the Mac: the claude.ai bridge for phone replies, OpenClaw (the marketing approvals path), Ollama (the crowd's
model) and the agents' deploy and rollback scripts with `DO_APPS_TOKEN` ([rollback.md](rollback.md)). Rolling back
without the Mac: the DigitalOcean dashboard.

No live request depends on the Mac: `lib/adult/mode.ts` uses a local model only on an admin's own machine, never in
production, and `lib/connections.ts` allows a localhost key only off a deployment.

The `backup-watch` Cloudflare Worker (ai-stack `workers/backup-watch`) keeps watching with the Mac off, and posts in
#team-agents:
- **the scheduled jobs**, every two hours: from `https://botchelor.com/api/health?jobs=1`, when the hourly lobby hasn't
  finished well for over 180 minutes or the daily job for over 30 hours, or the heartbeat doesn't answer
  ([incident.md](incident.md#scheduled-jobs-stopped));
- **the backups**, daily at 14:00 UTC: when the R2 heartbeat is over 30 hours old or the newest weekly copy is over 8½
  days old ([restore.md](restore.md#off-mac-copy-when-the-mac-is-gone-too)). With the Mac off for more than a night, this
  one fires: expected.

The collector's 26-hour check on `~/backups/botchelor/` runs on the Mac, so it is silent until the Mac is back.

## What to do while it's off

Usually nothing: the site runs. If it's going to be off for days:

1. Tell any agent session that the crowd, clips and marketing are paused, so nobody chases their silence.
2. If a launch or a crowd is due, the steps that need the Mac (holding merges with `hold-until`, pausing the crowd)
   can't run: [traffic-spike.md](traffic-spike.md). Hold merges by pausing the claude.ai threads instead.
3. Watch the alarms that still work: UptimeRobot, DigitalOcean's emails, `backup-watch` in #team-agents (a jobs alert
   is real, since the jobs don't need the Mac; a backups alert is expected) and GitHub's issues, Live smoke first.

## When it's back

1. `launchctl list | grep -E "botchelor|repohq|localai|idea-market"`: each job loaded (a `-` status is fine for one
   that hasn't run yet; a non-zero number is its last exit code).
2. **The backup:** the newest file in `~/backups/botchelor/` is from last night, about 1.7 GB (2026-11-30;
   it grows about 50 MB a day). If not, run
   `~/ai-stack/bin/db-backup botchelor`.
3. **The monitor:** RepoHQ shows fresh health checks for botchelor.com and ad.botchelor.com.
4. **Ollama** answers (`curl -s localhost:11434/api/tags`), then the crowd's next pass texts (its logs are in
   `~/.botchelor-crowd/logs/`).
5. **A missed Sunday:** run the week's recap by hand (above) and check /week.
6. **The home clip:** the next 17:00 run makes a new one; run `node scripts/clips/daily-clip.mjs` by hand for one sooner.
7. **The cloud side kept up:** `curl -s https://botchelor.com/api/health?jobs=1` shows `lobby_min` under 60, and
   `gh issue list --repo smithdavedesign/botchelor --search "in:title \"Live smoke check failing\""` shows no open issue
   (or `gh run list --repo smithdavedesign/botchelor --workflow smoke-live.yml --limit 5` shows the latest runs green).
8. `~/ai-stack/bin/system-status` shows anything still failing.

Who does what: David turns the Mac on; an agent on the Mac runs the checks and the missed jobs.
