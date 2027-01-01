# PRD: Small talk and rare blow-ups

Type PRD · Effort S · Revenue rank 82 (score 0, none directly) · Coolness rank 60 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). For the season's cast in the house: a daily scene retelling aired dates (`lib/house-scenes.ts`, #1649) and confrontations from story-state tensions, two a week, outcome dealt before writing, trust moved (`lib/house-conflict.ts`, #1650); aftermath in Swoon, town 'apart', next-date prompts (`lib/story-state.ts`, #1645). Nothing for town residents. Unchanged since 17 Dec.
>
> **Left to build:**
>
> - A daily town scene: two cast members between shows whose hours cross at a venue, written by the house-scene writer with its line checks.
> - Encounter kinds dealt by seed at set odds (small talk, warm, blow-up); today a confrontation fires only from a story-state tension at threshold.
> - A town blow-up's aftermath the next night (made up or fell out), moving the pair's story-state trust as a house confrontation does.
> - Town scenes shown where they happened: the venue's panel in /town (as the house's scene is overheard at its gate) and Pier Pressure.
> - Opted-in visitors' characters in town scenes, never in a blow-up without the owner's opt-in (needs F1's opt-in).
> - One setting for the odds that the dealer reads (the producer dial, F15); today's pace knobs are caps in `lib/house-conflict.ts`.
>
> **First step:** One short scene a day between two cast members between shows whose written hours cross at a venue, shown in that place's panel in /town and on /house.
>
> **Watch out:** blow-ups come from story-state tensions, not dice, and the aftermath may only reach prompts: the pair's running chemistry and trust is an engine input.

Most town encounters are small talk. Now and then, at low odds, two residents have a real fight, and the aftermath is a coin flip: make up or fall out.

## Problem

If every encounter is dramatic, nothing is.

## Goal

A believable rhythm: mostly quiet, with rare big moments.

## Users

- Morning page readers.

## Scope and non-goals

- In scope: encounter types with set odds in the overnight run; a blow-up and its aftermath.
- Not in scope: blow-ups between visitors’ characters without opt-in to town life.

## Requirements

1. Encounter odds: mostly small talk, a few warm moments, rare blow-ups (tuned by the producer dial, F15).
2. A blow-up rolls an aftermath next night: make up or fall out.
3. The result feeds the pair’s mood at their next booking.

## Fit with the product

Town only; the mood is read at booking like any input.

## Success metrics

- Morning page clicks on blow-up items.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- What blow-up rate feels right?
