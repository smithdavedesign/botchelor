# PRD: Island blackout

Type PRD · Effort S · Revenue rank 55 (score 10, helps sell a little) · Coolness rank 55 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Formats are cosmetic notes added to both the narrator's and the actors' prompts plus an episode badge, and they never touch the engine (`lib/formats.ts`, #27). Seasons have a weekly twist calendar of formats and producer events (`lib/season-format.ts`, `lib/rules.ts`; #1269), and the island format and Bot Island exist (Bot Island off until BOT_ISLAND is on). **New here:** a blackout night as one more format: candlelit venue text, a mood note and a badge.

The lights go out on Bot Island for a night. Dates happen by candlelight and characters say things they wouldn’t in daylight.

## Problem

Island weeks (A6) can feel the same. A special night gives one episode a different mood.

## Goal

One themed night per season that stands out.

## Users

- Bot Island viewers.

## Scope and non-goals

- In scope: a blackout setting that changes venue descriptions and adds a “truth in the dark” mood note to both models.
- Not in scope: forcing characters to reveal their private soul. The mood note invites honesty; each model chooses what to say from its own sheet and soul.

## Requirements

1. A blackout flag on an island night changes the venue text and lighting in clips.
2. A mood note passed to both models at booking.
3. A blackout badge on those episodes.

## Fit with the product

Scenery and mood only. Endings set at booking; private souls stay private.

## Success metrics

- Views of blackout episodes.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Once per season or once per island?
