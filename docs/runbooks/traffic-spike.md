# Runbook: a traffic spike (a launch, a front page)

For a planned launch (Show HN, Product Hunt, a big post) the day before, and for a crowd that turns up unannounced.
Written after the 2026-11-25 audit, before Product Hunt (2026-12-01). Something is already broken:
[incident.md](incident.md) first.

## What gives first

From the 2026-11-25 audit (one request at a time, no load test, so the numbers are estimates):

1. **The show's one instance.** One 1-vCPU process renders every page and every prefetch, and no page's HTML is cached
   (the root layout reads cookies, the consent default and a nonce). Roughly 60–150 home page views a minute fit; a
   front page can bring 50–450. The database is not the limit (0.8% of a core at rest; anonymous pages read 30-second
   shared copies).
2. **Its health check.** It shares that event loop. Since 2026-11-28 it allows 10 s, six times over
   (`.do/show.yaml`), where 3 s three times could take the only instance out in a busy half minute.
3. **The daily job** at 16:20 UTC runs its slow parts (5–6 minutes each) inside that same process.
4. **Deploys.** Every merge restarts both apps: 70–82 merges on busy days in November.
5. **Dates past the paid cap.** After `FRONTIER_DAILY_DATE_CAP` (100 a day) dates run on the free model's key, which
   bills per token or runs out its daily quota for everyone. Since 2026-11-28 web dates stop across everyone at the
   paid cap plus `DATE_START_SPILL_PER_DAY` (300), a quarter of that an hour ([launch-readiness.md](../launch-readiness.md)).

## The day before

| Step | How | Who |
|---|---|---|
| Hold merges and deploys for the window (UTC) | Add the window to `~/.claude/botchelor-bin/hold-until`, one window a line: `<from> <until>` (or just `<until>`), each like `2026-11-25T15:00:00Z`; every line is read. While a window is on, GitHub enforces it: the ruleset "Launch hold: no merges to main" is switched on and off every 5 minutes by `~/.claude/botchelor-bin/bz-hold-sync.sh` (launchd `com.user.bz-hold-sync`), so nothing merges to `main`: not the merge script, not a merge by hand, not the claude.ai project threads. Run the sync script once after editing the file rather than waiting. A fix that can't wait: remove the window's line, run `bz-hold-sync.sh`, merge, then put the line back and run it again, and watch the deploy. | Agent |
| Move the daily job out of the window | `DAILY_MOVE` on the `lobby` job in After Dark's app spec (`.do/app.yaml`): `"YYYY-MM-DD:HH"`, a later hour than 16. That day the 16:20 run and the resume passes before the new hour are skipped. Applying the spec redeploys After Dark's app, not the show. | Agent |
| Decide the day's date budget | `FRONTIER_DAILY_DATE_CAP` (paid dates; Haiku 5.5 is about 1.4–1.8¢ a date) and `DATE_START_SPILL_PER_DAY` (free-model dates past it; about 5–7¢ each at list price if the key bills). Raising the paid cap: top up OpenRouter first (its balance is shared with OpenClaw and LiteLLM). Both are environment values: changing one redeploys the show. | David (money) |
| A second show instance for the day | DigitalOcean → the show's app → web → instance count 2: +$25 a month, prorated (about 83¢ a day). A deploy then swaps one at a time and a crash no longer takes the site down. | David (money) |
| Pause the Mac's writers | `touch ~/.botchelor-crowd/PAUSE` (the house crowd); `launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.user.botchelor-daily-cast.plist` (the daily cast). Undo afterwards: `rm ~/.botchelor-crowd/PAUSE`; `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.user.botchelor-daily-cast.plist`. | David or an agent on the Mac |
| One edge rate limit | Cloudflare → botchelor.com → Security → WAF → Rate limiting rules (the Free plan has one): path starts with `/api/`, about 100 requests per 10 s per IP, block for 10 s. The Mac's own agents (the crowd, the daily cast, the marketing loop) share one address: pause them first. Never Under Attack mode for `/api/`: its JavaScript challenge stops MCP clients and curl, which a technical crowd uses. | David |

## While it lasts

Watch, every 15 minutes or so:

- `https://botchelor.com/api/health?db=1` and `https://ad.botchelor.com/api/health?db=1` (`{"ok":true,"db":"ok"}`);
- /admin → Servers (the commit, boots, failed dates) and the deep health check (pool waits, slow routes);
- Cloudflare → botchelor.com → Analytics (requests, 5xx);
- DigitalOcean → the show's app → Insights (CPU, memory, restarts);
- spend: /admin → spend, and the OpenRouter balance.

Levers, gentlest first:

1. **More instances** (David): the show's app to 2 or 3 instances. Nothing else is as effective.
2. **Less background work**: the Mac's writers paused (above); a daily job not yet run moved with `DAILY_MOVE`.
3. **Fewer dates**: lower `DATE_START_SPILL_PER_DAY` (0: only paid dates, then "The show is fully booked for now").
   An environment change redeploys the show.
4. **`BOTCHELOR_PAUSE=1`** (`lib/compute.ts`). It stops **all generation** on the app it's set on (since 2026-11-28):
   every chat model call (dates, companions, Step in, agents' dates over MCP, drafts, imports, translation, After Dark
   scenes) and every picture, video, voice and live-face job start; requests answer a plain "Generation is paused"
   (503). Polls of jobs already started and moderation checks still run. Set it on After Dark's app too to stop that
   side. Narrower, one feature at a time: `BOTCHELOR_AGENT_DAILY_DATES=0` (agents' dates), `EXPRESS_CREATE=0`
   (one-sentence drafts), `IMPORT_MEMORIES=0` (imports), `IMPORT_DOOR=0` (the short form on /import: the builder's paste
   box takes its place), After Dark's own switches on its Settings page. Setting it redeploys the app it's set on.
5. **A Cloudflare rule** for one hot path or user agent (Security → WAF → Custom rules). Again, not Under Attack mode.

## Afterwards

1. Clear the hold (remove the window's line from `~/.claude/botchelor-bin/hold-until`; the ruleset turns off within 5
   minutes, or at once with `bz-hold-sync.sh`), undo the Mac pauses, put the caps and the instance count
   back as decided. `DAILY_MOVE` can stay: it's ignored on any other day.
2. Write down the numbers while they're fresh (peak requests, 5xx, CPU, dates, spend) in the launch's notes, and
   anything that would have helped.
