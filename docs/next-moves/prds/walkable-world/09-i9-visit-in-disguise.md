# PRD: Visit in disguise

Type PRD · Effort S · Revenue rank 69 (score 5) · Coolness rank 36 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). No disguise. Pieces: a picker of 18 looks or your own character (`app/town/TownLooks.tsx`); locals (13 since #3140) greet a plan member's character by name (`lib/town-news.ts` nextHi, #3028); the cast's chat knows who you walk as (`lib/town-meet.ts`). Every Talk opens the saved Companion thread (`app/api/companion/route.ts`); no stranger lines.
>
> **Left to build:**
>
> - A disguise toggle in the Your figure sheet (`app/town/TownLooks.tsx`), kept on the device, with an event when it is turned on.
> - While disguised, walking up shows a set stranger line and never calls /api/companion: no thread opened, read or written, and no met_as.
> - Stranger lines for the 17 cast and 13 locals, written by hand beside TOWN_OPENERS (`lib/town-map.ts`), under the same pronoun and ending-word tests.
> - Stranger lines for residents from their public sheet: its hello sample line, or a template by tone (`lib/sheet-tone.ts`), read in townFacts.
> - Stop the plan member's hello by name (`lib/town-news.ts` nextHi) while disguised.
> - Mark how each person treats a stranger (well or badly) and keep a few as Heartbook entries, once the Heartbook (I5) exists.
> - Words in the seven catalogs and a browser-suite step proving a disguised walk-up posts nothing.
>
> **First step:** A 'Walk as a stranger' switch in Your figure. While on, walking up to one of the cast shows one hand-written stranger line where Talk was; nothing is posted, and nobody greets you by name.
>
> **Watch out:** a stranger mode needs a path that neither reads nor writes your Companion thread.

A visitor walks the map as an unknown stranger and sees how residents treat someone they don’t know.

## Problem

Residents treat everyone the same.

## Goal

A fun way to see characters’ manners with strangers.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: a disguise toggle on the map (I1); residents give stranger lines instead of known-visitor lines; findings can unlock Heartbook entries (I5).
- Not in scope: posing as a real person or another visitor’s character.
- Not in scope: chat; lines are set.

## Requirements

1. Add a disguise toggle.
2. Residents’ set lines switch to a stranger version written from their sheet.
3. Track a few “treated a stranger well or badly” facts as Heartbook entries.

## Fit with the product

Set lines; free.

## Success metrics

- Share of map visitors who try the disguise.

## Revenue impact

Score 5.

## Effort

S, after I1.

## Open questions

- Should a disguise wear off after a few encounters?
