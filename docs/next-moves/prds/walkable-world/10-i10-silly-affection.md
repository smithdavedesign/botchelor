# PRD: Silly affection

Type PRD · Effort S · Revenue rank 91 (score 0) · Coolness rank 77 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). No gestures: the walked-up card's one action is Talk (`app/town/TownStreet.tsx`). The town has 13 written locals since #3140 (`lib/town-map.ts`). Pieces: template gifts between characters after aired dates, replies keyed by tone (`lib/gift-catalog.ts`, `lib/sheet-tone.ts`, #1698), which by rule no person or agent can send; per-chat companion feelings (`lib/feelings.ts`, #3077). No public mood record.
>
> **Left to build:**
>
> - Three to five gestures (snack, flower, wave) as buttons beside Talk on the walked-up card, for cast, residents and locals.
> - A set reaction per gesture per person: hand-written for the 17 cast and 13 locals, by tone from the public sheet for residents (`lib/sheet-tone.ts`).
> - A daily cap per visitor: counted on the device, or in a new table by account or guest (then registered in `lib/person-columns.ts` and `lib/account.ts`).
> - The mood nudge needs the per-character mood record (H1), which is not on main; until then a gesture can only colour that visitor's own thread.
> - A small reaction animation on the figure (`app/town/TownWorldScene.ts`), off when less motion is asked for.
> - Words in the seven catalogs, an event per gesture for the metric, and tests that no reaction holds an ending word or reaches a date.
>
> **First step:** A Wave button on the walked-up card. The person answers with one set line picked by their sheet's tone; three waves a day, counted on the device. No mood, nothing posted.

Hand a resident a snack and watch them overreact.

## Problem

Visitors can look at residents but can’t do anything nice for them.

## Goal

A tiny, delightful action on the map.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: a few free gestures (snack, flower, wave); a set, comic reaction from the resident; a small mood nudge (H1).
- Not in scope: buying gestures, or gestures that change a date’s ending.

## Requirements

1. Add 3 to 5 gestures with a daily cap per visitor.
2. Each resident has a set reaction per gesture, written from their sheet.
3. Nudge the resident’s mood slightly.

## Fit with the product

Free; mood colours lines only.

## Success metrics

- Gestures per visit.

## Revenue impact

Score 0.

## Effort

S, after I1.

## Open questions

- Should a favourite snack become a Heartbook entry?
