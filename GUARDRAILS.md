# Guardrails

When the same mistake shows up twice (in review, in a failed build, in an incident), it becomes a check here
instead of a comment: a lint rule, a test, a hook or a CI step. Anything a linter, type checker or automated check
can catch, we let it catch. (From the No AI Slop Manifesto, adopted 2026-12-20.)

Add one line per guardrail, newest first: date, what kept happening, the check that now catches it, and where it
came from (PR, build log or incident).

| Date | What kept happening | Check that catches it now | Came from |
| --- | --- | --- | --- |
| 2026-12-28 | A clone on a GitHub machine stopped without an error, and the job sat in it until its time limit: three required checks in two days, each a pull request that missed its merge window | `tests/workflows.test.ts`: every clone in `ci.yml` and `pg-races.yml` has a two-minute limit and a second step that starts a fresh one | CI runs of 12-27 and 12-28 |
| 2026-12-28 | Every translated string a browser component shows was in every page, so each new one made all of them heavier: the German home page had grown to four times the English one's weight | `scripts/e2e.mjs`: a page in another language weighs about what the English one does. The words are a file of their own (`tests/words-file.test.ts`, [docs/i18n.md](docs/i18n.md) "How the words reach the browser") | page weights measured on the live site |
| 2026-12-28 | A check that reads English said yes to a short line in another language, because the line was too short to name one ("Elle a 15 ans", "15歳です"): sheets in October, chats on 12-27, this one in After Dark too | `tests/age-abroad.test.ts`: such a line is translated on the show and refused After Dark, in the site's languages and thirteen more; `tests/age-words.test.ts` has the ways to be a minor without an age | Trying a few words of each language on both checks |
| 2026-12-28 | A small picture's address written by hand (the character's page twice, Discord's cards, the Studio's picker): a change to how copies are cut would have passed those by | `tests/portraits.test.ts`: only `lib/portraits.ts` (`sized`) writes one | the pull request that stopped cutting heads off |
| 2026-12-28 | A rule kept only in a document was broken: "none of the share pictures reads the visitor's session", because Cloudflare keeps them an hour for everyone. The date's snapshot did, so an owner's visit could leave a private character's face at a public address | `tests/share-pictures.test.ts`: no picture under `/api/og/`, no `opengraph-image` and no `.png` route may read the session, a cookie, a header or the visitor's language | a review of what a stranger can read |
| 2026-12-28 | Each lookup by a date's id wrote its own rule for who may see it, and a dozen forgot private dates, so a stranger could tell one was there, open it by its first six letters or read who was on it | `lib/date-access.ts` holds the rule; `tests/private-dates-closed.test.ts` sends a private date's id and an unknown one through every MCP tool that takes an `episode_id` and expects the same words | a review of what a stranger can read |
| 2026-12-28 | A browser step looked for something that goes away by itself (the town's line of news, 8 seconds) only after its own slower looks, so a busy runner failed it: three times in three days, twice in pull requests that hadn't touched the news | `scripts/e2e-town.mjs`: the page itself catches the first line as it comes up and puts the keys on it, which holds it, before the step's first walk; a 9-second stall there no longer fails it | #3046 and #3051's CI |
| 2026-12-27 | Any two branches that added translations conflicted: each put its strings on the same last lines of the seven catalogs | `tests/i18n-file.test.ts`: the catalogs are as `scripts/i18n-missing.ts` writes them, a new string beside its nearest in the alphabet, and two branches that add strings merge clean | seven conflicts in every merge of the week |
| 2026-12-27 | Components that go by address (`/watch`) missed the same page at its language's address (`/de/watch`): no menu marked it as current, the season's strip was missing there | `tests/page-path.test.ts`: only the components it lists, each with why, may read Next's `usePathname`; the rest use `app/usePagePath.ts` | a browser walk of the German /import |
| 2026-12-27 | A browser component took a constant from a module that reaches Node's `crypto`, so its page carried a 450 KB stand-in for it (/import for a month, and the After Dark settings) | `tests/client-weight.test.ts`: no client component's imports reach one of Node's own modules | The browser walk before the export reader's pull request |
| 2026-12-27 | A pattern that starts again from every place in a long run of one character (`x+$`, `a.*b`, `\s*(.*)$`), so its time grows with the square of the text or faster: one message of 5 to 62 KB could hold an app, which is one Node process, for 5 to 67 s | `tests/slow-patterns.test.ts`: every check `lib/safety.ts` exports, the importer and the real MCP route on the longest text they read, one repeated thing at a time, each in under a second of processor time | The first, in the importer, was fixed in #3026; three searches of the code found the rest |
| 2026-12-20 | Generic AI output: `@ts-ignore` instead of a fix, stock marketing copy, comments that restate the code, colours typed inline instead of the tokens | `typescript/ban-ts-comment` and `craft/no-stock-copy` at `error`; `craft/no-narrating-comment` and `craft/no-raw-colour` at `warn` (`tools/oxlint/craft`) | AI factory upgrade spec, second round |
| 2026-12-20 | Low-evidence TypeScript from agents: chained `as` casts, `unknown` escape hatches, module mocks, quadratic reducers | anti-slop Oxlint rules (`tools/oxlint/anti-slop`), at `warn` for now | AI factory upgrade spec |

Existing checks that already work this way are listed in `AGENTS.md` under "Tests that catch new work".

## Promoting a warning to an error

1. Fix the warnings for one rule (`npm run lint` lists them).
2. Change that rule to `error` in `.oxlintrc.json`.
3. Add a row above.
