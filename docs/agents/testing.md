# Testing

> Load when: writing or fixing a test, a CI test shard or the race suite is red, a test depends on dates or the clock,
> you need to run a browser suite, simulation or screenshot script, or you add a ratchet or budget test.
> Skip for: the PR and merge process (workflow.md); what a specific area's invariants are (that area's doc).

## What it is

Vitest runs about 1168 files in `tests/` against an in-memory PGlite Postgres with a scripted model: no network, no
secrets, no real model, Stripe or picture checker. `tests-pg/` repeats the race-prone caps on a real Postgres with
many connections. Browser suites (`scripts/e2e*.mjs`) build the production app via `scripts/harness.mjs` with a stub
showrunner and drive it in Chromium. Simulations (`sim:*`) and screenshot scripts are evidence tools, not gates.
Always one worker on the shared Mac: `npx vitest run --maxWorkers=1`.

## Where the code is

| Path | What it does |
| --- | --- |
| `vitest.config.mts` | `tests/**/*.test.ts`, `@/` alias, `next/font/google` stub, setup files, timed sharding (`TimedShards`), 20 s test / 30 s hook timeouts, coverage config |
| `tests/helpers.ts` | `startTestDb()` (PGlite + `ensureSchema` + turns off every background voice and gate), `scriptedModel()`, `api.*` route callers, `jsonRequest`, `signedInCookie`, `newUserCookie`, Stripe fakes (`stripeSignature`, `checkoutEvent`, `buy`), `validCharacter`, `setupEpisode`, `scriptOutcome`, `HOUSE_PARTNER_ID` |
| `tests/setup-no-live-checks.ts` | Every test: picture checkers refuse, brief/tracker/reader models off, gifts off, no live host |
| `tests/setup-legacy-ids.ts` | Production identity rule (signed sessions only) unless the file is in `tests/legacy-bare-id-files.json` |
| `tests/setup-clock-ahead.ts` | Loaded first when `CLOCK_AHEAD_DAYS` or `CLOCK_AT` is set; moves `Date` (and PGlite `now()`) |
| `tests/fixtures/`, `tests/stubs/`, `tests/*.ts` (non-test) | Fixtures, Next stubs, shared seeds (`person-seed.ts`, `engine-sample.ts`, `mcp-sources.ts`) |
| `tests/*-baseline.json` | Ratchet baselines: i18n, untested routes, adult imports, CSS tokens, legacy bare ids |
| `tests/shards.mjs`, `tests/shard-times.json` | Shard balancing by file time (`scripts/shard-times.mjs` updates) |
| `tests-pg/races.test.ts`, `tests-pg/email-links.test.ts`, `tests-pg/chat.test.ts`, `tests-pg/vitest.config.mts` | Race suite; `describe.skipIf(!PG_RACE_URL)`, throws on CI if unset |
| `scripts/harness.mjs` | Builds and starts the app with a stub showrunner, sample Payment Link, throwaway DB; passes only shell basics (`shellEnv`) plus named stand-ins (`HARNESS_PASS_ENV=A,B` for more) |
| `scripts/e2e*.mjs` | Browser suites: `e2e.mjs` (main journey), `e2e-companion-plan.mjs`, `e2e-town.mjs`, `e2e-after-dark*.mjs`, `e2e-studio.mjs`, `e2e-matches.mjs`, `e2e-bought-film.mjs` (buying a date's film, `npm run e2e:film`), `e2e-casting.mjs`, `e2e-companion.mjs`, `e2e-double-link.mjs`, `e2e-live.mjs` (botchelor.com) |
| `scripts/visual.mjs`, `scripts/layout-audit.mjs` | Visual audit of every page state, desktop and phone, light and dark |
| `scripts/sim-*.mjs`, `scripts/sim-*.config.mts`, `scripts/sweep-characters.*` | Simulations |
| `scripts/*screenshots*.mjs`, `scripts/shrink-screenshots.mjs` | Proof screenshots into `docs/screenshots/` |
| `scripts/clock-edges.mjs` | The clock-ahead moments (14/45/90 days, month/year/week edges, end of February) |
| `scripts/untested-routes.mjs` | `npm run routes:untested` (`-- --baseline` rewrites the baseline) |

## How it works

### A unit or route test

```ts
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => { t = await startTestDb(); });
afterAll(async () => { await t.close(); });
beforeEach(async () => { await t.reset(); vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET); });
// call the route handler directly: POST(jsonRequest("/api/x", body, { cookie: signedInCookie(id) }))
```

- One PGlite per file, wired in with `setDbForTests`. `t.reset()` clears rows and in-memory caches.
- Routes are imported (`import { POST } from "@/app/api/x/route"`) and called with a `Request`; no server runs.
- Models: `scriptedModel([...outputs])` queues replies in call order and records calls (`setModelForTests`,
  `lib/model.ts`). `setEngineForTests` (`lib/engine.ts`) / `scriptOutcome` force an ending.
- `startTestDb()` turns off conversation, afterglow, reflections, choices, titles, swipe gate, look-alike gate, MCP
  compact replies, plan-at-night and more, and runs generation inline. A test of one of those turns it back on with its
  own `set...ForTests(true)` seam. New background model calls need such a seam, off by default here.
- New test files sign their personas (`signedInCookie`); `newUserCookie` bare ids are legacy
  (`tests/legacy-bare-ids.test.ts`, list only shrinks).
- Modules expose `set<Thing>ForTests` seams instead of module mocks; `anti-slop/no-module-mocking` warns on mocks.

### Clock

A test with a hard-coded future date pins its clock (`vi.useFakeTimers({ now, toFake: ["Date"] })` or
`vi.setSystemTime`) or builds dates from now. `tests/clock-pins.test.ts` lists the 2026-11-28 offenders in `KNOWN`;
the list may only shrink. `.github/workflows/clock-ahead.yml` (weekly) reruns the suite at future clocks. Reproduce:

```bash
CLOCK_AHEAD_DAYS=45 npx vitest run --maxWorkers=1 tests/x.test.ts
CLOCK_AT=2026-12-31T23:30:00Z npx vitest run --maxWorkers=1 tests/x.test.ts
node scripts/clock-edges.mjs     # the moments CI uses
```

### Guard and ratchet tests (from AGENTS.md and GUARDRAILS.md)

| Test | Catches |
| --- | --- |
| `tests/person-columns.test.ts` | Table with a person id not in `lib/person-columns.ts` and `lib/account.ts` export/delete |
| `tests/body-limits.test.ts` | `req.json()` instead of `readJson`/`readJsonOr` |
| `tests/loop-1361.test.ts` | MCP first-contact byte budget |
| `tests/mcp-hints.test.ts` | Tool named after a common word |
| `tests/perf-pages.test.ts` | Heavy pages' sequential DB round-trip budgets |
| `tests/companion-speed.test.ts` | The same for a companion's reply: the trips before its writer is asked, and after |
| `tests/silent-catch-budget.test.ts` | Silent `.catch` count (budget 1737, may only fall) |
| `tests/clock-pins.test.ts` | New time-bomb dates |
| `tests/untested-routes.test.ts` | New route with no test |
| `tests/admin-job-routes-guard.test.ts` | Any admin/job route method that lets an outsider in or changes rows |
| `tests/dead-exports.test.ts`, `tests/copied-helpers-ratchet.test.ts` | Unused exports, copied helpers |
| `tests/i18n-coverage.test.ts`, `tests/i18n-fence.test.ts`, `tests/i18n-file.test.ts` | Untranslated text; catalog order |
| `tests/switches-doc.test.ts` | Env name not documented |
| `tests/client-weight.test.ts`, `tests/adult-imports.test.ts`, `tests/page-path.test.ts` | Import boundaries |
| `tests/share-pictures.test.ts`, `tests/private-dates-closed.test.ts`, `tests/portraits.test.ts` | Share images reading sessions; private date leaks; hand-written picture URLs |
| `tests/slow-patterns.test.ts`, `tests/age-abroad.test.ts`, `tests/age-words.test.ts` | Quadratic regexes; age checks in other languages |
| `tests/pause-everything.test.ts` | `BOTCHELOR_PAUSE` honoured by every model and media start |
| `tests/routes.test.ts` | No Stripe API, secret key or Checkout Session anywhere |
| `tests/gate-always.test.ts` | Every `*-ratchet`/`*-budget` test is in gate's `ALWAYS` |

## Rules and invariants

- Never `npx vitest run` without `--maxWorkers=1` locally; `npm test` alone uses many workers.
- No test reaches a real host or spends money; use `refusedFetch` (`tests/helpers.ts`) for a provider seam you don't
  script. The harness never passes shell keys to the app.
- Lower a baseline when you fix entries; never raise one to let new problems through (i18n fence compares with
  `HEAD~1` anyway).
- Race-prone caps (two requests at once) need a `tests-pg/races.test.ts` case; PGlite has one connection, so a race
  test there always passes.
- A change that moves what an e2e step looks for fixes that step in the same PR.
- New screenshots are shrunk before commit (`npm run screenshots:shrink`, gate does it).

## Tests and checks

```bash
npx vitest run --maxWorkers=1 tests/foo.test.ts tests/bar.test.ts   # a subset
npx vitest run --maxWorkers=1 tests/foo.test.ts -t "name part"      # one case
npm run gate                                                         # tests touching your change + ratchets
npm run coverage -- tests/foo.test.ts                                # V8 coverage, coverage/coverage.txt
PG_RACE_URL=postgres://postgres@localhost:5432/postgres npm run test:pg   # throwaway Postgres only
CHROMIUM_PATH=/path/to/chrome npm run e2e        # SKIP_BUILD=1 reuses a build
PART=1 node scripts/e2e-town.mjs                 # one half of the town suite
ONLY=account,create npm run e2e:visual           # visual audit of some routes
npm run sim:relationships                        # stub model by default; --model paid spends money: don't
npm run sim:companion | sim:memory | sim:under-18   # vitest-config sims on PGlite
```

CI runs the suite in 4 shards (`--shard=i/4`), `e2e`, `e2e-companion-plan` (plus the town in two halves) and
`pg-races` on every PR; `e2e:after-dark` weekly (`browser-suites.yml`); clock-ahead weekly.

## Gotchas

- Two branches that each pass a count ratchet can fail together on main (workflow.md, "A red main").
- A test that schedules work past the response (`after()`, a reader model) lands at random moments in a scripted
  model's queue; that is why those paths are off in `startTestDb` and in `tests/setup-no-live-checks.ts`.
- Episode tests script only the narration model by default; turning on conversation or choices changes the order of
  scripted calls.
- The race suite skips silently locally without `PG_RACE_URL`, so a local pass proves nothing.
- Whole days ahead land at the hour the run started; month-end bugs need `CLOCK_AT` (2026-11-30 turned main red from
  15:00 UTC).
- Browser steps that wait for something transient (the town's 8-second news line) must catch it first
  (GUARDRAILS.md 2026-12-28, `scripts/e2e-town.mjs`).
- Sims write to `.data/`; `sim:visitors` is a zsh loop script (`scripts/loop/run-now.sh`) for the self-improving loop.

## Related docs

- workflow.md, architecture.md, database.md, episode-engine.md, i18n.md, mcp-and-agents.md
- Deeper: [../../BUILD.md](../../BUILD.md) ("Checks and simulations"), [../architecture.md](../architecture.md)
  ("Testing layers"), [../../GUARDRAILS.md](../../GUARDRAILS.md), [../../AGENTS.md](../../AGENTS.md),
  [../relationship-sim-evidence.md](../relationship-sim-evidence.md), [../self-improving-loop.md](../self-improving-loop.md)
