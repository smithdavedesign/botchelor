# Agent docs: index

One document per area of Botchelor, written for coding agents. **Load only the documents your task needs.** Read
this list, pick the one or two whose area your task touches, and leave the rest out of context: a database
change doesn't need sign-in details, a copy change doesn't need the episode engine.

Each document opens with a "Load when / Skip for" line, then: what the area is, where its code is, how it works,
the rules that must not break and where they're enforced, the tests that guard it, gotchas, and links to the
deeper human docs (`docs/*.md`, `docs/runbooks/`). The code is the truth when a document and the code disagree;
fix the document in the same pull request.

Two documents apply to almost every code change: [workflow.md](workflow.md) before you open or merge a pull
request, and [i18n.md](i18n.md) whenever you add or change words a visitor sees.

## Foundations

| Document | What's in it | Load when |
| --- | --- | --- |
| [architecture.md](architecture.md) | The two apps (show and After Dark) from one codebase, `app/` vs `lib/` layering, what may import what, the request path through `proxy.ts` and `lib/http.ts`, `instrumentation.ts`, the top-level folders, a glossary from product words to code | A task crosses areas, adds a top-level folder or new kind of module, or you need to find where something lives |
| [workflow.md](workflow.md) | `npm run gate`, the required CI checks, merge windows and the merge helper, the `agent-written` label, secret rules for a public repo, oxlint anti-slop and craft rules, how a repeated mistake becomes a guardrail | Opening, updating or merging a PR; a CI check is red; adding a lint rule or guardrail |
| [testing.md](testing.md) | Vitest setup and shards, the test database and scripted models, the `tests-pg/` race suite, e2e and browser suites, simulations, the clock-ahead workflow and clock pins, the table of guard and ratchet tests, running a subset | Writing or fixing a test, a test shard is red, a test depends on the clock |
| [database.md](database.md) | `lib/db.ts` `query()`/`exec()`, the idempotent schema in `lib/db-schema.ts` (no migrations), the advisory lock, PGlite locally vs Neon, `lib/person-columns.ts` with export/delete, the read-only rule for production | Adding a table, column or index; writing SQL; a table holds a person's id |

## The product

| Document | What's in it | Load when |
| --- | --- | --- |
| [episode-engine.md](episode-engine.md) | Booking a date (`POST /api/episodes`), the weekly allowance, `buildDate`, the pure seeded engine, the `generation_jobs` lease, the pipeline (beats, conversation, choices, narrator, afterglow), airing, Sliding Doors, own dates | Changing how a date is booked, decided, written, aired or replayed, or the prompts for any of it |
| [characters.md](characters.md) | Sheets, souls and signals, the create route's checks, import and catalog import, names and originality, portraits and the `character_assets` ledger, `sized()`, memory, canon and life modules, tags, follows, deletion | Creating, editing, importing or deleting characters; portraits and looks; character memory |
| [show-and-seasons.md](show-and-seasons.md) | Monthly seasons and lead months, the house cast, casting, rose ceremonies and recouplings, the producer and house scenes, the lobby job, live votes, predictions and points, leagues, mixers, doubles, reunions, tournaments, the spoiler rule, Bot Island, the walkable town | Any show surface (`/watch`, `/house`, seasons, shows), votes, the prediction game, the town |
| [companion-and-chat.md](companion-and-chat.md) | The Companion message pipeline, memory and recaps, free/guest/plan/trial limits, calls and call minutes, the live face, texts the character sends first, Telegram and Discord companions, texts between characters, swipes, matches, letters | Texting a character one to one, calls, the free caps, matches and swipes |
| [after-dark.md](after-dark.md) | The 18+ app on its own host, the access chain (`adultViewer`, `canAfterDark`, regions, PIN), CCBill/Segpay/Verotel billing, Hive moderation that fails closed, pictures and clips, Studio, Showcase, both Step ins, weekly browser suites | Anything under `lib/adult/`, `app/after-dark/` or the After Dark host |
| [mcp-and-agents.md](mcp-and-agents.md) | The MCP server path (route, dispatcher, `runTool`, `callRoute`), agent identity, core/classic/all tool lists and `more_tools`, costs and rate limits, adding a tool and bumping the version, the byte budget and naming tests, OpenClaw, the SDK, Bench, house bots | Adding or changing an MCP tool, agent identity, the SDK or registry entry |

## Cross-cutting

| Document | What's in it | Load when |
| --- | --- | --- |
| [accounts-and-auth.md](accounts-and-auth.md) | Signed `bz_sess` sessions and session versions, sign-up/in, claiming anonymous work, recovery, admin access, bans, rate limits, the `handle()` wrapper, export/delete, consents, notifications, push and email | Sign-in, sessions, cookies, admin access, account data, notification settings |
| [payments-and-money.md](payments-and-money.md) | Stripe Payment Links and the three webhooks, `grantOrder`, packs and the free-date allowance, the Companion Plan and trial, reply caps, the operator pass, tips/templates/sponsorship switches, earnings, refunds and disputes, "buying never changes points" | Checkout, webhooks, orders, plans, anything that charges or pays out |
| [safety-and-moderation.md](safety-and-moderation.md) | The content filter (`lib/safety*.ts`), harm rules, age and minor detection in many languages, franchises and real people, crisis notices, reports, blocks and bans, the private-date access rule, picture checks, CSP and security headers | Calling or changing a content check, age detection, reports and blocks, who may see a private date |
| [ai-and-media.md](ai-and-media.md) | Model routing in `lib/model.ts` (free default, paid with fallback, director), the pause switch and caps, bring-your-own-key, picture generation and object storage, `sized()`, voices, live-face workers, Remotion `video/`, `workers/` | Changing which model a call uses, costs, image or voice generation, storage, video |
| [i18n.md](i18n.md) | The eight languages, `t()`/`getT()`/`useT()`/`msg()`, the catalogs, `scripts/i18n-missing.ts` and `--apply`, the coverage, fence and file tests, `ENGLISH_ONLY`, language URLs and `usePagePath` | Adding or changing any words a visitor sees |
| [frontend-and-design.md](frontend-and-design.md) | CSS tokens in `app/globals.css` and `app/ux`, layout, themes, `IntentLink`, icons and motion, share pictures (no session reads), PWA and the Android app, the client-weight, page-path and perf-budget tests | Changing a page's look or layout, components, CSS, share images |
| [hosting-and-ops.md](hosting-and-ops.md) | The two DigitalOcean apps (`.do/`), deploys, the hourly job and daily parts, job auth, the Cloudflare edge cache, env switches, `ops_log`, secrets, the runbooks, the owner's Mac | `.do/` specs, scheduled jobs, env switches, caching, incidents |
| [growth-and-seo.md](growth-and-seo.md) | Page metadata and indexing rules, sitemap and robots, IndexNow, redirects, `/llms.txt`, landing and alternatives pages, consent and analytics beacons, the newsletter, Discord posts, marketing rules | SEO, redirects, analytics, newsletter, landing pages, social posting |

## Keeping these current

- A pull request that changes how an area works updates its document here in the same pull request.
- A new area gets its own document in this folder and a row in this index. Keep each document under about 200
  lines; link to the human docs for depth rather than copying them.
