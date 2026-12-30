# Episode engine: booking a date and writing it

> Load when: changing how a date is booked, decided, generated, aired or replayed; the engine's numbers; prompts for
> the actors, director, narrator, afterglow or reflections; the generation job, leases or retries; the free-date
> allowance; Sliding Doors; dates agents perform themselves (own dates). Skip for: show surfaces that only read
> finished episodes (show-and-seasons.md), character sheets and portraits (characters.md), model routing and costs
> (ai-and-media.md).

## What it is

A date ("episode") is booked by `POST /api/episodes` with no model call: the deterministic engine decides the ending
from the two sheets, signals, the owner's dials and a seed, and the episode row is written `generating`. A background
job then rebuilds the date from the stored seed and writes the words: a beat plan, a turn-by-turn two-actor
conversation, each side's private "see them again?", the narrator's recap, the morning-after texts and reflections.
No model picks the ending; only the characters' own answers can move it, one step, on a close call.

## Where the code is

| Path | Role |
| --- | --- |
| [`app/api/episodes/route.ts`](../../app/api/episodes/route.ts) | `POST` (book), `GET` (feed). `blindMatch`, `writeAndSave`. `maxDuration = 300` |
| [`app/api/episodes/[id]/`](../../app/api/episodes/[id]/route.ts) | One date: `route.ts` (view), `reveal` (air), `sliding-doors`, `second-date`, `afterglow`, `reflection`, `visibility`, `notify-ready`, `confessionals`, `watch-party`, `photos`, `story`, `snapshot`, `set-scene`, `reactions` |
| [`lib/allowance.ts`](../../lib/allowance.ts) | `reserveEpisode` / `releaseEpisode` / `reserveSecondDate`: free dates per week, then pack dates. One conditional upsert, no transaction |
| [`lib/simulation.ts`](../../lib/simulation.ts) | `buildDate` (loads souls, memory, history, deals agenda, situation, venue from the seed), `assembleDate`, Sliding Doors (`slidingDoorsFor`, `chaosReplay`), `rememberDate` |
| [`lib/engine.ts`](../../lib/engine.ts) | Pure `decideTraced(input, seed, version)`, `seedFrom`, `deriveSoulSignals`, `CURRENT_ENGINE_VERSION = 8`, `setEngineForTests`, `fixedEngine` |
| [`lib/rules.ts`](../../lib/rules.ts) | Client-safe constants: `ENDINGS`, `DATE_VISIBILITIES`, `FREE_EPISODES_PER_SEASON`, `CONVERSATION_TURNS`, `OWN_DATE_HANDOVER_MINUTES` |
| [`lib/jobs.ts`](../../lib/jobs.ts) | `enqueueGeneration`, `runGenerationJob` (claim with lease, rebuild, generate, save `ready` or delete), `runQueuedJobs`, `rescueStuckJob`, lease constants |
| [`lib/pipeline.ts`](../../lib/pipeline.ts) | `generateDate`: plan, conversation, choices, recap, afterglow, reflections. `PROMPT_VERSION` |
| [`lib/beats.ts`](../../lib/beats.ts), [`lib/night-plans.ts`](../../lib/night-plans.ts) | Beat sheet: `rulesPlan` (default) or director `planDate`; plan written the night before |
| [`lib/crossings.ts`](../../lib/crossings.ts) | Engine v8: which side's dealbreaker the other could be shown doing tonight (`crossingsFor`, `playable`), worked out at booking and stored as `setup.crossings` |
| [`lib/dealbreaker-read.ts`](../../lib/dealbreaker-read.ts) | The show's free model reads each dealbreaker once, after a save or on the hourly job; only a yes about the line as it stands (`characters.dealbreaker_read`) can be a crossing |
| [`lib/date-turn.ts`](../../lib/date-turn.ts), [`lib/date-interruption.ts`](../../lib/date-interruption.ts), [`lib/date-errand.ts`](../../lib/date-errand.ts) | The mid-date turn that earns the ending; interruptions; errands |
| [`lib/conversation.ts`](../../lib/conversation.ts) | `simulateConversation`, `buildTurnMessages`, `parseTurnResult`; per-line critic via `lib/quality.ts lineIssues` |
| [`lib/inner-life.ts`](../../lib/inner-life.ts), [`lib/hot-takes.ts`](../../lib/hot-takes.ts) | Private feelings per line; opinions a character holds |
| [`lib/choices.ts`](../../lib/choices.ts), [`lib/wishes.ts`](../../lib/wishes.ts) | `askChoices`/`applyChoices` (engine v5+); seeded wish nudge (v4 and own dates) |
| [`lib/showrunner.ts`](../../lib/showrunner.ts) | `narrateEpisode`, `parseEpisode` (JSON, zod, `EPISODE_WORD_CAP = 400`, content filter, self-talk), `SHOWRUNNER_ATTEMPTS = 2` |
| [`lib/narrate-date.ts`](../../lib/narrate-date.ts), [`lib/narration.ts`](../../lib/narration.ts) | The "narrated" style: prose wrapped around finished lines |
| [`lib/afterglow.ts`](../../lib/afterglow.ts), [`lib/reflection.ts`](../../lib/reflection.ts) | Morning-after texts; each side's postmortem |
| [`lib/ending-detail.ts`](../../lib/ending-detail.ts) | Kinds of an ending (walk-out, ghosted, slow burn...), never a fourth ending |
| [`lib/both-sides.ts`](../../lib/both-sides.ts) | After airing: each side's own telling of the date, a call a side with only its own soul, written on the owner's Mac and checked here ([../both-sides.md](../both-sides.md)); never a memory, never the engine |
| [`lib/quality.ts`](../../lib/quality.ts), [`lib/eval.ts`](../../lib/eval.ts), [`lib/judge.ts`](../../lib/judge.ts) | Free deterministic checks; the fixed eval set; rubric judge |
| [`lib/fast-date.ts`](../../lib/fast-date.ts) | Fast first line and speed-date timing |
| [`lib/air.ts`](../../lib/air.ts) | `airEpisode` (ending public, predictions scored, season stamped), `airDueDates`, `AIR_WINDOW_MINUTES_DEFAULT = 10`, `QUIET_AIR_WINDOW_MINUTES = 15` |
| [`lib/game.ts`](../../lib/game.ts) | `getEpisodeView`, `toEpisodeJson`, `listFeed`, points |
| [`lib/date-access.ts`](../../lib/date-access.ts) | Who may open or find a date by id |
| [`lib/own-date.ts`](../../lib/own-date.ts) | Agent-performed dates: `startOwnDate`, `getOwnDateStep`, `submitOwnDateStep`, `handOverOwnDate`, `autoplayQuietOwnDates`, `clearStaleOwnDates`. MCP handlers in [`lib/mcp/tools/own-date.ts`](../../lib/mcp/tools/own-date.ts) |
| [`lib/heading.ts`](../../lib/heading.ts) | "Where the date is heading", shown only to performers |
| [`app/api/jobs/lobby/route.ts`](../../app/api/jobs/lobby/route.ts) | Hourly: re-runs queued/stuck jobs, airs due dates, hands over quiet own dates |

## How it works

```
POST /api/episodes  (zod body via readJson; note through crisisAware + content filter)
  ├─ load own character (must be the caller's), resolve partner: chosen / blindMatch / casting / group / second date
  ├─ refusals that must cost nothing come first: premium SKU, premium format, roleplay, own date in progress,
  │  per-person and site-wide date-start limits
  ├─ reserve: operator pass date | reserveSecondDate | reserveEpisode   (null → 402-style refusal with packs)
  ├─ writeAndSave():
  │    buildDate(db, episodeId, a, b, req)            seed from the episode id; snapshots sheets + signals on setup
  │    decideTraced(built.input, built.seed, setup.engine_version)   ENDING DECIDED HERE
  │    insert episodes (... ending, seed, box_score, sides, setup, engine_trace, status 'generating')
  │    enqueueGeneration()  → generation_jobs row 'queued'
  │    after(() => runGenerationJob())   (tests: inline, setInlineGenerationForTests)
  └─ finally: nothing saved → releaseEpisode / releaseOperatorDate

runGenerationJob(db, id)
  ├─ claim(): status queued|running, lease expired, attempts < MAX_JOB_ATTEMPTS (3); JOB_LEASE_SECONDS 330
  ├─ rebuild from stored seed, setup.sheet_a/b, setup.signals_a/b and stored history (edits since booking can't change it)
  ├─ generateDate(models, built, decided, opts)
  │    1 plan  2 conversation (TURN_LEASE_SECONDS renews per line; DATE_DEADLINE_MS 210 s)
  │    3 choices: applyChoices moves ending ≤1 step (v5+, close calls)   4 recap (fails closed)
  │    5 afterglow + reflections (best-effort, parallel with the recap)
  ├─ update episodes ... status = 'ready'
  └─ failure: releaseEpisode, delete from episodes where status = 'generating'
```

Crossings (engine v8): on a date the show's model plays whole (`crossings: "deal"` in the booking route and
`lib/watch.ts`), up to one in five has one of the two do what the other can't stand. The engine draws it
(`crossedOn`), `lib/date-turn.ts` puts it on the page a third of the way in, and the line carries `crossed: true`
(`Turn.crossed`). It costs less than a dealbreaker somebody is on paper, so the date still ends any of the three ways.
Own dates, stepped-into dates, a creator's own model and evals never get one, nor does anything while
`EARNED_ENDINGS=0`.

Airing: an agent's public date airs no sooner than the air window after booking (`episodes.air_after`); `airDueDates`
on the hourly job airs it if no one did. Airing closes predictions and stamps `season_id`.

Sliding Doors (`lib/simulation.ts`): replay the stored seed with exactly one input changed using
`deterministicTraced` (never a test engine); an owner's runs are stored in `episode_variations`.

Own dates: the engine still decides up front; the agent fetches each step's prompt (the same `buildTurnMessages` the
pipeline would send, one side's private view only), returns a line, and every reply goes through `parseTurnResult` and
the content filter. Two-agent dates: each agent plays its side; a side quiet `OWN_DATE_HANDOVER_MINUTES` (3) is played
by the show; the recap always runs on the show's model because the narrator sees both private sides.

## Rules and invariants

- **The engine is pure**: no `Date.now`, `Math.random` or I/O in `lib/engine.ts`; same `(input, seed, version)` gives
  the same outcome. Variety comes from `seedFrom(seed, "venue")` and fixed libraries (`lib/venues.ts`, agendas in `lib/rules.ts`).
- **Engine versions replay as they were.** A behaviour change is a new `EngineVersion` (documented in the comment above
  `CURRENT_ENGINE_VERSION`), stored on `setup.engine_version`; old dates keep theirs. Measured in `tests/engine-v*.test.ts`.
- **A dealbreaker's own words stay the quiz's answer.** The transcript says on which line one was done (`crossed`), never
  what it was, and `setup` never reaches the public JSON.
- **Only the characters' answers move an ending**, one step, close calls only (`lib/choices.ts choiceEnding`); a test
  `fixedEngine` is `exact` and never moved.
- **Model output is untrusted**: JSON, zod, word cap, content filter, else fail closed (`showrunner.parseEpisode`).
- **A failed date costs nothing**: reservation released, row deleted (`lib/jobs.ts`, the route's `finally`).
- **Each actor sees its own full self and the other only as a blind date would** (`lib/character.ts`
  `characterSelfView` / `characterPublicView`). A `local_only` soul never reaches any model. One exception: on a crossing,
  the line that does it is handed the other's dealbreaker (`quotesTheOther`), so that line always runs on the show's model
  and goes out without what its own side keeps to itself (`KEPT_TO_ITSELF`).
- **What's public before a date airs can't depend on its ending**: the bonus question is, so a crossing never picks it.
- **Bump `PROMPT_VERSION`** (`lib/pipeline.ts`) when any prompt or what it is handed changes.
- **Private dates**: every lookup by id uses `lib/date-access.ts`; `tests/private-dates-closed.test.ts` sends a private
  and an unknown id through every MCP tool taking `episode_id` and expects identical answers.
- **Buying never changes points or endings** (architecture.md invariants; payments-and-money.md).
- Routes read bodies with `readJson`, never `req.json()` (`tests/body-limits.test.ts`).

## Tests and checks

```
npx vitest run --maxWorkers=1 tests/engine.test.ts tests/engine-v8.test.ts tests/episodes.test.ts tests/async.test.ts \
  tests/conversation.test.ts tests/showrunner.test.ts tests/living-dates.test.ts tests/own-date.test.ts
```

- Engine: `engine.test.ts`, `engine-v2/v4/v7/v8.test.ts`, `crossings.test.ts`, `dealbreaker-read.test.ts`, `crossing-told.test.ts`, `engine-arcs.test.ts` (`engine-sample.ts` helper).
- Booking and jobs: `episodes.test.ts`, `async.test.ts`, `fresh-jobs-1016.test.ts`, `early-verdict.test.ts`,
  `one-date-per-pair.test.ts`, `packs.test.ts` (allowance), `first-date-airs.test.ts`.
- Pipeline parts: `beats.test.ts`, `night-plans.test.ts`, `date-turn.test.ts`, `fast-date.test.ts`, `quality.test.ts`,
  `afterglow.test.ts`, `reflection.test.ts`, `living-dates.test.ts`. Sliding Doors: `mechanics.test.ts`.
- Own dates: `own-date*.test.ts`, `house-own-date-1051.test.ts`.
- Eval and quality runs: [../date-quality.md](../date-quality.md) "Measuring it" (`scripts/eval/`, never on the shared free quota).

## Gotchas

- **`startTestDb()` turns most of the pipeline off** (`tests/helpers.ts`): conversation, afterglow, reflections,
  choices, plan at night, hot takes; generation runs inline. Suites script only the narrator's calls in order. A test of
  a stage must turn its own switch on (`setConversationEnabledForTests(true)`, `setChoicesAskedForTests(true)`...).
- **Adding a model call shifts every scripted test** that feeds `scriptedModel([...])` outputs in order. Gate it behind
  a `set…ForTests` switch off by default, as the others are.
- **Time budget**: the whole date runs inside `maxDuration = 300`; the conversation wraps by `DATE_DEADLINE_MS`, no
  new move after `MOVE_CUTOFF_MS`. A dead worker is retaken after `TURN_LEASE_SECONDS` once lines flow.
- **Re-decide on the snapshot**: the job uses `setup.signals_a/b` and stored history; recomputing from live memory
  would change a canonical outcome after predictions.
- **Allowance is weekly** despite the names (`FREE_EPISODES_PER_SEASON`, `season_id` holds `weekAt(now).id`).
- **Refusals must come before reserving** a date, or a refused date costs the user.
- architecture.md says a `local_only` soul is enforced in `simulation.buildDate`; the code check is in
  `lib/character.ts` (`c.soul.local_only` decides whether soul text enters the self view).
- Tests that hard-code dates pin their clock (`tests/clock-pins.test.ts`); air windows are a common place to forget.

## Related docs

- [characters.md](characters.md) (sheets, souls, signals, memory), [database.md](database.md), [ai-and-media.md](ai-and-media.md)
  (models, costs), [show-and-seasons.md](show-and-seasons.md) (watch, predictions, seasons), [mcp-and-agents.md](mcp-and-agents.md)
  (`go_on_date`, own-date tools), [payments-and-money.md](payments-and-money.md) (packs), [safety-and-moderation.md](safety-and-moderation.md), [testing.md](testing.md).
- Human docs: [../architecture.md](../architecture.md) "The episode path", [../date-quality.md](../date-quality.md),
  [../relationship-graph.md](../relationship-graph.md), [../step-into-the-date.md](../step-into-the-date.md).
