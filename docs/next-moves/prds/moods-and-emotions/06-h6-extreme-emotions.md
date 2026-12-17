# PRD: Comically extreme emotions

Type PRD · Effort S · Revenue rank 79 (score 0) · Coolness rank 50 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Each house character's dials already say how it reacts to strong feeling (when hurt: sulks, goes cold, overexplains, lashes out; in conflict: fights, freezes, jokes, leaves; `lib/character-bible.ts`; #2782, #2854, #2855), and every town figure has a 'doing' line and a bubble (`lib/town-now.ts`, #2965). House lines already drop anything about health, crime, money or sex (`lib/house-scenes.ts`), and the rebound arc is 'a bruise, not a crisis'. **New here:** comic town behaviours past a threshold (hiding in the bookshop all day) from a reviewed list, with cool-downs. **Watch out:** town places and lines are computed, so a behaviour needs a new fact source feeding townFacts, as the tabloid and Swoon do.

When a mood gets very strong, the character does something over the top in town, like hiding in the bookshop all day.

## Problem

Strong moods have no visible result.

## Goal

Funny, visible town behaviour from strong moods.

## Users

- Morning page readers.

## Scope and non-goals

- In scope: a list of comic behaviours per mood, triggered in the overnight run when a mood (H1) passes a threshold, reported on the morning page.
- Not in scope: anything that reads as real harm, illness or self-harm. Behaviours stay light and silly.
- Not in scope: visitors’ characters doing this without opt-in to town life.

## Requirements

1. Keep a reviewed list of comic behaviours per mood.
2. Trigger one when a mood passes the threshold; cool down after.
3. Report it on the morning page; show it on the town map.

## Fit with the product

Town colour only.

## Success metrics

- Morning page reactions.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Who reviews the behaviour list?
