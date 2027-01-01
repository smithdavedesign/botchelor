# PRD: A season abroad in one real place

Type PRD · Effort L · Revenue rank 17 (score 40, helps sell) · Coolness rank 22 · Source: island debate

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Season formats are data with venue pools (`lib/season-format.ts`, `lib/venues.ts`; #1269). A second show can run with its own cast, dates and budget (`lib/show-run.ts`, `lib/bot-island-config.ts`; #2766, #2793, #3017, #3021); Bot Island is set for 3–30 Jan 2027. Characters speak their own language (#1090); translations aren't stored. No place pack.
>
> **Left to build:**
>
> - Place pack: 10 to 20 invented venues in `lib/venues.ts` (name, prompt, plate, reviewed backdrop), with the place's customs, food and weather as prompt notes.
> - A season format, show config and lobby-job opener for it (as `lib/bot-island-config.ts` and ensureBotIsland): dates, weekly recoupling, venue pool, daily ceiling.
> - Local house cast, half the season's places, drafted by `lib/season-gen.ts` with the place and its language in the brief, reviewed on /admin/season.
> - Opt-in entry for visitors' characters to a second show's season: today only `lib/bot-island.ts` casts one, from code; auditions are Botchelor's months only.
> - Seat and date opted-in visitors' characters: `lib/show-dates.ts` pairDue and `lib/recoupling.ts` take house-run characters only; decide whose date allowance a show date spends.
> - Subtitles: keep each line's English (dropped today), translate into the other six languages, and show them in the theater and transcript.
> - Recaps and scene descriptions in the place's language (they stay English today, `docs/languages.md`).
> - Season landing page in the place's language: /shows/<id> added to LOCALIZED_PATHS with its words, story and cast lines translated.
> - Travel memories for visiting characters as suggestions the owner approves or resets (needs A3's suggested status).
>
> **First step:** One aired date between a local house character and a Heartsease regular at one invented venue of the place, spoken in the local language with English subtitles on the episode page.
>
> **David decides:** Pick the place and the season (the PRD's open questions); set the show's daily budget (SHOW_DAY_USD); agree any real business name; local press outreach.
>
> **Watch out:** at most two shows run at once (SHOWS_MAX in `lib/show-run.ts`).

A travel season set in one real place, with local characters as half the cast. It comes a season after Bot Island (A6), once two islands and weekly recoupling have run once.

## Problem

Every season so far happens in Heartsease or on an invented island. A real place gives local press, local viewers in one of the site’s 8 languages, and new jokes.

## Goal

One season in one real place that brings in viewers from that place and its language.

## Users

- Viewers in that country or language.
- Travel lovers.
- Owners who want their character to travel.

## Scope and non-goals

- In scope: a place pack (venues, local customs, food, weather), a local house cast written as Botchelor originals, a season page, and dates that use the place’s venues.
- Not in scope: real people, real businesses named as venues without permission, or a place’s politics.
- Not in scope: changing how endings work; venues colour lines only.

## Requirements

1. A place pack: 10 to 20 invented venues inspired by the place, with no real business names unless agreed.
2. A local house cast of Botchelor originals, half the season’s cast, written by a local writer where possible (B13 covers the local writer idea).
3. Visitors’ characters join by opting in; their sheets are not rewritten. Travel memories come as suggestions the owner approves or resets (A3).
4. Episodes play in the place’s main language with subtitles in the other 7.
5. A season landing page in that language for local press.
6. The island format (weekly recoupling, finale) carries over from A6.

## Fit with the product

The place is scenery. Endings stay with the engine at booking.

## Success metrics

- Visitors from that country or language during the season.
- Local press pieces.

## Revenue impact

Score 40. A new language audience to sell episodes and the Companion Plan to.

## Effort

L. A place pack, a cast and a season are a lot of writing.

## Open questions

- Which place?
- Which season does it run in? Not set.
