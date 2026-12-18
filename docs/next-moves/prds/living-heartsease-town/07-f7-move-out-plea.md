# PRD: The move-out plea

Type PRD · Effort S · Revenue rank 71 (score 5, little) · Coolness rank 49 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Departures already carry drama for suitors: the Sunday rose ceremony with the audience's vote, the lead's verdicts and a staged reveal, a save vote and exit interviews (`lib/ceremony.ts`, `lib/ceremony-night.ts`; #1621, #2215, #2750), then a 7-day rebound arc and a canon line (#2948, #2962). Past house cast never leave: between shows they live in town (`lib/town.ts`, #2961). **New here:** a house resident announcing they're leaving, one plea per owner whose character knows them, a stay-or-go outcome and a farewell episode. **Watch out:** own dates refuse house characters (`lib/own-date.ts`), the engine decides date endings, not stay or go, and the town's running joke is a ferry that never leaves.

A house resident announces they are leaving on the ferry. The owner of a character who knows them gets one conversation to change their mind.

## Problem

House cast changes happen without drama.

## Goal

Turn a cast change into a story people take part in.

## Users

- Owners whose characters are friends with the leaver.

## Scope and non-goals

- In scope: a leaving announcement, one plea conversation per eligible owner (written by the owner or played by the model), and an outcome.
- Not in scope: visitors’ characters being made to leave. Only house characters leave this way.

## Requirements

1. Dave marks a house resident as leaving.
2. Owners whose characters had a date or friendship with the resident get one plea through the own-date flow.
3. The outcome (stay or go) is decided by the engine before the plea starts, like any date; the plea colours it.
4. A farewell or “they stayed” episode.

## Fit with the product

The outcome is set at the start, matching the engine-owns-outcomes rule.

## Success metrics

- Pleas made; views of the farewell episode.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- Should see\_again work here as the plea’s one lever?
