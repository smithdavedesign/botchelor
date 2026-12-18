# PRD: Tomorrow’s fork

Type PRD · Effort S · Revenue rank 54 (score 10, helps sell a little) · Coolness rank 44 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Viewers already pick tomorrow: each UTC day they vote on three roleplays for two dealt house cast, the vote closes at midnight, and the next hourly pass makes the date (`lib/situations.ts`, `app/SituationVote.tsx`; #1234). On a day the producer staged a beat, the ballot is two or three twists of tomorrow's story (`lib/producer.ts`, #1652), and a dare lane slips the winning dare to one side (`lib/dares.ts`, #1267). **New here:** town events (a storm closes the pier, a stranger at the café) as the ballot, played out in the town. **Watch out:** the winning dare rides a private note the engine reads, so a vote already reaches an engine input there, and a town-event vote must not use that path; votes are per cookie, not per account.

Each evening viewers pick between two events for tomorrow in town (“a storm closes the pier” or “a stranger arrives at the café”). The winner happens overnight.

## Problem

Viewers watch the town but can’t touch it.

## Goal

A small daily vote that makes viewers feel part of the town.

## Users

- Daily visitors.

## Scope and non-goals

- In scope: two event cards each evening, free voting, the winner fed into the overnight run.
- Not in scope: paid votes or events that pick a date’s ending.

## Requirements

1. Generate two town events each day from a pool.
2. Free vote, one per account, closes before the overnight run.
3. The winning event runs in F1 and shows on the morning page.

## Fit with the product

Town events, free, never an ending lever.

## Success metrics

- Votes per day; return rate of voters.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Who writes the event pool: Dave, local models, or both?
