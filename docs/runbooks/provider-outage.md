# Runbook: a provider is down

_2026-11-28. A model, the safety check, email, storage, the CDN or the database stops answering. For each: what fails
closed (refuses) and what fails open, what people see, the lever, and how to tell it's over. The first steps of any
outage are [incident.md](incident.md); a spend spike is there too._

Rule of thumb from the code: **safety and age checks fail closed** (nothing unchecked is shown), **a date that fails
gives the date back**, **failed After Dark media gives the tokens back**. Changing an environment value redeploys that
app (a full deploy: [../hosting.md](../hosting.md#deploys)); After Dark's settings page applies at once.

## Chat models (OpenRouter, Gemini)

Every model call goes through `lib/model.ts`. The show's free model is Gemini (`GOOGLE_API_KEY`, or any
OpenAI-compatible `LLM_BASE_URL` + `LLM_API_KEY` + `LLM_MODEL`); its paid model is OpenRouter (`FRONTIER_LLM_*`),
used for the first `FRONTIER_DAILY_DATE_CAP` dates a day when `FRONTIER_DEFAULT=1`. After Dark's writer is OpenRouter
with the key on its Settings page (`lib/adult/mode.ts`).

- **Retries:** 25 s per call (`MODEL_TIMEOUT_MS`); a 429 or 503 is tried again after 2, 5 and 15 s, but not on a
  per-day quota or a long Retry-After; after a 429 that still fails, that client refuses everything for 60 s
  (`RATE_LIMIT_TRIP_MS`). A streamed reply gets one try and keeps what came.
- **Fallback:** with `FRONTIER_DEFAULT=1`, a paid call that fails runs on the free model (`fallbackModel`). Nothing
  falls back the other way, and After Dark has no second provider (OpenRouter may switch between the hosts
  `ADULT_TEXT_PROVIDERS` allows).
- **A date:** the conversation picks up once from what was said; a recap that fails twice ends it. The creator sees
  "That date didn't work out" / "The filming didn't come together this time, and your date has been given back. Send them
  out again."
  (`app/episodes/[id]/GeneratingPoller.tsx`; `lib/jobs.ts`, `lib/pipeline.ts`).
- **Text in other languages** is translated by the model before the filter reads it; while the model is down it's
  refused: "The show couldn't check text in that language just now. Try again in a minute."
  (`lib/language-check.ts`).

**Levers:**

- **OpenRouter down:** nothing to do if `FRONTIER_DEFAULT=1`: paid dates fall back to Gemini. To stop trying it,
  `FRONTIER_DAILY_DATE_CAP=0` (redeploys the show).
- **Gemini down or out of quota:** dates inside the paid cap still run. Past it they fail; lower
  `DATE_START_SPILL_PER_DAY` to 0 so people get "The show is fully booked for now. Try again later, or watch the dates already on air." instead of failed dates, or point
  the free model elsewhere with `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (that one bills: David's call).
- **Everything failing and spending:** `BOTCHELOR_PAUSE=1` ([incident.md](incident.md)).

**Over when:** the provider's status page says so, and a new date on the site airs.

Gap: no endpoint checks whether a model provider is up (`app/api/admin/model-health` counts season keys); `ops_log`'s
failed dates with their reasons, on /admin → Servers, are the signal.

## The safety check (Hive and the other checkers)

Text is checked locally (`lib/safety.ts`, no network), so it never goes down. Pictures and videos are checked by
`checkMedia` (`lib/adult/moderation.ts`): "Never throws; fails closed": a checker that errors means refused. Who checks
is After Dark's Settings (`adult_settings.moderation`: Hive, Hive then another, both, or the other alone; videos are
Hive only). The show's Workers AI pictures also pass a nudity question first.

- **Hive's breaker** (`lib/adult/hive-limit.ts`): two checks in a row that can't run open it for 5 minutes, doubling
  up to an hour, then one probe goes through. While it's open nothing is drawn, and people see "Hive (the safety
  check) has hit its limit, so nothing is drawn until it answers again (about N minutes). Your tokens are untouched."
- **Lever:** After Dark's Settings → moderation to a mode with the other checker (Sightengine, the Venice vision model
  or our endpoint), if its key is set. Never `MODERATION_DEV_OFF`: it's ignored on production anyway.
- **Over when:** the breaker's probe passes and pictures draw again; the scene notice goes away.

Each call to Hive, Venice, Sightengine and our endpoint gives up after 20 s (`lib/fetch-limits.ts` `CHECK_TIMEOUT_MS`,
used in `lib/adult/moderation.ts`), so a provider that hangs (rather than erroring) counts as one that can't run and
doesn't hold the request until the edge's 100 s cutoff.

## Picture and video providers (Workers AI, fal, Venice, Replicate, Runpod)

- **The show's pictures:** Workers AI first (free, the `botchelor-images` Worker's daily budget; `WORKERS_AI=0` turns it
  off), then fal (`lib/looks-draw.ts`). Workers AI never throws; a failure just moves to fal.
- **After Dark's media:** Venice and Replicate stand in for each other once on a 429, 402, 5xx or network error, with a
  cooldown on the one that failed (`lib/adult/fallback.ts`; `media_fallback` on Settings turns it off). A job that still
  fails gives the tokens back: "The video couldn't start (...). Your tokens are back." (`refundAdTokens`).
- **Live faces (Simli, Runpod):** a failure leaves the call voice-only (`lib/live-face/index.ts`).
- **Over when:** a new picture or clip comes back.

## Voice, age checks, Google sign-in

- **Deepgram** (`lib/companion-live.ts`): a call that can't start is 503 "Live calls aren't working right now."; a
  voice that drops mid-call says so. `COMPANION_LIVE=0` turns calls off.
- **Didit, the age check** (`lib/adult/age-check.ts`): fails closed. A new check can't start ("The age check couldn't
  start. Try again in a few minutes.", 502), so people who need one (where After Dark asks for it) wait; passes already
  stored keep working.
- **Google sign-in:** a failed exchange sends people to `/account?error=google_failed`; handle-and-password sign-in
  is separate and unaffected.

## Email (Resend)

`lib/email.ts`, `RESEND_API_KEY`. Signing in with a handle and password, or with Google, doesn't use email. An account
with only an address does (a link by email is its one way in, `lib/link-sign-in.ts`): it stays signed in where it is, and
can't sign in anywhere else until email is back.

- **What fails:** a password reset says "If that account has a recovery email, a link ... is on its way." whether or
  not it went (`lib/account-recovery.ts`), and so does "Email me a link"; a guest who gives a chat an address gets their
  extra replies and no email (`lib/way-back.ts`: the link that never went counts toward no limit, so they can ask again); confirming a recovery email answers 503 "Couldn't send the email right now.
  Try again in a few minutes."; an After Dark invite is approved even if its email fails (`lib/adult/invites.ts`).
- **Reports:** a report that reached nobody by email or `REPORT_ALERT_WEBHOOK` writes a `server_errors` row that
  `GET /api/health` counts (`lib/content-reports.ts`). Check /admin/reports by hand while email is down.
- **The cap**, not an outage: past `EMAIL_DAILY_CAP` (80 a day, 15 more kept for alerts) people see "Email is busy
  today. Try again tomorrow."
- **Over when:** Resend's status page says so; a test sign-up's confirmation arrives.

Gap: no queue and no retry: an email that fails during the outage is never sent (only the daily digest carries what's
left to tomorrow).

## Storage and the CDN (Bunny, the bucket, Cloudflare)

Files live on Bunny (After Dark's, the cast's hellos) and in the show's bucket (Neon Object Storage), or in Postgres
where neither is set (`lib/object-store.ts`).

- **Writes:** if the store fails, the bytes go into the row's own column instead (`keepBytes`), so nothing paid for is
  lost.
- **Reads:** a missing file is looked for in the bucket, then the row. A store that answers 429, 500 or 503 is tried
  twice more; any error left (rather than a 404) makes the route answer 500 `internal_error`. A store that stops
  answering counts as an error too: each read and delete gives up after 15 s and each write after 60 s, retries
  included (`lib/object-store.ts` `STORE_TIMEOUT_MS`). A write that fails or times out keeps the file in Postgres
  (`keepBytes`), so nothing paid for is lost. The home clip's loop and poster are read through the app and kept at
  Cloudflare's edge for an hour (`docs/hosting.md`, Cache Rules), so a store outage reaches them only as that copy
  expires; a read that fails there sends a redirect to the store instead. Routes that redirect to a signed link still answer (signing
  is local); the browser then fails at the store.
- **Cloudflare** proxies `botchelor.com`, `www` and `ad` (`docs/hosting.md`); `media` (Bunny) is DNS only. With
  Cloudflare down, both sites are down. Without its country header, After Dark refuses: "We couldn't tell where you're
  connecting from, so After Dark can't open." (`lib/jurisdiction.ts`).
- **Levers:** none to flip for a store; wait. For a Cloudflare outage that lasts, setting `@` and `ad` to DNS only would
  reach DigitalOcean directly, but drops the WAF rules and the country header (After Dark closes): David's call.
- **Over when:** a picture on a character page loads and an After Dark clip plays.

Gap: Bunny's failures don't fall back to the bucket (only a 404 does).

## The database (Neon)

`lib/db.ts`: a pool of 10 (`DB_POOL_SIZE`), 10 s to get a connection, a dropped connection tried once more. A statement is ended after two minutes and a connection idle inside a transaction after the same (`DB_STATEMENT_TIMEOUT_MS`, 0 = off), so a stuck query frees its connection.

- **What people see:** pages show "This page didn't load ... It's on our side, not anything you did. Trying again
  usually works." (`app/error.tsx`); `/api/health?db=1` answers 503 `{"ok":false,"db":"unreachable"}` and UptimeRobot
  alerts. Signed-out pages' 30-second shared copies don't outlive the outage (`lib/shared-cache.ts`).
- **What to do:** [incident.md](incident.md), step 4: Neon's status page and the project's Monitoring tab. If Neon is
  gone for good: [restore.md](restore.md), step 4.
- **Over when:** both health URLs answer `{"ok":true,"db":"ok"}`.

## Afterwards

Note it in the system log: `~/ai-stack/bin/emit-event botchelor <provider> outage fail "<one line>"`, then `ok`. If a
fallback didn't take over the way this page says, that's a bug: open an issue with what was seen.
