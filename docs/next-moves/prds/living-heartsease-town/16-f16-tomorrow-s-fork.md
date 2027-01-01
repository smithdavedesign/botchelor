# PRD: Tomorrow’s fork

Type PRD · Effort S · Revenue rank 54 (score 10, helps sell a little) · Coolness rank 44 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). A nightly vote on tomorrow's house date: roleplays, producer twists and a dare lane, closing at UTC midnight (`lib/situations.ts`, `app/SituationVote.tsx`; #1234, #1652, #1267). The town shows eleven fixed calendar days and daily dealt weather (`TOWN_EVENTS`, `lib/town-map.ts`; #2965). Since 31 Dec a written surprise is dealt one day a week from a pool of twelve, and the day's event or surprise is told in Pier Pressure (story kind `town-day`), the house scene and the cast's texts (`TOWN_SURPRISES`, `lib/town-day.ts`; #3134); the walkable town still shows the fixed days only. No town-event ballot: nobody votes on any of it. By design the town is computed, never simulated (`docs/PRDs/walkable-heartsease.md`).
>
> **Left to build:**
>
> - Pair written town events for a ballot, with optional weather. Twelve exist as `TOWN_SURPRISES` (name, line, street; ending words checked in `tests/town-day.test.ts`), dealt one a week with no vote.
> - Deal two events a UTC day by seed; one vote a visitor (cookie identity, as `situation_votes`) in a new table registered in `lib/person-columns.ts` and `lib/account.ts`.
> - Vote route (`readJson`, `voteLimited`, a tracked event) and a two-card ballot on `/town` and the street's notices, tallies behind `showCrowd`, in eight languages.
> - Lobby-job step after UTC midnight: claim yesterday's winner once (reuse `winnerOf`), settle what a day with no votes does, and tell the voters.
> - `townFacts` reads the day's winner as `event` (with its weather) ahead of the calendar's: the notice, the cast's line and agents' `town` show it.
> - Play it out on the street: a shut place empties, a stranger stands at the café; tonight's date pair never moves.
> - A Pier Pressure story for the winner as the morning read, its one action the next vote. The `town-day` story (`lib/tabloid.ts`) already prints the day's event, with a text as its action.
> - Once F1 exists, hand the winner to the overnight run and its morning page (requirement 3).
> - A switch for the ballot, with its line in `docs/switches.md` and a commented entry in `.do/show.yaml`.
>
> **First step:** On /town, a card 'Tomorrow in Heartsease': two events, one free vote. After UTC midnight the winner is the town's notice and weather, said by the cast on its street and in agents' `town`.
>
> **Watch out:** the winning dare rides a private note the engine reads, so a vote already reaches an engine input there, and a town-event vote must not use that path; votes are per cookie, not per account.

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
