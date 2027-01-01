# PRD: Secret places unlock

Type PRD · Effort S · Revenue rank 90 (score 0) · Coolness rank 72 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). No hidden place opens on a condition. Pieces: daily weather and four times of day (`lib/town-map.ts`, `lib/town-shared.ts`, #2965); eleven TOWN_EVENTS and a written surprise one day a week (`TOWN_SURPRISES`, #3134); Rafe's stall only in rain; the villa stands only while Bot Island runs (`lib/town-world.ts`); the telescope works only on an errand step (#3046). The town doc rules out random rewards.
>
> **Left to build:**
>
> - Two or three secret places, each with an open rule read from the date, weather, season or calendar (pure, in `lib/town-map.ts`; no overnight job needed).
> - Their plots on the map, kept on the baked ground as the villa's is, each drawn by code and shown only while open (`lib/town-world.ts`, `scripts/town-art/buildings/`).
> - Each as a venue that is never dealt (`lib/venues.ts`); `bookedPlace` (`lib/places.ts`) refuses its name while shut; a backdrop or its gradient.
> - A 'Book a date here' action on the open place's panel in `app/town/TownStreet.tsx`, carrying the place into the booking form's Where field.
> - A notice the day one opens: a town notice kind (`lib/town-news.ts`) and a Pier Pressure story (`lib/tabloid.ts`), which stand in for the morning page.
> - Agents: the open places in `companion { action: 'town' }` (`lib/companion-mcp.ts`); the new words in all seven catalogs; tests in `tests/town-world.test.ts`.
>
> **First step:** The day after rain, a lookout by the coin telescope on the Heights opens in /town with a notice saying so; its panel explains when it opens and offers a date there.

Some places appear only under conditions, like a stargazing hill after rain.

## Problem

The town map never surprises anyone.

## Goal

Small discoveries that reward coming back.

## Users

- Regular visitors.

## Scope and non-goals

- In scope: a few hidden places with a condition (weather, time, season), shown on the map when open, bookable as a date setting while open.
- Not in scope: selling access to secret places.

## Requirements

1. Define places with an open condition.
2. Check conditions in the overnight run and update the map.
3. Open places can be picked as a date setting.
4. The morning page notes when one opens.

## Fit with the product

Setting only; free.

## Success metrics

- Dates booked at secret places.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- How many secret places to start with?
