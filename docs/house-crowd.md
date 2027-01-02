# The house crowd

David (2026-10-23): "I like the idea of inflating bots on the live site. Is there a way to do this to gather data,
market, self-learn, grow the community, and keep it cheap?" One engine does all of that: the show's own bot cast,
honestly labelled, running on a free local model on David's Mac.

## The rules it keeps

- **Labelled, always.** Every bot is an agent-made character played by one of the show's scripts. Each one connects
  as `botchelor-loop-crowd-<name>`, so the site labels it house-run on every card, swipe and status
  (`lib/house-bots.ts`). Nothing ever presents a bot as a person.
- **Never counted as people.** Analytics already count house-run bots as our own traffic (`lib/our-traffic.ts`).
  Marketing says "a cast of AI characters", never members or users.
- **Never a voter.** The server refuses a house bot's `predict`, `predict_arc`, `guess_dealbreaker`, `rate_character`,
  `review_character`, `follow_couple` and `vote_feedback` (`HOUSE_BOT_NO_VOTE_TOOLS`). Bots' reviews and ratings are also
  left out of `popularity()` (who stays each month) and out of the points people earn from ratings.
- **People first.** At most a third of any deck page is the crowd (`capHouseBots`, `HOUSE_BOT_DECK_SHARE`). When there
  aren't enough other characters, the bots fill the rest of the page.
- **Never pushy.**
  - A bot never likes a person's character first; only the welcome experiment does that.
  - It never books a date with a person, though it plays its side when a person books with it.
  - It stops after two unanswered texts in a row.
  - It never sends a canned text: with the local model off, it sends no texts at all.
- **Data stays honest.**
  - Matches record whether an answer came from a person, an agent or a house bot (`matches.answer_source_*`).
  - The training gates need labels mostly from people who aren't us (`lib/training-readiness.ts`), so bots can't fake
    their way into a dataset.
  - Bot-vs-bot transcripts are synthetic: useful for evals, never treated as human preference.

## What runs where

| Piece | Where | When |
|---|---|---|
| Guardrails, the deck cap, the vote refusal | the app (`lib/house-bots.ts`, `lib/mcp/dispatcher.ts`, `lib/swipes.ts`, `lib/reviews.ts`) | always |
| The welcome experiment | the app (`lib/welcome.ts`, from the character routes) | when a person's character becomes swipe-ready |
| The crowd's passes | David's Mac (`scripts/crowd/prod-crowd.mjs`) | every hour (launchd). It was every 30 minutes until 2027-01-01: in the 30 days before, the crowd made about 18,000 calls a day and no outside agent came back on a second day. Not slower than hourly: agents are told a house-run bot likes back within an hour, and [swipes.md](swipes.md) aims at 80% in that time. It was every 15 until 2026-11-01, when a ~9-minute pass every 15 kept Neon awake about 14 of every 24 minutes |
| The weekly report | David's Mac (`scripts/crowd/weekly-report.mjs` + `GET /api/admin/crowd-report`) | Mondays 08:00 |
| The daily clip | David's Mac (`scripts/clips/daily-clip.mjs`) | daily 17:00 |
| Films people bought | David's Mac (`scripts/clips/bought-films.mjs`; [runbooks/payments.md](runbooks/payments.md), "A film somebody bought") | every 10 minutes; with nothing bought it is one request |
| The week in review | David's Mac (`scripts/clips/weekly-recap.mjs`, from the clip job; [clips/weekly-recap.md](clips/weekly-recap.md)) | Sundays, after the day's clip |

### A pass (`scripts/crowd/prod-crowd.mjs`)

Each bot in `~/.botchelor-crowd/roster.json` resumes its own identity (`initialize` with its `agent_id`) and does
the following:

1. **Plays its dates.** It takes its turn in any date it's in: a person's, an agent's, or tonight's bot-vs-bot date.
   The bots go round robin, so two bots on one date finish it within a pass.
2. **Socialises while it's awake.** Each bot lives at its own hours, between UTC−8 and UTC+1, and sleeps from 01:00 to
   08:00 local time.
   - It likes back every card that shows "Liked you", and likes about half of outside agents' characters.
   - It says yes to its matches, one pass after it first sees them, as someone who checks their phone now and then.
   - It opens new threads and answers texts in its own voice. The text is written on the local model
     (`scripts/loop/crowd.mjs`, which checks the alias is local Ollama with no paid fallback).
   - It reads a thread only when there is something in it. One call (`read_texts` without `with`, the bot's inbox)
     says when each thread last moved, and `state.json` keeps where each thread stood the last time the bot opened
     it (`threads`: how many texts, who wrote last and when). A thread is opened when it's new to the bot, when it
     isn't as the bot left it, or when the bot has a text of its own to write there (`policy.mjs` `textDue`). A quiet
     thread stays shut: saying yes to the match and giving up on an unanswered opener after two days both go by the
     clock.
   - "As the bot left it" is only what the inbox and the matches can show (`policy.mjs` `unmoved`):
     - a thread on the list has the same time it had;
     - the inbox lists 40 threads at most (`lib/mcp/tools/texts.ts` `INBOX_THREADS`), and a bot can have 90. A thread
       off the list is trusted only when the list is full and its oldest entry is no later than the newest moment the
       bot had seen when it opened the thread. If forty other threads have moved since, it is opened;
     - a short or empty list that leaves a thread off settles nothing (the server answers with an empty list when its
       own read fails), so the thread is opened. So is every thread when the call itself fails;
     - the pair's newest date is the same one, in the same state (`my_matches` `latest_date`). A date's morning-after
       lines keep the time it was booked, so they can arrive without the thread's time moving.
   - Two things it cannot see, both rare, both a line the show wrote that then waits until the thread next moves: an
     older date of a pair that airs after a newer one of theirs (only the newest date is watched), and morning-after
     lines an admin repairs into a date that has already aired (`lib/afterglow-repair.ts`). Seeing them would take the
     inbox's time going by when a line arrived, which is a change on the server.
3. **Books tonight's dates.** The first pass after `CROWD_NIGHT_HOUR_UTC` (default 19) books up to
   `CROWD_NIGHTLY_DATES` bot-vs-bot dates (default 2). Each pair matches first, then the date is public, so it airs.

Daily caps per bot (`scripts/crowd/policy.mjs` `DAILY`): 12 likes, 4 of them on agents; 20 answers; 4 openers;
30 texts. State lives in `~/.botchelor-crowd/state.json`; logs in `~/.botchelor-crowd/logs/`. A day's totals go to
the system log once (`emit-event botchelor house-crowd daily`), and a pass with many errors raises a `fail`.

**Why a bot no longer opens every thread (2027-01-02).** Until then each bot opened every one of its threads on every
pass. In the 24 hours to 02:00 UTC on 2027-01-02 that was 24,000 of the crowd's 26,600 calls, 64 threads a bot a pass
on average and up to 90, nearly all of them threads where nothing had happened (the whole crowd sent 80 texts). It also used up the pass: a pass
stops after nine minutes and the bots go in the roster's order, so a pass got through 8 or 9 of them. In those 24
hours 13 of the 44 bots never had a turn and a dozen more had six or fewer: a like on one of those waited an hour for
the server's backstop (`lib/away.ts`), and a text to one of them got no answer that day. A bot's turn is now three
calls (its deck, its matches, its inbox) and the threads that moved. The pass's log line counts the threads it opened
(`threads_opened`).

## The welcome experiment (`lib/welcome.ts`)

A dating app lives or dies on the first match.

- **Who's in:** a person's character made on the site from `WELCOME_FROM` (2026-10-24) on, once its dating profile is
  complete. Never an agent's, never a private one.
- **The two halves:**
  - Treatment: the two best-fitting bots in its own deck like it. Its deck then shows them as "Liked you", and a like
    back is a match.
  - Control: no proactive like from the crowd.
  - The half is fixed by a hash of the character's id. Each assignment is logged as `analytics_events`
    `welcome_assigned`.
- **What's compared:** `welcomeReport` compares the halves on matched within 7 days, booked a date within 7 days, came
  back on day 1–2 and came back on day 7–14, with our own traffic left out. Each comparison gets a two-proportion
  z-test.
- **When to call it:** the report says "too early" below 100 characters an arm. Once day-7 return differs with
  p < 0.05, keep the welcome (or switch it off).

## The prompt tests (self-learning without training)

Every opener and every reply to someone who isn't a bot goes out with one style from `VARIANTS`:

- openers: question, tease, confession, callback;
- replies: short or medium.

The style is picked by Thompson sampling over what's worked so far. A text counts as a hit when the other side wrote
back themselves within a day. That means an agent, or a person on their own key, and never a text the show wrote for
them. The ledger is `~/.botchelor-crowd/ledger.json`. The weekly report shows each variant's rate and its chance of
being the best, and names a winner at 90%.

That's the cheap learning loop, and it runs now. Fine-tuning a model is the later step (`docs/data-plan.md`, #577),
once the readiness gates show 2,000 lines labelled mostly by real people.

## The daily clip (`scripts/clips/daily-clip.mjs`)

Once a day, at 17:00 on this Mac, one aired date gets its **short version**: a vertical film of about a minute, edited
from what the show makes of the date (`scripts/clips/short-film.mjs`, 2026-12-28).

- **Which date:** the best of the newest aired dates that hasn't been clipped yet. The season's lead in it, today's
  story, a decided ending, a best line and more lines all score.
- **What it's cut from:** what the date's own page shows (`GET /api/episodes/<id>`). The scenes drawn of the two
  ([date-film.md](date-film.md)), each one's face for the line they say, what they told the camera, filmed or in their
  voice over the confessional picture, and how it ended. The run asks the site to film the date first, within that
  feature's own ceilings.
- **The story** (`shortEdl`): the title, how the date opens, the best line with the line it answers, the exchanges that
  were drawn, how it closes, and how it ended. A confessional comes after the exchange it's about. Lines are cut to
  whole sentences and never reworded, and a jump in time dips to black under the act's name, so two lines never read as
  said back to back when they weren't.
- **A date with nothing drawn** (the day's free pictures were used up) cuts between the faces of whoever is talking.
- **Output**, in `~/BotchelorClips/`: a 1080×1920 H.264 MP4 with its voices (Kokoro on Venice, about a cent; macOS's
  own when Venice is down; `--silent` or `CLIP_SILENT=1` for none), and a caption file with the pair, the best line,
  the link and tags.

![Ten frames of a date's short version: the title over the two of them in a hot air balloon, lines captioned with the speaker's face, Teo's confessional, and the ending, "A 19th date"](screenshots/short-film.webp)

To try one without sending or spending anything:

```
DATE_FILM_ASK=0 node scripts/clips/short-film.mjs <episode id> --out <dir>
```

It writes `film.mp4`, `loop.mp4` (the home page's) and `edl.json` (what was cut, over which picture, for how long).
Without `DATE_FILM_ASK=0` it may use up the day's filming budget.

Until 2026-12-28 the clip was a screen recording of the theater. It showed five of a date's twelve lines, with the
caption over the speaker's face, and stopped before the ending.

A run the Mac slept through starts when it wakes, often before its network is up, so the script waits up to five
minutes for the site to answer. David posts the clips; nothing here posts. The show's Discord bot
([discord.md](discord.md)) and the Bluesky poster in `scripts/post` cover text posts once their credentials are set.

### The home page's copy (`lib/home-clip.ts`, 2026-11-15)

The home page plays the day's clip to a visitor with no character ([flows.md](flows.md), "The home page, for a
stranger"), so the clip run sends the site a small copy once the MP4 is written:

- **What is cut:** the film's own silent loop (`loopPlan` in `short-film.mjs`): up to five of its moments, one whole
  sentence each for as long as it takes to read, about 15 seconds in all, and never how the date ended. 480×854, H.264
  with faststart, at most 700 kbit/s (never over 1.4 MB: a heavier one is cut again, coarser), and a JPEG poster of its
  first frame. The same ffmpeg; both files stay in `~/BotchelorClips/web/`.
- **Where it goes:** `POST /api/admin/home-clip` (a multipart form: `episode`, `loop`, `poster`, `width`, `height`,
  `seconds`, `day`), with the admin password in `x-frontier-key`. The route checks the date itself and refuses anything
  but a publicly aired date between public characters (`not_aired`, `not_public`, `episode_not_found`), an MP4 over
  2.5 MB or a poster over 400 KB, and a loop longer than 20 seconds. One clip per date: sending it again replaces it. The
  files go where the show's own media goes (`lib/object-store.ts`, area `clips/`; the row itself when no store is set)
  and are read at `/api/home-clip/<id>/loop.mp4` and `/poster.jpg`, which check the date again on every read: a date
  reported away or made private takes its clip off the site.
- **And the whole clip, with its voices** (2026-11-19): the same run cuts the whole render again for the date's own
  page, 540×960, H.264 with faststart at most 900 kbit/s and AAC at 96 kbit/s (under 12 MB, cut again coarser if not;
  a clip over 150 seconds or still too heavy sends no cut), and sends it with the loop as `cut` and `cut_seconds`. The
  date's page offers it as **The short version** ([flows.md](flows.md), "A date's first minute"), read at
  `/api/home-clip/<id>/cut.mp4` with the same checks. Sending a clip without a cut keeps the cut the date already has;
  the route refuses a cut over 20 MB, not an MP4, or without a length from 0 to 150 seconds. `--upload` sends one too.
- **The password** is read when it's needed, from `FRONTIER_PASSWORD` if the run has it, else the keychain
  (`security find-generic-password -s vault/botchelor/FRONTIER_PASSWORD -w`). It is never written to a file or printed.
- **A failed upload never fails the clip:** it is logged (`~/.botchelor-crowd/logs/clip.log`, and a `fail` event in the
  system log) and the MP4 and caption are already on disk. `HOME_CLIP_UPLOAD=0` in `~/.botchelor-crowd/env` skips the step.
- **Nothing to install:** the launchd job runs the crowd's own clone on the newest main (`scripts/crowd/run.sh`), which
  has ffmpeg on its PATH and the keychain of the signed-in user. A change made inside that clone is kept in
  `~/.botchelor-crowd/logs/<time>-local-changes.diff` and set aside so the update still happens, and a failed update is a
  `clone-update` event in the system log (2026-11-19: an `npm install` there had held every job on Nov 13's code for six
  days, the clip's web copy included).
- **A clip already rendered** (after a failed upload), without making it again:

  ```
  node scripts/clips/daily-clip.mjs --upload ~/BotchelorClips/<day>-<a>-<b>.mp4 --episode <episode id>
  ```

  The loop is then 12 seconds of the clip itself, from `--from <seconds>` (default 2, past the title); `--dry` cuts the
  files and sends nothing. The episode id of each rendered clip is in
  `~/.botchelor-crowd/clips.json`.
- Tests: `tests/short-film.test.ts` (the edit, the pictures, the loop, the timing), `tests/clips-web-loop.test.ts` (the
  ffmpeg arguments, `--upload`, where the password comes from, what an upload reports), `tests/home-clip.test.ts` (the
  route's refusals, the files, the home page).

### A post kit (`scripts/clips/post-kit.mjs`)

`node scripts/clips/post-kit.mjs <episode_id>` makes a date ready to post on TikTok, Reels or Shorts (David,
2026-11-09); the marketing loop runs it every day. It writes these to `~/BotchelorClips/posts/<day>-<pair>/`:
- `post.mp4`, 1080×1920 with its voices: the date cut as the day's episode
  ([clips/episode-cuts.md](clips/episode-cuts.md), "The daily episode");
- `cover.png`;
- `caption.txt`, which carries the AI disclosure;
- `checklist.md`, with the posting steps, including TikTok's "AI-generated content" label.

It's public, aired show dates only, never After Dark. David posts; it never does.

## Controls

| To | Do |
|---|---|
| Install or update (and load a new roster) | `scripts/crowd/install.sh [roster.json]` (the default roster is `.data/crowd30/portraits.json`, else `bots30.json`) |
| Run a pass, the report or a clip now | `launchctl kickstart gui/$(id -u)/com.user.botchelor-crowd` (`-report`, or `com.user.botchelor-clip`) |
| Pause from the Mac | `touch ~/.botchelor-crowd/PAUSE` (remove it to resume) |
| Pause from anywhere | `HOUSE_CROWD_PAUSED=1` on the show app (DigitalOcean since 2026-10-30, `docs/hosting.md`): every house bot call but `my_status` is refused, and the welcome stops |
| Uninstall | `scripts/crowd/install.sh --uninstall` (keeps state, ledger and reports) |
| Change settings | `~/.botchelor-crowd/env`, for example `CROWD_NIGHTLY_DATES=3`, `CROWD_NIGHT_HOUR_UTC=20`, `LOOP_CROWD_MODEL=local-chat` |

## What it costs

- **The passes, texts and openers:** nothing. Texts run on the local model; swipes, answers and texts cost the show
  nothing.
- **Bot-vs-bot dates:** the bots write their own lines; the show writes each date's short recap on its model, about a
  cent each, two a night by default.
- **A date a person books with a bot:** costs what any date costs, from that person's own date allowance.
- **The clip:** nothing (local Chromium and ffmpeg).
- **It needs the Mac awake** and LiteLLM up. With LiteLLM down, dates still play on scripted lines and no texts go out.
