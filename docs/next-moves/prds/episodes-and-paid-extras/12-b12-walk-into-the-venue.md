# PRD: Walk into the venue

Type PRD · Effort M · Revenue rank 36 (score 20, helps sell) · Coolness rank 25 · Source: idea cards, watchlist

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No world-model walk-through and no provider for one. Pieces: reviewed venue backdrops and show sets (`lib/portraits.ts` `venueBackdrop`, `lib/show-sets.ts`; #29), the top-down town (#2967) with two pixel-art rooms to walk into since 27 Dec (`lib/town-rooms.ts`, #3043). `docs/audits/2026-11-28-field-research.md` lists world models under 'Not worth it yet'.
>
> **Left to build:**
>
> - Pick the renderer with one capped render from a backdrop: Genie 4's API is unproven; Replicate's Wan image-to-video is wired (`lib/showcase-loops.ts`: five seconds, about 11¢).
> - A render script: backdrop in, one stored clip out, frames through the PG check (as `lib/showcase-loops.ts`), cost held against a season cap like `holdFilmBudget` (`lib/date-film.ts`).
> - Name each season's finale venue (the stage set or the final date's place) in the season format or on /admin/season.
> - Play the stored clip on the season page in finale week before the dates air, with a poster frame and the AI-made label.
> - A switch and the season's cost cap, documented in `docs/switches.md` and .do/show.yaml.
>
> **First step:** In finale week the season page plays one stored 15-second walk through the rose-ceremony stage, rendered once from `public/cast/set-stage-v3.webp`.
>
> **David decides:** An account and a capped key at the provider; the cost cap per season, approved before any paid render; paid extra or free promotion.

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
