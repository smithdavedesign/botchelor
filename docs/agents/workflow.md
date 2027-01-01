# Workflow: making a change and shipping it

> Load when: you are about to open, update or merge a pull request, a CI check is red, you add a lint rule, ratchet or
> guardrail, or you touch `.github/workflows/`, `scripts/gate.mjs`, `.oxlintrc.json` or `tools/oxlint/`.
> Skip for: what to test and how tests are built (testing.md); deploys, jobs and env switches (hosting-and-ops.md).

## What it is

Every merge to `main` deploys both DigitalOcean apps and restarts each single instance, so shipping is gated: run
`npm run gate` locally, open a PR, wait for every required CI check, then merge only inside a merge window through
the owner's merge helper. The repo is public. Mistakes that repeat become checks, recorded in
[../../GUARDRAILS.md](../../GUARDRAILS.md).

## Where the code is

| Path | Role |
| --- | --- |
| `scripts/gate.mjs` | `npm run gate`: tsc, oxlint on changed files, the tests touching the change, plus the `ALWAYS` ratchets |
| `.github/workflows/ci.yml` | Required: `typecheck` (tsc, `npm run lint`, i18n fence, persona-ext fence), `test (1/4)`..`(4/4)`, `build`, `e2e`, `e2e-companion-plan`; `main-red`, `main-green` |
| `.github/workflows/pg-races.yml` | Required `pg-races`: `scripts/schema-upgrade-check.mjs` then `tests-pg/` on real Postgres |
| `.github/workflows/clock-ahead.yml` | Weekly, not required: suite at future clocks (testing.md) |
| `.github/workflows/browser-suites.yml` | Weekly, not required: `e2e:after-dark` |
| `.github/workflows/smoke-live.yml` | :07 and :37 hourly and after each deploy: `scripts/smoke-live.mjs` read-only on both hosts |
| `.github/workflows/codeql.yml`, `dependency-review.yml` | Daily CodeQL on main; PRs changing `package*.json` refuse high/critical advisories |
| `.github/workflows/daily-job.yml` | The show's daily job on a GitHub runner (16:03 UTC), never on PRs |
| `.github/workflows/android.yml`, `live-face-*.yml`, `mcp-registry.yml` | Path-triggered builds and publishing |
| `.oxlintrc.json` | Lint config: `correctness` errors, React/Next/TS rules, `anti-slop/*` and `craft/*` plugins |
| `tools/oxlint/anti-slop/` | Vendored plugin (see `UPSTREAM.md`); ignored by lint itself |
| `tools/oxlint/craft/index.ts` | `no-stock-copy` (error), `no-narrating-comment`, `no-raw-colour` (warn) |
| `scripts/persona-ext-fence.mjs` | CI fence for character-request PRs ([../persona-ext.md](../persona-ext.md)) |
| `scripts/switches.mjs` | Regenerates the generated half of [../switches.md](../switches.md); `--check` |
| `tests/shards.mjs`, `tests/shard-times.json`, `scripts/shard-times.mjs` | Shards split by CI file times |

## How it works

```
branch off main (never commit to main)
  -> change + tests (+ translations, + switches doc if a new env name)
  -> npm run gate                       # minutes, one vitest worker
  -> push, open PR with the `agent-written` label
  -> CI: 9 required checks (see below)
  -> bz-merge-when-green.sh <pr> <head-sha>   (owner's Mac, ~/.claude/botchelor-bin/, run in background)
       waits for all required checks green and the next window, then merges that commit
  -> DigitalOcean builds both apps (next build only, no tests); smoke-live runs once both report the commit
```

### `npm run gate` (`scripts/gate.mjs`)

1. Changed files = `git diff --name-only $(git merge-base HEAD origin/main)` plus untracked. `BASE=<ref>` changes the base.
2. `npx tsc --noEmit -p .` over the whole project.
3. `oxlint` on changed `.ts/.tsx/.mts/.mjs/.js/.cjs` files.
4. Vitest (`--maxWorkers=1`) on: changed test files; tests importing a changed module by `@/path`; tests whose source
   names a changed file's path or a `dir/**` folder containing it; and the `ALWAYS` list (dead exports, switches doc,
   person columns, silent-catch budget, clock pins, untested routes, i18n coverage, copied helpers, CSS tokens and
   balance, pause-everything, and others). `tests/gate-always.test.ts` checks every `*-ratchet` and `*-budget` test is
   in that list.
5. Shrinks new screenshots under `docs/screenshots/` if any.

Gate is not the full suite. CI runs that.

### Required checks

GitHub's ruleset for `main` (read with `gh api repos/smithdavedesign/botchelor/rules/branches/main` on 2026-12-28)
requires 9: `typecheck`, `test (1/4)`..`test (4/4)`, `build`, `e2e`, `pg-races`, `e2e-companion-plan`. AGENTS.md
and BUILD.md still say "8" and omit `e2e-companion-plan`; the ruleset is the truth. Branches need not be up to date
with main (`strict` is off), and PR reviews are not required (0 approvals).

### Merge windows

HH:30 to HH:45 UTC at 01, 05, 09, 13, 17 and 21 (since 2026-11-30). A deploy is live by about HH:55, clear of the
:20 lobby job. `BZ_MERGE_NOW=1` skips the wait for an urgent fix only. Never a bare `gh pr merge`.

### A red main

`ci.yml` `main-red` opens or comments on the issue "Main is red", `pg-races.yml` `pg-races-red` on "Main is red (PG
races)" (main deploys anyway). Merges wait while either is open; the workflow's next pass on main closes its own.
Then: merge nothing else; check the live site ([../runbooks/incident.md](../runbooks/incident.md)); fix forward
with a small PR merged with `BZ_MERGE_NOW=1`, or revert the merge in a PR (`git revert -m 1 <sha>`); link the fix on
the issue. The usual cause is two PRs each passing a count-based ratchet alone
(silent-catch budget, i18n counts, dead exports, untested-routes baseline).

## Rules and invariants

- Public repo: no key, password, token, cookie or personal data in code, commits, PRs or issues. Keys come from the
  keychain (`vault/botchelor/<NAME>` via `~/ai-stack/bin/secrets`) into a variable inside the command; never print
  one. Test secrets are built from parts (`tests/helpers.ts` `TEST_SESSION_SECRET`) because GitGuardian scans commits.
  No Stripe secret key or Stripe API call anywhere: `tests/routes.test.ts`.
- Never force-push, rewrite history or delete a branch. If main moved, merge it in.
- Never run `prettier` (no config; it rewraps whole files).
- PRs an agent opens carry the `agent-written` label (AGENTS.md, 2026-12-20).
- Agents spend no money; propose a spend to David with what it buys.
- A new env switch: a line in its feature doc or [../switches.md](../switches.md) (`tests/switches-doc.test.ts`),
  a commented entry in `.do/show.yaml` or `.do/app.yaml`, and `node scripts/switches.mjs`.
- Visible words are translated in the same PR (i18n.md). CI's `tests/i18n-fence.test.ts` runs with `I18N_BASE=HEAD~1`,
  so refreshing `tests/i18n-baseline.json` cannot hide new English.
- A character-request PR (`loop/ext-<issue>-<slug>` branch, or naming a `character-request` issue) may only touch
  `lib/persona-ext/<slug>/`, its registry line and test, and needs `david-approved` on the issue:
  `scripts/persona-ext-fence.mjs`.
- Lint: `npm run lint` is `oxlint --report-unused-disable-directives-severity=error .` over the whole tree; a stale
  disable comment fails it. Errors include `typescript/no-explicit-any`, `nextjs/no-img-element`, hooks rules in
  `.tsx`, `ban-ts-comment` (no `@ts-ignore`/`@ts-nocheck`; `@ts-expect-error` needs a reason), `craft/no-stock-copy`.
  Anti-slop and the other craft rules are warnings: add none, fix the ones in files you touch.
- No dead exports (`tests/dead-exports.test.ts`): an export for a later PR goes in with that PR. Delete code your
  change makes dead.
- New API routes come with a test (`tests/untested-routes.test.ts`, baseline only shrinks).

### Adding a guardrail

A mistake seen twice becomes a lint rule, test, hook or CI step plus a row in GUARDRAILS.md (newest first: date,
what kept happening, the check, where it came from). Promoting a lint warning: fix all its warnings, set it to
`error` in `.oxlintrc.json`, add a row. A new `*-ratchet.test.ts` or `*-budget.test.ts` must also go in
`ALWAYS` in `scripts/gate.mjs`.

## Tests and checks

```bash
npm run gate                     # before every PR
npm run typecheck && npm run lint
npx vitest run --maxWorkers=1 tests/gate-always.test.ts tests/switches-doc.test.ts tests/dead-exports.test.ts
node scripts/switches.mjs --check
I18N_BASE=HEAD~1 npx vitest run tests/i18n-fence.test.ts   # as CI runs it
```

## Gotchas

- CI tests a PR merged with main as it was when the run started; main's own run is the only test of a window's
  combined merges.
- A test shard takes 12 to 19 minutes depending on the runner (2027-01-01; 7 to 12.5 a month before); timeout is 30. The town suite runs in two halves
  (`PART=1`, `PART=2`) with its own deadline; failure screenshots upload as `e2e-town-<part>`.
- `test` shards install zsh for `tests/crowd-run.test.ts`; a missing zsh is a warning, not a failure
  (`scripts/ci/apt-retry.sh`).
- A slow `git clone` hung jobs twice on 2026-12-27; `GIT_HTTP_LOW_SPEED_*` env makes checkout retry.
- A "Vercel" check, if one shows, is ignored: hosting is DigitalOcean since 2026-10-30.
- A change that moves what an e2e step looks for fixes that step in the same PR (`scripts/e2e.mjs` had drifted to
  6 of 34 passing before it became required on 2026-11-21).
- Workflows pin actions by SHA with a version comment; keep that style.

## Related docs

- testing.md, architecture.md, hosting-and-ops.md, i18n.md, database.md
- Deeper: [../../BUILD.md](../../BUILD.md) ("Checks and simulations", "A red main"),
  [../../AGENTS.md](../../AGENTS.md), [../../GUARDRAILS.md](../../GUARDRAILS.md),
  [../../tools/oxlint/anti-slop/UPSTREAM.md](../../tools/oxlint/anti-slop/UPSTREAM.md),
  [../self-improving-loop.md](../self-improving-loop.md), [../persona-ext.md](../persona-ext.md),
  [../runbooks/incident.md](../runbooks/incident.md), [../hosting.md](../hosting.md)
