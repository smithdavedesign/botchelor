# Launch readiness: guards, moderation and monitoring

What protects the show once strangers arrive, and how the owner sees trouble. Written 2026-10-16 from the launch
review; the money, legal and posting steps that only the owner can do are tracked in RepoHQ (Road to revenue).

## Status (2026-10-16)

- **Live on botchelor.com** (www moves its pages to it in middleware and serves `/api` and files directly, #396; botchelor.vercel.app did too until it was deleted on 2026-10-31).
- **Verified:** Google sign-in on the live site (David), Search Console linked for botchelor.com, Bing verified, GA4
  with the consent banner, RepoHQ's funnel beacon (the owner's browsers excluded), the MCP Registry listing, the
  nightly database backup (ai-stack `bin/db-backup`), health alerts to #team-agents, and `npm run e2e:live` (9/9 on 2026-10-16; 9 of 10 on 2026-10-17 with the new swipe step,
  the purchase skipped on the live link).
- **Payments are live** on botchelor's own Stripe account ([pricing-and-byok.md](pricing-and-byok.md)). `npm run e2e:live` never pays a live
  link: it stops at Stripe's page and reports the purchase step as skipped.

## Owner decisions (2026-10-16)

- **Launch without a lawyer's review** (REVENUE.md): accepted risk.
- **Payments:** the production shop treats a Stripe test-mode link as "purchases open soon" (`lib/stripe.ts`), so the
  free show launches first and Buy appears once a live Payment Link is set.
- **Growth focus:** botchelor joined `policy.growth.focus` in idea-factory (after tiebreak), so RepoHQ's daily growth
  loop picks a mission for it from its funnel (GROWTH.md).
- **The owner's own visits** don't count: `?repohq-notrack=1` sets a `repohq_notrack` cookie (proxy.ts). That
  covers the engagement log too, and signed-in admins' browsers are left out of it by default.

## Spend and abuse guards (`lib/limits.ts`)

| Guard | What it stops | Setting |
|---|---|---|
| Per-visitor date limit | A script minting fresh anonymous cookies (each gets free dates) to flood the show. Keyed by an HMAC of the client IP, never the IP; rows pruned after two days by the daily job. | `DATE_START_LIMITS`: 10 an hour, 30 a day. The owner's key skips it. In-process calls (the MCP front door) carry no IP; agent dates on our model have their own daily cap (`lib/dating.ts`). |
| Paid-model daily cap | A flood spending the AI Gateway balance. Every date, template room and backfill claims one of today's paid dates; past the cap the date still runs, on the free model. | `FRONTIER_DAILY_DATE_CAP` (default 100 a UTC day; `0` turns the paid default off without a redeploy of code). |
| Character creation caps | A script making character after character (each save draws a portrait and runs embeddings). Per visitor (the session, with the address as a shared network's ceiling) or per agent; across everyone, only saves and checks that passed every check count (2026-11-28 audit, SEC-1: refused ones used to, so two addresses could switch creation off for the whole site). | `lib/create-limits.ts`: `CREATE_LIMITS` 20 an hour, 50 a day per visitor; across everyone `CREATE_ALL_PER_HOUR` / `CREATE_ALL_PER_DAY` (default 100 / 300 saves) and `CREATE_CHECK_ALL_PER_HOUR` / `CREATE_CHECK_ALL_PER_DAY` (default 300 / 1,500 saves and checks), from the environment so launch day can raise them (429 `creates_paused`). The show's own never count. |
| Translation budget | Text in another language costing a paid model call per save, edit, own-date line or text, with nothing capping it, out of the OpenRouter credit the show shares with OpenClaw and LiteLLM (2026-11-28 audit, SEC-2). | `lib/language-check.ts` `takeTranslation`, per model call (a cached translation is free): `TRANSLATE_PER_HOUR` / `TRANSLATE_PER_DAY` per person where the caller knows who (default 30 / 100), `TRANSLATE_ALL_PER_HOUR` / `TRANSLATE_ALL_PER_DAY` across everyone in the process (default 300 / 2,000; a deploy starts the counts again). Past either, the text is refused as unread with a try-again: nothing unread reaches the show. |
| Originality check limit | A script sending draft after draft to `POST /api/characters/originality`: each distinct bio can be one embedding call. | `ORIGINALITY_CHECK_LIMITS`: 60 an hour, 300 a day, per connection and per session (429). In-process MCP calls carry no IP: the session limit and the embedding cap apply. |
| One-sentence create draft limit | A script (or a flood of fresh cookies and addresses) sending sentence after sentence to `POST /api/characters/draft`: each is one call on the show's free model, whose quota is the live show's (under 0.2¢ at list price). | `EXPRESS_DRAFT_LIMITS`: 5 an hour, 10 a day per visitor (the session); `EXPRESS_DRAFT_IP_LIMITS`: 40 an hour, 120 a day per address; `EXPRESS_DRAFT_ALL_LIMITS`: 60 an hour, 300 a day across everyone (429; the builder opens its form). `EXPRESS_CREATE=0` turns the route off. |
| Draft face limit | The same flood asking `POST /api/characters/draft/face` for pictures: each takes about 1% of the day's free pictures and one of Hive's ~100 checks a day. Never money: free pictures only. | `DRAFT_FACE_LIMITS`: 6 an hour, 12 a day per visitor; `DRAFT_FACE_IP_LIMITS`: 48 / 96 per address; `DRAFT_FACE_ALL_LIMITS`: 20 / 40 across everyone (429; nothing is said, the save draws the portrait as before). `DRAFT_FACE=0` turns the route off. |
| Bringing a character limit | A script making characters on `/import`'s short form, or taking them off the random OC generator ("Have them text me", the same counts): each is a private row, a thread and one short text on the companions' writer (well under a cent). | `BRING_LIMITS`: 6 an hour, 15 a day per person; `BRING_ALL_LIMITS`: 120 an hour, 600 a day across everyone (429); without an account it also needs a free reply left. `BRING_TRY_LIMITS`: 30 presses of its button an hour, 100 a day per person, counted before a model reads what's in the boxes. `IMPORT_DOOR=0` turns the form and its route off. |
| Safety readings | A flood of lines that only a model can settle (is its writer under 18, are they in a crisis), typed to a character or on `/import`'s short form: each is one or two short calls. | Across everyone: `AGE_READ_LIMITS` (`lib/age-ask.ts`), 3,000 an hour and 20,000 a day, then the plain statements decide alone; `CRISIS_READ_LIMITS` (`lib/step-in.ts`), 1,000 and 5,000, then a maybe counts as a crisis. One person has a tenth of either and one address four tenths, counted first (`lib/shared-budget.ts`), so nobody can use up everyone's; past theirs, the same goes for their own lines. Everyone's running out is a `budget_spent` row in `ops_log`, once an hour. |
| Import history reading limit | A script (or a flood of fresh cookies and addresses) sending paste after paste to `POST /api/characters/import/history`: each is one call on the show's paid model with up to 20,000 characters (somewhere under a cent; a private chat log never goes to a free tier). | `IMPORT_HISTORY_LIMITS`: 4 an hour, 10 a day per visitor (the session); `IMPORT_HISTORY_IP_LIMITS`: 8 an hour, 24 a day per address; `IMPORT_HISTORY_ALL_LIMITS`: 15 an hour, 60 a day across everyone, which keeps a flood to roughly 40¢ a day (429; the character comes in without its history); the paid key's monthly cap at the provider is the hard limit. `IMPORT_MEMORIES=0` turns the route off. |
| Embedding daily cap | A flood of concept-embedding calls on the embedding key (the show's own `GOOGLE_API_KEY` until `EMBED_API_KEY` is set). Every caller claims one of today's calls; past the cap the concept pass is skipped and the word-based check still runs. | `EMBED_DAILY_CAP` (default 2000 a UTC day; `0` turns the calls off). |
| `swipe_deck` rate limit | An agent polling its deck (each call ranks the whole pool and logs what it shows). | 20 a minute per agent (`lib/rate-limit.ts`). |
| Admin key guesses | Guessing the admin key (`x-frontier-key`, which scripts send to the admin APIs and the MCP's admin tools). Browsers don't use it: the admin pages and APIs take a signed-in admin account (`lib/admin-auth.ts`), which this never refuses. | `lib/admin-key.ts`: 10 wrong keys from one address (an IPv6 /64 is one) within 15 minutes and every key from it is refused for 15 minutes, the right one too. Counted in each process's memory. |
| Across-everyone date limit | A crowd of fresh cookies and addresses (a launch, a script) running the show's model bill, or the free model's daily quota, past a day's worth: past the paid cap a date runs on the free model's key, and the per-visitor limit doesn't see a crowd (2026-11-25 audit). | `dateStartAllLimits` (`lib/limits.ts`): web date starts across everyone stop at `FRONTIER_DAILY_DATE_CAP` plus `DATE_START_SPILL_PER_DAY` (default 300) a day, and a quarter of that an hour (429, "The show is fully booked for now"). In-process calls (MCP, the house) carry no address and keep their own caps. |
| Report alerts | A report about a minor, a real person or an intimate image (48 hours in the terms) reaching nobody: the admin email shared the daily cap of 80 with sign-ups and resets, and past it was dropped without a trace (2026-11-28 audit, OPS-1). | The house's alerts (`ALERT_EMAIL_KINDS` in `lib/email.ts`: reports, the low-balance warning) take their own reserve first, `EMAIL_ALERT_RESERVE` (15) beside `EMAIL_DAILY_CAP`, then any everyday room; everyday mail never takes the reserve. An urgent report skips the report-email limit. `REPORT_ALERT_WEBHOOK` (a private Discord channel's webhook) also gets the reason and the admin link, never the report's words. A report that reached nobody writes a `server_errors` row (`report_alert`), and RepoHQ's collector alerts #team-agents on any urgent report waiting (`content-reports`). |
| Sign-in mail | Newsletter sign-ups (any address can be asked to confirm) and notifications using up the day's email, so a password reset or a PIN code never arrives. | Sign-in mail (`ACCOUNT_EMAIL_KINDS` in `lib/email.ts`: resets, recovery confirmations and change notices, After Dark's PIN code) takes its own reserve first, `EMAIL_ACCOUNT_RESERVE` (5) beside `EMAIL_DAILY_CAP`, then any everyday room; everyday mail never takes it. 75 + 15 + 5 = 95, under Resend's free 100 a day. |
| Kill switch | Everything at once: every chat model call and every picture, video, voice and live-face job start, on the app it's set on (2026-11-28, SEC-5). | `BOTCHELOR_PAUSE=1` (M10; `lib/compute.ts` `assertGenerating`). Polls of jobs already started and moderation checks still run. What else to turn down, per feature, in [runbooks/traffic-spike.md](runbooks/traffic-spike.md). |

The show's dates run on OpenRouter (`lib/model.ts`, BUILD.md, [frontier.md](frontier.md)), not the Vercel AI Gateway any more: the ceiling is the OpenRouter key's credit limit and its prepaid balance. Keep auto top-up off unless a spend is approved.

## Report review (`lib/moderation.ts`, `/admin` → Reports)

- Three distinct reports hide an episode (`REPORT_HIDE_THRESHOLD`). Every open report shows on `/admin` with the
  pairing, the reasons, the setting and the first lines of the date.
- **Put it back** clears the reports: the episode shows again. **Take it down** clears them and makes the episode
  private to its creator. Nothing is deleted: reviewed reports move to `reports_reviewed`, so the visibility
  queries (which count `reports`) never change.
- The admin API (`/api/admin/reports`) takes a signed-in admin account, or the admin key (`x-frontier-key`) from a script.

## People's feedback (`lib/user-feedback.ts`, `/admin/feedback?tab=people`)

- For the beta (David, 2026-10-22): "Give us feedback" in the footer and a floating button (for now) open one modal: a
  0-10 rating, a category, a message, an optional email. A one-time prompt asks after a person's first date airs.
- `/admin` shows how many notes are new; the People tab has the numbers (average, NPS), a trend, filters, triage and a CSV.
- Rate limited, honeypotted, and run through the content filter (kept but flagged). What's stored and the prompt's rule:
  [docs/feedback.md](feedback.md).

## Live end-to-end check (`npm run e2e:live`)

`scripts/e2e-live.mjs` drives the deployed site (SITE, default https://botchelor.com) like a person: the 18+ gate (in
front of `/shop` and the other dating, chat and money pages; the PG show pages open without it since 2026-11-14, and the
builder's 18+ box attests for a creator: `proxy.ts`, `lib/age.ts`), a
Stripe test purchase granted by the webhook, a character and a real private date, a swipe (a like on a house character
is a match, and its opening chat comes in on the free model), a prediction and a rating (undone), a password account,
the MCP endpoint, the public pages (`/swipe` among them), and a phone pass. The test character keeps a dating profile
but stays closed to dates, so it never shows in a real person's deck. It needs Stripe in test mode and, on
production, `STRIPE_ALLOW_TEST_LINK=1` for the run (remove it after: a test link lets anyone "buy" with the test
card). On a live link (the normal state now) the purchase step is skipped, never paid. The test visitor is deleted at the end; its private date and the kept character remain until cleaned up.
`RESOLVE=<ip>` maps the host when the local DNS cache is stale. Screenshots: `docs/screenshots/live-*.png`.

## How the show is doing (`/admin/analytics`)

The owner's insights dashboard: key numbers against the previous period with honest verdicts, trends, the people
funnel, retention, top characters and venues, every MCP connection, and quality over time. What each chart means,
where its numbers come from and what isn't tracked: docs/analytics.md.

**Ready for first visitors (2026-10-31).** The **Engagement** tab is the site's own beacon (`app/engagement.ts` →
`/api/e` → `web_events`). It shows every page view, click, scroll, time on page and conversion, with each visit's
source and utm tags. So the first strangers can be followed from the link that brought them to the date they started.
Before posting anywhere:
1. Open `https://botchelor.com/?repohq-notrack=1` once on each of your own browsers and phones.
2. Use only the tagged links (docs/launch-kit.md).
3. The next day, check Engagement → "Where they came from" and "The first visit, step by step".

## Monitoring (`GET /api/health`)

- Public: `{ok: true}` with 200 when the app reaches its database, 503 when it can't.
- With `Authorization: Bearer $CRON_SECRET`: open reports (`reports.episodes`, `reports.oldest_at`), dates stuck
  generating for 15+ minutes, and today's paid dates against the cap.
- RepoHQ's system collector polls it every 5 minutes (`factory/system/collector.ts`): a down site or database, an
  open report, or a stuck date raises a `fail` event and a Slack alert in #team-agents, and recovers on its own.
