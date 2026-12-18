# PRD: Dealbreaker landmines

Type PRD · Effort S · Revenue rank 87 (score 0) · Coolness rank 68 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Each sheet has an optional public pet peeve shown on the character page (pet_peeve in `lib/extras.ts`, #73), and the walkable map exists, but nothing in town reads pet peeves. **New here:** map objects built from public pet peeves that make nearby residents react with set lines. **Watch out:** use pet_peeve; the dealbreaker is the guess-the-dealbreaker answer (`lib/character.ts`) and must not show on the map.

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
