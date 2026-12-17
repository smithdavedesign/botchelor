# PRD: Places and weather set the mood

Type PRD · Effort S · Revenue rank 95 (score 0) · Coolness rank 83 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. The town already deals one weather a day for everyone, used to place figures and draw the town (townWeather in `lib/town-map.ts`, #2965), though it reaches no date or text prompt. Each venue's prompt is a stage direction with its own small trouble (`lib/venues.ts`, #18), and the rule is that a venue is never a thumb on the scale and the engine never reads one (`lib/venues.ts`, `lib/casting-sway.ts`). **New here:** a mood tag per place and weather, applied at the start of a date or scene, and the place's mood on the booking screen.

The jazz bar makes people flirty; sea fog makes them wistful.

## Problem

Places and weather are only backdrops.

## Goal

Settings that change how a date feels.

## Users

- Owners picking a date place; viewers.

## Scope and non-goals

- In scope: each place and weather type carries a small mood nudge (H1) applied at the start of a date or town scene.
- Not in scope: a place making an ending more likely. Picking the jazz bar is not a way to buy or steer a second date.

## Requirements

1. Add a mood tag to each place and weather type.
2. Apply the nudge at the start of a scene.
3. Show the place’s mood on the booking screen as flavour.

## Fit with the product

Lines only; booking settings that set endings stay as they are.

## Success metrics

- Variety of places picked.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Does the town have a weather system yet, or does this need one?
