# PRD: Secret places unlock

Type PRD · Effort S · Revenue rank 90 (score 0) · Coolness rank 72 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. The town already has daily weather and four times of day (`lib/town-map.ts`, `lib/town-shared.ts`; #2965), ten calendar events a year (TOWN_EVENTS), and one weather-only appearance: Rafe's night-market stall exists only when it rains. **New here:** hidden places that open on a condition, show on the map while open and can be booked as a date setting.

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
