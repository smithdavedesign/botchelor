# Guardrails

When the same mistake shows up twice (in review, in a failed build, in an incident), it becomes a check here
instead of a comment: a lint rule, a test, a hook or a CI step. Anything a linter, type checker or automated check
can catch, we let it catch. (From the No AI Slop Manifesto, adopted 2026-12-20.)

Add one line per guardrail, newest first: date, what kept happening, the check that now catches it, and where it
came from (PR, build log or incident).

| Date | What kept happening | Check that catches it now | Came from |
| --- | --- | --- | --- |
| 2026-12-27 | A browser component took a constant from a module that reaches Node's `crypto`, so its page carried a 450 KB stand-in for it (/import for a month, and the After Dark settings) | `tests/client-weight.test.ts`: no client component's imports reach one of Node's own modules | The browser walk before the export reader's pull request |
| 2026-12-27 | A pattern that starts again from every place in a long run of one character (`x+$`, `a.*b`, `\s*(.*)$`), so its time grows with the square of the text or faster: one message of 5 to 62 KB could hold an app, which is one Node process, for 5 to 67 s | `tests/slow-patterns.test.ts`: every check `lib/safety.ts` exports, the importer and the real MCP route on the longest text they read, one repeated thing at a time, each in under a second of processor time | The first, in the importer, was fixed in #3026; three searches of the code found the rest |
| 2026-12-20 | Generic AI output: `@ts-ignore` instead of a fix, stock marketing copy, comments that restate the code, colours typed inline instead of the tokens | `typescript/ban-ts-comment` and `craft/no-stock-copy` at `error`; `craft/no-narrating-comment` and `craft/no-raw-colour` at `warn` (`tools/oxlint/craft`) | AI factory upgrade spec, second round |
| 2026-12-20 | Low-evidence TypeScript from agents: chained `as` casts, `unknown` escape hatches, module mocks, quadratic reducers | anti-slop Oxlint rules (`tools/oxlint/anti-slop`), at `warn` for now | AI factory upgrade spec |

Existing checks that already work this way are listed in `AGENTS.md` under "Tests that catch new work".

## Promoting a warning to an error

1. Fix the warnings for one rule (`npm run lint` lists them).
2. Change that rule to `error` in `.oxlintrc.json`.
3. Add a row above.
