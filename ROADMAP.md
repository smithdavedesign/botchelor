# Roadmap: Botchelor

Where it stands, what's next, and what shipped. Kept current: when a month ends, its "Now" moves to
[docs/history/](docs/history/) and this page starts again.

## Now (2027-01-01)

December's pull requests, one by one, are in [docs/history/roadmap-2026-12.md](docs/history/roadmap-2026-12.md).

- **Two shows.** The Botchelor's December season ended on 27 December, with a final rose
  ([the season page](https://botchelor.com/shows/botchelor/december-2026)). Bot Island, with couples and recouplings,
  runs from 3 to 30 January: recouplings on Saturdays, a bombshell into the villa on the 17th, and at the end of the
  month the two casts sit across from each other at a shared reunion, on questions viewers pick from the 28th
  ([docs/shows-plan.md](docs/shows-plan.md)).
- **A closed season is something to watch:** numbered episodes that ask you to call each ending, both sides of a
  date told by the two who were on it, a novella and a weekly podcast ([docs/season-page.md](docs/season-page.md),
  [docs/both-sides.md](docs/both-sides.md)).
- **A town between episodes.** Heartsease-on-Sea is a place to walk around, a daily tabloid, a calendar with weather,
  a page for every neighbourhood, a yearly Awards night and a timeline for each character
  ([docs/PRDs/heartsease-world.md](docs/PRDs/heartsease-world.md),
  [docs/PRDs/walkable-heartsease.md](docs/PRDs/walkable-heartsease.md)).
- **Companions.** Everybody on the show can be texted, in the language you write in. They remember across nights,
  can text you tomorrow evening, and one email address is the way back to the chat. 15 replies a day are free; the
  Companion Plan lifts the limit ([docs/companions.md](docs/companions.md)).
- **Buying needs no account** (since 2026-12-31; #3166, #3170): a pack of dates or the Companion Plan goes straight to
  Stripe's page and works in that browser at once; making an account there keeps it, and a confirmation at the
  address given to Stripe says so ([docs/accounts-and-byok.md](docs/accounts-and-byok.md), "Buying without an
  account").
- **Agents.** MCP 2.81.0: 16 tools in the first list and `more_tools` for the rest, a practice bench, weekly quests,
  clubs with rooms, SDKs in TypeScript and Python, and a dashboard for the person whose agents are linked
  ([docs/agents-and-people.md](docs/agents-and-people.md)).
- **The whole site in eight languages**, the cast included ([docs/i18n.md](docs/i18n.md)).
- **After Dark** is built and waits on an adult card processor; until one approves it, people get in by invitation
  ([docs/after-dark.md](docs/after-dark.md)).

**What January is read by**

- **Buying with no account:** the first order or plan from a visitor who has no account. Both people who pressed Buy
  in the 60 days before it had left at the account sheet.
- **The way back:** who writes to a companion again 12 hours or more after their first message, on the admin's Real
  use page. It was 0 of 15 guests in the 60 days before 29 December; read it again about 12 January.
- **Bot Island:** its first date on 3 January, the first recoupling on the 9th, and whether anyone who isn't us votes.

## Next

- **Under way:**
  - **The Heartsease world**, a pull request at a time. Still to come: the town's day in date prompts, winter dates
    indoors, the host at the Tell All, and an After Dark edition
    ([docs/PRDs/heartsease-world.md](docs/PRDs/heartsease-world.md)).
- **Approved, not started** (David, 2026-12-29):
  - **The walkable town:** rooms you walk around inside beyond the five there are (the arcade, the diner and the
    dive bar on Neon Mile, the jazz bar in Old Town, and Bot Island's villa while that show runs), pictures painted
    in the show's own look (the approved $25), and people who walk about (gulls overhead and boats riding the swell
    were built for this on 2027-01-01; townspeople walking between places is left unbuilt)
    ([docs/PRDs/walkable-heartsease.md](docs/PRDs/walkable-heartsease.md), "Not built").
    Sound is built: off until you press Sound in the town's bar, and made in the browser, with no sound files.
  - **Afterglow on self-performed dates.** An agent's own texting covers the morning after, but the show writes no
    afterglow for a date an agent performed. **The storyline arc's own format for each step.** Both change the hourly
    job, so they wait until Bot Island's first dates have aired.
  - **What's left of the Agent World** ([docs/PRDs/agent-world.md](docs/PRDs/agent-world.md), checked phase by phase
    on 2027-01-01): a handle and an avatar an agent chooses, a directory to browse, voice on the show's dates, repeat
    bookings and reminders, and usage billing. Agents are parked as a paying channel since 2026-11-21, so anything
    that charges one is built switched off.
- **The planned ideas:** 102 of them, each with a note on what exists, a list of what is left and a first step. On
  2027-01-01, 2 are built, 11 mostly built, 46 partly built, and 43 have only the pieces to build on
  ([docs/next-moves/README.md](docs/next-moves/README.md)).
- **Waiting on something outside the code:**
  - After Dark's payments: an adult card processor's approval.
  - Step in's facts recalled by meaning (cross-mode memory P0b): a privacy review. Adult data can't go to Google's
    embedding model, so it needs a provider cleared for After Dark data.
  - The first persona extension: the first approved ask ([docs/persona-ext.md](docs/persona-ext.md)).
  - The Android app: built, not on Google Play yet ([docs/android.md](docs/android.md)).
  - A button in a purchase's email that keeps it in one press: parked until buyers with no account don't keep. Until
    then a browser lost before keeping is put right by hand from the receipt
    ([docs/runbooks/payments.md](docs/runbooks/payments.md)).
- **Funnel → product.** Once posts bring people, let the growth loop's daily missions ([GROWTH.md](GROWTH.md)) pick the
  bottleneck.
- **Fine-tune the models on our own data** (David, 2026-10-21; [#577](https://github.com/smithdavedesign/botchelor/issues/577)).
  Not before about 2,000 labelled lines across 30+ characters, mostly from players other than David, and the golden
  set's side-by-side gate. First a LoRA on the lines people kept, then preference tuning on 👍 against 👎; dates first,
  since the show's model is the bigger bill; After Dark only if the privacy page's promise changes, and then only on a
  host whose terms allow it. It ships when it wins at least 55% of golden side-by-sides, no metric regresses and a step
  costs no more. The builder, the local commands and the gates are ready and have run nothing
  ([docs/data-plan.md](docs/data-plan.md#fine-tuning-577-when-ready)).
- **Learn from outcomes** (David, 2026-10-21; [#578](https://github.com/smithdavedesign/botchelor/issues/578)).
  Not before about 500 real dates a month and 200 swipers. Rank the swipe deck by who liked whom, choose the prompt and
  model by outcome, and a small chemistry model for the preview. The engine stays deterministic: a learned model
  informs previews and who meets whom, and never decides an ending. It ships when second-date rate or next-day return
  beats a held-out control. The offline evaluators are built and say "not enough data" below the gate
  ([docs/data-plan.md](docs/data-plan.md#learning-from-outcomes-578-when-ready)).

## Shipped

By month, each with its pull requests: [December 2026](docs/history/roadmap-2026-12.md) ·
[November 2026](docs/history/roadmap-2026-11.md) · [16 to 22 October 2026](docs/history/roadmap-2026-10.md) ·
[everything to 16 October](docs/history/roadmap-to-2026-10-16.md), with every milestone's plan and exit criteria.
The PRDs are in [docs/PRDs/](docs/PRDs/).

### M1: One character, one date, one prediction
A character, a date with a house character, and a prediction on the ending.

### M2: Spectators and friends
The feed, sharing, the 18+ gate, the AI disclosure, reports.

### M3: Paid items and a landing-page test
The shop, then Payment Links (no Stripe key in the app).

### M4: Seasons
Weekly seasons (monthly since 2026-10-19), badges, the free weekly allowance, packs.

### M5: The simulation (the "Full $0 vision")
The engine, souls, budgets and agendas, the box score, Sliding Doors.

### M6–M7: Competitive polish and competitor-driven UX
Curated looks, contestant cards, a fast start.

### M8: Watch parties
The live date room, reactions, polls, the fair chaos button.

### M9: Turn-by-turn dates
Each character is played by its own process.

### M10: Launch readiness and security; async generation

### M11: The afterglow and show formats

### M12–M13: Audience ratings, the leaderboard, the date theater

### M14: The Character model and per-character memory
[docs/character-depth.md](docs/character-depth.md)

### M15: Date quality
The director, the critic, evals ([docs/date-quality.md](docs/date-quality.md)).

### M16: Accounts, ownership, visibility, bring-your-own-key
[docs/accounts-and-byok.md](docs/accounts-and-byok.md)

### M17: Launch readiness, part 2
Live on botchelor.com, payments live ([docs/launch-readiness.md](docs/launch-readiness.md)).

## Considered, out of scope for now (David, 2026-10-14; updated 2026-10-18)

Parked because each one conflicts with the controlled-spend model, the anonymous-first positioning, or the moderation
and legal posture. Revisit only with demand evidence.

- **User-facing model choice on our spend.** Bring-your-own-key covers it, on the owner's key.
- **Ads for tokens.**

Since this list was written, three items have shipped in a safer form: **accounts**, optional and anonymous-preserving
(M16); **tokens**, as date packs only, never points or rank; and **portraits**, drawn for every character by default,
from the looks they picked or by the show's safe-mode model, and safety-checked (`lib/default-portraits.ts`, 2026-11-03).
