# PRD: The Neon Mile bookie

Type PRD · Effort S · Revenue rank 84 (score 0) · Coolness rank 63 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Free-point predictions already cover dates (the ending, the drama pick, dealbreakers, matchmaker, arcs; `lib/rules.ts`, `lib/arcs.ts`; #3, #130), dare votes pay points (`lib/dares.ts`, `lib/dare-points.ts`; #1267, #1285), and there are a fantasy league on rose ceremonies (`lib/fantasy.ts`, #2215) and prediction leagues (/leagues). **New here:** a bookie character, odds as flavour, and markets on town events. **Watch out:** the town events it would cover don't exist yet, and the Wednesday challenge is public as soon as it is written.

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
