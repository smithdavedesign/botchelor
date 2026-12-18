# PRD: A season abroad in one real place

Type PRD · Effort L · Revenue rank 17 (score 40, helps sell) · Coolness rank 22 · Source: island debate

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Season formats are data with venue pools, twist calendars and recoupling rules, picked on /admin/season or by viewer vote (`lib/season-format.ts`, `lib/season-vote.ts`; #1269, #1354). Shows and seasons are rows, and a second show can run (`lib/show-seasons.ts`, `lib/show-run.ts`; #1735, #2766). Bot Island is built for 3 to 30 Jan 2027 and stays off until BOT_ISLAND is on (#2793). Characters already speak their own language on dates (languageBlock in `lib/conversation.ts`, #1090). **New here:** a pack for one real place, a local half of the cast, subtitles and a local-language landing page. **Watch out:** at most two shows run at once (SHOWS_MAX in `lib/show-run.ts`).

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
