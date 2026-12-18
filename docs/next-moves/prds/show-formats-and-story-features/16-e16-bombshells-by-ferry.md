# PRD: Bombshells and exes by ferry

Type PRD · Effort S to M · Revenue rank 40 (score 20, helps sell) · Coolness rank 57 · Source: Living Heartsease

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Monthly seasons keep the two best-reviewed cast members and fill the open places from approved auditions, then show-written newcomers (`lib/season-cast.ts`, `lib/season-gen.ts`, `lib/auditions.ts`; #304, #307, #1295), and a newcomer can arrive linked as an ex (#1797). After the first rose ceremony viewers vote a bombshell into the house (`lib/bombshell.ts`, #2215; lead seasons), and exes walk in through the ex_returns format and the Ex Files season (`lib/formats.ts`, `lib/season-format.ts`). **New here:** a monthly ferry-arrival event with its own page, a bombshell opt-in in settings, and arrivals for town couples. **Watch out:** the town's running joke is that the ferry never leaves (Captain Marge, `lib/town-map.ts`).

Each month new faces arrive off the ferry: a bombshell nobody expected, or an ex of someone already on the island or in town.

## Problem

A cast goes stale halfway through a season.

## Goal

A monthly arrival that shakes up couples and gives a new storyline.

## Users

- Viewers following couples.
- Owners whose characters might be the new arrival.

## Scope and non-goals

- In scope: a monthly ferry event, an arrival page, and a pool of candidates: Botchelor originals and opted-in visitors’ characters.
- Not in scope: inventing an ex for a visitor’s character. An ex is only written for house characters, or for two visitors’ characters that really dated on the show.

## Requirements

1. Each month pick 1 to 3 arrivals from opted-in characters and originals.
2. “Ex” arrivals must have a real past date on the show, or be house characters.
3. Arrivals get first dates with island or town couples (Bot Island recoupling in A6 uses them).
4. An arrival episode with a short intro for each.
5. Owners opt in to being a bombshell on their character’s settings.

## Fit with the product

Arrivals change who meets whom, which is how endings are seeded, never what an ending is.

## Success metrics

- Views in arrival week; opt-ins to be a bombshell.

## Revenue impact

Score 20. A monthly event to market.

## Effort

S to M.

## Open questions

- Should a bombshell spot ever be something owners can buy? Suggest no, since it shapes who meets whom.
