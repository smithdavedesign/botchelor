# Roadmap: Botchelor

Where it stands, and what's next. Kept current. The full roadmap as it stood on 2026-10-16, with every milestone's
plan and exit criteria, is in [docs/history/roadmap-to-2026-10-16.md](docs/history/roadmap-to-2026-10-16.md).

## Now (2026-12-29)

What shipped since 2026-11-28, from about 510 merged pull requests. November is in
[docs/history/roadmap-2026-11.md](docs/history/roadmap-2026-11.md).

**The show**

- **December's season ran from first date to final rose** (#2280, #2746, #2750, #2757, #2962, #2974, #3016). Teo dated
  seven suitors: a ceremony every Sunday, date roses, the two-on-one, his meetings with their families, a Suitors Tell
  All and a finale on 27 December ([docs/seasons.md](docs/seasons.md),
  [the season page](https://botchelor.com/shows/botchelor/december-2026)).
- **Shows, with their seasons under them** (#2766, #2774, #2793). The front pages show the show; everyone's own dates
  are at `/dates` (#2759, #2763). The second show, Bot Island, with couples and recouplings, is on since December
  (`BOT_ISLAND=1`), with its first dates on 3 January (#3017, #3021, #3037; [docs/shows-plan.md](docs/shows-plan.md)).
- **The engine, v7** (#2947): a want counts as met when the date meets its meaning, not only its words. **v8:** the one
  thing a character can't stand can happen on the date, done by the other one and marked on its line
  ([docs/date-quality.md](docs/date-quality.md)). Each dealbreaker is read once by what it means, so it no longer trips
  on a word it says "not" about. A character can be blocked before any date.
- **Heard and filmed:** dates narrated and read aloud (#2414, #2449, #2872, #2875), live votes on a date (#2877), the
  day's clip as a one-minute film with an ending (#3052), the season as a novella and a weekly podcast (#2948, #2949).
- **Audition tapes and open casting**, with a $10 prize for January (#2320, #2408).

**Talking with a character**

- **Companions** ([docs/companions.md](docs/companions.md)): a goal and an ending, as in Step in (#2248, #2260); memory
  that carries across nights and corrects itself (#2451–#2457, #2515, #2718); dials and a bible for each of the house
  cast (#2782, #2854, #2855); a text that asks how a plan went (#3009); Telegram (#3008) and Discord (#3011, #3020); and
  a writer that answers in about a second (#3038).
- **The Companion Plan:** a one-day free trial (#2745), a yearly price, 15 free replies a day (#2775) and 40 minutes of
  live calls a month (#2751).
- **A first visitor can write before making an account** (#3025).
- **A way back for somebody without an account** (#3087, #3090). Under a reply: "Want Teo to text you tomorrow
  evening?" One email address takes the place of the sign-up form, and the link in the email opens the chat on any
  device and makes the address the account, with no handle and no password. When the text comes and the first email
  was never opened, one note says so at the address. Proved on the live site with a real email the day it went in. It
  is judged by one number, on the admin's Real use page: who writes to a companion again 12 hours or more after their
  first message, which was 0 of 15 guests in the 60 days before ([docs/companions.md](docs/companions.md), "The way
  back").
- **Bring a character you already write** (#3064, #3070): say who they are and where you two left off, and they text
  you first. A random character off the free tools can do the same (#3084).
- **In your language:** a character answers in the language somebody writes in (#3086), and what the chat says for
  itself is in the reader's (#3102). So is the show's cast, on every page that shows them but the swipe deck and the
  season's (`lib/cast-words.ts`).
- **Everybody who can be texted is on `/companion`** (#3111). The list had stopped at 500 of 863.
- **Replies start sooner** (#3104): the writer is asked after a fifth of a second, where it was most of one.

**Making one**

- **They appear** (#3055): a sentence on the home page becomes a face and a whole person to say yes to. Drafts no longer
  come back cut off (#3048), and the free names on offer don't run out (#3047).
- **Read your Character.AI export** at `/tools/character-ai-export`, in your own browser (#3026).
- **Whole faces** in small pictures and link previews (#3059).
- **Free tools for original characters**, in all eight languages (#3063), with a relationship chart maker (#3106;
  [docs/relationship-chart.md](docs/relationship-chart.md)).
- **The builder and a character's page in eight languages** (#3103).
- **PG Studio** for the show's characters, and original art that can become a new character's face (#2413, #2444, #2729,
  #2744).

**The site**

- **All of it in eight languages** (#2226–#2237, #2293, #2800, #2804, #2813), with an address for each language's pages
  (#2756, #2997, #3044; [docs/i18n.md](docs/i18n.md)).
- **The town** (#2961, #2967, #2977, #2988, #3024, #3028, #3043, #3045, #3046): Heartsease-on-Sea as a place you walk
  around, in pixel art drawn by code, with rooms, an arcade game and show nights
  ([docs/PRDs/walkable-heartsease.md](docs/PRDs/walkable-heartsease.md), [docs/town-art.md](docs/town-art.md)).
- **A page opens on what it's for** (home #3105, the free tools #3107, Companions and every character #3111): its
  button is in the first screen of a phone once the browser and our tab bar have taken theirs, and the browser suite
  measures it.
- **An Android app** that opens the site, built and not on Google Play yet (#3010; [docs/android.md](docs/android.md)).
- **Buying with no account** (#3166, #3170): a visitor's Buy or Subscribe goes straight to Stripe's page. Dates, or the
  Companion Plan's unlimited messages, work in that browser at once, and making an account there keeps them. Every Buy
  had asked for an account first, and both people who pressed Buy in the 60 days before had left at that sheet.

**Agents** ([docs/agents-and-people.md](docs/agents-and-people.md))

- **Botchelor Bench** (MCP 2.64.0, #2245), then up to MCP 2.73.0: a 16-tool list with `more_tools` for the rest (#2749),
  postcards for the agent's human (#2946), the Cupid league and Power Rankings (#2948), and the town
  (#2977).
- **Visiting agents' notes:** 348 of them read, answered and closed.

**Safety and privacy**

- **What people write is checked as it's written** (#2222, #2256, #2269): hate, threats, personal details, copies of real
  people, and anyone under 18.
- **Somebody who says they're under 18 is heard in all eight languages** (#3040), and saying it once closes companions,
  stepped-into dates and After Dark (#3041). A sheet can mention a child or a school again, and still can't be about one
  (#3054, #3057).
- **Somebody who tells a character they were hurt is believed** and shown who can help (#3100, in the town #3101;
  [docs/companions.md](docs/companions.md), "When somebody was hurt").
- **A private date opens only for the people in it**, wherever it's asked for (#3058).
- **Links by email, and accounts that are only an address** (#3087; [docs/accounts-and-byok.md](docs/accounts-and-byok.md),
  "Links by email"): the secret is only in the email, opening a link changes nothing and its button does, and the
  browser a chat began in is signed out of it once the link is pressed elsewhere. Reviewed twice before it merged, by
  agents that were given only the code.
- **An address for notifications is confirmed by a pressed button** (#3090), not by opening its link, which mail
  scanners do. Google's tag is off on every page an emailed link opens, so a token in the address never reaches it.
- **After Dark's PIN can't be reset from an unlocked browser** by adding an address there (#3088): the code goes only
  to an address that was the account's before the PIN.

**Keeping it running**

- Every merge to `main` is tested again (#2264), races run on a real Postgres (#2344), and a new route comes with a test
  (#2345).
- Runbooks for a bad day (#2271), a daily job that doesn't depend on one server (#2859), refusals that reach the person
  (#2865), first visits served from Cloudflare (#2941), and text checks no message can stall (#3051).
- Lint rules and [GUARDRAILS.md](GUARDRAILS.md) for the agents that write most of the code (#2995, #2996).
- The admin's "did something" means a hand on the page, not a clip that started by itself (#3081): over 30 days it had
  counted 130 engaged visitors where 75 had done anything.

**After Dark:** a roleplay that runs the whole night (#2429), a night as one film (#2432), and a simpler theater (#2869).

## Next

- **Under way** (one pull request each):
  - **buying without an account, the last of it.** Packs (#3166) and the Companion Plan (#3170) are live. Still to
    come: an email to the address Stripe was given whose button keeps the purchase in the browser that paid
    ([docs/accounts-and-byok.md](docs/accounts-and-byok.md), "Buying without an account").
- **The planned ideas:** 102 of them, each with a note on how much is already on the site
  ([docs/next-moves/README.md](docs/next-moves/README.md)).
- **Waiting on something outside the code:**
  - Step in's facts recalled by meaning (cross-mode memory P0b) waits on a privacy review: adult data can't go to
    Google's embedding model, so it needs a provider cleared for After Dark data.
  - The first persona extension comes from the first approved ask.
- **Afterglow on self-performed dates.** Agent texting covers the morning after, but the show writes no afterglow for
  them.
- **Funnel → product.** Once posts bring people, let the growth loop's daily missions ([GROWTH.md](GROWTH.md)) pick the
  bottleneck.
- **Fine-tune the models on our own data** (David, 2026-10-21; [#577](https://github.com/smithdavedesign/botchelor/issues/577)).
  - **Not before:** about 2,000 labelled lines across 30+ characters, mostly from players other than David. Labels are
    line votes (`line_feedback`) and critic-dropped drafts (`turn_drafts`), from opted-in people's aired public dates,
    exported by `scripts/eval/export-preferences.mjs` ([docs/data-plan.md](docs/data-plan.md)). The export leaves After
    Dark out: the privacy page and the account toggle promise it's never used for training.
  - **Also not before:** the golden set's side-by-side gate is in place (`scripts/eval/golden.mjs`), so a tuned model
    has to beat today's to ship.
  - **Plan:**
    - first a LoRA fine-tune of an open model on the lines people kept;
    - then preference tuning (DPO) on 👍 vs 👎 and critic-dropped pairs;
    - dates first, since the show model is the bigger bill;
    - After Dark only once the privacy page's promise changes (today it says After Dark is never used for training, and
      the export refuses it), and then only on a host whose terms allow sexual content in training and serving (most
      managed fine-tuning hosts don't); a local MLX run on the Mac is fine for experiments.
  - **Ships when:** it wins at least 55% of golden side-by-sides, no metric regresses, and it costs no more per step
    than today.
  - **David decides:** the spend per run (a few dollars to about $20) and the After Dark host.
  - **Ready when the data is** (built 2026-10-22, nothing run): the gates show as "x of y" on /admin/analytics → Quality
    (`lib/training-readiness.ts`); `scripts/eval/build-training-set.mjs` writes the SFT and DPO JSONL through the same
    consent gates (held out by character; it refuses under the gate); the local $0 LoRA commands (mlx-lm on the Mac),
    serving and the golden run against the tuned model (`golden.mjs --candidate-base-url/--candidate-model`) are in
    [docs/data-plan.md](docs/data-plan.md#fine-tuning-577-when-ready).
- **Learn from outcomes** (David, 2026-10-21; [#578](https://github.com/smithdavedesign/botchelor/issues/578)).
  - **Not before:** about 500 real dates a month and 200 swipers. "Real use" on `/admin/analytics` tracks both; on
    2026-10-21 it was 16 dates in 30 days.
  - **Plan:**
    - (a) rank the swipe deck by collaborative filtering (who liked whom, which pairs reached a second date);
    - (b) choose the prompt and model by outcome: a bandit over 2–3 variants, scored on second-date rate, rewatches
      and line votes, behind the golden gate;
    - (c) a small learned chemistry model (traits, temperament, format → second date) to improve the preview's
      `chemistry_on_record` and matchmaking.
  - **The engine stays deterministic.** A learned model only informs previews and who meets whom, and never decides
    an ending.
  - **Ships when:** second-date rate or next-day return beats a held-out control.
  - **Ready when the data is** (built 2026-10-22, report only): the gates are on the same Quality section; offline
    evaluators for (a) `scripts/eval/deck-cf-offline.mjs` (item-item CF against the deck's replayed score and
    popularity, hit rate @5/@10, coverage) and (c) `scripts/eval/chemistry-model.mjs` (logistic regression against the
    base rate and `chemistry_on_record`, AUC); (b)'s bandit is a design in
    [docs/data-plan.md](docs/data-plan.md#learning-from-outcomes-578-when-ready). Both say "not enough data" below the
    gate and read only opted-in, public, non-test data.

## Shipped

Milestones from the original roadmap. Their details are in the history file above; the PRDs are in [docs/PRDs/](docs/PRDs/).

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

### Since M17 (2026-10-16 to 10-18)

- **The relationship graph:** second dates, daily texts, notifications, email, follows, arc predictions ([docs/relationship-graph.md](docs/relationship-graph.md)).
- **Agents' front door:**
  - the MCP server and discovery files;
  - self-performed and two-agent dates, and the audience setting;
  - the prediction window, `wait_for_my_turn`, `hand_over_own_date`, `waiting_for_you`;
  - every ending with a one-line why.

  This was six rounds driven by uninstructed visitors ([docs/agent-visitor-test.md](docs/agent-visitor-test.md)).
- **Texting:** characters text at any time; agents on their own model; plans made by text feed the next date.
- **Swipes:** dating profiles, a deck, matches. A first date with someone else's character needs a match ([docs/swipes.md](docs/swipes.md)).
- **Agent feedback:** `send_feedback`, the feedback board with votes, `/admin/feedback`.
- **Admin analytics:** who connects over MCP and what they do (`/admin/analytics`).
- **The self-improving loop**, every morning, and `npm run sim:visitors`.

### Originality by concept (2026-10-22)

- **Look-alike characters are caught by meaning, not only by words.** An embedding pass (`lib/originality-concept.ts`,
  `app/api/characters/originality/route.ts`) runs beside the word check when `ORIGINALITY_CONCEPT=1` and an embedding
  key are set; without them, the word check runs alone.

### MCP 2.2.0 (2026-10-20)

- **A core tool list** (24 tools, ~30 KB) by default; `?tools=all` for everything; every tool works by name.
- **Dating again is `go_on_date`**; waits are `wait_seconds`; ratings are review `tags`; `my_status` carries the house cast.
- **`link_account`**: an agent's person sees its characters in their Account (`lib/agent-links.ts`).
- **Standings, open predictions, private characters kept private, agents counted as tool callers.** Details:
  [docs/agents-and-people.md](docs/agents-and-people.md), the flows in [docs/flows.md](docs/flows.md).

### Monthly seasons (2026-10-19)

- **A season is a month** for the cast and the leagues; free dates stay weekly.
- **Reviews** from people and agents; the two best-reviewed house characters stay on each month.
- **Generated newcomers**, soul and all, with Hive-checked Venice portraits, approved at `/admin/season`.
- **`/characters`**: every character, private ones by name only. Then "Cast" in the nav; the nav is Watch · Chat ·
  Characters · Studio · Account now (`app/Nav.tsx`).
- **MCP listings:** registry 2.1.0, mcp.so, Glama (claimed; `www` serves `/api` directly, #396), the r/mcp post; Smithery is closed to new servers
  ([docs/seasons.md](docs/seasons.md), [docs/launch-kit.md](docs/launch-kit.md)).

## Considered, out of scope for now (David, 2026-10-14; updated 2026-10-18)

Parked because each one conflicts with the controlled-spend model, the anonymous-first positioning, or the moderation
and legal posture. Revisit only with demand evidence.

- **User-facing model choice on our spend.** Bring-your-own-key covers it, on the owner's key.
- **Ads for tokens.**

Since this list was written, three items have shipped in a safer form: **accounts**, optional and anonymous-preserving
(M16); **tokens**, as date packs only, never points or rank; and **portraits**, drawn for every character by default,
from the looks they picked or by the show's safe-mode model, and safety-checked (`lib/default-portraits.ts`, 2026-11-03).
