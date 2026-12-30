# Safety and moderation

> Load when: changing or calling the content filter (`lib/safety*.ts`), age or minor detection, the crisis notice,
> franchise or real-people checks, reports, blocks, bans, who may see a private date, picture checks (Hive and the
> alternatives), content ratings on assets, or CSP and security headers. Skip for: After Dark billing and pages
> (after-dark.md), sign-in and admin auth (accounts-and-auth.md), how pictures are drawn and paid for (ai-and-media.md).

## What it is
Every word that reaches the show (sheets, notes, texts, chats, MCP arguments, model output) passes a deterministic,
free word-and-pattern filter that fails closed. Text not in English is translated by the show's model and the
translation is filtered. Pictures are checked by a vision checker before they are kept. People can report, block
and be banned; admins review on `/admin/reports`. The filter "is a first line of defence, not a moderation system"
(`lib/safety.ts` header).

## Where the code is

**Text filter**
- `lib/safety.ts`: the core. `checkFields` (base classify: sexual, minor, real person, harm), `checkShowText` (the
  PG show: adds undressing, innuendo, any age under 18 said of a person), `checkStepInText` (Step in: adds
  propositions), `checkFamilyTalk` (companion chat: a parent may mention their kid), `checkSheetText` / `sheetPgIssues`
  (sheets), `checkAdultText` (After Dark: no word list for sex, but any age under 18, excluded themes, the never-list,
  English only), `checkPgPictureText` (PG Studio picture words, no "looks like Name Surname"), `trippedWords` (quotes
  what tripped, so a writer can fix it).
- `lib/safety-reasons.ts`: `RejectReason`, `HarmReason`, user-facing messages. Client-safe (no word lists).
- `lib/safety-harm.ts`: hate and -isms, threats, self-harm incitement, personal info (phone, email, street address),
  `dealbreakerGroupOnly`. Runs inside `checkFields`, so every surface gets it.
- `lib/never-lines.ts`: After Dark's never-list (can't consent, babysitter, looks under 18). Shared by `checkAdultText`
  and `lib/adult/step-in-lines.ts`.
- `lib/school-words.ts`: pupils vs school staff, teacher/pupil romance.
- `lib/language-check.ts`: `checkFieldsAnyLanguage` translates non-English text (show model, faithful prompt),
  `faithful` rejects a translation that drops numbers or is too short, `takeTranslation` caps calls; can't translate
  means refused as `unread`.
- `lib/franchises.ts` (117 franchises, `characterCopy`, `sheetRefusal`), `lib/franchise-words.ts` (picture prompt
  suffix, client-safe). Real people are a list inside `lib/safety.ts`.
- `lib/pg-public.ts`: hides old non-PG sheet fields in public views (`PG_HIDDEN_TEXT`); nothing is rewritten.
- `lib/roleplay-check.ts`: `checkCustomRoleplay` for user-written roleplays.
- `lib/originality.ts`: look-alike nudge; a gate only for MCP `create_character` (`keep_look_alike`).

**Age and minors**
- `lib/age.ts`: the 18+ gate cookie (`bz_adult`), `safeFrom` redirect guard. Edge-safe. Ungated pages are in
  `proxy.ts` `UNGATED_PREFIXES` / `UNGATED_PAGES`.
- `lib/age-words.ts`: whose age a sheet names (their own, their child's, a memory). `profileAge`, `not18Yet`.
- `lib/age-abroad.ts`: `ageAbroad`, age or school words in other languages and scripts (short lines no detector names).
- `lib/age-said.ts`: `saysMinor` (person about themself), `underageLine` (describes a character), `underageChat`.
- `lib/age-ask.ts`: `lineSaysMinor`, model-assisted: quick read then careful read (`ageReaders`). `npm run sim:under-18`.
- `lib/minor-flags.ts`: `closeForMinor`, `declaredMinor` (checked at every door), `confirmMinorFlag` (deletes the
  account via `lib/account.ts`), `clearMinorFlag`. Surfaces: companion, mcp_companion, step_in, after_dark.

**Crisis (self-harm protocol)**
- `lib/crisis.ts`: `CRISIS_PHRASES` (8 site languages plus Russian), `crisisCheck`, `crisisAware` route wrapper,
  `countReferral` / `referralReport` (`crisis_referrals`, day and surface only). Published at `app/safety/page.tsx`.
- Washington and Oregon (2026-12-30): `EATING` in `lib/crisis-words.ts` (eating disorders, each a maybe);
  `CRISIS_RESOURCES_AGAIN`, `CRISIS_AGAIN_HOURS`, `pausedHelp` (a companion chat's second pause within a day;
  `companion_threads.crisis_at`, `crisis_again`; `lib/retention.ts forgetOldPauses`); `referralsShown` (/safety#count).

**Reports, blocks, bans, visibility**
- `app/api/reports/route.ts` + `lib/moderation.ts`: episode reports; `REPORT_HIDE_THRESHOLD` (3, `lib/rules.ts`)
  distinct trusted reporters hide a date; review moves rows to `reports_reviewed`.
- `lib/report-trust.ts`: a report counts only from an account or an identity a day old; `REPORT_LIMITS`.
- `lib/content-reports.ts`, `lib/content-reports-shared.ts`: `/report` takedown form, urgent categories (minor, real
  person, intimate image), admin emails. `app/api/content-reports`, `app/report`, `app/admin/reports`.
- `lib/companion-reports.ts`, `lib/showcase-moderation.ts`: reported companion replies, showcase holds.
- `app/api/blocks/route.ts`: blocks are per episode or per character's creator.
- `lib/bans.ts`: account, agent or address bans, cached in memory, checked by `handle()` and the MCP dispatcher.
- `lib/date-access.ts`: `theirDateSql`, `mayOpenDateSql` (full id: public or unlisted, private only if theirs),
  `mayFindDateSql` (id prefix: public or theirs). `lib/game.ts getEpisodeView` keeps the same rule.

**Pictures**
- `lib/adult/check.ts`: Hive moderation (child classifier) plus Hive VLM age question; fails closed.
- `lib/adult/moderation.ts`: `checkMedia`, `checkRating`; modes `hive`, `hive_then_alt`, `both`, `alt`; checkers
  Hive, venice_vlm, sightengine, endpoint. `pg_image` with `unfiltered: true` adds a nudity question (Workers AI).
- `lib/adult/hive-limit.ts`: circuit breaker; nothing is drawn while Hive can't check.
- `lib/content-rating.ts` (`pg` / `suggestive` / `nsfw`, unknown reads as `nsfw`), `lib/asset-gate.ts` (who gets
  bytes), `lib/assets.ts` (approved-only reads), `lib/teaser-image.ts` (blurred teaser).

**Headers**
- `lib/security-headers.ts`: `SECURITY_HEADERS` (HSTS preload, nosniff, frame-ancestors, Permissions-Policy) via
  `next.config.ts`; `reportOnlyPolicy` nonce CSP set per page in `proxy.ts`; `CSP_ENFORCE=1` enforces it.
- `lib/csp-report.ts` + `app/api/csp-report`: rate-limited violation lines into the run log.
- `lib/security-policy.ts`: `/.well-known/security.txt`. `SECURITY.md`: disclosure policy.

## How it works

Text from a person (sheet save, note, text, MCP tool):
```
route -> readJson -> crisisAware(surface, words) adds crisis_resources (never blocks)
      -> checkFieldsAnyLanguage (lib/language-check.ts)
           English: checkSheetText / checkShowText directly
           otherwise (or ageAbroad hit): translate on show model -> faithful() -> same check on the English
           translation unavailable or over takeTranslation cap -> refused "unread"
      -> 422 naming the field (+ trippedWords where used)
```
Model output: `lib/showrunner.ts parseEpisode` (JSON, zod schema, word cap, `checkShowText`, else fail closed);
`lib/conversation.ts` checks each turn's dialogue, action and emotion, and its `english` gloss when the date is not
in English. `lib/text-critic.ts writeCritiquedText` checks model-written texts through their English.

Companion and Step in: every person message goes through crisis phrases plus the model-assisted maybes (fail
closed), `lineSaysMinor`, and `checkFamilyTalk` / `checkStepInText`. A crisis pauses the thread
(`companion_threads.paused_at`) and keeps nothing. A minor statement calls `closeForMinor`; every door then checks
`declaredMinor` until an admin confirms (account deleted) or clears.

Pictures: provider draws -> `checkMedia` -> refusal discarded, never stored, only the reason logged -> kept with
`content_rating = rateAsset(intended, measured)` -> served by `lib/asset-gate.ts`.

## Rules and invariants
- Adults only, fictional only: no minors, no sexual content, no real people on the show's sheets, names, notes, chat
  and model output. A sheet may name a child in the character's life or their childhood; what airs may not; After
  Dark refuses any age under 18 (`docs/architecture.md` invariants; `tests/safety-sides.test.ts`, `tests/age-words.test.ts`).
- Everywhere, After Dark included: no hate or -isms, no self-harm incitement, no real threats, no personal info.
  Insults and trash talk pass (David, 2026-11-28; `lib/safety-harm.ts`, `tests/safety-harm.test.ts`).
- Non-English text is never let through unread; translation failure refuses (`tests/translate-budget.test.ts`).
  After Dark refuses non-English (`checkAdultText` reason `language`).
- Only the person's own words trigger the crisis notice, never a character's line; nothing about the person is
  stored beyond the anonymous count (`tests/crisis.test.ts`, `tests/crisis-languages.test.ts`), and the time of a
  companion chat's last pause for up to two days (`tests/crisis-wa-or.test.ts`). A new thing kept goes on /safety and
  in the privacy notice in the same change.
- A minor flag deletes nothing without an admin (`lib/minor-flags.ts`); `UNDER_18_MESSAGE` never says which line.
- Private dates: any lookup by episode id uses `lib/date-access.ts`; a private id and an unknown one get the same
  answer (`tests/private-dates-closed.test.ts`, GUARDRAILS 2026-12-28).
- Picture checks fail closed: no key, error or unreadable reply is a refusal (`lib/adult/check.ts`). A rating only
  comes down through a fresh passing check (`mayRerate`).
- Every pattern must be linear time: no `x+$`, `a.*b` on long input (`tests/slow-patterns.test.ts`, GUARDRAILS 2026-12-27).
- Browser code imports `lib/safety-reasons.ts`, `lib/age-words.ts`, `lib/never-lines.ts`, not the server lists
  (`tests/client-weight.test.ts`).
- Share pictures never read the session (`tests/share-pictures.test.ts`), so nothing private is cached publicly.

## Tests and checks
Run a subset: `npx vitest run --maxWorkers=1 tests/safety tests/age tests/crisis`.
- Filter: `tests/safety.test.ts`, `safety-sides`, `safety-harm`, `safety-number-words-2546`, `safety-thing-ages-1210`,
  `safety-school-years-never-list`, `school-words`, `slow-patterns`, `language.test.ts`, `translate-budget`.
- Age: `age.test.ts`, `age-words`, `age-abroad`, `age-said`, `age-ask`, `gate-unknown-paths`; `npm run sim:under-18`.
- Crisis: `crisis`, `crisis-languages`, `crisis-referral-report`, `crisis-wa-or`, `safety-page`.
- Reports and access: `reports`, `report-trust`, `report-alerts`, `crowd-report`, `private-dates-closed`,
  `private-character-reads`, `security-review`, `showcase-remix-moderation`.
- Franchises: `franchises`, `franchises-wired`, `originality-concept`, `originality-twins`.
- Pictures: `after-dark-moderation`, `hive-check-retry`, `hive-limit`, `assets`, `assets-serve`.
- Headers: `security-csp.test.ts`.

## Gotchas
- `checkShowText` already calls `checkFields`; do not double-check, and pick the right side's function. Using
  `checkAdultText` on the show drops the sexual word list.
- English-only checks: a short foreign line ("Elle a 15 ans", "15歳です") names no language. `ageAbroad` exists
  for exactly this (GUARDRAILS 2026-12-28). Any new check must cover it.
- Family talk: the show's age rule refused parents mentioning kids; companions use `checkFamilyTalk`, never for
  anything that airs.
- Franchise titles count only in identity fields (`IDENTITY_FIELDS`); a fan's bio mentioning "Genshin" passes.
- Each false positive or miss is usually fixed with a dated comment in the list. Keep the date and the example.
- Bare-id reporters: three anonymous calls used to hide any date (2026-11-22 audit). Use `reportCounts`.
- CSP is Report-Only by default; turning on `CSP_ENFORCE` is a switch, not a deploy. Adding a third-party origin
  means editing `reportOnlyPolicy`.
- Self-serve Hive has no CSAM classifier and caps at 100 a day; the show's PG checks go to the alternatives to save it.

## Related docs
- [after-dark.md](after-dark.md), [companion-and-chat.md](companion-and-chat.md), [characters.md](characters.md),
  [accounts-and-auth.md](accounts-and-auth.md), [ai-and-media.md](ai-and-media.md), [i18n.md](i18n.md),
  [episode-engine.md](episode-engine.md), [testing.md](testing.md).
- Human docs: [../safety-protocol.md](../safety-protocol.md), [../languages.md](../languages.md),
  [../architecture.md](../architecture.md) (Invariants), [../companions.md](../companions.md),
  [../step-into-the-date.md](../step-into-the-date.md), [../after-dark-legal-review.md](../after-dark-legal-review.md),
  [../runbooks/takedown.md](../runbooks/takedown.md), [../runbooks/abuse.md](../runbooks/abuse.md),
  [../../SECURITY.md](../../SECURITY.md), [../../GUARDRAILS.md](../../GUARDRAILS.md).
