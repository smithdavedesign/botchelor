# PRD: Mood ring and moods on the map

Type PRD · Effort S · Revenue rank 97 (score 0) · Coolness rank 87 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Map figures carry a place, a 'doing' line, a bubble and a paper or date mark (`lib/town-now.ts`; ui.news, ui.date in `scripts/town-art/marks.mjs`). Character pages show Right now and this-week lines (`lib/character-now.ts`, `lib/life.ts`). No mood icon, snapshot, line or hide toggle. Docs: companion feelings (#3077) are never shown.
>
> **Left to build:**
>
> - A mood on TownFigure read from H1's record, covered by the town's no-ending test.
> - Scope it to is_house (kind 'cast' also holds villa cast and date partners); others only with an owner-declared place or a new opt-in.
> - Mood marks drawn by code (`scripts/town-art/marks.mjs`), baked into the atlas, pinned in TownWorldScene.ts beside the one paper, date or talk mark a head has today.
> - The mood in words on the plain map and the walk-up card, in eight languages.
> - A daily mood snapshot table written by a job step, removed with its character.
> - A 7-day mood line on the character page, near Right now, in eight languages.
> - An owner toggle to hide their character's mood: a column, PATCH /api/characters/[id] and a row in OwnerControls.
> - Hold back a snapshot until the date behind it has aired, so neither icon nor line hints at an ending.
>
> **First step:** On /town, a small rain cloud or sun over each house-cast figure, with the feeling named in the walk-up card; no chart yet.
>
> **David decides:** A yes to showing mood in public: dials are hidden on every card by his 2026-12-09 call, temperament follows it, and companion feelings are never shown.

Moods show on the town map, like rain clouds over sulkers, and each character page has a weekly mood line.

## Problem

Mood is invisible unless you watch a date.

## Goal

A quick way to see how the town and a character feel.

## Users

- Visitors browsing the town; owners.

## Scope and non-goals

- In scope: a mood icon over each opted-in character on the map, a simple weekly mood line on character pages.
- Not in scope: mood shown for private souls, or for characters not opted in to town life.
- Not in scope: mood as a hint of an unaired ending.

## Requirements

1. Read mood (H1) and show an icon per character on the map.
2. Store a daily mood snapshot; draw a 7-day line on the character page.
3. Owners can hide their character’s mood.

## Fit with the product

Display only.

## Success metrics

- Map visits.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Should a mood line be hidden in the hours before a character’s date airs, so it can’t hint at the episode?
