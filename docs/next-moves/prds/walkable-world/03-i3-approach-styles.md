# PRD: Approach styles

Type PRD · Effort S · Revenue rank 93 (score 0) · Coolness rank 79 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Figures now stroll a tile out and back and turn to face you (`lib/town-stroll.ts`, `app/town/TownGame.ts`; #3024), each with a dealt pace and temper. The town has 13 written locals since #3140 (`lib/town-map.ts`). Nothing reads a sheet's temperament in town; walking up opens the chat at once (`app/town/TownStreet.tsx` `meet`). No approach styles, no second approach.
>
> **Left to build:**
>
> - approachOf(): friendly, shy, guarded or nosy from a sheet's public traits and voice (sheetSignals, `lib/temperament.ts`); set by hand for the 17 cast and 13 locals.
> - An optional pick for owners on /create's Go deeper (`lib/extras.ts`), with its label in all seven catalogs.
> - Carry the style on WorldFigure and give ways two or three tiles toward and away: giveWays (`lib/town-now.ts`) hands out one tile.
> - Approach moves in `lib/town-stroll.ts`: step toward or away as you near. Today everyone within six tiles stays put (STAY_NEAR, pinned in `tests/town-stroll.test.ts`).
> - Guarded: the first walk-up gets a written brush-off and a step back, the second opens the chat (meet, `app/town/TownStreet.tsx`); not for ?find= arrivals.
> - The same on the plain map, with less motion and by keyboard, where nobody moves: the second approach as a state of the person's button.
> - An event for a second approach (queueEvent), the PRD's metric, and steps in `scripts/e2e-town.mjs`.
>
> **First step:** Walk toward Wally at the arcade: he steps back a tile and says a written brush-off; walk up again and his chat opens. Sable crosses two tiles to meet you.
>
> **Watch out:** a second approach before the set line changes the walk-up flow.

Residents react to being approached in their own way: guarded ones drift away, friendly ones come over.

## Problem

Every resident behaves the same when clicked.

## Goal

Personality that shows in how residents move on the map.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: an approach style per resident (friendly, shy, guarded, nosy), read from the sheet; simple movement toward or away from the visitor.
- Not in scope: complex pathfinding; simple moves are enough for phase 1.

## Requirements

1. Derive an approach style from the public sheet, or let owners pick it.
2. Move the resident a few tiles toward or away on approach.
3. Guarded residents need a second approach before they give their set line.

## Fit with the product

Display only.

## Success metrics

- Second approaches made to guarded residents.

## Revenue impact

Score 0.

## Effort

S, after I1.

## Open questions

- Should mood (H1) change the style for the day?
