# PRD: The Neon Mile bookie

Type PRD · Effort S · Revenue rank 84 (score 0) · Coolness rank 63 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Pieces only: free-point picks on dates (`lib/rules.ts`, `lib/arcs.ts`, #3, #130), dare votes that pay (`lib/dare-points.ts`, #1285), fantasy league (`lib/fantasy.ts`, #2215), leagues, season pool, a date's crowd split (`lib/crowd-call.ts`, #3002). Since 31 Dec one town event has winners: the yearly Awards night keeps whoever tops each title at 23:00 UTC on 31 December (`lib/awards-night.ts`, #3132). No bookie, odds or markets; TOWN_EVENTS is flavour. Real-money betting and point sales are non-goals (`docs/PRDs/PRD.md`).
>
> **Left to build:**
>
> - A bookie: a written local in the Neon Mile arcade room (TOWN_LOCALS in `lib/town-map.ts`, `lib/town-rooms.ts`), with a figure and lines.
> - Markets and picks tables: event, question, options, closing time, hidden outcome; one free pick a person; registered for export and delete.
> - A pick route (readJson) and the bookie's panel in town to place a pick: locals have only written lines today (talk false).
> - Town events with an outcome and an airing time: G2's party and G13's festival. Today the house's Wednesday challenge has a winner, and once a year the Awards night does, from standings anyone can read on /awards.
> - Hold the Wednesday challenge's result until its market closes, and salt its seed: the winner is computable from public code and sheets.
> - Settle once at airing and pay points (pattern: `lib/dare-points.ts`); add the source to getPointsBreakdown, the season pool, league boards and the weekly best-callers board (`lib/streaks.ts`).
> - Odds as flavour from the split of picks (pattern: `lib/crowd-call.ts`), shown after your own pick and under the empty-room rule.
> - The bookie's comment on results in Pier Pressure (the morning page once F1 exists); a switch, docs line, translations, tests.
>
> **First step:** A bookie stands in the Neon Mile arcade; walking up shows Wednesday's house challenge with flavour odds and one free pick; when it airs, right picks earn points and Pier Pressure quotes the bookie.
>
> **David decides:** Say whether a betting theme (a bookie, odds) fits the brand even with free points: the PRD's open question; `docs/PRDs/PRD.md` leaves contest and gambling rules to a lawyer.
>
> **Watch out:** the town events it would cover don't exist yet, and the Wednesday challenge is public as soon as it is written.

A house character runs a free-point book on town events: who shows up to the party, who wins Wednesday’s race.

## Problem

Predictions only cover dates.

## Goal

More things to predict, all with free points.

## Users

- Viewers who like predicting.

## Scope and non-goals

- In scope: a bookie character, odds shown as flavour, free-point bets on town events (G2, G13).
- Not in scope: real money, paid points, or buying better odds. Points are free.
- Not in scope: bets on dates’ endings beyond the existing prediction game.

## Requirements

1. Each town event gets a market that closes before it airs.
2. Outcomes are set at booking and hidden until airing.
3. Bets use free points only; a leaderboard shows the best predictors.
4. The bookie comments on results on the morning page.

## Fit with the product

Free points only; outcomes never sold.

## Success metrics

- Bets per event.

## Revenue impact

Score 0. Engagement only.

## Effort

S.

## Open questions

- Does a betting theme fit the brand, even with free points?
