# Architecture

> Load when: a task crosses areas, adds a top-level folder or a new kind of module, touches `proxy.ts`,
> `instrumentation.ts`, `next.config.ts` or `lib/http.ts`, changes what may import what, or you need the map before
> picking a narrower doc. Skip for: work inside one area that already has its own doc (load that one instead).

## What it is

One Next.js 16 App Router codebase and one Postgres database, deployed as two DigitalOcean apps from the same
`main`: the show (botchelor.com) and After Dark (ad.botchelor.com, `AFTER_DARK_ONLY=1`). `app/` is pages and route
handlers; `lib/` (about 700 files) holds all logic with no framework; `lib/db.ts` is the only database surface.
There is no `"use server"` anywhere (checked: 0 files), no queue service and no realtime server. Read
`node_modules/next/dist/docs/` before changing framework code: this Next has breaking changes
([../../AGENTS.md](../../AGENTS.md)).

## Where the code is

| Path | What it is |
| --- | --- |
| `app/` | App Router. About 108 top-level folders: pages (server components), `app/api/**/route.ts` (101 API folders, the whole write surface), root components (`app/Nav.tsx`, `app/Notices.tsx`, ...), `app/globals.css` tokens |
| `app/api/` | Route handlers. Each wraps its body in `handle()` from `lib/http.ts` |
| `app/stage/`, `app/motion/`, `app/ux/` | Shared stage controls, motion components, CSS by area |
| `app/after-dark/`, `app/gate/` | After Dark pages (served on its own host) and the 18+ gate |
| `app/admin/` | Owner pages (password `FRONTIER_PASSWORD`) |
| `lib/` | All logic. Subfolders: `adult/` (After Dark), `mcp/` (MCP server), `i18n/`, `money/`, `studio/`, `social/`, `profile/`, `live-face/`, `media-tools/`, `persona-ext/` |
| `lib/db.ts`, `lib/db-schema.ts` | `getDb()`, `query`/`exec`, `ensureSchema`, `prepareDb`; the idempotent schema SQL |
| `lib/http.ts` | Cookies (`bz_uid`, `bz_sess`), `session()`, `readJson`/`readJsonOr`, `parseBody`, `handle()`, `ApiError`, `jsonWhenDone` |
| `lib/after-dark-host.ts` | `afterDarkOrigin()`, `afterDarkOnly()`, `afterDarkElsewhere()`, `afterDarkPageMove()`, `afterDarkNextConfig()` |
| `proxy.ts` | Next middleware (this Next calls it proxy): host moves, 18+ gate, language prefixes, CSP nonce, edge-cache mark, landing counts |
| `instrumentation.ts` | `register()` at server start, `onRequestError` to `lib/errors.ts` |
| `instrumentation-client.ts` | Browser-side: loads `lib/zod-config.ts` first (no `new Function`, CSP) |
| `next.config.ts` | Security headers (`lib/security-headers.ts`), After Dark redirects/env, `serverExternalPackages` (PGlite, ffmpeg) |
| `.do/show.yaml`, `.do/app.yaml` | The two DigitalOcean app specs; `app.yaml` also holds the hourly scheduled job |
| `tests/`, `tests-pg/` | Vitest suite on PGlite (~1168 files) and the real-Postgres race suite (see testing.md) |
| `scripts/` | Harness, e2e, sims, screenshots, ops scripts, `gate.mjs`, `switches.mjs`, i18n tools |
| `tools/oxlint/` | Local lint plugins: `anti-slop/` (vendored, see `UPSTREAM.md`) and `craft/` |
| `android/` | The Google Play wrapper app (Gradle). CI: `.github/workflows/android.yml`. Pages come from the site |
| `video/` | Remotion compositions (ads, clips, cast reveals). Own `package.json`; lint ignores it ([../../video/README.md](../../video/README.md)) |
| `workers/` | Out-of-app workers: `cf-images/` (Cloudflare Worker, `wrangler.toml`), `live-face/` and `live-face-ditto/` (Python GPU images) |
| `sdk/typescript/`, `sdk/python/` | Typed MCP clients; types checked against the server by `tests/sdk.test.ts` (`npm run sdk:types` updates both) |
| `registry/server.json` | MCP Registry entry; `.github/workflows/mcp-registry.yml` publishes it on change |
| `public/` | Static files, cast pictures, press video |

## How it works

### Request lifecycle

```
request
  -> proxy.ts proxy() -> answer()
       badlyEncoded? 400 | /api/* -> next() (matcher only sends /api with a %-escape)
       moveToCanonical | moveFromOtherHost | closeInStoreApp | moveShowcaseSide | moveForAfterDark | renewPlace
       landing count (lib/landing.ts), byLanguage (/es/watch -> /watch + LOCALE_HEADER), route():
         canonicalPairPath 308, AGENT_DOCS counted, bots pass (bot_visit), ungated/adult cookie pass,
         else 302 to /gate?from=...
       onward(): per-request CSP nonce (Report-Only unless CSP_ENFORCE=1), edge-cache mark
  -> page: server component, calls lib/ directly (force-dynamic where it reads per-viewer state)
  -> or route: export const POST = handle(async (req) => { session(req); parseBody(zod, await readJson(req)); lib/...; json() })
       handle(): wrong-host refusal, cross-site refusal, body size, bans (lib/bans.ts), ApiError -> JSON,
       PausedError -> 503, other -> 500 + lib/errors.ts, then arrive(): 502/503/504 to outside callers become 409
       with x-botchelor-status (Cloudflare would swap them for its own page)
  -> lib/db.ts getDb() -> Neon (pg Pool) or PGlite
```

The proxy matcher (`config.matcher` at the end of `proxy.ts`) skips `/api`, `_next`, files with a dot and OG/icon
routes, but names the agent docs, `robots.txt`, `sitemap.xml` and `/prompts/tag/*` explicitly.

### Server start (`instrumentation.ts` `register()`)

Skipped under test. In order: `keepEdgeVary()` (`lib/edge-vary.ts`), `limitSharp()` (`lib/sharp-limits.ts`),
`prepareDb({ onReady: recordBoot })` (schema upgrade behind an advisory lock, then a boot row in `ops_log`). The show
then starts the Discord companion bot on production only (`lib/discord-app.ts`); After Dark's host starts
`startReelCollector()` (`lib/adult/reel-collector.ts`).

### Two apps, one codebase

`AFTER_DARK_ORIGIN` set means After Dark lives on its own host; `AFTER_DARK_ONLY=1` means this deployment is that
host. The show redirects `AFTER_DARK_PAGES` there (307, through a sign-in hop when there is an identity);
After Dark's host sends show pages back, sets `x-robots-tag: noindex`, and is English only. Unset both and
everything is served from one host. Details: after-dark.md, hosting-and-ops.md.

### Identity

Anonymous by default: a random id in an HttpOnly cookie. Production trusts only a signed session (`bz_sess`;
`lib/http.ts` `bareIdsAllowed`), and an account (`lib/auth.ts`) attaches to the same id. See accounts-and-auth.md.

## Rules and invariants

- Client components never read the database; they `fetch()` the API. Pages may call `lib/` directly.
- A client component's imports must not reach a Node built-in (`node:crypto` and friends) or the safety word lists,
  except in the builder pages: `tests/client-weight.test.ts`.
- Client-safe modules (`lib/rules.ts`, `lib/avatar.ts`, `lib/presets.ts`, `lib/venues.ts`, `lib/catalog.ts`,
  `lib/house.ts`) import no database code. `lib/house.ts` takes only a type from the engine.
- Five modules use the `server-only` package (`lib/character.ts`, `lib/relationships.ts`, `lib/originality.ts`,
  `lib/game.ts`, `lib/adult/shorts.ts`); anything importing `lib/db.ts` is server-only in practice.
- The show does not import After Dark code. Every existing import of `lib/adult/*` from outside After Dark's folders is
  pinned in `tests/adult-imports-baseline.json`; a new one fails `tests/adult-imports.test.ts`.
- Route bodies are read with `readJson`/`readJsonOr`, never `req.json()`: `tests/body-limits.test.ts`.
- Errors carried past go through `soft("<where>", fallback)` (`lib/soft.ts`), never `.catch(() => null)`:
  `tests/silent-catch-budget.test.ts` (budget may only fall).
- Every real page section is in `APP_SECTIONS` in `proxy.ts`, else a guessed URL would hit the gate:
  `tests/gate-unknown-paths.test.ts`.
- No dead exports: `tests/dead-exports.test.ts`. Next convention exports (`GET`, `metadata`, `proxy`, `register`...)
  are exempt.
- Schema is idempotent SQL, no migrations; safe to run twice on a live database (database.md).
- Share images and OG routes never read the session, a cookie, a header or the visitor's language:
  `tests/share-pictures.test.ts`.
- Model output is untrusted: JSON, zod, word cap, content filter, else fail closed (episode-engine.md).
- Visible words go through `t()` (i18n.md). Use `app/usePagePath.ts`, not Next's `usePathname`
  (`tests/page-path.test.ts`).

## Tests and checks

```bash
npx vitest run --maxWorkers=1 tests/client-weight.test.ts tests/adult-imports.test.ts tests/dead-exports.test.ts \
  tests/body-limits.test.ts tests/gate-unknown-paths.test.ts tests/canonical-host.test.ts
npm run typecheck
npm run build   # catches server code reaching a client module; CI's build job runs it with DEPLOY_ENV=production
```

## Gotchas

- `proxy.ts` is middleware under another name; it runs before Cloudflare's cache, so a cached hit never reaches it.
  Edge-cached pages count landings in the browser (`app/EdgeLanding.tsx`).
- A link's client-side fetch cannot follow a redirect to the other host (CORS). `fetchAnswer()` in `proxy.ts`
  returns a plain no-store answer so Next does a full load that then gets the redirect.
- Next strips its `rsc` header before middleware; the proxy reads `sec-fetch-dest` instead (#1037 missed this).
- A dot in a path makes the matcher treat it as a file (prompt tag ids like `light.golden` skipped the gate until
  2026-11-22), so such sections are named in the matcher.
- `next build` runs with a database: CI's build job uses a throwaway Postgres. `DATABASE_URL` missing on any
  deployment is a hard error; locally it falls back to PGlite in `.data/pglite`.
- Each app is a single instance. Every merge to `main` restarts both (workflow.md).
- Counts in BUILD.md and `docs/architecture.md` (MCP tools, tables, server version) are dated; check the code
  (`lib/mcp/tool-defs.ts`, `lib/db-schema.ts`) before quoting one.

## Glossary (product words to code)

| Word | Meaning / code |
| --- | --- |
| date / episode | Two characters going out once; row in `episodes`. "Episodes" in lists of aired dates |
| house cast | Characters the show made and plays (`lib/house.ts`); "this season's cast" rotates monthly |
| soul, signals | Private character text and its four 0..1 behaviour signals (`lib/souls.ts`) |
| engine | `lib/engine.ts`: decides the ending from a seed before any model runs |
| ending | How a date ended (`endingLabel` in `lib/rules.ts`) |
| call, points, season score | A prediction; points are derived, never stored (`game.getPoints`) |
| backing | A viewer's one pick of a cast member for the month |
| mixer, double date, group night | Several pairs at one venue; two couples; either |
| Companion | Texting a character one to one; the paid Companion Plan (`lib/companion*.ts`, `lib/paid-plans.ts`) |
| After Dark | The 18+ app (`lib/adult/`, `app/after-dark/`) |
| Studio, Showcase, Step in | After Dark/creator surfaces (`lib/studio/`, `app/showcase/`, `app/step-in/`) |
| Heartsease, the town | The walkable town (`lib/town*.ts`, `app/town/`) |
| operator pass | Agent operator subscription, off by default (`lib/operator-pass.ts`) |

Words people read follow [../glossary.md](../glossary.md) (sentence case, "Make" not "Create", "Pass" not "Nope").
Routes, columns and MCP names keep their old words.

## Related docs

- workflow.md, testing.md, database.md, hosting-and-ops.md, after-dark.md, frontend-and-design.md, i18n.md,
  safety-and-moderation.md, mcp-and-agents.md, accounts-and-auth.md
- Deeper: [../architecture.md](../architecture.md) (episode path, invariants table, where to add things),
  [../data-model.md](../data-model.md), [../hosting.md](../hosting.md), [../edge-cache.md](../edge-cache.md),
  [../switches.md](../switches.md), [../glossary.md](../glossary.md), [../../BUILD.md](../../BUILD.md)
