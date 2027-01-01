# PRD: Dealbreaker landmines

Type PRD · Effort S · Revenue rank 87 (score 0) · Coolness rank 68 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Nothing in town reads pet peeves. Pieces: the optional public pet_peeve (`lib/extras.ts`, shown by `app/characters/[id]/ProfileDetails.tsx`); who stands where (`lib/town-now.ts`); one thing you walk up to, the coin telescope (`lib/town-last-token.ts`, #3046). The 17 house cast have no pet_peeve (`lib/house-kits.ts`). Decided against: the dealbreaker on the map.
>
> **Left to build:**
>
> - Write a pet peeve for each of the 17 house cast (`lib/house-kits.ts`): they have none, so most people in town would have no landmine.
> - Read extras.pet_peeve for the cast and residents in townFacts (`lib/town-now.ts`): public sheets only, never the dealbreaker column.
> - A catalogue (new `lib/town-peeves.ts`) that turns a free-text peeve into one of a few map objects by keyword, with a plain fallback.
> - Place each object on a free walkable tile near where its character stands and add it to the street's view; test nobody stands on one.
> - Draw the objects by code and bake them (`scripts/town-art`, `lib/town-art.json`); a first version can reuse the errand's token mark.
> - On the page, make each object something to stand at, as the telescope is; the character nearby says a set reaction line picked by tone.
> - Unlock a Heartbook entry on discovery, once the Heartbook (I5) exists.
> - Interface words in the seven catalogs, an event for landmines found, tests that no reaction holds an ending word, and a browser-suite step.
>
> **First step:** Write the 17 cast's pet peeves; on each street a small mark by whoever is out. Stand on it and they say one set line about it. Nothing stored, no Heartbook.
>
> **Watch out:** use pet_peeve; the dealbreaker is the guess-the-dealbreaker answer (`lib/character.ts`) and must not show on the map.

Characters’ pet peeves lurk on the map as little landmines. Walk a resident near one and they react.

## Problem

Pet peeves only show up inside dates.

## Goal

A playful way to discover what characters can’t stand.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: pet peeves from public sheets placed as map objects (a loud busker, a wet bench); a resident nearby gives a set reaction; discovering it adds a Heartbook entry (I5).
- Not in scope: visitors using landmines to sabotage a booked date. Map reactions never touch endings.

## Requirements

1. Read pet peeves from the public part of sheets.
2. Place landmine objects near where that character hangs out.
3. Trigger a set reaction line; unlock a Heartbook entry.

## Fit with the product

Set lines; no effect on dates.

## Success metrics

- Landmines found per visit.

## Revenue impact

Score 0.

## Effort

S, after I1.

## Open questions

- Should owners hide their character’s peeves?
