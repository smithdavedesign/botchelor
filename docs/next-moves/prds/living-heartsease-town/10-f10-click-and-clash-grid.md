# PRD: Click and clash grid

Type PRD · Effort S to M · Revenue rank 99 (score 0, none directly) · Coolness rank 90 · Source: Living Heartsease

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). The network view is live: /graph draws every public pair weighted by tie strength, with Love, Friends, Rivals, Gossip and Everything views and tense triangles (`lib/graph.ts`, `lib/social/lenses.ts`, `lib/social/tense.ts`; #624, #1939); closeness is recomputed daily from aired contact (`lib/social/dynamics.ts`, #1922); /house has this week's story map (`lib/story-map.ts`). No grid view.
>
> **Left to build:**
>
> - A grid view on /graph: the season's cast down and across, each cell coloured by the pair's public tie and linked to the couple page.
> - Count see_again answers as public reciprocity only where the diary cam already shows them after airing (house sides, shared confessionals); tieStrength uses second dates today.
> - Town encounters as contact: once residents' encounters are written (F1, F3), log them as evidence that lifts social_ties closeness, never the pair's chemistry or trust.
> - Count grid views and predictions made after one, the PRD's measure, with data-track events.
>
> **First step:** On /graph, a Grid toggle beside the sky: this season's cast down and across, each cell green to red by how the pair stands, linking to their couple page.
>
> **David decides:** Grid, network or both (the PRD's open question): the network is live, and few people opened it.
>
> **Watch out:** the pair's running chemistry and trust is an engine input, so town encounters must stay out of it.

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
