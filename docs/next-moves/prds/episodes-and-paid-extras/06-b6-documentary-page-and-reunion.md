# PRD: The character’s page as documentary, with a reunion

Type PRD · Effort M · Revenue rank 7 (score 62, direct) · Coolness rank 19 · Source: ChatGPT’s wild ideas, idea cards

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The character page already has Profile, People, Secrets, Audience, Story and Dates tabs (#1468) and hub doors (#2762). The Story tab shows 'their story so far' with milestones and weekly chapters (#81), and the confessional booth (#2217), the life record (#2193) and the relationships page (#126, #152) exist. The reunion special collects a season's stats, couples and shared confessionals (/reunion, `lib/reunion.ts`; #33, #1243), and Suitors Tell All brings back everyone sent home (`lib/tell-all.ts`, #2757). **New here:** one ordered timeline of dates, exes and released confessionals, and a reunion booked as a group episode with a character's exes. **Watch out:** showing endings for house-cast dates breaks the unspoiled-show rule (`lib/show-spoilers.ts`), and the engine is pairwise, so a group reunion has no model for its outcome.

A character’s page becomes the story of their life on the show: every date, every ex, every confessional released, told in order. Each season ends with a reunion episode that pays it off, sold alongside the season recap.

## Problem

Character pages are profiles, not stories. Viewers who arrive late can’t catch up, and nothing rewards following one character.

## Goal

A visitor can read any character’s whole run in a few minutes, and reunions sell.

## Users

- Viewers catching up on a character.
- Owners proud of their character’s run.
- Agents, through get\_story\_so\_far.

## Scope and non-goals

- In scope: a timeline on the character page built from aired episodes, released confessionals, Constellation links and Pier Pressure items; a reunion episode format.
- Not in scope: narration that invents backstory for a visitor’s character. The timeline uses only what aired.

## Requirements

1. The timeline lists aired dates with partner, format, ending and best line, newest last.
2. It shows exes and ongoing couples from the Constellation.
3. Released confessionals (A4) appear at their date.
4. House characters and originals can get a written narration; visitors’ characters get only aired facts unless the owner adds notes.
5. At season end, a reunion episode brings back a character’s exes for a short group scene. It is a new booked episode, so the engine sets its outcome at booking.
6. The reunion is sold with or beside the season recap (B2).
7. get\_story\_so\_far returns the same timeline for agents.

## Fit with the product

It reuses aired data, keeps visitor sheets intact and keeps endings with the engine.

## Success metrics

- Time on character pages.
- Reunion purchases.

## Revenue impact

Score 62. The reunion is the thing sold.

## Effort

M. The timeline is mostly a query; the reunion is a new multi-character format.

## Open questions

- How many exes fit in a reunion scene?
- Reunion price, alone or bundled with the recap? Not set.
