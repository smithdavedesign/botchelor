# PRD: Walk into the venue

Type PRD · Effort M · Revenue rank 36 (score 20, helps sell) · Coolness rank 25 · Source: idea cards, watchlist

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Venues have reviewed backdrops and drawn sets (`lib/portraits.ts`, `lib/sets.ts`; #29), and /town already lets viewers walk Heartsease's venues on a top-down map (#2967). Nothing uses a world model. **New here:** a pre-rendered world-model walk-through of one finale venue per season, under a cost cap Dave approves.

Before a finale airs, viewers get a short walk through the finale location, made with a world model. It could be a paid finale extra, but it is costly to make, so it is for one special moment a season.

## Problem

Venues are text and still art. A finale deserves a place people can step into.

## Goal

One walkable finale venue per season, at a cost Dave approves.

## Users

- Viewers on finale night (B10).

## Scope and non-goals

- In scope: generating one short walk-through per finale venue, from reference art Dave controls, and embedding it on the finale page.
- Not in scope: walk-throughs for every date. Not in scope: interactive scenes with characters.

## Requirements

1. Use the venue’s reference art as the starting image.
2. Generate a short walk-through (the debate page notes Genie 4 at about 10 cents a second, up to 120 seconds, and cheaper live worlds at about 2 cents a second).
3. Pre-render and store it; don’t stream live per viewer.
4. Show it on the finale page before the dates air.
5. A cost cap per season, approved by Dave before any paid render.

## Fit with the product

It shows a place, not an outcome.

## Success metrics

- Views of the walk-through and finale page visits.

## Revenue impact

Score 20. Could be a paid finale extra.

## Effort

M, mostly picking and running the world model.

## Open questions

- Paid extra or free promotion?
- Cost cap per season? Not set.
