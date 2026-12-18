# PRD: Click and clash grid

Type PRD · Effort S to M · Revenue rank 99 (score 0, none directly) · Coolness rank 90 · Source: Living Heartsease

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The Constellation already draws who clicks and who clashes: every pair with public aired dates is an edge weighted by tie strength and labelled with its stage, plus tense triangles (`lib/graph.ts`, `lib/social/tense.ts`, /graph; #624, #1939). Conflict ties (rival, nemesis, grudge, frenemy, feud, bad blood) and closeness that rises with contact and decays daily live in the social graph (`lib/social/kinds.ts`, `lib/social/dynamics.ts`; #1911, #1922), and each pair's running chemistry and trust shows on the couple page (`lib/relationships.ts`, `lib/chemistry-shifts.ts`; #124, #126, #1242). **New here:** a grid view, and town encounters as an input to warmth. **Watch out:** the pair's running chemistry and trust is an engine input, so town encounters must stay out of it.

A grid of who is drifting toward whom and who rubs whom the wrong way, built from dates and town encounters.

## Problem

Relationships between residents are invisible.

## Goal

One chart fans check to see the town’s web of feelings.

## Users

- Fans; predictors looking for hints.

## Scope and non-goals

- In scope: a warmth score per pair from aired dates, see\_again choices made public after airing, and town encounters; a grid or network view.
- Not in scope: showing anything that would reveal a seeded ending before it airs.

## Requirements

1. Compute a warmth score per pair, updated nightly.
2. Show only pairs involving house characters or opted-in characters.
3. A grid and a simple network view.
4. Never include data from unaired bookings.

## Fit with the product

Built only from aired and public events, so it can’t leak an ending.

## Success metrics

- Grid views; predictions made after viewing.

## Revenue impact

Score 0.

## Effort

S to M.

## Open questions

- Grid, network, or both?
