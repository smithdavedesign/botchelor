# PRD: Haunted by a bad date

Type PRD · Effort S · Revenue rank 42 (score 15, helps sell) · Coolness rank 14 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Exes already turn up. The ex_returns format puts a real past partner nearby (`lib/formats.ts`, findEx in `lib/simulation.ts`; #27, #34), twist weeks use the producer event 'a face from the past' (`lib/rules.ts`, `lib/season-format.ts`), and house confrontations come back as Swoon unfollows, Pier Pressure stories and lines in texts (`lib/house-conflict.ts` #1650, `lib/swoon.ts` #2961). **New here:** disaster pairs marked to haunt each other, capped cameos at town venues, and a 'spot the ghost' counter. **Watch out:** findEx prefers past partners who reached a second date, the opposite of a disaster.

After a disaster, the other character keeps turning up: at the pier, in the background of a later date, in a confessional. A running gag that viewers spot.

## Problem

A disaster ends and is gone. Recurring cameos turn it into a running joke.

## Goal

Cameos that make long-time viewers laugh and look for the next one.

## Users

- Regular viewers.

## Scope and non-goals

- In scope: a background cameo line or mention in later episodes for a past disaster partner.
- Not in scope: the cameo affecting the later date’s ending.
- Not in scope: visitors’ characters as the ghost without their owner’s opt-in.

## Requirements

1. After a disaster, flag the pair as haunt-eligible if both are house characters or both owners opted in.
2. In a later episode at a town venue, pass a one-line cameo note to the narration.
3. At most one cameo per episode and a few per pair.
4. A “spot the ghost” counter on the character page.

## Fit with the product

Narration only; endings set at booking.

## Success metrics

- Comments and votes on episodes with cameos.

## Revenue impact

Score 15.

## Effort

S.

## Open questions

- How many cameos before it gets old?
