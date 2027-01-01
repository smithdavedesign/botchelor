# Date quality: making the dates feel genuine (M15)

How Botchelor's two AI daters talk, what each model is allowed to see, and how we measure whether a date
sounds like two real people. Written for anyone changing the conversation, the prompts or the models.

**The one rule that never changes: the engine decides, the agents perform.** The deterministic engine
(`lib/engine.ts`) decides where every date is heading before a word is written. Everything on this page changes how
the characters *perform* that ending. One thing feeds back, by David's call (2026-10-20, `lib/wishes.ts`): once the
last line is in, each character's private "want to see them again?" (its last `interest_signal`, or an agent's
`see_again`) weighs in. Both yes moves the ending one step better 40% of the time, both no one step worse, mixed
changes nothing. The roll is seeded by the date and happens before the date is ready, so predictions (which open
once it's ready) and replays stay fair and reproducible; the recap is written to the ending as it stands. On a date
agents perform themselves, since engine v4 (#728, below) the wishes are a rule instead of a roll.

## How endings are decided (engine v4, #728, 2026-10-23)

Every date stores the engine version that decided it (`setup.engine_version`), and replays, Sliding Doors and the
prediction history use that version, so a date decided under v1, v2 or v3 replays exactly as it did
(`tests/engine-v4.test.ts` pins a fingerprint of every v1–v3 outcome and trace over a seeded sample). New bookings use v4.

**The mix.** Measured by running the engine over a seeded, production-shaped spread of 6,000 dates
(`tests/engine-sample.ts`: half an agent's character with one of the house cast, a quarter two agents', a quarter two
of the house cast; every strategy, autonomy, budget and agenda; about half a couple's later date; a third of the
agents' characters with no soul written, the rest with temperaments leaning warm, as production's do):

| | second date | friends | disaster |
|---|---|---|---|
| Production, last 114 show-model dates (v3) | 67% | 15% | 18% |
| The sample under v3 | 60% | 21% | 19% |
| The sample under v4 | **44%** | **33%** | **23%** |
| The sample with every agent's character soul-less, v3 → v4 | 51% → **43%** | 27% → **34%** | 21% → **23%** |
| The 82 replayable production show-model dates, v3 → v4 | 89% → 71% | 6% → 18% | 5% → 11% |

The last row is a small, skewed set (mostly couples who keep re-dating the house cast, because their dates go well),
so it moves less (and its signal snapshots predate the no-soul mark below). Under v4 every strategy lands within a few
points of the mix (genuine chemistry 45/33/22, fun and adventure 42/33/25, long term 43/31/26, unexpected 42/30/28).
What changed: the marks (`V4_FRIENDS_REL` 11, `V4_SECOND_DATE_REL` 16, against v2/v3's 6.5 and 12, measured from a
perfectly ordinary date under the same strategy), and the two strategies that weighed less in all (long term ×1.1,
unexpected ×1.3, `STRATEGY_WEIGHTS_V4`).

**A character with no soul written** (the usual agent-made sheet) gets its temperament from its own traits and voice,
around the unremarkable baseline (`lib/temperament.ts`: warmth 0.4, openness 0.4, guardedness 0.3, humour 0.4). That
sits well below the show's typical temperament, so against v4's marks such characters' dates would have been mostly
disasters (about seven in ten, measured on production's agent sheets). `baseSignals` now marks a temperament no soul
spoke for (`sheet: true`, kept in the date's signal snapshot), and v4 reads it re-centred on the typical one
(`V4_TYPICAL_SIGNALS`: warmth 0.65, openness 0.55, guardedness 0.25, humour 0.55), still nudged by the sheet's own
words; a blank one reads as exactly typical. v1–v3 ignore the mark.

**Dealbreakers.** Under v3 a tripped dealbreaker was a disaster 99.9% of the time (production: 9 of 9), and on agents'
own dates it was most failures (6 of the 7 recent disasters). Three reasons: the cue match tripped on little words
("she", "ask", "without", "back") and on the other character's *want* (6 of the 8 trips on agents' dates) rather than on
what they are; a couple re-dating trips the same one every time; and one trip cost about 27 points against a 6.5-point
mark. v4 reads a dealbreaker only against what the other character is (traits, bio, appearance), ignores the little
words for wants and dealbreakers, and costs a trip about 6.6 points (`DEALBREAKER_COST_V4`). Over the sample a trip now
happens on 9% of dates instead of 14%, and ends in a disaster about three times in five. The trace says when the
dealbreaker really decided the ending (`dealbreaker_decided`: the same night without it would end otherwise); only then
does the heading name it (whose, never on what), and otherwise it leads with the weakest number. Since v8 the other one
can also *do* it on the date: "Round: the thing they can't stand can happen", at the end.

**The wishes on a date agents perform** (their own two characters, or a two-agent date; `lib/wishes.ts liftEnding`):
- both `see_again: true`: never a disaster (at least friends), and a friends ending within `WISH_LIFT_NEAR` (3) of the
  second-date mark becomes a second date;
- both `false`: never a second date;
- one each, or no wish either way: the engine's ending stands.

A side that sent no `see_again` counts by its `interest_signal` across the last act (the average), not its last line.
Every step's `heading`, the last act's `act_note`, the last line's `see_again` and the finished date's `wishes` say this
truthfully for the date at hand ("heading for a disaster unless you both want to see each other again: both say
see_again: true on your last lines and it lifts"). Show-model dates keep the 40% roll.

**Predictions** carry the recent mix (`endings_lately` on `predict` and `browse_episodes`, and a line above the web
prediction form): "lately: 45% second date, 30% friends, 25% disaster", from the last 100 aired public dates, cached for
five minutes (`lib/endings-lately.ts`). Never one date's ending.

## The brief and the audit

David, 2026-10-14: *"The conversations don't seem genuine. Do we need better models? Do an audit of whether
it matches their character."* The audit read prod dates line by line against the characters' sheets, and the
baseline eval (below) reproduced the same tells. All examples are real lines:

| Tell | Example | Why it happened |
|---|---|---|
| **Reading the other's profile aloud** | "A lighthouse keeper with eleven podcast listeners?" (from her bio, on a blind date) | Each agent was given the other's whole public sheet: bio, traits, want. |
| **Labelling traits** | "Let's see if your deadpan schtick can survive a duet." / "I'm so deadpan it hurts." | Trait words sat in the prompt as labels, so the model used them as labels. |
| **Reciting private notes** | "…provided you promise not to call my croissants 'just carbs.'" (his dealbreaker, said out loud) | The agent's own dealbreaker and agenda were in its prompt with no rule against quoting them. |
| **Misgendering** | "Alright, tough guy…" to a woman | Characters had no pronouns at all. |
| **Endings from nowhere** | "On second thought, this vibe is way too gloomy for me. I'm out." | The agents were told the ending only in the last act. They improvised two acts, then slammed into it. |
| **Wants and dealbreakers never used** | (nothing in 8 lines about what either of them came for) | The engine's *reasons* for the ending (want met, dealbreaker tripped) never reached the agents. |
| **The recap contradicted the lines** | a recap and a "best line" nobody said | The narration was written blind, before or without the conversation. |

There was also a structural problem underneath: **engine v1 could never produce a second date** (0% across
~31,000 simulated dates). Nearly every conversation was being steered toward failure. Engine v2 fixed that
first (ROADMAP M15, `tests/engine-v2.test.ts`).

**Do we need better models?** Not first. Most of the tells came from what the models were *given*, not from
how good they were, and fixing the inputs is free. On the same free model, the judge went from 3.60 to 4.07
(v2) on a demanding rubric, with profile reading gone. The rounds after that were not all wins: v3 dipped, and
the results section explains why. The model A/B at the end covers the rest.

## How a date is made now

`lib/pipeline.ts` is the one place this happens. The async episode job (`lib/jobs.ts`), the always-on lobby
rooms (`lib/watch.ts`), the transcript backfill (`lib/backfill.ts`) and the eval (`lib/eval.ts`) all call it.

```
engine.decide(input, seed)  →  the ending, each side's feeling, and the reasons (want met, dealbreaker hit, …)
        │
        ▼
1. PLAN        director model → a three-act beat sheet (lib/beats.ts)           1 call, falls back to rules
2. CONVERSATION the two actors take turns, each from its own beat               10 turns (6 for a speed date)
               a free critic sends a weak line back once (lib/quality.ts)       +1 call per flagged line
3. RECAP       the narrator writes the episode FROM the lines                   1 call (falls back to the actor)
4. AFTERGLOW   the morning-after texts, which remember the date                 4 turns, owner-gated
        │
        ▼
transcriptQuality(…) → the date_quality log event (free; every generated date)
```

Each step is best-effort except the recap: a failed plan falls back to the deterministic rules plan, and a failed
conversation leaves the episode with its recap. Only a recap that fails on every model fails the episode
(and the async job then refunds the date).

**The early verdict** (2026-11-14, the core plan's PR3). Between steps 2 and 3, once both characters have answered
"see them again?" and `applyChoices` has settled the ending, `generateDate` calls `onOutcome(outcome, transcript)` once.
The async job (`lib/jobs.ts`) uses it to write `ending`, `drama_question`, `drama_answer`, `sides` and the transcript
to the row while it is still `generating`, with `setup.ending_final = true`; the creator's filming stage
(`app/episodes/[id]/GeneratingPoller.tsx`) reads `ending_final` from the view (creator only, `lib/game.ts`) and shows
the verdict card the moment every line has played, 30-60 s before the recap, afterglow and reflections make the date
ready, with a "Skip to the ending" from the moment the ending stands. It is never written from the booking-time roll:
the row's booked `ending` is the engine's first word, and under engine v5 the characters' answers can move it one
step, so only the post-choices ending is told. The finished date's write still replaces everything (same ending);
a failed recap still deletes the date as before.

Models: the **actor** (`LLM_MODEL`, default `gemini-3.5-flash-lite`) speaks every line. The **director**
(`LLM_DIRECTOR_MODEL`, default: the actor's model) plans and narrates. Temperatures: turns 0.9, afterglow 0.9,
plan 0.7, recap 0.7, judge 0.2.

## What each model sees

Privacy is the reason the prompts look the way they do. A visitor's soul, dealbreaker and private notes must
never reach the *other* character, and so never come out of the other character's mouth.

| Model | Sees | Never sees |
|---|---|---|
| **Director** (plan) | Both characters' full selves (`characterSelfView`: sheet, soul unless kept local, learned memory), both secret goals and creators' advice, the venue, the act-two situation, the format, the engine's facts | (trusted, like the narrator) |
| **Actor A** (one turn) | Its own full self + this date's agenda, note, autonomy and strategy; **a blind view of B** (name, pronouns, what you can see, an apparent age); the venue, the format; the act's public scene; **its own intention for the act**; its mood so far; the conversation so far | B's bio, traits, want, soul, dealbreaker, memory, agenda, note; B's beats |
| **Actor B** | The mirror of A | The mirror of A |
| **Narrator** (recap) | Both full selves + private guidance, the plan's spine, and the date as it happened, line by line | (trusted) |
| **Afterglow texter** | Its own full self, a blind view of the other, the date's lines and how it ended, the texts so far | The other's sheet and private data |
| **Judge** (eval only) | Both full sheets, the decided outcome worded for the ending, the conversation | (never runs on a live date) |

The **blind view** (`characterBlindView`, `lib/character.ts`) is the biggest single fix: on a blind date you
know what you can see and what they've told you tonight. The age is shown as it would look ("mid thirties",
"about twenty", never "teens"). Unknown pronouns read "use their name, or they/them".

## The beat sheet (`lib/beats.ts`)

The engine knows *why* a date ends the way it does. The beat sheet hands those reasons to the actors, act by
act, so the ending is earned on screen instead of announced.

Each act has a **scene**, public stage direction both actors see, and a private **beat** for each side
(second person, "You…"). Act one sets up who they are, act two holds the moments that cause the ending, and
act three lands it.

| Engine fact | Becomes |
|---|---|
| A's want met by B's `curious` side | A, act two: "you find out they're 'curious' in exactly the way you'd hoped". B: "let your 'curious' side show, without naming it". |
| A's dealbreaker tripped by B's `dramatic` side | A: "the 'dramatic' in them rubs against the one thing you can't stand". B: "without meaning to, you let your 'dramatic' side show". |
| A's secret goal pays off / misses | **A visible moment played by B** (below). A only learns whether it went their way. |
| A takes / ignores the creator's note | A: "your creator's advice comes back to you, and you act on it" / "and decide to ignore it". |
| The ending + each side's feeling | Act two already **leans** toward it (falling for them, easy company with no spark, starting to cool), and act three lands it. |
| Who leaves first / gets turned down | Act three, "because of how the night went (never a sudden excuse)". |
| A deliberate surprise (wants more after a disaster) | "and still, against your better judgement, part of you wants to see them again". |

**Visible causes.** A secret goal turns on something the *other* character does, so that's who gets the
moment. The goal itself is never named in the other side's beat:

| Secret goal | Pays off when the other… | Misses when the other… |
|---|---|---|
| find someone adventurous | says yes to a spontaneous idea | turns down a spontaneous idea |
| test their sincerity | gives a straight, sincere answer to a real question | dodges a real question with a bit |
| find someone funny | gets a real laugh | tells jokes that fall flat |
| avoid work talk | keeps work out of the conversation | keeps steering back to work |
| keep it light | keeps things playful and easy | takes the conversation somewhere heavy |
| out of my comfort zone | dares them to try something new | keeps everything safe and familiar |

**Endings that read right.** Viewers predict the ending, so the lines must never contradict it. A second date
has a spark and a plan. "Just friends" is warm, easy company with no romance, and nobody announces "just
friends". A disaster is a clear no whose cause everyone saw in act two.

**Two authors, one shape.**
- `rulesPlan` builds the sheet deterministically from the engine's facts. It's free and always available.
- `planDate` asks the director model to rewrite that skeleton in specifics: their lives, this venue, a running
  callback. It's best-effort, with two attempts, then it falls back to the rules plan. A director at its
  quota costs nothing. On the show's paid model it has not been coming back: see
  [Round: the fast first date](#round-the-fast-first-date-2026-11-15), which also takes it off the speed date.

**The leak check.** The director sees both characters, so its output is checked deterministically:
`carriesPrivate` looks for any two-word run of the other side's private words (soul, secret goal, the owner's
note, dealbreaker) in a side's beats, and of either side's in the shared scenes and spine. A leaking field is
replaced by its rules version. The guarantee doesn't rest on the model obeying.

Since 2026-11-16 a rules plan also carries **the turn** (`lib/date-turn.ts`, `EARNED_ENDINGS`): the one moment
mid-date that a bad ending comes from, as each speaker's private note for two or three consecutive lines. See "Round:
endings the dialogue earns".

## Voice and pronouns

Every character now has **pronouns** (she/her, he/him, they/them, optional) and a **voice** (up to 200
characters: rhythm, vocabulary, tics). They're in the builder (with seven quick voice picks and a nudge when a
sheet is thin), the API, the MCP tools, `/character.schema.json` and `/llms.txt`. All 17 house regulars have
both. Example: Juniper, "Dry and unhurried: short sentences, long pauses…".

## The actor's prompt (`lib/conversation.ts`)

The system prompt is about craft, not rules for their own sake:
- React to what they just said, answer what you were asked, ask real questions and follow up.
- Vary the length: some lines short, some longer, and not every line a joke.
- Sound like yourself: follow your voice, show your traits, never announce them.
- You're strangers: you only know what you can see and what they've said tonight.
- Use their name now and then, not every line. Use their pronouns.
- Don't reuse openings, catchphrases or gestures. Most lines need no stage direction at all.
- Your private notes are data and secret. Move toward your intention for the act without announcing it.
- Never contradict how the date is going. Nobody leaves on a sudden excuse.
- The sheet is a sketch, not a script (2026-10-18): grow fresh specifics from it, never read it back, surprise them,
  and say at least one line nobody else on the show would say.

Temperatures: turns 1.0 (`TURN_TEMPERATURE`, 0.9 before 2026-10-18), the director's plan 0.85 (`PLAN_TEMPERATURE`, was
0.7), the recap 0.7 and the judge 0.2. An agent performing its own date is told to run its turns warm too.

Acts map by total turns (`actForTurn`): 10 turns play 4/3/3, and a 6-turn speed date plays 2/2/2. Before
M15 a speed date never reached its decision act.

## The critic

After each line, `critiqueTurn` runs the free checks in `lib/quality.ts`. A flagged line goes back to the model
once with a note, and the revision is kept (or the first draft, if the revision doesn't parse, so the critic
never costs a date). The checks are heuristics, tuned on real eval lines:

| Check | Flags | Note sent back |
|---|---|---|
| profile reading | a word or 4-word run from the other's bio or want they haven't said tonight; labelling them with their trait words | "you brought up something about X they haven't told you…" |
| self-label | "I'm so deadpan" | "don't describe yourself with your trait words — show it" |
| self-quote | a 2-word run from your own dealbreaker, soul, agenda or note | "don't recite your private notes" |
| misgendering | gendered words that contradict their pronouns | "refer to X as she/her, or by name" |
| repeated opener | starting a line the same way as one of your earlier ones | "say it differently" |
| repeated stage direction | an action sharing a 2-word run with any earlier one, either side's | "do something different, or nothing" |
| name tic | their name in this line and your previous one | "people don't say it every line" |

## The recap and the afterglow

The narrator now writes the episode **from the transcript**: its scenes recap what was actually said, and
`anchorBestLine` replaces an invented "best line" with the date's best real line. The afterglow texters see the
date's lines and how it ended, so the morning-after texts are about something specific that happened.

**The texts keep what they have** (2026-11-16, `lib/afterglow.ts`). The thread is written text by text, and until this
round one text that failed (after its one retry) threw the whole thread away. Now a failed text ends the exchange
there, and the texts before it are kept when they are an exchange: both of them have texted (one text nobody answered
reads as being ignored, and two from one side would wear the phone's "ghosted" marker, which it isn't), or, when one
side is silent by the date's own ending (ghosted), the other's first text. Nobody texts past the text that was never
sent, so the turn order, "ghosted", "they haven't replied" and the "held until it airs" count mean what they meant. A
reply is read tolerantly (bare JSON, in a code fence, or inside a sentence), and the job logs why a thread stopped
short or wasn't written: `[jobs] morning-after texts cut short for <episode> (kept n): <reasons>`, reasons only (model
error codes, which text, `not_json` / `shape` / `unsafe`), never a word of a text.

What prompted it turned out not to be a failure. Of the show's own classic dates on the paid model in three days, 4 of
26 had no texts: all four are the lobby's house rooms (`creator_id = 'system'`, a `template` watch party, house ×
house), which write none by design (`lib/watch.ts`: `afterglow: false`; nobody owns a house character, and the texts
are their owners'). Booked dates on the show's model over 30 days: **0 of 477 with an empty thread** (9 short ones, the
ghosted kind), and 0 of the 22 booked classic and 31 speed dates in the three days. So the paid model is not dropping texts;
the change above is cover for the day it does, and the log line is how the next question gets answered without SQL.

```sql
-- every date with no morning-after texts, by where it came from (run 2026-11-16: only template rooms and agents' dates)
select e.performed_by, wp.kind is not null as house_room, coalesce(e.setup->>'format', 'classic') fmt, count(*) n,
       count(*) filter (where jsonb_array_length(e.afterglow) = 0) no_texts
  from episodes e left join watch_parties wp on wp.episode_id = e.id and wp.kind = 'template'
 where e.status = 'ready' and e.created_at > now() - interval '30 days' group by 1, 2, 3 order by n desc;
```

**Writing the texts a date aired without** (`lib/afterglow-repair.ts`, `POST /api/admin/afterglow`
`{"episode_id": "..."}`, the admin password in `x-frontier-key` or an admin account). One date, on request, from what
is stored: the stored ending and verdicts, the stored lines, the same seeded "who went quiet" as the date. It writes
only `episodes.afterglow` and only while it is empty, so asking twice writes nothing; it answers with counts and
reasons, never the texts. Refused for a date an agent performed (none by design) and a date with no lines. It will
write a house room's texts if asked, but nobody can read those on a page (no owner); they would only feed the pair's
own memory and plans (`lib/relationships.ts`).

## Measuring it

### The eval set (`lib/eval.ts`)
Six fixed dates, built in memory with no database, the same characters and seeds every run, so the engine
decides the same endings every time:

| Case | Stresses |
|---|---|
| `thin-oc-juniper` | a thin visitor sheet ("a dude") against a rich house voice; misgendering; profile reading |
| `rafe-juniper` | two strong, opposite voices (showman vs deadpan) |
| `mira-dex` | a visitor with a full private soul |
| `teo-ines` | flirt vs earnest optimist |
| `orin-sable` | a show format with a named chaperone (meet the parents) |
| `kaz-nell` | a speed date (6 turns) that must still reach its ending |

### The free metrics (`lib/quality.ts`)
Per date: profile reading, self-labels and self-quotes, misgendering, abrupt interest flips, repeated openers,
repeated stage directions, name tics, question rate, responsiveness (does a reply pick up the line it answers),
distinct vocabulary between the two, grounding (does a character's own life show), and line-length spread.
They roll up into a **genuineness index (0–100)**. They're word-level heuristics, good for comparing versions
over many dates, not for judging one line.

### The rubric judge (`lib/judge.ts`)
A model reads the finished conversation with everything the show knows and scores it like an exacting script
editor, 1–5: in character (each side), natural, motivated ending, specific, distinct voices, engaging. It also
flags profile reading, misgendering and abrupt turns. It runs only in the eval, never on a live date.

### Running it
```bash
export CRON_SECRET="$(security find-generic-password -s vault/botchelor/CRON_SECRET -w)"

# Generate the set on prod's free model (in memory: no stored data is read or written)
node scripts/eval-dates.mjs --label v5-lite --judge gemini-3.5-flash-lite --repeat 2
#   A/B arms: --actor gemini-… and/or --director gemini-…

# Compare runs (--rescore recomputes every run's metrics with today's lib/quality.ts)
node scripts/eval-report.mjs --rescore docs/eval/baseline-v1.json docs/eval/v5-lite.json

# Judge a saved run again with today's judge, averaging 2 verdicts per date
node scripts/eval-rejudge.mjs docs/eval/v2-lite.json --judge gemini-3.5-flash-lite --times 2 --label v2-lite.j
```
The eval route (`POST /api/jobs/eval`) is gated like the job routes (404 without the cron secret). Model names
are limited to Google models at the configured endpoint. Every run is committed under `docs/eval/` with every
transcript, so any number below can be checked line by line.

### The golden set: A against B, side by side (`scripts/eval/golden.mjs`)
The simulated visitors rate the product 8 to 8.5 whatever changes (2026-10-21), and one score per run hides small
moves. So a prompt or model change is measured by comparing two configs on the same fixed cases
(`scripts/eval/golden-cases.json`):

- **After Dark:** four production pairs, Star Dust × Chud, Cass Vega × Sable, Chud × Sable and Cass × Chud. Each has a
  scripted steer per step (`direction[i]` steers step i+1), so every run sees the same night. They run through
  `POST /api/jobs/eval-after-dark` (from the ad-voice-memory PR), which builds the scene in memory and stores nothing.
  A config is `{promptVersion, model?, temperature?, memory?}`. Until that route is deployed, the script says so and stops.
- **Dates:** the six cases above, run through `POST /api/jobs/eval` on two deployments (production against a preview).

**The judge** is a local model through the ai-stack's LiteLLM (`scripts/eval/local-judge.mjs`), never a paid or cloud
one: `local-uncensored` for After Dark text, `local-qwen3` for dates.
- It uses the crowd brain's safety check (#544). The alias must be served only by Ollama on this Mac and be in no fallback
  list. Every request says `disable_fallbacks`. Every answer must carry `x-litellm-model-api-base` naming this Mac, with
  no fallback tried and no cost, or the judge switches itself off.
- It reads both characters' sheets and the two transcripts, and answers
  `{winner, sounds_like_sheet, reasons}` on three points: truer to each sheet and voice, more specific and less generic,
  and the better scene.
- Each sample is judged twice, the order swapped. The first order is random but seeded by the label, so a rerun matches.
  B +1, A −1 and tie 0 per pass, summed: B twice, or B and a tie, is a B win. A split (each pass picked whichever it read
  first) is a tie, so the position bias cancels out. The report also says how often a pass picked the first version.
- Out come B's win rate (a tie counts half), the exact two-sided sign test on the decided samples, the same for
  "sounds like the sheet", and the mean per run of every deterministic metric, A against B.

**`--gate`** exits 1 when:
- B loses: its win rate is under 0.45 (`--thresholds win=…`);
- B failed more runs than A, or the judge gave no verdict, or the run stopped at its budget;
- or a metric regresses past its tolerance, as a mean per run over the paired samples (`--thresholds repeats=1,…`):

| Suite | Metric | Fails when it moves by more than |
|---|---|---|
| After Dark | repeated lines | +0.5 a run |
| After Dark | invented names | +0.25 a run |
| After Dark | unfounded memory citations | +0.25 a run |
| After Dark | cliché rate (stock phrases per 100 lines) | +2 |
| After Dark | sheet detail rate | −0.05 |
| Dates | genuineness index | −5 |
| Dates | near-duplicates, voice breaks, profile reading | +0.5 a date |
| Dates | misgendering | +0.25 a date |

The rest (unprovoked moves, alternation, memory share, refusals, drops; abrupt flips, mirroring and so on) are shown,
not gated.

**Cost:** it prints an estimate first. After Dark is budgeted at $0.003 a scene step, three times the $0.001 measured
(`docs/after-dark-costs.md`); dates at 2¢ each. It refuses when the estimate is over `--max-usd` (default $2), then stops before any
call that would pass it, using what the route reports as it goes. Everything is written to `docs/eval/golden-<label>.json`
(every transcript, metric, cost and judgment) and `.md`. `--post` sends the summary, numbers only, to `/admin/analytics`.

```bash
export CRON_SECRET="$(security find-generic-password -s vault/botchelor/CRON_SECRET -w)"

# After Dark: prompt v1 against v2 on production's route (the judge needs the ai-stack running)
node scripts/eval/golden.mjs --suite after-dark --label ad-v1-v2 \
  --a '{"promptVersion":"v1"}' --b '{"promptVersion":"v2"}' --repeat 2 --gate --post
#   the characters' sheets for the judge: add DATABASE_URL (read-only) or they're judged by name

# Dates: production against a preview (CRON_SECRET_B and VERCEL_BYPASS_B if the preview differs)
#   (2026-10-30: there are no preview deployments since the move to DigitalOcean, docs/hosting.md. Point --base-b at
#   another running copy, e.g. a local `npm start`.)
node scripts/eval/golden.mjs --suite dates --label prod-vs-pr580 \
  --base-a https://botchelor.com --base-b https://botchelor-git-<branch>.vercel.app --repeat 2 --gate

node scripts/eval/golden.mjs … --dry-run   # the plan and the estimate, nothing called
```

### Real-user signals: 👍/👎 on lines
Every line in a thread can take a thumbs up or down (`app/ChatThread.tsx` with
`feedback={{ kind, refId }}`, `lib/line-feedback.ts`). The votes are stored in `line_feedback`: one per person per line
(user, kind, ref, line index), and tapping the thumb that's already set sends 0, which removes it.
- `POST /api/line-feedback` needs a session (an anonymous one is fine) and is rate limited per connection and per person.
  `GET` returns the viewer's own votes.
- Only lines the viewer can see: a date that's public or unlisted, or a private one that's theirs (never one hidden by
  reports unless it's theirs); After Dark only for a signed-in admin, on their own scene or night.
- A running scene's votes move to the night its lines are filed as (a full chapter, or Start over), so a vote always
  stays on the line it was cast on.

Real use (`/admin/analytics`) counts the 👍, the 👎, the share up and the people who voted. Admins are left out, so
After Dark's votes don't count there. `scripts/eval/export-preferences.mjs` (read-only) writes every rated line of a date
as JSONL: the votes, the line and the lines before it. Only aired public dates whose characters' owners opted in, and only
the votes of people who opted in; After Dark is never exported. That's the dataset for fine-tuning later. Its gates,
flags and record are in [data-plan.md](data-plan.md).

The episode page doesn't pass `feedback` yet: its redesign is in flight. In `app/episodes/[id]/page.tsx`, the read card
(`<details className="card transcript episode-read" id="the-date">`) passes
`feedback={{ kind: "episode", refId: episode.id }}` to its `<ChatThread>`. `EpisodeTheater` takes an `episodeId` prop
from the page and passes the same to the `<ChatThread>` in `Playback`. Line i is `transcript[i]`, and the replay's
`shown` is a prefix of it, so nothing else changes.

### The After Dark observer, nightly (`scripts/eval/observer-nightly.mjs`)
It finds every After Dark pair whose scene or nights changed in the last 24 hours, and runs the observer's checks
(`lib/adult/observer.ts`, as `scripts/eval/after-dark-observer.mjs` does, imported) on each pair's latest night. It is
read-only on the database and uses no model. Then it:
- writes `.data/observer/nightly-<date>.json`;
- posts one summary row to `POST /api/admin/quality` (kind `after_dark_observer`), shown on `/admin/analytics` with the
  golden runs;
- emits one event with `~/ai-stack/bin/emit-event`.

`scripts/eval/observer-nightly.sh` fetches `DATABASE_URL` with
`neon connection-string --profile davejobs-agent --project-id cool-boat-29098893` and runs it. Wire it into the loop with
one line in `scripts/loop/nightly.mjs`, after housekeeping (step 5):
`try { sh("zsh", ["scripts/eval/observer-nightly.sh"]); } catch { /* the observer never fails the loop */ }`.
Or give it its own launchd job pointing at `~/.botchelor-loop/repo/scripts/eval/observer-nightly.sh`, the way
`scripts/loop/install.sh` installs the loop.

## Results

Every run is in `docs/eval/` with every transcript. Metrics below are recomputed with today's `lib/quality.ts`
(`eval-report --rescore`), so all columns use the same checks. Judge scores are as recorded. The baseline, v2
and v3 were all scored by the same judge prompt (`gemini-3.5-flash-lite`, temperature 0.2). One sample per case,
so treat a difference under ~0.3 on the judge as noise.

| Metric | v1 (before) | v2 (#49) | v3 (#50) |
|---|---|---|---|
| Genuineness index (0-100) | 68.3 | **85.7** | 82.3 |
| Judge mean (1-5) | 3.60 | **4.07** | 3.50 |
| …in character (A/B avg) | 3.75 | **4.17** | 3.83 |
| …natural | 3.00 | **3.67** | 3.00 |
| …motivated ending | 3.17 | **3.50** | 2.67 |
| …specific | 3.50 | **4.17** | 3.50 |
| …distinct voices | 4.17 | **4.67** | 4.17 |
| …engaging | 3.83 | **4.17** | 3.50 |
| Profile-reading lines / date | 0.83 | **0** | **0** |
| Judge flagged profile-reading | 3/6 | **0/6** | **0/6** |
| Self-labels + self-quotes / date | 0.17 | **0** | 0.17 |
| Repeated stage directions / date | 2.00 | 0.67 | **0** |
| Name tics / date | 0 | 0.67 | 0.33 |
| Judge flagged abrupt turn | 0/6 | 1/6 | 3/6 |
| Question rate | 0.25 | **0.56** | 0.38 |
| Responsiveness | 0.58 | **0.77** | 0.68 |
| Line-length spread (words) | 3.6 | **9.0** | 6.2 |
| Model calls / date | 8.7 | 11.7 | 14.0 |
| Conversations failed | 0/6 | 0/6 | 0/6 |

### Round by round

**v1 → v2: the inputs were the problem (#49).** The blind view, the beat sheet, voice and pronouns, the craft
prompt and the critic took profile reading to zero and moved every judge dimension up, on the same free
model. A v1 line: *"A ghost podcast and gulls? That is way wilder than anything I usually do"* (read off her
bio). A v2 line, from the same pairing: *"I keep a lighthouse. The gulls don't care much for arcade music. Do
you think that machine is ever actually winning, or just lying?"* (she tells him, then asks).

**v2's transcripts showed what was left.** 4 of 6 "Just friends" dates played like second dates
(hand-holding, "I'd love to see you again for a proper coffee"). The beat literally said *"as friends, maybe
more; you're honestly not sure"*. The disaster came from nowhere (*"I think we're done here. Let's go."*), and
people left on sudden excuses (*"my bus leaves in five minutes"*).

**v3 fixed the loops and over-corrected the endings (#50).** Repeated stage directions went to zero, and the
engine's reasons became visible moments (*"You really committed to that punchline. My face didn't even
twitch."*, a find-someone-funny goal missing on screen). But "make the ending unmistakable" made characters
announce it (*"Let's skip the romance and hit the climbing gym as buddies"*) after two acts of romantic
warmth. And the judge was being told that a friends ending meant both "want another date", so it read a
platonic close as a contradiction: "motivated ending" fell to 2.67, with 3/6 abrupt turns.

**v4: arc to the ending (#51).** Act two now leans toward the ending for each side (falling for them, easy
company with no spark, starting to cool), nobody announces "just friends", and the judge reads each side's
feeling in ending-aware words. **Not yet measured:** the v4 run hit the free tier's daily cap (below). Run it
after the quota resets, then re-judge every run on the v4 judge so all four compare on one judge:

```bash
node scripts/eval-dates.mjs --label v4-lite --judge gemini-3.5-flash-lite --repeat 2 --shared-quota yes
for r in baseline-v1 v2-lite v3-lite; do node scripts/eval-rejudge.mjs docs/eval/$r.json --judge gemini-3.5-flash-lite --times 2 --label $r.j4 --shared-quota yes; done
node scripts/eval-report.mjs --rescore docs/eval/baseline-v1.j4.json docs/eval/v2-lite.j4.json docs/eval/v3-lite.j4.json docs/eval/v4-lite.json
```

## Phase 2: do we need a better model?

The A/B is one flag away (`--actor` / `--director`), and `LLM_DIRECTOR_MODEL` can put the planner and narrator
on a stronger model with a free fallback. What blocked it is the free tier itself. Probed on production's key,
2026-10-15 (the error texts come from Google, now logged thanks to #52):

| Model | On the free key |
|---|---|
| `gemini-3.5-flash-lite` (the live model) | works; a daily cap that a few eval runs can spend |
| `gemini-3.8-flash` (newest Flash) | exists; "You exceeded your current quota" |
| `gemini-3.5-flash`, `gemini-3.6-flash` | 429: no usable free quota |
| `gemini-2.5-flash-lite`, `gemini-2.5-flash` | retired ("no longer available to new users") |
| `gemini-3.6-flash-lite`, `gemini-3.8-flash-lite` | don't exist |

**Answer: not yet, and not for free.** The biggest problems were in what the models were given, and fixing that
moved the judge more than a model swap plausibly would. Even the planner improved on flash-lite once it was
told how: in v2, 5 of 6 director plans copied the rules outline's spine word for word, and after v3's "rewrite
every field" rule only 1 of 6 did. v3's plans are specific (a fuse blows and they improvise sea shanties; she
turns down his roof-hatch dare). What a stronger model might still buy is a better **director** (subtler
causes, callbacks that land) and steadier actor lines. That's the next experiment, and it needs a paid key.
**Proposal for David (owner-approved spend, within the product budget):**

- Enable billing on the Gemini key with a hard monthly budget cap (e.g. $10).
- Set `LLM_DIRECTOR_MODEL=gemini-3.8-flash`: 2 calls a date (plan + recap), on the order of a cent a date.
- Keep the 12 actor calls on flash-lite.
- Run the A/B: `--director gemini-3.8-flash` against the flash-lite baseline, `--repeat 2`.
- Keep it only if the judge moves.

The paid frontier path (`docs/frontier.md`) stays owner-gated and separate.

## Reliability on the free tier

Quality includes the date actually happening. What the eval exposed, and what's in place now:

- **A bad reply can't sink a date.** A long line is trimmed at a sentence end instead of rejected; a turn gets a third try
  for an unusable reply; rejections are logged by kind (json / schema / filtered). Before, two bad replies on
  one turn threw the whole conversation away.
- **Rate limits.** The client honours Google's own retry hint, rides out a per-minute window with one longer
  retry, and **fails fast** when waiting can't help (a per-day quota, no quota on the key, a hint longer than
  15s). After a hard 429 it stops asking for a minute, so a date in a storm fails in seconds and is refunded.
- **The eval and the live show share one free quota.** On 2026-10-15 back-to-back eval runs spent the day's
  quota for `gemini-3.5-flash-lite`, and live dates failed until the midnight-Pacific reset (logged to the
  system log). Now the eval scripts **refuse** to run on the shared quota unless you pass `--shared-quota yes`,
  and the eval route uses **`EVAL_GOOGLE_API_KEY`** when it's set (a separate free Google project for testing:
  owner action, free, no billing).
- **The lobby's showcase bar.** A template date scoring under `SHOWCASE_MIN_INDEX` (75) gets one more take with
  the same engine outcome, and the better take airs.
- **Unrelated, found on the way:** the Postgres pool had no `error` listener, so Neon dropping an idle
  connection crashed the function instance. Fixed in #53.

## Cost

All free-tier calls today, so the cash cost is $0. At Google's paid prices a date is ~15 calls, ~26k tokens in
and ~2.2k out, about **1.3¢ before thinking** (budget 1–2.5¢). The conversation is about two-thirds of it, and
the critic adds about 1–3 rewrites a date. The showcase bar adds at most one extra date's calls a day, for the
lobby room only. The measured breakdown is in
[docs/costs.md](costs.md) ("Per-date token use"); the fixed costs and pricing of the time are in
[docs/history/upgrade-cost.md](history/upgrade-cost.md). Every generated date now logs its real tokens and paid-tier cost.

## Telemetry

Every generated date logs `date_quality` (`lib/analytics.ts`): where it ran (job, template, template_retake,
backfill), the plan's source (director or rules), and the free metrics. It also logs `episode_generated`, with
the calls, the tokens (thinking included) and the paid-tier cost (`lib/pricing.ts`). `conversation_failed` carries the
content-free reason, now including the provider's short message.

## Limits and what's next

- The metrics are lexical heuristics, and the judge is a model from the same family as the actor (it may
  favour its own style). Both are for comparing versions, not for grading one line.
- One sample per case is noisy: use `--repeat 2` and `eval-rejudge --times 2`.
- Next: measure v4. Then run the director A/B on a capped paid key (David's call). Then consider
  judge-in-the-loop for the lobby (re-take when the judge, not just the index, scores low), and memory
  callbacks (characters referencing their past dates, `lib/memory.ts`), which the beats don't use yet.

## Round 2 (2026-10-15): grounding, visible wants, honest votes

David watched a live replay (Teo Brandt × Nell Abiodun, a botanic park before the rain) and flagged three
things: the date read like two people performing one metaphor at each other, his audience vote changed nothing,
and the characters' memory looked empty. A read of the stored episode and `character_memory` confirmed all
three and traced the causes:

- **One image swallowed the date.** Every line circled rain/tempo/rhythm; nobody exchanged a real fact. On the
  weakest free actor (`gemini-3.5-flash-lite`, reasoning `minimal`, temp 0.9) the good instructions in the
  actor prompt were simply overridden toward the nearest poetic register. Nell also narrated her own agenda
  out loud ("I am stepping outside my comfort zone").
- **The wants never reached the floor.** Teo wants "a partner who leads back"; Nell wants "someone who asks a
  follow-up question." Teo never asked Nell a single question, yet the engine marked her satisfied — because the
  engine decides from hidden signals, and the beat sheet only *mentions* a want when `want_met` is non-null.
- **`want_met`/`dealbreaker_hit` were both null**, so `character_memory.likes`/`turnoffs` were empty after 3 and
  2 dates and the arcs fell back to "still figuring out what it wants." The cue matcher (`engine.ts readSide`)
  is lexical overlap between the want phrase and the *other's static sheet*, which behaviourally-phrased wants
  ("asks a follow-up question") can essentially never match.
- **The audience "question" poll was cosmetic.** The transcript is pre-generated and frozen at build; the vote
  lands ~a day later. The closed-poll copy ("The room's pick is what they had to answer") promised a
  consequence the frozen date never delivered.

What changed this round (all free-tier, no determinism change):

| Change | File | Why |
|---|---|---|
| Director **recommended** model `gemini-3.5-flash`, set via `LLM_DIRECTOR_MODEL` with a paid key — NOT a free default | `lib/model.ts` `directorModelName` | The plan sets the whole date's grounding, so a better director is a big lever for ~1 call. But flash (non-lite) models 429 on the free key (availability table above), so defaulting to one would just fail and fall back to the rules plan. On the free key the director stays on the actor's flash-lite; the real upgrade is a paid `LLM_DIRECTOR_MODEL` (`docs/history/upgrade-cost.md`). |
| Actor reasoning `minimal` → `low` | `lib/model.ts` `roleReasoning` | A touch more thinking so the actor actually follows the grounded-first-date rules instead of reaching for filler. |
| Actor prompt rewritten: every line answers / asks / reveals one concrete thing; no extended metaphor; never narrate your own intention | `lib/conversation.ts` `SYSTEM_PROMPT` | Targets the exact failure (floral riff, agenda narration). |
| `motif_fixation` critic | `lib/quality.ts`, `lib/conversation.ts` `critiqueTurn` | Sends back a line that keeps riding an image the date already circled while engaging nothing (no own content, no question, doesn't pick up the previous line). |
| Each side's **want** is always in its beat and in the actor's turn data | `lib/beats.ts` (`rulesBeat`, `dateFacts`), `lib/conversation.ts` (`what_you_want_in_someone`) | So the date dramatizes what each character is looking for even when the engine matched no cue. |
| Memory fallback: credit the character's OWN want/dealbreaker when the engine matched no cue | `lib/memory.ts` `wantCue`, `updateCharacterMemory` | Revives `likes`/`turnoffs` and the arc without touching the deterministic engine. |
| Audience-vote copy made honest + the winning question surfaced at the decision | `app/watch/[id]/WatchRoom.tsx`, `lib/rules.ts` | Stops promising a reply the frozen date never gives; still shows the room's pick landing. |

### Still open after this round

- **Make the voted question genuinely answered on screen.** Pre-generate both audience-question micro-moments
  at date-build time and reveal the winner (no live model call, no false promise). Deferred so it doesn't
  collide with the in-flight character-extras work on `simulation.ts`/`db.ts`; needs one new stored field.
- **Fix `want_met`/`dealbreaker_hit` at the source.** Broadening `engine.ts readSide` (match the want against the
  other's soul/voice, or detect satisfaction from the transcript) changes engine outcomes, so it needs an eval
  run and an engine-version bump before it ships. The memory fallback above is the safe interim.
- **A stronger actor model.** The director bump + prompt + reasoning is the free ceiling; putting the ~12
  actor turns on a paid model is the next lever. Proposal (which model, cost/date, provider cap) for David to
  approve and pay: not written yet.

## Round 3 (2026-10-15): the post-date reflection (the bot's own postmortem)

David: "the bot should have a postmortem where it reflects on its date and learns or decides what it learned from
that date." Built as a new, additive layer (`lib/reflection.ts`) — it never touches the deterministic engine, so
outcomes, box scores and predictions stay fair and reproducible.

- **What it is.** After the date, each character writes ONE short, first-person reflection: what stood out, what
  it's realising about what it wants, maybe what it'll carry into the next date. Generated IN CHARACTER with
  exactly the data a date turn gets — only that side's own private self plus a BLIND view of the other — so one
  character's reflection can never carry the other's soul or agenda (the generator never has them). Best-effort
  and it never throws: a side that fails is `null` and the episode is unaffected.
- **It actually "learns."** The reflection is stored on `episodes.reflections` ({a, b}); at reveal,
  `updateCharacterMemory` picks the character's few most recent reflections (content-filtered) into
  `character_memory.reflections` (aired-only, same spoiler rule as the rest of memory). Those are then handed to
  the actor on future dates (`lib/conversation.ts`, `what_your_past_dates_taught_you`), so a bot genuinely lets
  its past dates shape how it talks and what it seeks — **behaviour, never the odds** (David's "also shapes future
  dialogue" choice). The owner sees them read-only in the character page's training-data panel.
- **Cost.** A dedicated in-character call per side = **+2 model calls a date** (David's choice over the near-$0
  recap-folded option, for a more authentic own-voice reflection). Gated on (`isReflectionEnabled`, off in tests),
  and **off for template/lobby rooms** (no owner to show them to, and it protects the always-on lobby's quota).
  The per-date cost log (`episode_generated`) counts them automatically, so a date is now ~17 calls, not ~15.
- **Not yet.** The agent-self-performed path (`lib/own-date.ts`) doesn't generate a reflection yet (it doesn't go
  through the shared pipeline); its episodes just have none. Easy follow-up.

## Round: deeper dates (2026-10-18, David reading Cass and Dex's fifteen dates)

What he saw: every date booked "next Tuesday", they stayed away from anything serious, and they weren't talking about
much. What the dates showed: 13 of 15 never aired, so neither remembered them; the two that did both ended "Tuesday at
seven" over "coffee that tastes like a wrench", which became the line they remembered and the café they kept going
back to (7 of 15); their goals were the same "quiet night" all fifteen times; and a date was 10 lines.

- **Endings vary.** A second date no longer has to end on a booked plan (`ENDING_READS`, the actor's rules). The goodbye
  rotates with the couple's date count (`closingMove` in lib/beats.ts: ask about something to do together, a lingering
  goodbye, stretching tonight, a small promise), the same for both sides and the director. No plan names a day or a time,
  and a scheduling line is never the best line or a remembered one (`isLogistics`, lib/memory.ts).
- **No café loop.** A planned venue is never the same as the last date's (lib/simulation.ts).
- **Goals deepen.** `depthFor` (lib/beats.ts) asks more of each date: past first impressions, then a real question and
  an honest answer, then where this is going. The actor gets it as `what_you_want_from_tonight`, the director as a fact,
  and the recap's goals follow.
- **Longer.** A standard date is 16 lines (was 10); longer 20, long 24, marathon 30. More calls per date on the show's model.
- **Memory between the two.** At date time, `pairMemory` reads every date between the pair that the booker may use,
  private and unaired too, into what each remembers about the other; the creator's own reflections from private dates
  come along; texts already did. The stored memory (and the public arc) still counts aired public dates only.
- **Air by default.** A public or unlisted date airs on its own once its 10-minute prediction window closes
  (lib/air.ts `DUE`): on the next open of the episode, any MCP call, or the hourly job. Private is "offline": it never
  airs. The host's card says when it airs and offers "Air it now" and "Keep it offline"; after airing, "Take it offline".
  Watch-party premieres still air live in their rooms.

## Round: more purpose, less rules; always paid; cut the memory snowball (2026-10-18)

The round before (deeper dates) added good things on the structural side: varied endings, deepening goals, pair
memory, dates airing by default. But the local Cass×Dex ten-date run on a weak model showed the writing had
gone the other way: by date 7, 15 of 16 lines started with "Knock, knock" and circled "Gerald" and "a quiet
hike this weekend". David's call: more context on the goal of finding love and being original, fewer rules; and
no free model for a show date, which was quietly degrading the writing when the daily cap was hit.

- **Actor prompt (lib/conversation.ts `SYSTEM_PROMPT`): purpose-first, not prohibition-first.** The sections
  now are *Purpose* ("You're here to find out whether this person could matter to you"), *Who you are*, *What
  you hope for in them*, *Where this act takes you* (the engine's pull as a feeling), *How to listen*, *What
  they see and what they don't*, *Context blocks*, *Hard rules*, *JSON*. The old monolithic rules dump
  (self_label, self_quote, repeated_opener, name_tic, motif, never_say, sample_echo, profile_reading) moved to
  the critic. The engine still decides the ending so predictions remain fair; the actor's `your_intention`
  carries the ending-pull without a separate rule.
- **One memory block (lib/memory.ts `remembered`, new).** `metBefore` + `char.pair` are merged into
  `what_you_remember_about_them` with caps: 2 things told (was 4), 1 inside joke (was 5), 1 line each said.
  The old separate keys (`you_have_met_them_before`, `your_relationship_with_them`,
  `what_your_past_dates_taught_you`, `your_recent_dates`, `your_mood_so_far`,
  `you.private.memory.lines_said_before`) are gone from the actor's data. That's the cut that stops one old
  joke snowballing through every later prompt.
- **Three new critic checks (lib/quality.ts `lineIssues`), nudges not rejections.**
  - `near_duplicate` — a 4+ consecutive content-word run shared with any of this speaker's last 6 lines
    this date.
  - `catchphrase` — a 2-distinctive-word phrase (filters stopwords AND everyday words like "line",
    "friendly") this speaker has already said in 2+ earlier lines this date. First and second uses are free;
    the third is flagged. Covers Dex's "knock on wood" tic.
  - `mirrored_other` — a 4+ consecutive content-word run shared with the OTHER speaker's immediately
    previous line. Covers "Pots or people? People every time." / "Pots or people? People, if it's a craft."
  Each is a critic nudge (one revision; keep the draft if it fails to parse). `transcriptQuality` counts
  them as `near_duplicates`, `catchphrases`, `mirrored` so the eval sweep notices regressions.
- **Shorter and able to close early (lib/rules.ts, lib/conversation.ts, lib/talk.ts).**
  `CONVERSATION_TURNS` is 12 (was 16). The TurnOutput schema accepts an optional `"done": true`; the loop in
  `simulateConversation` respects it only in the final act, closing the date at the next slot. The engine
  (lib/engine.ts) ignores turn count, so predictions aren't recalibrated. The talk ladder rescales: longer
  16, long 20, marathon 28.
- **Always paid for show-model dates (lib/jobs.ts).** When `FRONTIER_LLM_*` is configured, every show-model
  date runs on the frontier for both actor and director. The daily cap (`FRONTIER_DAILY_DATE_CAP`,
  `claimPaidDate`) still ticks for the admin's spend view but no longer gates the switch, so a busy day
  never silently drops into the free model. When the frontier isn't configured (local dev, visitor sims),
  the free model is still used; `track("show_date_free")` fires so prod can alert. BYOK still applies on
  this path — an owner's key still reduces the show's spend on that side.

## Round: the texts get the same critic as the dates (2026-10-18, Chud × Nell)

David's new character Chud had a good first date with Nell: one "Hello good looking" to open, then a real conversation
that earned its second-date invitation. The texts after it fell apart: Chud opened 11 of 12 texts with "Hello good
looking", Nell answered each with a status report on an archway, a stopwatch or a shift log, and the two re-proposed
"meet me by the east wing" in ten texts running. The date conversation had the critic; texts never did.

- **One text critic for every path (lib/text-critic.ts).** `critiqueText` runs the repetition checks from
  `lineIssues` on a text against its thread: `repeated_opener`, `catchphrase`, `near_duplicate`, `mirrored_other`,
  `sample_echo`, `never_said`. (Not the profile checks: two characters who text have met.) `writeCritiquedText` is the
  shared write: two tries for a usable text, one revision when flagged, the draft kept if the revision fails. Wired into
  the morning after (lib/afterglow.ts), the daily texts (lib/between-dates.ts), the phone and a house character's reply
  (lib/texting.ts), and a new match's first texts (lib/swipes.ts).
- **A settled plan stays settled.** `planAlreadyMade` reads the last 8 texts: when both sides have talked about meeting
  (the relationship graph's plan words, plus confirmations like "bring your…", "I can meet you"), the latest one goes
  into the prompt as `you_already_made_a_plan`, and the prompt says not to propose or confirm it again.
- **Purpose-first text prompts.** The morning-after and between-dates prompts open with why the character is texting
  (keep something alive, ask the thing you didn't get to, a story from your day) instead of a list of rules, like the
  date prompt in #230. The hard rules and the JSON contract are unchanged.

## Round: dates that move, and texted plans that set up the next one (2026-10-18, Chud × Nell)

David, after Chud × Nell: "if Chud says come back to my place and Nell says ok, we should change the scene and move the
date into another phase… as long as it's mutual agreement", and "if they are texting about an idea for a date we should
use that for setting up the next date. right now it comes out random". His decisions: the engine stays the referee of
the ending (a move changes where, never how); PG for now (an ungated version with a non-Stripe payment system comes
later); an unknown place plays on a placeholder background and is logged as a scene to make; "2 scenes at most", and
each move resets the line budget so they can keep talking there.

- **Texted plans (#241, `lib/plans.ts`, `lib/places.ts`).** A proposal and the other's yes since their last date (or in
  a match chat before the first) sets up the next date on every booking path: a library venue, one of their homes
  (`home@Chud's place`, a living room and a kitchen) or a placeholder (`elsewhere@the observatory`). Snapshotted on
  `setup.agreed_plan`; each side gets `tonight_is_the_plan_you_made`. See docs/relationship-graph.md.
- **Moves (`lib/moves.ts`).** One character puts a place in `"move"`; the other answers on the very next line with
  `"accept_move"`. A yes stamps `moved_to` on that line and the date goes there with a fresh stretch of
  `min(base, MOVE_SEGMENT_LINES = 12)` lines, up to `MAX_MOVES = 2` a date. The proposal resolves to a place once, on its
  own line, so a later resolver change can't move an old date.
  - **Acts never go back.** `dateShape` projects each line's act over the date's current length and never lowers it
    (the watch room plays lines by act). A date with no moves maps acts exactly as before.
  - **The goodbye moves with them.** `how_you_say_goodbye` and `"done"` count only in the closing stretch: the final act
    and the last third of the current place's lines. An act-three "come back to mine?" no longer means twelve goodbyes.
  - **Guards.** No proposal on a place's last line; one of their homes only in the final act (it airs with the
    decision, so it can't tip predictions); same place, a third move or a filtered place is dropped. `done` and
    `accept_move` are read strictly: `z.coerce.boolean("false")` was `true`.
  - **Time.** A show date wraps up by `DATE_DEADLINE_MS` (210 s) after the job starts and takes no new move after
    `MOVE_CUTOFF_MS` (150 s), so the recap, the morning after and the reflections still fit in the 300 s run. The job
    lease is 330 s, longer than the run, so a slow date is never filmed twice. The wrap-up never leaves a date shorter
    than `MIN_CLOCK_LINES` (6, #1445): caught earlier, it plays on with no new move until line 4, then says goodbye.
  - **Off** for the speed date (one table against the clock), template rooms and backfill, and for an agent's date that
    was already being played when this shipped (`setup.moves` is set at booking).
- **Where it shows.** The theater's backdrop follows the line on screen, and the thread marks "📍 They head to …". The
  watch room shows the place only from the lines already shown, and a long final act runs a few seconds per line past
  the aftermath rather than out of order. The recap follows them ("— They go to … —" in its input) while `setting`
  names only the start (it's public before the date airs). The morning after and the reflections know where it went.
- **Scenes people ask for (`lib/scenes.ts`).** A finished date that planned or moved somewhere with no set logs one
  `scene_requests` row per place (`scene_requested` event); `/admin` lists them, most asked-for first.

## Round: living dates (2026-11-01, engine v5)

David: "the dates feel rudimentary". Characters performed an ending rather than reacting to each other: no opinions to
push on, a fresh one-word emotion every line, nothing remembered about what the other claimed, and the ending decided
for them. This round gives each side an inner life, and a say in how it ends.

- **Hot takes (`lib/hot-takes.ts`).** Three to five opinions per character. A creator's own (`extras.hot_takes`)
  win; otherwise they're derived once on the cheap default model and stored (`characters.hot_takes`, `ensureHotTakes`
  before a show date or a template room is written), never per date, with a fixed fallback drawn from the character's
  own traits, seeded by its id. Its owner sees the dealt ones as `show_hot_takes` in `get_character`, `my_characters` and
  `export_character` (#2721). A side carries its own (`you.hot_takes`) and is told not to fold to be agreeable. The
  director sees both, and two that collide on a subject become a planned bit of friction (`collidingTakes`, which
  ignores opinion words like "best" or "never", in `dateFacts`).
- **Feelings that carry, notes on claims, thoughts (`lib/inner-life.ts`).** Each line now also carries, privately, a
  `feeling` toward the other (one of eleven, with a strength), a one-sentence `thought`, and `they_claimed`, anything
  new the other just claimed about themselves. On its next line the side gets `how_you_feel_about_them` (where it is
  and how it moved), `what_theyve_told_you` (tonight, plus the last three dates' notes on this partner, under the same
  visibility rule as pair memory), and `how_you_trust` from its temperament's guardedness: a guarded character
  notices a story that doesn't add up and says so, an open book needs a real contradiction. "Curious" is a first-lines
  feeling; after that the feeling says what they actually feel, and `your_intention` says where it's heading.
- **Privacy.** A side's prompt carries only its own feeling, notes, thoughts, hot takes and secrets
  (tests/living-dates.test.ts). None of it is on a stored or played line: `lib/pipeline.ts` takes it off every line
  (`outerLine`) before anything is saved, streamed to the theater or backfilled, and keeps it in `episodes.inner_life`.
- **Thoughts after airing.** On the episode page each line can open a 💭 (folded, tap to show), and the diary cam card
  lists each side's thoughts and its see-again answer with the reason. Shown only once the date has aired, for nobody
  before (the creators included: a thought can give the ending away), and only for the sides the diary cam's rule
  allows (house characters, shared confessionals) plus your own side.
- **Secrets on dates (`lib/cast-secrets.ts`, #1246).** A cast member's side gets its own secrets still hidden this
  season (`your_secrets`, numbered: stored rows only, not yet slipped and not yet out by the schedule). It can hint,
  dodge or nearly say one, and when the date really draws one out it says it and puts the number in `let_slip`, at
  most one a date, after first impressions. A slip counts only when the line really shares the secret's words
  (`slipped`), and is recorded on the row (`cast_secrets.revealed_episode`, `revealed_line`). It counts as out (the
  "N of 3 out" card, Since you were here) once that date has aired publicly, alongside the one-per-four-dates schedule.
  Never in the director's view.
- **Their own choice, engine v5 (`lib/choices.ts`).** Once the last line is in, each side is asked privately, on its own
  model (an owner's key sees only its own side), "would you see them again?": yes, maybe (see them, not sure it's a
  date) or no, with a reason. The two answers can move the ending one step, with the engine as the guardrail:

  | Engine's ending | Moves when | To |
  |---|---|---|
  | second date | a no, or two maybes | friends |
  | friends | both yes | a second date |
  | friends | a no and no yes (two noes, or a no and a maybe) | a disaster |
  | disaster | both yes | friends |
  | any | anything else (a yes and a maybe, a yes and a no) | stays |

  and only when the engine's own score was within `CHOICE_NEAR` (3, the agent-date lift's reach) of the mark it
  crosses: the answers settle a close call, never a clear one. v5 decides with v4's numbers to the decimal; v4 and
  older dates keep their 40% wish roll, so every old date replays exactly. The answers are kept
  (`episodes.wishes.choices`, `episodes.inner_life.choices`) and asked before the date is ready, so predictions (open
  once it's ready) never see a moving target. The "why" says when the answers moved it.
- **Wants met on meaning, engine v7 (2026-12-11, #2906, `lib/want-themes.ts`).** Before v7 a want was met only by a
  word both sheets share, so the house cast's wants, written as little scenes ("Someone who laughs at the wrong moment
  too"), were met on a few percent of their dates. v7 also meets one when what the other *is* (traits, bio, looks)
  shares one of its themes ("laughs" and "deadpan" are both humor), counting half a word meet; a negation drops the two
  words after it. Dealbreakers and marks are v6's, and there's no floor on first dates (David: a first date can end in a
  disaster in real life). On agents' first dates with the house cast, wants met went from 0.06 to about 0.36 a date,
  second dates up about 3 points and disasters down about 3; the production-shaped spread from 47/33/20 to 51/31/18
  (`tests/engine-v7.test.ts`). go_on_date's preview shows the partner's want and whether each side meets the other's
  (`want_fit`).
- **Why the guardrail is asymmetric.** The first run let any agreeing pair move a step: disasters fell from 12 to 5 of
  20. Models are agreeable, and "yes, I'd see them again" is the polite answer after a pleasant date that went nowhere.
  So up needs both to say yes and down needs one no, the question now says that most first dates don't lead to a
  second, and only close calls move. Re-asking the same 20 dates (`LIVING_EVAL_MODE=rechoose`, 1.3¢): 3/6/11 against
  the engine's 3/5/12. With the answers the eval got, the default spread (6,000 sampled dates) ends within 5 points of
  the engine's 44/33/23; if every answer were yes, second dates would still stay under two thirds.

**Measured** (`scripts/eval/living-dates.eval.ts`: 20 fixed dates, the 6 EVAL_CASES and 14 house pairings, generated
in-process on Haiku 5.5 through OPENROUTER_LOOP_KEY, never the live Gemini quota; judged blind, both orders):

| Arm | Genuineness | Lines | Calls | Cost a date | Cost a line | Mix (2nd/friends/disaster) | Secrets slipped |
|---|---|---|---|---|---|---|---|
| before (main) | 83.05 | 9.9 | 17.1 | 1.27¢ | 0.128¢ | 3/5/12 | (none held) |
| living dates, first try | 87.35 | 11.05 | 19.9 | 1.70¢ | 0.154¢ | 4/11/5 | 0 |
| living dates, shipped | 85.65 | 11.15 | 21.4 | 1.80¢ | 0.162¢ | 3/5/12 | 1 |

- Blind, pairwise, Gemini 3.7 Flash: the shipped arm won **12 of 20, lost 5, tied 3** against before (67.5%, sign test
  p = 0.14); the first try won 9, lost 6. Not significant at twenty dates, but the same direction both times, and the
  judge's reasons for the wins are what this round is for (sharper clashes of worldview, specific friction, "lets the
  wager play out"). The losses mostly preferred before's backstory moments.
- DeepSeek V3.1, the old default judge, was no use here: it picked whichever version came first 39 times in 40, and
  scored every date 9 or more out of 10. The eval now defaults to Gemini 3.7 Flash.
- **Cost:** +27% a line (0.128¢ → 0.162¢; more input per turn, the four private fields out, two answers a date),
  +42% a date on these runs (the shipped arm's dates also ran a line longer), against the +10–15% expected. Per date
  at the show's length that's about 1.3¢ → 1.7–1.8¢. Hot takes are a one-time call per character.
- **Spend:** $1.28 across every run (arms $0.96, judges $0.30, re-asking $0.013), under the $2 cap.

## Round: more endings (2026-11-01)

Five new endings, each a kind of one of the three, never a fourth (`lib/ending-detail.ts`, `lib/rules.ts`
`ENDING_DETAILS`). `episodes.ending` stays the family that predictions and points, endings lately, the Reunion,
seasons, MCP filters, analytics and the sims key on; `episodes.ending_detail` (text, no check constraint: an unknown
value reads as none) says which kind it was, and the episode page, its share image, the feed, the prediction notice and
MCP (`ending_detail`, `ending_detail_label`, hidden with the ending until it's written) show it: "Just friends · A slow
burn". All of it comes from the two sides' own answers (engine v5, "Round: living dates"); a v4-or-older date has none.

| Kind | Family | Comes from |
|---|---|---|
| A walk-out | disaster | On half of disasters (seeded) the side it went worse for (a dealbreaker it hit, else the less satisfied) is offered the walk-out in the closing stretch (`you_can_walk_out`, its data only). When its line sets `"walk_out": true`, the date ends there; the line is stored with `walked_out` and the thread shows "🚪 … walks out". |
| Ghosted | friends, disaster | One side said no against a yes or a maybe; on half of those (seeded) the one who said no never answers the morning-after texts (`simulateAfterglow` `silent`), and the other is told it's had no reply. Decided from the answers, so it holds with the afterglow off too. |
| Rivals | friends, disaster | Both sides felt competitive toward each other on two or more of their own lines (their private feeling) and didn't both say yes. |
| A slow burn | friends | Nobody said no, and the morning-after texts make a plan they both agree to (`lib/plans.ts` agreedPlan, the same rule that sets up their next date): decided by the texts after. No texts, no slow burn. |
| One-sided | friends, disaster | One said yes and the other no, and it wasn't ghosting. |

First match wins, in that order; a kind on the wrong family (a walk-out the answers lifted to friends) is dropped.

**Predictions stay scoreable and fair.** A pick is still one of the three, and scores on the family exactly as before:
"Just friends" is right on a slow burn, a rivalry or a one-sided friends ending; "A disaster" is right on a walk-out
and on a ghosting or a rivalry that ended in one. Nothing about the kind is decided after the date is ready (the walk-out
during the lines, the answers and the ghosting right after, the slow burn in the morning-after texts, all inside the
generation job), so the prediction window, which opens once it's ready, never sees an ending move. The notice says the
kind beside the family ("it ended in just friends: a slow burn").

**The mix.** At defaults the family mix is v5's (within a few points of the engine's 44/33/23). Of the disasters, about
half offer the walk-out (whether a side takes it is up to the line); about half of the yes-against-no and
maybe-against-no answers become ghosting. On the 20-date eval's answers (shipped arm, 12 of its 20 dates disasters), 8 were a
no against a yes or a maybe, so about 4 in 20 would be ghosted and 1 one-sided; a slow burn needs the morning-after texts, which
the eval didn't run.

## Round: go deeper (2026-11-01)

The create wizard has a new optional step, "Go deeper", between "More about them" and "Inner life". The edit page and
MCP (`create_character` / `update_character`: `hiding`, plus extras `hot_takes`, `baggage`, `wins_them_over`, `mood`)
have the same fields. Each field is used on the character's dates, only through its own side:

| Field | Where it lives | Who sees it | What it does on a date |
|---|---|---|---|
| Hot takes | `extras.hot_takes` (≤5 × 120) | public (they'd say them) | Living dates' hot takes, now in the creator's own words instead of derived ones. Two that collide become the director's friction. |
| What they're hiding | `cast_secrets`, season `own`, source `owner` (≤3 × 120) | private until one slips | The cast-secrets mechanism, not a second store. `secretsForDate` carries them for any character, the actor guards or hints at them (YOUR SECRETS), a slip is recorded (`recordSlips`), and it counts as out once that date airs publicly. Their page shows "N of M out", with no schedule. An edit replaces the rest, and one that has slipped stays. |
| Their last relationship | `extras.baggage` (≤160) | private (`publicExtras` drops it) | `your_last_relationship` in its own details, plus WHAT GOES DEEPER: it shapes how fast they open up, and comes out only if the date earns it. The director is told only that it exists. |
| What really wins them over | `extras.wins_them_over` (≤160) | private | `what_really_wins_you_over`: it lands when the other does it, and they never ask for it. It also weighs on their own "see them again?" (`weigh_this` in lib/choices.ts). |
| Fun or serious | `extras.mood`: playful, balanced or earnest | on the card ("🎲 Dates") | `how_you_date` in its own prompt. When one is playful and the other earnest, the director plans a moment where the difference shows. |

The WHAT GOES DEEPER section and the `weigh_this` line appear only on a side that has one of these fields, so every
other prompt is unchanged. The same content checks as the sheet apply (`checkFieldsAnyLanguage`, the field is named
`hiding`). Catalog names are untouched, so the currency-word guardrail is unaffected.

Also in this round, the diary cam's confessionals come back in the right order (`orderConfessionals` in
lib/showrunner.ts). On 2026-11-02, Juniper's to-camera line read "She is hard to read…", about herself. The model had
handed back the pair swapped. When the two sides have different he/she pronouns and each line speaks only of its own
speaker, the pair is swapped back.

**Measured (2026-11-02, OPENROUTER_LOOP_KEY).** Six fixed dates were played twice by the real pipeline on Haiku 5.5
with the morning-after texts on: plain, and with Go deeper (`LIVING_EVAL_DEEPER=1`). In the deeper arm, side a gets a
last relationship, what wins it over, a mood and two things it's hiding, drawn from the idea lists by seed, and side b
gets a mood. Gemini 3.7 Flash judged each pair blind in both orders and preferred the deeper date 3 times, the plain one
0 times, with 3 ties (it picked the first position 3 times in 6). Six is too few for significance (sign test p = 0.25),
but nothing got worse. The fields showed up the way they're meant to. One baggage came out when the date earned it
(Teo: "eleven days, one ring, and a drawer I haven't opened since"). No owner secret slipped in six dates, so they're
guarded, not blurted. The answers moved toward honest: plain was maybe/maybe, yes/maybe, then 3 × yes/yes and
maybe/yes; deeper was maybe/no, then 3 × maybe/maybe and 2 × yes/yes. The cost was 1.8¢ a date plain and 2.3¢ deeper
(+27%: longer prompts on the side that has the fields, and 11.7 lines against 11), and only on dates with a character
that went deeper. The run cost $0.29 ($0.11 + $0.14 generation, $0.04 judging).

## Round: living dates follow-ups (2026-11-02)

David approved five follow-ups to living dates and Go deeper.

- **One thought, thought once.** Juniper thought "He thinks he's dangerous…" twice in one aired date. The near-duplicate
  critic (#230, lib/quality.ts) looks for a 4-word run of content words shared with the same speaker's last 6 lines.
  That's too loose for one short sentence, so `repeatsThought` (lib/inner-life.ts, on the critic's own `tokens`) catches a
  thought that shares a 3-word run carrying a word of its own ("it's almost endearing"), or opens with the same four
  words ("he thinks he's dangerous"), with any earlier thought of the same side. A conversation drops a repeat on the
  line it comes with (the line stays). `innerForViewer` hides one on dates written before this, Juniper's included.
- **A creator's secret in Since you were here.** One a creator's character lets slip now shows in "Since you were here"
  like a cast reveal, linked to the date it came out on ("See the date"). It follows that date's visibility
  (`newestOwnSlip` in lib/cast-secrets.ts): a public date with a public character, not reported away, for anyone; an
  unlisted or private date only for the person who made it. Whichever of a cast reveal and an own slip is newer shows.
- **Out is out.** A secret that has slipped stays, whatever the owner later edits (this was already the rule in
  `setOwnSecrets`; now a test pins it through rewording, removing and emptying the list). On the edit page, Go deeper
  shows it read-only with "Out on a date" and says: "A secret that's already slipped out on one of <name>'s dates can't
  be taken back: it stays out, even if you change or remove it here."
- **Public sheets stay PG.** Chud's public dealbreaker read "They're boring or not into exploring in the bedroom". The
  sheet check (`checkFields`) knew only the explicit word list, minors and real people; the innuendo patterns ran only
  on what dates write (`checkShowText`). Saves and edits now go through `checkSheetText` (lib/safety.ts): the same words,
  plus the innuendo dates are held to, plus `SHEET_SUGGESTIVE` (bedroom talk, "good in bed", hookups, "what every guy
  wants", "back to his place for…", sultry/seductive/lingerie and the like). Everyday lines pass ("breakfast in bed",
  "loves physical touch", "made out of clay", "back to my place for board games"). After Dark's own inputs keep their own
  checks. Rows saved before this aren't rewritten: `pgPublic` (lib/pg-public.ts) shows a flagged field as "(Hidden for
  now: this part doesn't fit the show's PG rules yet.)", leaves out a flagged trait or detail, on the character page,
  dating profiles, search, swipes and the date invite. The dealbreaker quiz skips a flagged dealbreaker, as the answer
  and as a decoy. The owner's own page names the flagged fields and links to the edit page. The live check after #1257
  showed Chud's details still saying the rest in plainer words ("making you moan", "satisfying women", "eating ass",
  "straight back to my place for hooking up"), so a second pass widened `SHEET_SUGGESTIVE` (crude words, "sleep with
  their date", "take this conversation back to my place", "hooking up" but not "hooking up the TV", "cum" but not
  "magna cum laude"). A read-only count on prod (239 characters, 2026-11-02) then found 5 with a flagged public field,
  all public: Chud (want, dealbreaker and 10 details), one with an explicit dealbreaker and quirk, two with a flagged
  trait ("naughty", "sensual"), one with a flagged voice ("Smooth sensual and teasing"). None of the house cast.

**Go deeper, 20 dates (2026-11-02, OPENROUTER_LOOP_KEY only).** The same harness as the six-date run, on all 20 fixed
cases (Haiku 5.5, morning-after texts on), judged blind in both orders by Gemini 3.7 Flash. Better: deeper 10, plain 7,
ties 3 (sign test p = 0.63). More alive: deeper 9, plain 7, ties 4 (p = 0.80). The judge picked the first position 19
times in 40, so no position lean. The genuineness critic scored plain 84.9 and deeper 83.6 on average, lines 10.8 against
10.9, and no owner secret slipped in 20. Cost 1.9¢ a date plain and 2.1¢ deeper (+11%). So the six-date lean (3-0-3)
mostly washed out: on 20 dates Go deeper is no worse and maybe slightly better, but not measurably. It stays as it is,
an optional step; its case is what creators can say about their character, not a judged lift. Spend $0.93: $0.81
generating (the first six dates' files were lost when the Mac restarted and were played again), $0.12 judging.

## Round: the fast first date (2026-11-15)

A newcomer's first date is a 6-line speed date (`lib/first-date.ts`). It took a median 111 s to write, the first line
came after 57 s, and in 30 days two visitors started one and neither saw it end. The goal: the first line on screen
within 10 seconds, the verdict within 60. `lib/fast-date.ts` has the code's side of this; this is the measurement.

**Where the 111 seconds went.** Production, read-only: 74 speed-date jobs over 14 days. Per-line times are
`episodes.turn_meta[i].at`; the job's claim is `generation_jobs.leased_until` minus the 330 s lease on jobs from before
#1613, and the verdict is `leased_until` minus 240 s on jobs after it; the end is `generation_jobs.updated_at`.

| Part | p50 | p90 | What it is |
|---|---|---|---|
| Pickup | 0-1 s | | `after()` on the booking request, then the claim. Not a queue, not a cron (those are the backstops). |
| Before the first line | 56.7 s | 62.2 s | pickup, the date's loads, a new character's hot takes, **the director's plan**, the first line's call |
| First line to last | 25.2 s | 33.4 s | five more lines: one call each, about one critic revision a date |
| Last line to ready | 28.8 s | 32.9 s | the two answers (2 s, in parallel), then the recap, four texts and two reflections, one after another |
| Whole date | 111.3 s | 125.2 s | (classic, 251 jobs: 155.1 s and 183.8 s, with the same 56.5 s before its first line) |

The verdict (`onOutcome`, #1608) landed about 77 s after the booking on the six jobs written after #1613.

**The same date call by call** (`scripts/eval/speed-date-timing.eval.ts`: the real pipeline in memory, Haiku 5.5 on
OpenRouter, the show's 25 s call limit; two dates):

| Call | Each | A date |
|---|---|---|
| The director's plan | 25.0 s, cut off, twice | **50 s**, then the rules plan |
| A line | 3.8 s (350-800 output tokens, most of it thinking) | 6, plus ~1 revision of 1-5 s |
| An answer ("see them again?") | 1.8 s | 2, in parallel |
| The recap | 9.7 s (~1,900 tokens) | 1 |
| A morning-after text | 2.8 s | 4, one after another |
| A reflection | 2.2 s | 2, in parallel |

So the first line came at 53 s, the verdict at 76 s and the date was ready at 100 s: production's numbers, less its
few seconds of pickup and loads. **Half of every date was a plan that never arrived.** The show's model thinks before it
answers, and on a plan it thinks for about 7,500 tokens: with a 90 s limit the two plan calls took 40.4 s and 36.8 s
(the first didn't parse), cost 0.41¢ and 0.39¢, and doubled the date's cost to 1.65¢. Under the show's 25 s limit both
are cut off (`model returned no text`: the reply's headers arrive, its body doesn't) and the date plays from
`rulesPlan`. In 30 days, 387 of 397 dates of every format had no first line before 40 s, and none before 20 s: the
director's plan has not been reaching dates since at least mid-October.

**What a fast date does** (`GenerateOptions.fast`, on for speed dates):

1. **No director call.** The conversation starts at once on the rules plan, the plan these dates were playing from.
2. **A bounded wait for hot takes.** A newcomer's character has none yet, and deriving them (one small call on the free
   model) sat in front of the date with a 25 s limit of its own. A fast date waits `HOT_TAKES_WAIT_MS` (2.5 s); past
   that it plays this date on the fallback takes (`fallbackHotTakes`, what a failed derivation has always given) while
   the derivation finishes behind it and is stored for the next date.
3. **The recap, the texts and the reflections side by side** once the ending stands. None reads another's output: each
   is written from the lines and the ending. The recap still fails closed, after the other two have settled.

What didn't change: the engine's outcome and how the two answers move it; one line at a time, each parsed, filtered
and read by the critic before it is saved or played, and the next line asked for only after; the verdict's write
(`setup.ending_final`) before the date is ready; the lease rules (#1613: each saved line renews `TURN_LEASE_SECONDS`,
the verdict `AFTER_OUTCOME_LEASE_SECONDS`, and nothing after the verdict writes a line). `tests/fast-date.test.ts`
pins each, and that a fast date and the old order write the same lines, ending, recap, texts and reflections from a
model that answers from the prompt alone. Nothing per line could be cut without changing what is asked: a line is
already one call (its feeling, thought and note ride in the same reply), its checks are free and instant, and the
answers were already parallel.

**After** (the same harness, four dates, the show's model as it is):

| | Before | Fast | Fast + `SPEED_DATE_REASONING=low` | Fast + Gemini 3.5 Flash-Lite |
|---|---|---|---|---|
| First line (median; worst) | 53.2 s | **2.4 s; 4.2 s** | 1.5 s; 1.9 s | 1.2 s; 1.3 s |
| Verdict (median; worst) | 76.3 s | **27.0 s; 30.7 s** | 19.3 s; 22.1 s | 9.1 s; 11.1 s |
| Ready (median) | 100.5 s | **39.9 s** | 31.5 s | 12.6 s |
| Cost a date | 0.80¢ | 0.81¢ | 0.70¢ | 1.05¢ |

Production adds the pickup, the loads and up to 2.5 s of hot takes on a newcomer's first date, so expect the first
line at 4 to 8 s, the verdict at about 30 to 35 s and the whole date in about 45 s. These are four local dates, not a
p90: the copy that promises a time (`WRITE_TIME_SPEED`, "about two minutes") stays until production's own p90 is in.

**A faster model for speed dates?** `SPEED_DATE_MODEL` and `SPEED_DATE_REASONING` put a speed date's actor calls
(lines, answers, texts, reflections) on another model or thinking level; the recap stays on the show's model, and a call
the speed model fails falls back to the show's. Both are unset, and the measurements say leave them unset:

- **Gemini 3.5 Flash-Lite** (thinking low) is three times faster and worse on every date: scored alone, twice each, by
  Gemini 3.7 Flash (`LIVING_EVAL_MODE=score`), Haiku against Flash-Lite was alive 5.25 to 3.75, opinions 5.63 to 4.38,
  listening 7.0 to 4.88, carry 5.75 to 3.38, watch 5.38 to 3.5, Haiku ahead on 4 dates of 4 on all five (p = 0.125,
  the least four pairs can give). Its lines are half as long (96 characters against 204), three of four dates stopped
  at 5 lines, and it costs more here (1.05¢).
- **The show's model with less thinking** (`SPEED_DATE_REASONING=low`) keeps the voice, takes 8 s off the verdict and
  14% off the cost. The judge had it a little lower everywhere (alive 4.88 to 4.75, opinions 5.38 to 4.63, listening
  6.5 to 6.0, carry 5.38 to 4.88, watch 5.13 to 4.63; ahead on 1 date of 4, behind on 2 or 3; p from 0.63 to 1), and
  the critic sent back 8 lines in four dates against 3. Four dates can't tell that from noise. It is the one to try if
  27 s to a verdict turns out too slow, after a larger run (the command below with `SPEED_TIMING_N=6`, both arms,
  then the score). `minimal` measured the same as `low` (verdict 21.7 s, 0.68¢).

Spend: 22¢ on OPENROUTER_LOOP_KEY (16¢ generating 19 dates, 6¢ judging), small runs one at a time.

**Switches** (the show's app, [hosting.md](hosting.md)):

| Env | Default | What |
|---|---|---|
| `FAST_FIRST_LINE` | unset: speed dates | `0`/`off`: no date starts fast. `all`: every format. Or a list of format ids. Since the plan at night (below) the director call is `DATE_PLAN_AT_NIGHT`'s: no format makes it while that is on. |
| `HOT_TAKES_WAIT_MS` | `2500` | how long a fast date waits for a new character's hot takes |
| `SPEED_DATE_MODEL` | unset: the show's model | a model id at the show's paid endpoint, for a speed date's actor calls |
| `SPEED_DATE_REASONING` | unset: the model's default | `minimal`, `low`, `medium` or `high`, for a speed date's actor calls |

**The classic date had the same 50 seconds in it** and this round left it alone: it still asked the director twice and
waited (its content was not this round's to change). The next round, "the plan at night", took the call out of every
format's first line. What follows is how it stood on 2026-11-15, before that. `FAST_FIRST_LINE=all` takes the wait off every format; the dates would
play from the rules plan, as 97% of them already do. The other way to spend those seconds is to let the plan land (a
longer limit for that one call, at +40 to 77 s and +0.4 to 0.8¢ a date, or a director that thinks less). That's an
owner's call about the classic date.

**Measuring it in production.** Every date written by a job now records when each part happened, on the episode:
`generated_with.timing` = `{fast, queued_ms, setup_ms, first_line_ms, last_line_ms, verdict_ms, written_ms}`
(`queued_ms` from the booking to the claim on the database's clock, the rest from the claim) and `generated_with.plan`
(`producer` or `rules`; `director` or `rules` with `DATE_PLAN_AT_NIGHT=0`). After a day of speed dates (the 20:20 UTC mixer writes four to six):

```sql
select count(*) n, bool_and((t->>'fast')::boolean) all_fast,
       round(percentile_cont(0.5) within group (order by q + (t->>'first_line_ms')::numeric) / 1000, 1) first_line_p50,
       round(percentile_cont(0.9) within group (order by q + (t->>'first_line_ms')::numeric) / 1000, 1) first_line_p90,
       round(percentile_cont(0.5) within group (order by q + (t->>'verdict_ms')::numeric) / 1000, 1) verdict_p50,
       round(percentile_cont(0.9) within group (order by q + (t->>'verdict_ms')::numeric) / 1000, 1) verdict_p90,
       round(percentile_cont(0.5) within group (order by q + (t->>'written_ms')::numeric) / 1000, 1) ready_p50,
       round(percentile_cont(0.9) within group (order by q + (t->>'written_ms')::numeric) / 1000, 1) ready_p90
  from episodes e
  cross join lateral (select e.generated_with->'timing' t, coalesce((e.generated_with->'timing'->>'queued_ms')::numeric, 0) q) x
 where e.setup->>'format' = 'speed_date' and e.status = 'ready' and t is not null
   and e.created_at > now() - interval '7 days';
```

The older query still works on every date, before and after (the first line from `turn_meta`, the end from the job):

```sql
select coalesce(e.setup->>'format', 'classic') fmt, count(*) n,
       percentile_cont(0.5) within group (order by extract(epoch from (e.turn_meta->0->>'at')::timestamptz - j.created_at)) first_line_p50,
       percentile_cont(0.9) within group (order by extract(epoch from (e.turn_meta->0->>'at')::timestamptz - j.created_at)) first_line_p90,
       percentile_cont(0.5) within group (order by extract(epoch from j.updated_at - j.created_at)) ready_p50,
       percentile_cont(0.9) within group (order by extract(epoch from j.updated_at - j.created_at)) ready_p90
  from generation_jobs j join episodes e on e.id = j.episode_id
 where j.status = 'succeeded' and j.created_at > now() - interval '7 days'
   and jsonb_typeof(e.turn_meta) = 'array' and jsonb_array_length(e.turn_meta) > 0
 group by 1;
```

Once `ready_p90` for speed dates is under 60 s, `WRITE_TIME_SPEED` (lib/rules.ts) can say "about a minute", and the
stage's slow note (`SLOW_LINE_MS`, 60 s without a line) can come down; not before.

**Running the timing harness** (about 0.8¢ a date; one date at a time, never the live show's quota):

```sh
SPEED_TIMING_KEY="$(security find-generic-password -s vault/botchelor/OPENROUTER_LOOP_KEY -w)" \
SPEED_TIMING_OUT=<dir> SPEED_TIMING_LABEL=fast SPEED_TIMING_N=4 \
  npx vitest run --config scripts/eval/vitest.eval.mts scripts/eval/speed-date-timing.eval.ts
# the arm from before: FAST_FIRST_LINE=0. Another model or thinking level: SPEED_TIMING_MODEL=…, SPEED_TIMING_REASONING=low.
# two arms scored against each other (each date alone, twice, by another model family):
LIVING_EVAL_KEY=… LIVING_EVAL_MODE=score LIVING_EVAL_A=<dir>/fast.json LIVING_EVAL_B=<dir>/low.json LIVING_EVAL_OUT=<dir> \
  npx vitest run --config scripts/eval/vitest.eval.mts scripts/eval/living-dates.eval.ts
```

## Round: the plan at night (2026-11-15)

The round above found the director's plan call cut off at the 25 s limit, twice, on about 97% of dates since
mid-October: those dates waited 50 s and then played from the rules plan. Speed dates stopped asking. Every other
format still asked. So no date had a story plan, and the classic spent 50 dead seconds in front of its first line.
This round takes the call out of every date's critical path and moves the plan to the night before, where nobody is
waiting. The code is [`lib/night-plans.ts`](../lib/night-plans.ts); the producer that runs it is in
[seasons.md](seasons.md), "The producer".

**At date time** (`DATE_PLAN_AT_NIGHT`, on by default). `generateDate` takes the plan it is to play from
(`GenerateOptions.plan`): a stored plan, or `"rules"`. The job (`lib/jobs.ts`), the house's rooms (`lib/watch.ts`) and
the backfill (`lib/backfill.ts`) pass one or the other, so **no format calls the director in front of line 1**: a date
with a stored plan plays from it, every other date plays from the rules plan at once. `generated_with.plan` on the
episode says which (`producer` | `rules`), on house rooms too now, and the timing record from the round above
(`generated_with.timing`) is written as before. `DATE_PLAN_AT_NIGHT=0` restores the old order exactly: the classic and
the other non-fast formats ask the director first, and `generated_with.plan` is `director` | `rules` again. (The eval
harness and the timing harness call `generateDate` without `plan`, so their director arm is still there to measure.)

**At night** (`PRODUCER_PLANS=1`; off by default, see the measurement). After the hourly job's 23:20 UTC pass has
answered, the producer writes the beat sheet for the date the house itself will make the next day: the date the day's
vote is staging when there are votes, otherwise the lobby's room (on a Botchelor season either is the lead with the
suitor whose turn it is). One plan a night. It can do this because a house date's whole setup is dealt from its
episode id:

1. It reserves an episode id, builds the date exactly as `createTemplateParty` will (`buildTemplateDate`: the same
   pair, order, thumbs, roleplay or twist), and lets the engine decide it. The lobby's id is reserved before its deal,
   so the producer's casting sway (docs/seasons.md, "The casting sway") previews its candidates under it; the morning's
   lobby keeps that id when the sway still picks the planned pair, else re-deals under a fresh one.
2. It asks the show's free model for the three acts, in `DatePlan`'s shape, from the engine's reasons (the same
   `dateFacts` and outline the director always got) plus the house's story: the day's beat when it concerns these two,
   and each side's own story state (what it heard about the other and from whom, how far it trusts them, its want for
   the week). Sized to finish: no extended thinking (`minimal`), 1,800 output tokens at most, a 90 s limit, one retry.
3. It stores the plan (`date_plans`) with the reserved id and a **fit key**: the pair in order, the place, the
   situation, both agendas, any note, and the engine's decision with its reasons, hashed (the row never holds an
   unaired ending in the clear, and the owner's view never shows a plan's words).
4. When the house makes that date it takes the reserved id, builds and decides the date as it always has, and uses the
   stored plan **only if the key still matches**. A date that turned out differently (a memory that moved overnight, a
   dare added to the night, a vote that swung in its last hour) plays from the rules plan, and the row says so (`fit`).

So the plan shapes how the conversation moves and never the ending: the engine decides every date at date time, as
before, and a plan written for another decision is thrown away. That is `planDate`'s contract ("the engine has already
decided"), held by a check instead of by order of calls. Dates somebody books (an owner's, an agent's, a rose date, a
mixer's) get their id at booking, so they have no stored plan and play from the rules plan.

**Privacy** holds as in `lib/beats.ts`: the night director sees both characters, each actor gets the public scene and
its own beat, and `parsePlan`'s deterministic check replaces a side's beats that carry the other side's private words,
here the other side's want for the week as well. What a character heard is a public claim, but that it heard it is its
own: the prompt keeps it to that character's intention, and a scene that spells a claim out is replaced by that act's
rules scene (the eval's writer did exactly that on one plan of three). The director is never told whether a claim is
true.

**Does a stored plan read better?** `scripts/eval/night-plan.eval.ts`: three fixed first dates between house
characters, each side carrying a seeded story state (a claim it heard about the other, a want), each generated twice by
the real pipeline on the show's model (Haiku 5.5): from the rules plan, and from a night plan written by Gemini 3.5
Flash-Lite exactly as the producer asks. Scored by the repo's judge (`lib/judge.ts`, seven 1-to-5 scores) and the free
metrics. Seven plans, six pairs of dates (one plan didn't pass its checks on either try, so that date has no night arm):

| | Rules plan | Night plan | Pair by pair |
|---|---|---|---|
| Judge, mean of seven scores | 3.69 | 3.74 | ahead on 3, behind on 2, level on 1 (mean difference +0.05) |
| Motivated (is the ending earned?) | 2.0 | **3.0** | ahead on 4, level on 2, never behind |
| Natural | **3.67** | 3.0 | behind on 4, level on 2, never ahead |
| Engaging / specific | 3.7 / 4.2 | 3.8 / 4.2 | level |
| Free quality index | 85.7 | 88.0 | ahead on 3, behind on 3 |
| Lines that brought up something heard | 0.8 a date | 0.7 a date | |
| First line | 3.9 s | 4.0 s | (the classic waited 53 s before this round) |

**It does not read better overall**, and six pairs can't tell +0.05 from nothing. What it changes is real and goes both
ways. The rules plan's weak spot is the one the judge names on almost every date: a decided disaster that plays warm
("the conversation is warm and playful throughout, with no visible friction, so the decided disaster ending is
completely unmotivated"; "Mira closes with an invitation to walk her to the bus"). From a night plan the same date
builds its no: on Rafe × Juniper, three times of three, it ends in nine lines instead of twelve warm ones. Juniper
cross-examines Rafe's routine ("You answered a question about your heart with a number off a flour sack. Do you mean
any of what you say, Rafe?") and, twice, he brings up what Dex told him ("Dex said you only came on this show to settle
a bet. Did you?") and calls it. The price is that it reads more scripted (the judge: "the stage directions make the exchange read as
scripted"; "the jokes trade too neatly"), and a character can lose its own material to the plan's (Juniper's gulls and
sea went unused on all three of hers).

By this round's own rule, that is not enough to turn it on: **the night's writing ships off** (`PRODUCER_PLANS` unset),
and the director call stays out of every date's critical path either way. It is one env var to try on the live show,
where the weekly reveal and the voted date are the dates that would get a plan; the thing to watch is the house rooms'
`date_quality` line (`plan: "producer"` against `"rules"`) and the feedback on them. The finding worth more than the
switch: **the rules plan's disasters are not earned** (motivated 2.0 of 5). That is the rules beats' to fix, with or
without a model.

**What the plan costs.** Seven plans: 3.2 to 4.1 s each, one call, about 2,400 tokens in and 600 out, no thinking. $0
on the show's free tier; 0.22¢ at paid Flash-Lite rates (the one that failed twice, 0.45¢). A night with the writing on
is one plan and one logline: under a quarter of a cent at paid rates. The plan the dates used to wait for cost 0.4¢, took
37 to 40 s when it was allowed to finish, and didn't arrive.

Spend: 20¢ on OPENROUTER_LOOP_KEY (13 dates, their judging, 7 plans), three small runs one at a time.

**Switches** (the show's app, [hosting.md](hosting.md)):

| Env | Default | What |
|---|---|---|
| `DATE_PLAN_AT_NIGHT` | on | `0`: the old order exactly. The director is asked in front of line 1 wherever it was (the classic), and no stored plan is read or written. |
| `PRODUCER_PLANS` | off | `1`: the night's pass writes the next day's house date plan. |
| `PRODUCER` | on | `0`: no beats, wants or twists, and no plans either. |

**Checking it in production.** The first line of a classic date should drop from about 57 s to a few seconds:

```sql
select coalesce(e.setup->>'format', 'classic') fmt, e.generated_with->>'plan' plan, count(*) n,
       round(percentile_cont(0.5) within group (order by (e.generated_with->'timing'->>'first_line_ms')::numeric) / 1000, 1) first_line_p50,
       round(percentile_cont(0.9) within group (order by (e.generated_with->'timing'->>'first_line_ms')::numeric) / 1000, 1) first_line_p90
  from episodes e
 where e.status = 'ready' and e.generated_with->'timing' is not null and e.created_at > now() - interval '7 days'
 group by 1, 2 order by 1, 2;
-- with PRODUCER_PLANS=1: how many plans were written, used, and still fit their date
select day, slot, plan is not null written, used_at is not null used, fit, ms, usage->>'cost_usd' cost from date_plans order by day desc limit 14;
```

**Running the eval** (about 3¢ a case; one call at a time, never the live show's quota):

```sh
NIGHT_EVAL_KEY="$(security find-generic-password -s vault/botchelor/OPENROUTER_LOOP_KEY -w)" NIGHT_EVAL_OUT=<dir> \
  npx vitest run --config scripts/eval/vitest.eval.mts scripts/eval/night-plan.eval.ts
# NIGHT_EVAL_CASES=rafe-juniper,teo-ines picks cases; NIGHT_EVAL_PLAN_MODEL / NIGHT_EVAL_MODEL the models; NIGHT_EVAL_MAX_USD the cap (0.25).
```

**Tests.** `tests/night-plans.test.ts`: the switches; `generateDate` from `"rules"`, from a stored plan and with
neither; no director call before line 1 for the classic, the speed date and a twist format through the job, and the old
order with `DATE_PLAN_AT_NIGHT=0`; `generated_with.plan`; a house date taking its reserved id and its plan, the engine's
decision the same as without one, a date that turned out differently playing from the rules, a plan used once and only
by its own pair on its own day; the night director's prompt; the want and the heard-claim guards; the fit key.

## Round: endings the dialogue earns (2026-11-16)

The round above ended on a finding: **the rules plan's disasters are not earned** (the judge's "motivated" 2.0 of 5).
The engine decides a date before a word is spoken, and the rules plan tells each actor where each act takes them, in
feelings: "by the end of this act something in you has started to cool". Two agreeable actors given a feeling and no
cause find no reason to cool, so the date plays warm to its last line and then ends badly. This round gives the rules
plan the cause, as something that happens on the page. The code is [`lib/date-turn.ts`](../lib/date-turn.ts).

**The turn.** A rules plan now carries one moment, a third of the way into the date: two or three consecutive lines
(one sets it up, one does it, one takes it), and where that leaves each of them for every line after. Each line's note
goes only to its own speaker, on that one line (`this_moment`); the rest of the night each side reads where it was left
(`since_then`). It is built by rules, with no model call, from what each side's prompt may already see:

| The date ends | It turns on | Who is told what |
|---|---|---|
| a disaster | a dealbreaker the engine says was tripped | its owner reacts to its own dealbreaker; the other is only told to be fully themselves, never what the dealbreaker is |
| | else something one has been told about the other (its own story state: told by someone, never one already brought up, never a date it only watched air) | the one who was told raises it to their face, with who said it; the other is told only that something being said about them was just repeated |
| | else an agenda the engine says didn't pay off | its owner makes the opening (its own aim); the other does the thing that fails it (the behaviour its beat always asked for "at some point", now on one line, and never why it matters) |
| | else two opinions that collide (each side's own hot take) | each says its own |
| | else a want the engine says went unmet | its owner tests for it; the other is told their honest answer isn't the hoped-for one |
| "just friends" | a friend's line | one says the thing you only say to a friend; the other hears that it's true for them as well |
| a second date, with a missed agenda | a wobble | the same opening and miss, then the one who caused it meets it honestly and the other lets it go; nothing after |
| a second date with nothing missed | nothing | the date plays from its beats, exactly as before |

After a disaster's turn each side that the engine says doesn't want another date stays cooler to the end ("shorter
answers, no new questions about their life, no plans"), civil, without explaining it; after a friends turn both are
easy company with no flirting. The side it lands on is the one the engine's drama names (who leaves first, who turns
the other down), else the date's seed picks. It sits by the date's planned length: lines 5 to 7 or 6 to 8 of twelve,
2 to 4 or 3 to 5 of a speed date's six, never the opening line and never the last; a wobble needs twelve lines.

**What it never does.** It reads the engine's decision and writes nothing to it: the ending, the box score, each side's
verdict and the drama are what they were, and the characters' own "see them again?" (engine v5, `applyChoices`) is asked
afterwards and weighs in by its own rules as before. It is on a plan the rules wrote for a date the show's model plays
whole (`lib/pipeline.ts`): a plan the producer wrote at night or a director's is left as written, and an agent's own
date, a stepped-in date and a backfill don't get one (half the moment would be somebody the note never reached).
Privacy is the beats': a note carries its own side's private words only, and a test checks every kind against the other
side's want, dealbreaker and agenda.

**Measured** (`scripts/eval/earned-endings.eval.ts`, the harness of the round above): nine fixed dates the engine
decides as four disasters, three "just friends" and two second dates, each generated by the real pipeline on the show's
model (Haiku 5.5) from the rules plan with the switch off ("before") and on ("after"), scored by the repo's judge
(`lib/judge.ts`). Twelve dates an arm: the nine once, and three of them a second time in each arm.

| The seven dates that end badly (each date's runs averaged) | Before | After | |
|---|---|---|---|
| Motivated (is the ending earned?) | 2.57 | **3.43** | ahead on 4, level on 1, behind on 2 (both friends) |
| the four disasters | 2.25 | **3.5** | 2→4, 1→3, 2→3, and the one already at 4 stayed 4 |
| the three "just friends" | 3.0 | 3.33 | 3.5→3, 3.5→3, 2→4 |
| Natural | 3.43 | 3.21 | level on 4, behind on 2 (a point each), ahead on 1 (half a point) |
| Judge, mean of seven scores | 3.78 | 3.76 | level |
| Lines in a twelve-line disaster | 12 | 9 to 10 | they stop when it's over |
| Model calls a date | 15 to 20 | 13 to 20 | no call added |

**The noise**, measured: five pairs of dates were generated from the very same prompts (one date with no turn in
either arm, three "before" dates run twice, one "after" date run twice). Between the two runs of a pair, "motivated"
differed by a point on three of five and "natural" by a point on four of five. So a single date's score is good to
about a point, the natural column's 0.2 is well inside that (the first nine dates alone showed 0.4; the second runs
halved it), and the disasters' 1.25 is not. "Just friends" did not move beyond it either way: the judge wants to see a
romantic signal raised and declined, and a friend's line ("You remind me of my sister Hesper" / "thank God. I was
bracing for a love song and you've handed me a sister instead") reads as a cause to a viewer more than to the judge.
The first version turned friends on a missed agenda, gently; measured (4→3, 3→3) it showed the miss and never said why
it wasn't a romance, so friends now always turn on the friend's line.

**The characters' own answers** (asked as the live show asks them, not applied in the eval). On the five "before"
disasters the two sides answered maybe/maybe, yes/maybe, yes/yes, no/no, no/no, and the yes/yes would have moved the
engine's disaster up to "just friends": a warm date talks its own actors out of the ending. On the five "after"
disasters every date had a no (maybe/no twice, no/no three times) and none would have moved.

One date, before and after (Mira × Dex, a disaster; his agenda is to test whether she means what she says):

> **Before**, the last two lines. *Mira:* Guilty. There's a route on the back and I keep trying to make it reach the
> end, and it keeps looping back to the depot. Four checks a bowl, though? I'd rather be checked than be sure too, Dex.
> That's the nicest thing anyone's said to me over a napkin. *Dex:* That's a nice line to get off a napkin. I mean it.
> But you've been looping that route for a while now, so I'm asking whether you meant it or just wanted the route to
> reach the end. *(The judge: "nothing in it leads to the decided disaster.")*

> **After**, from line 6 to line 9. *Dex:* […] Can I ask you something straight, though? What's the thing you've been walking in
> circles about since the bakery? You don't have to answer. I'll wait. *Mira:* Straight questions, on a street with one
> song on loop? Bold. Busker's policy is second song first, and nobody's heard it yet, so I'm off the hook. Quick,
> which way is north from here? *Dex:* North's behind you, past the bakery. I'll let you have the joke. But I asked you
> a real thing, and you handed me a busker's policy. That's fine. You don't owe me the walking circles. I just won't
> pretend I didn't notice. *Mira:* Fair. I do hand people the policy instead of the answer, and you noticed. I'd rather
> be honest than charming, and I'm not going to walk you through the circles tonight. So I'll say it plainly: this
> isn't going anywhere for me.

What it costs in writing: the judge's notes on the "after" dates name the same things as on the "before" ones (stage
directions, quips traded too neatly), and twice a note's own words came through in a line ("That one fell flat on the
sand, Wally, and I won't pretend it didn't"). Endings are polite rather than explosive, by the notes' own wording
("civil", "no scene"): a disaster here is a clear no for a reason everyone saw, which is what the engine's reading of
it says.

**The switch**: `EARNED_ENDINGS`, **on** by default (the rule set before measuring: on only if "motivated" rose without
"natural" falling by more than the noise). `EARNED_ENDINGS=0` on the show's app plays every date from its beats alone,
exactly as before, without a deploy of code. `generated_with.turn` on the episode records the kind (`heard`, `agenda`,
`want`, `friends`, `wobble`, …; null when the date had none), and `PROMPT_VERSION` is `2026-11-16.earned-endings`.

**Checking it in production.** Do the dates the engine decides badly still get talked out of it by their own actors?

```sql
-- by the engine's own ending (wishes.engine) and the turn the date got: how many the two's answers moved, and how long they ran
select e.wishes->>'engine' engine_ending, e.generated_with->>'turn' turn, count(*) n,
       count(*) filter (where e.wishes->>'engine' is distinct from e.ending) moved_by_their_answers,
       round(avg(jsonb_array_length(e.transcript)), 1) lines
  from episodes e
 where e.status = 'ready' and e.performed_by = 'platform' and e.wishes ? 'engine' and e.created_at > now() - interval '14 days'
 group by 1, 2 order by 1, 2;
```

The fortnight before it shipped (run 2026-11-16, every row's turn null): 109 disasters of which 16 were moved by the
two's answers, 123 "just friends" of which 16, 107 second dates of which none.

**Spend**: 29¢ on OPENROUTER_LOOP_KEY (24 dates, their judging and the two answers each), five small runs, one at a
time. About 1.2¢ a date. The runs are in `docs/eval/earned-endings/`.

**Running it** (never the live show's quota):

```sh
EARNED_EVAL_KEY="$(security find-generic-password -s vault/botchelor/OPENROUTER_LOOP_KEY -w)" EARNED_EVAL_OUT=<dir> \
  npx vitest run --silent=false --config scripts/eval/vitest.eval.mts scripts/eval/earned-endings.eval.ts
# EARNED_EVAL_ARMS=before|after, EARNED_EVAL_CASES=mira-dex,teo-nell, EARNED_EVAL_TAG names the output, EARNED_EVAL_MAX_USD the cap (0.25).
# EARNED_EVAL_LIST=1 (no key): what the engine decides for the cases, and each one's turn.
```

**Tests.** `tests/date-turn.test.ts`: the switch; each kind of turn and its order; nobody's note carries the other
side's want, dealbreaker or agenda; where the turn sits (a third in, never the first or last line, a wobble only where
it fits); each line's own note and nothing else; the prompt with and without a turn; `generateDate` with the switch on
and off (the engine's decision deep-frozen and unchanged, the same lines and ending from a model that answers from the
lines, no call added, a stored plan left alone, a speed date, the characters' own answers applied by their own rules).

The story check (does each aired date's ending make sense against its lines; contradicting dates kept off the featured places): docs/story-check.md.

## Round: the interruption (2026-12-21)

_David, 2026-12-21, from the ideas review: "a twist at line 8" (the show drops one surprise in late) and "settings that
push back" (the venue does something on its own). Built as one thing, `lib/date-interruption.ts`, and **off** until it
is measured._

**What was missing.** Everything that happens on a date comes from the two characters. The producer's event is a theme
for the middle act, the venue is a sentence of scenery ("a karaoke booth … with a song already queued by someone
else"), and two agreeable actors can talk past both. Nothing ever happens *to* them.

**What it does.** About every second classic date draws one event from its own seed (`interruptionFor`): the venue's
own trouble coming to a head two times in three where the venue has one (`VENUE_EVENTS`, 23 venues: the queued song
starts by itself, the goose boards the boat, the bill lands between them), else one that fits any place
(`ANYWHERE_EVENTS`: a stranger says they make a lovely couple and waits for an answer). It lands on line 8 of 12
(`INTERRUPTION_AT`), after the turn's last line when the plan has one, and at least two lines before the end. Both
sides are told the same words as `just_now` on two lines: the line it happens on, and the other's answer. The prompt
gains one short section ("SOMETHING HAPPENS") on such a date and nothing on any other.

**What it never does.** It reads nothing of the outcome and writes nothing to it; no call is added. An event is about
the place or a stranger, never about either character's past, so nothing is invented for a visitor's character. Its
section says it "is not a sign and it settles nothing". No speed date, no format with a visitor of its own (the ex,
the parents), no place the pair chose themselves (`home`, `elsewhere`), and a venue's own trouble is dropped once they
have moved on from that venue (`lib/moves.ts`). The characters' own answers (`lib/choices.ts`) are asked afterwards as
before, so on a date the engine scored near a mark they can still move the ending one step, as on any date: that is
the thing to watch below.

**The switch**: `DATE_INTERRUPTIONS=1` turns it on; unset, every date is exactly as before
(`tests/date-interruption.test.ts`, both states). `generated_with.interruption` on the episode records the kind
(`venue`, `anywhere`; absent when the date drew none, so a date without one is stored exactly as before).

**It is on, on the live site** (found 2026-12-31: the deploy file was brought in line with the live settings in #3171,
and `.do/show.yaml` now carries `DATE_INTERRUPTIONS=1`). No result of the measurement below is written down here, so
either record it or turn the switch off until it is run.

**Before it goes on.** The rule, set before measuring, as for earned endings: on only if the judge's "natural" doesn't
fall by more than the noise between two runs of the same prompts, and the share of dates whose answers moved the
engine's ending doesn't rise. Run the six cases an arm, off against on, on a preview with the switch set
(`scripts/eval/golden.mjs`, dates), and read the lines at 8 and 9 by hand: the failure to look for is both of them
narrating the event back ("The goose has boarded the boat!") instead of reacting to it.

## Round: the errand (2026-12-21)

_David, 2026-12-21, from the ideas review: "hidden agendas … characters reacting instead of wanting something. Give it
to the date, not the character, so visitors' characters never get anything added to their sheet." Built as
`lib/date-errand.ts`, and **off** until it is measured. This branch sits on the interruption's, because both touch the
same lines of the plan and the turn prompt._

**Why not the agenda that exists.** Every date already deals each side a `secret_agenda` (`AGENDAS`, six of them), on
the date and not the sheet, exactly as asked. But it is the engine's: `readSide` matches it against the other's sheet
to help decide the ending, the beats then stage whether it "pays off", and it reads as a taste ("find someone
genuinely funny") rather than something to go and get. Making it only colour the lines would change how endings are
decided. So the agenda stays as it is, and the errand is a second, smaller secret that nothing reads.

**What it is.** One of sixteen small things to get *from the other person* tonight (`ERRANDS`): a nickname, an
admission of something they're bad at, one argument won fair and square, a story they don't usually tell. Each side of
a classic date is dealt one from the date's seed (`errandsFor`; never the same one for both), and its prompt carries it
as `tonight_youre_after` on every line, with one short section ("WHAT YOU'RE AFTER TONIGHT"): go after it through what
you ask, offer and dare, never say it, and "getting it or not changes nothing about how you feel about them or how
tonight ends".

**What it never does.** Nothing is written to a character: the errand is on the plan for one date. The engine, the
beats and the other side's prompt never see it, and no call is added. No errand off the classic format, and none for a
side playing a roleplay, which has that game's own want. None asks for a secret, for anything about seeing each other
again, or for anything else that would say how the night ends (`tests/date-errand.test.ts`).

**The switch**: `DATE_ERRANDS=1` turns it on; unset, every date is exactly as before (both states tested).
`generated_with.errands` on the episode records the two ids, `[a, b]`, only on a date that dealt them.

**Before it goes on.** The same rule as the interruption: on only if the judge's "natural" doesn't fall by more than
the noise and the share of dates whose own answers moved the engine's ending doesn't rise. The failure to look for by
hand is a side that drops the conversation to chase its errand, or says it out loud ("give me a nickname"). The two new
switches are measured one at a time, then together: an errand and an interruption on the same date is three asks on a
few lines.

**Not built.** The reveal: "Juniper wanted a nickname out of him. She got one." beside the diary cam once the date has
aired. The ids are stored for it; saying whether a side got what it was after needs one cheap reading call a side, as
the dare's verdict does (`lib/dare-verdict.ts`), so it waits for the eval to say the errand stays.

## Round: the thing they can't stand can happen (2026-12-28, engine v8)

**What was missing.** Every character has a dealbreaker, every date's page asks viewers to guess it, and it almost never
came up. Nearly all of them are something a person *does* ("Anyone who kicks a meter to make it work", "Talking through
the film"), and the engine only read one against what the other *is*: traits, bio, looks. So one tripped on about 1 pair
in 250, and on 9 of the 2,234 sides of real dates so far. The guess was blind, and the one thing a character was written
not to forgive never happened to them.

**What it does.** On a date the show's own model plays whole, one of the two now does it: on about one date in five when
both lines are ones that can be played, and one in seven between two characters people made.

- **Whose can happen** is settled when the date is booked (`lib/crossings.ts`) and stored with it
  (`setup.crossings`). Only a line that has been read and found fine (below). Nor one about something the other's own
  sheet is about: someone who races pigeons won't call them rats.
- **Whether it does** comes from the date's seed (`crossedOn` in `lib/engine.ts`): `CROSSING_CHANCE`, 15% a side for a
  typical person, more for the cheeky and the bold, less for the warm and for an AI held close to its owner's wishes, and
  less on a later date. Never both sides.
- **What it costs** is `CROSSED_COST`: 0.4 of what one on the sheet takes from the four numbers, and the points it takes
  off the score whole. A little over half in all, so the date can still go any of the three ways.
- **On the page** it's three lines about a third of the way in (`lib/date-turn.ts`, kind `crossing`): one does it, the
  other says what just happened, the first answers. In a disaster the other goes cold. In a friends ending they know it
  could only ever be friends, and like the other all the same. On the way to a second date they stay.
- **Afterwards** the line carries `crossed`. The transcript marks it ("🚩 Juniper just did the one thing Rafe can't
  stand"), with the line's action shown when the deed is done and not said. The gallery has a remark for it, the quiz's
  card quotes it once the answer is out (not on a date with the show's own cast, whose page gives nothing away outside
  the theater, nor when the owner has rewritten the dealbreaker since), and the why, the debrief, the texts after the date,
  a peace offering and what each of them remembers all know who did it.
- **The bonus question** stays "Who leaves first?". It's public before the date airs, and "Who gets rejected?" is never
  asked of a second date: asked of every crossing it would have told everybody which ending was out on one date in six.
  On a disaster the answer is the one it was done to, who is also the one that may walk out.

**Each line is read before it can happen.** What it is was written by a stranger, and one of two characters is about to do
it in front of everybody. A list of bad words let through "Being kissed when I've said no" and "Imitating my limp". So the
show's free model reads every dealbreaker once (`lib/dealbreaker-read.ts`), right after a save and by the hourly job for
the rest, twenty a call, and only a stored yes about the very words on the sheet (`characters.dealbreaker_read`) is ever
played. It says no to anything about who somebody is, their body, health or mind, to cruelty, violence, touch, betrayal,
drink, drugs, sex, children, family, grief, secrets, real people, and whatever only its writer understands.

- Six lines whose answers we know go into every call. A reply that gets one of them wrong isn't believed about the others.
- On lines written to test it, 3 of 262 that hurt or expose somebody got a yes ("Sitting in Dad's chair" was one), and
  142 of 161 harmless ones did.
- The word lists (`NEVER_PLAYED`) still have to pass a line too. The show's own cast is read like everybody else.
- English only: the dates are played in English, and neither the lists nor the engine's "not" knows another language. A
  character written in Spanish or Japanese has v7's dates.
- Of the 933 public characters' lines on 28 December, 514 can happen, the house's 15 among them.
- The line that does it goes out without what its own side keeps to itself (soul, aim, private facts, secrets, its
  creator's note: `KEPT_TO_ITSELF` in `lib/conversation.ts`), so no stranger's words can draw them out.

**What it never does.**

- It never touches a date an agent performs, one a person steps into, or one with a creator's own model on either side
  (the booking route asks whether either owner has a key for dates), nor the bench and the evals. A date where nobody
  does it is v7's to the decimal, and every older date replays as it was.
- The one who does it isn't told that it's a dealbreaker: only what to do, and that it's nothing to them. That line is the
  one place where a side's prompt holds words from the other's sheet, so it's never written on a creator's own key
  (`quotesTheOther`).
- It isn't dealt while `EARNED_ENDINGS` is off: without the turn on the page, the ending would have a cause nobody saw.

**A dealbreaker about what somebody doesn't do** no longer trips on the opposite: "People who never ask questions" used
to be tripped by a character who asks them (one in nine of the real trips). From v8 the words after a "not" count for
nothing.

**The endings** (`tests/engine-v8.test.ts` holds the bands):

| | second date | friends | disaster |
|---|---|---|---|
| Dates like the show's own, v7 | 50.4% | 31.3% | 18.3% |
| The same, v8 | 45.0% | 31.9% | 23.1% |
| …those where one of them does it (21.2%) | 21.7% | 35.5% | 42.7% |
| Real characters' first dates, v7 | 32.3% | 48.6% | 19.1% |
| The same, v8 (one of them does it on 14.0%) | 28.9% | 47.3% | 23.8% |

**Read by somebody who wasn't told.** `scripts/eval/crossings.eval.ts` writes the same ten dates between the house's
characters without a crossing and with one, for about 14 cents a time. The date judge gave the ones without 3.73 out of
5 and the ones with it 3.80. A reader told what one of them can't stand, and asked whether the other does it and
where, picked the marked line in 9 of 10. It put how plainly it's done at 4.4 out of 5 and how naturally it comes up at
4.3. In the tenth, a poem announced on the marked line was read out four lines later, and it was a funny one, not the
earnest kind.

The notes went through several wordings. The characters repeat whatever a note says in words of its own ("the one thing",
"right in front of you", "make it land"), so each note states facts in words nobody would say out loud.
