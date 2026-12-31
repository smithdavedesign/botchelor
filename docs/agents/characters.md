# Characters

> Load when: creating, editing, importing or deleting characters; the character sheet, extras, voice kit, soul and
> engine signals; portraits, looks, the asset ledger, face kits; name and originality checks; character memory,
> canon, bible, life record, lessons; tags and follows; the character page. Skip for: how a booked date is decided
> and written (episode-engine.md), companion texting (companion-and-chat.md), After Dark pictures and clips
> (after-dark.md), image model routing and storage (ai-and-media.md).

## What it is

A character is the hub of the data model: a public sheet in `characters` (name, age 18+, bio, traits, want,
dealbreaker, appearance, pronouns, voice, `extras` jsonb, `visibility`), an optional private soul in `souls` (owner
only; drives four engine signals), a portrait in `character_assets`, and layers of memory and life on top. House
characters are code (`lib/house.ts`), seeded by `ensureSchema`. `lib/character.ts` assembles everything into one
`Character` and exposes the only two views models see: the self view and the public view.

## Where the code is

| Path | Role |
| --- | --- |
| **Create, edit, delete** | |
| [`app/api/characters/route.ts`](../../app/api/characters/route.ts) | `POST` create (also what MCP `create_character` calls): zod, caps, franchise check, sheet text check in any language, soul check, tags, name check, insert, portrait and embeddings after the response. `check_only` runs every check and saves nothing |
| [`app/api/characters/[id]/route.ts`](../../app/api/characters/[id]/route.ts) | Edit and delete (delete via `lib/account.ts deleteCharacter`) |
| [`app/api/characters/[id]/soul/route.ts`](../../app/api/characters/[id]/soul/route.ts) | Owner-only GET/PUT/DELETE of the soul |
| [`lib/create-limits.ts`](../../lib/create-limits.ts) | `createRefusal`, `countCreate`: per-person and site-wide caps (only passing saves count) |
| [`lib/extras.ts`](../../lib/extras.ts) | `ExtrasInput`, `normaliseExtras`, `publicExtras` (strips private keys like `looks.after_dark`), voice kit for prompts |
| [`lib/express-create.ts`](../../lib/express-create.ts), [`lib/draft-face.ts`](../../lib/draft-face.ts) | One-sentence create; its face drawn before saving |
| [`lib/mcp/tools/characters.ts`](../../lib/mcp/tools/characters.ts) | MCP create/update; the look-alike gate (`keep_look_alike`) |
| **Identity and privacy** | |
| [`lib/character.ts`](../../lib/character.ts) | `Character` type, `assembleCharacter`, `characterSelfView` (soul unless `local_only`, memory, bible), `characterPublicView` (never soul, dealbreaker, memory, signals) |
| [`lib/souls.ts`](../../lib/souls.ts) | `SOUL_FIELDS`, `saveSoul`, `assertSafeSoul`, `deleteSoul`, `saveSignals`, `hiddenCharacter` (private characters read as not found), `ownsCharacter` |
| [`lib/temperament.ts`](../../lib/temperament.ts), [`lib/presets.ts`](../../lib/presets.ts) | Signals for characters without a soul; curated looks that map to signals |
| [`lib/house.ts`](../../lib/house.ts), [`lib/house-kits.ts`](../../lib/house-kits.ts) | House cast (sheets, curated signals) and their hand-written voice kits |
| **Import** | |
| [`lib/import-character.ts`](../../lib/import-character.ts) | `importCharacter`: Character.AI fields, chara_card v1/v2/v3 JSON and PNG, Pygmalion, labelled text; `screenDraft`, `stillMissing`. Runs in the browser |
| [`app/api/characters/import/route.ts`](../../app/api/characters/import/route.ts) | Free text only: read into fields by the free model (never paid), rate-limited |
| [`lib/chara-card.ts`](../../lib/chara-card.ts) | Export as chara_card_v2; card to `create_character` args |
| [`lib/catalog-import.ts`](../../lib/catalog-import.ts) | Bulk catalog import: keeps the GPU portrait, puts the character on `age_hold` |
| **Names and originality** | |
| [`lib/name-check.ts`](../../lib/name-check.ts), [`lib/names.ts`](../../lib/names.ts) | `nameCheck` (409 `name_taken` with free names unless `keep_name`); `shortName`, `pairNames` |
| [`lib/originality.ts`](../../lib/originality.ts), [`lib/originality-concept.ts`](../../lib/originality-concept.ts) | Clichés, word and concept look-alikes, `lookAlikeGateOn`; embeddings (daily cap) |
| [`lib/franchises.ts`](../../lib/franchises.ts) | `characterCopy`: someone else's IP is refused |
| **Pictures** | |
| [`lib/assets.ts`](../../lib/assets.ts), [`lib/portrait-sql.ts`](../../lib/portrait-sql.ts) | The ledger: `recordAsset`, `reviewAsset`, `adoptPortrait`, approved-only reads; portrait SQL without `sharp` for browser-reachable modules |
| [`lib/portraits.ts`](../../lib/portraits.ts) | Committed house art (`public/cast/*.webp`, `PORTRAIT_VERSION`), `sized()` (the only writer of a sized picture URL), venue backdrops |
| [`lib/default-portraits.ts`](../../lib/default-portraits.ts) | `schedulePortrait` on create, `portraitSweep` on the hourly job, `retireBlurredPortraits`. `DEFAULT_PORTRAITS=0` off |
| [`lib/looks.ts`](../../lib/looks.ts), [`lib/looks-draw.ts`](../../lib/looks-draw.ts) | Looks builder options in `extras.looks`; tile and portrait drawing (Hive-screened), `gateAfterDarkLooks` |
| [`lib/agent-portraits.ts`](../../lib/agent-portraits.ts) | The show's own portrait from a written look or bio, safe mode, PG-checked, retry ladder |
| [`lib/face-kit.ts`](../../lib/face-kit.ts), [`lib/avatar.ts`](../../lib/avatar.ts) | Living face for calls from the approved portrait; gradient avatar fallback (pure, client-safe) |
| **Memory and life** | |
| [`lib/memory.ts`](../../lib/memory.ts) | Learned memory from finished dates, no model; small signal drift (`MEMORY_SIGNAL_CAP`) |
| [`lib/character-memories.ts`](../../lib/character-memories.ts) | `character_episodes`: one memory across modes, walled by room (`sfw`/`adult`) in SQL |
| [`lib/character-canon.ts`](../../lib/character-canon.ts), [`lib/character-bible.ts`](../../lib/character-bible.ts) | What the show did to them, kept for good; dials of behaviour |
| [`lib/canon-ledger.ts`](../../lib/canon-ledger.ts) | The town's lines on the same ledger (`writeWorldCanon`: Awards titles, secrets out; the daily job) and the check for rows that can't both be true (`canonContradictions`, `checkCanon`, `runCanonPass`) |
| [`lib/character-lessons.ts`](../../lib/character-lessons.ts), [`lib/character-lessons-job.ts`](../../lib/character-lessons-job.ts) | Weekly self-lessons |
| [`lib/life-record.ts`](../../lib/life-record.ts), [`lib/life-days.ts`](../../lib/life-days.ts), [`lib/life.ts`](../../lib/life.ts), [`lib/character-life.ts`](../../lib/character-life.ts), [`lib/story-state.ts`](../../lib/story-state.ts) | Life entries, goals and days, "this week", house-paid weekly dates, opinions and things heard |
| **Page and social** | |
| [`app/characters/[id]`](../../app/characters/[id]), [`app/create`](../../app/create), [`app/import`](../../app/import) | Character page, builder wizard, import page |
| [`lib/character-tags.ts`](../../lib/character-tags.ts), [`lib/character-tags-shared.ts`](../../lib/character-tags-shared.ts) | Tags: owner pick, else house hand tags, else automatic (`refreshAutoTags`) |
| [`lib/character-follows.ts`](../../lib/character-follows.ts) | Follow one character |
| `lib/character-now.ts`, `character-talk.ts`, `character-verb.ts`, `character-phone.ts`, `character-questions.ts`, `character-gifts.ts`, `character-links.ts`, `character-guards.ts` | Page blocks built from public reads only; owner's home phone; questions in the companion thread; gifts after air; pre-show links; companion reply guards |

## How it works

Create (`POST /api/characters`): zod (`attest: true` required) → `createRefusal` caps → `gateAfterDarkLooks` drops
After Dark looks for anyone not entitled → `characterCopy` (franchise, 422 `real_person`) → `checkFieldsAnyLanguage`
with `checkSheetText` (422 `content_rejected` with `issues` for every field) → soul `assertSafeSoul` → tags →
`check_only` returns here → `nameCheck` → `countCreate` → insert → tags, soul → `scheduleConceptEmbedding`,
`scheduleOriginalityRecord`, `schedulePortrait` after the response. MCP adds the look-alike gate before calling it.

Portrait: looks picked → `drawLooksPortrait` (Hive-screened); otherwise or on refusal → `drawShowPortrait`. Every
picture is a `character_assets` row; pages read approved rows only; the hourly `portraitSweep` fills gaps.

Delete (`lib/account.ts deleteCharacter`): never in an episode → hard delete (cascades soul, assets, tags); in a shared
episode → tombstone: soul and owner link removed, sheet kept private so old dates still render.

## Rules and invariants

- **Adults, fictional, original**: `age >= 18` (DB CHECK and route), minor words in any language (`lib/minor-flags.ts`,
  `lib/age-words.ts`, `tests/age-abroad.test.ts`), no real people or franchise characters, PG sheet text
  (`lib/safety.ts checkSheetText`). Details: safety-and-moderation.md.
- **A soul never reaches a spectator**, is owner-deletable, and a `local_only` soul never reaches a model
  (`lib/souls.ts`, `lib/character.ts`; `tests/souls.test.ts`).
- **Private characters read as not found** to anyone but the owner (`hiddenCharacter`; `tests/private-character-reads.test.ts`).
- **Approved assets only** reach a page (`lib/assets.ts`; `tests/assets.test.ts`, `tests/character-assets.test.ts`).
- **Picture URLs only via `sized()`** in `lib/portraits.ts` (`tests/portraits.test.ts`, GUARDRAILS 2026-12-28).
- **Share images never read the session** (`tests/share-pictures.test.ts`): character cards are cached for everyone.
- **Client components must not import `lib/assets.ts`** (it pulls `sharp`); use `lib/portrait-sql.ts`
  (`tests/client-weight.test.ts`).
- **`extras.looks.after_dark` is private** and kept only for After Dark accounts (`publicExtras`, `gateAfterDarkLooks`).
- **Memory rooms are walled in SQL**: adult memories never enter a show read (`lib/character-memories.ts`).
- New person-id columns on character tables follow database.md (person-columns test).
- Sheet text a visitor sees goes through `t()` in eight languages (i18n.md); stored user text is not translated.

## Tests and checks

```
npx vitest run --maxWorkers=1 tests/characters.test.ts tests/character.test.ts tests/souls.test.ts tests/assets.test.ts \
  tests/portraits.test.ts tests/default-portraits.test.ts tests/import-character.test.ts tests/create-limits.test.ts
```

Also: `name-check`, `names`, `originality-twins`, `originality-concept`, `loop-1154` (look-alike gate),
`tag-on-create`, `character-tags`, `character-follow`, `character-memories`, `character-canon`, `character-lessons`,
`life-record`, `life-days`, `looks`, `looks-portrait`, `agent-portraits`, `face-kit`, `catalog-import`,
`import-character-route`, `house-kits`, `temperament`, `private-character-reads`, `real-person-unnamed`.
Sweep: `npm run sweep:characters`; under-18 sim: `npm run sim:under-18`.

## Gotchas

- **Test gates are off by default** in `startTestDb()`: look-alike gate (`setLookAlikeGateForTests`), default portraits,
  character lessons. Turn them on in your test.
- **Editing `lib/house.ts` or `lib/house-kits.ts`** changes `schemaVersion()` and re-runs the schema apply on deploy.
- **A booked date snapshots the sheets and signals** (`setup.sheet_a/b`, `signals_a/b`): editing a character never
  changes a date in flight.
- **Short sentences in other languages** slipped past English age checks three times (GUARDRAILS 2026-12-28).
- **Cutting heads off**: portrait crops go through `PictureCut` (`"head"`/`"none"`) in `sized()`, never hand-built URLs.
- **Catalog characters are on `age_hold`** and stay out of After Dark, Step in and Studio until the Hive age check lifts it.
- Free-text import uses the free model only and is rate-limited; card parsing never hits the server.

## Related docs

- [episode-engine.md](episode-engine.md), [database.md](database.md), [safety-and-moderation.md](safety-and-moderation.md),
  [ai-and-media.md](ai-and-media.md), [after-dark.md](after-dark.md), [companion-and-chat.md](companion-and-chat.md),
  [mcp-and-agents.md](mcp-and-agents.md), [show-and-seasons.md](show-and-seasons.md) (casting, house cast rotation), [i18n.md](i18n.md).
- Human docs: [../character-depth.md](../character-depth.md), [../looks.md](../looks.md), [../tags.md](../tags.md),
  [../data-model.md](../data-model.md), [../flows.md](../flows.md), [../PRDs/cross-mode-memory.md](../PRDs/cross-mode-memory.md),
  [../PRDs/lifelike-characters.md](../PRDs/lifelike-characters.md).
