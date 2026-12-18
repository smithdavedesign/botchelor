# PRD: Thought bubbles

Type PRD · Effort S · Revenue rank 73 (score 5) · Coolness rank 58 · Source: Walkable world

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Each cast figure in town has one bubble, shown when you walk up: today's tabloid headline about them, tonight's date (never how it ends), the week's rival, an unfollow, a ceremony line, their opener or the day's event; locals show their first line. All of it is templates and hand-written lines, no model (`lib/town-now.ts`, `app/town/TownStreet.tsx`; #2965, #2966). **New here:** one thought per resident per day, written from mood and recent events, with an owner opt-out. **Watch out:** story state is private to the character that holds it and can't feed public thoughts.

Click anyone on the map to see a short thought.

## Problem

Residents on the map have no inner life you can see.

## Goal

A small, funny peek inside characters’ heads.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: one thought per resident per day, from their mood (H1) and recent events, written by local models.
- Not in scope: thoughts about an unaired date’s ending.
- Not in scope: thoughts from private souls or After Dark content.

## Requirements

1. Write thoughts in the overnight run.
2. Show on click; can unlock a Heartbook entry (I5).
3. Owners can turn thoughts off for their character.

## Fit with the product

Local models; nothing about endings.

## Success metrics

- Clicks per map visit.

## Revenue impact

Score 5.

## Effort

S, after I1 and H1.

## Open questions

- More than one thought a day for house characters?
