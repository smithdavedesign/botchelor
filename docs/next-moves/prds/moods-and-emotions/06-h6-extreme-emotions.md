# PRD: Comically extreme emotions

Type PRD · Effort S · Revenue rank 79 (score 0) · Coolness rank 50 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No comic behaviours on main. Pieces: each house character's hurt and conflict dials (`lib/character-bible.ts`), a figure's 'doing' line and bubble (`lib/town-now.ts`), Pier Pressure's template stories (`lib/tabloid.ts`), the rebound week (`lib/rebound.ts`). Since 17 Dec: feelings 1-10, companion chats only (`lib/feelings.ts`, #3077). The town stays computed, never simulated.
>
> **Left to build:**
>
> - A reviewed list of comic town behaviours per feeling (place, 'doing' line, bubble), held to the house lines' sensitive-topic filter and ENDING_WORDS.
> - A lobby-job step before 'tabloid' (the day's issue is claimed once): read H1's mood, fire one behaviour past a threshold, store it with a cool-down.
> - Read active behaviours in townFacts and whereIs for the place and 'doing' line; the story already gives the bubble, paper pin, opener and their texts.
> - A Pier Pressure story kind for the behaviour, ending on one action (text them), held to ENDING_WORDS, its tap tracked by story kind.
> - Scope to is_house, not figure kind: villa cast and date partners are 'cast' too. Others, if ever, only by an owner-declared place, never derived regulars.
> - Tests: no behaviour comes from an unaired or private date, and `tests/town.test.ts`'s no-ending sweep covers the new field.
>
> **First step:** House cast only: a strong public feeling (sent home this week, named in the paper) swaps one figure's 'doing' line on /town for a comic one from the list, with one Pier Pressure story.
>
> **David decides:** Who signs off the behaviour list (the PRD's open question).
>
> **Watch out:** town places and lines are computed, so a behaviour needs a new fact source feeding townFacts, as the tabloid and Swoon do.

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
