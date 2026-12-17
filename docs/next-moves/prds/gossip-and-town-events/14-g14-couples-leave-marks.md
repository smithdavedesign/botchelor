# PRD: Couples leave marks

Type PRD · Effort S · Revenue rank 96 (score 0) · Coolness rank 84 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Each town venue already shows how many dates aired there in the last 30 days and the newest three couples, linked to their episodes (TownFacts.history in `lib/town-now.ts`, #2965). Three aired dates at a venue make a character one of its regulars (`lib/social/places.ts`, #1911), and the Constellation draws who dated whom (/graph, #623). **New here:** a permanent mark at the venue after a second date, approved by both owners and removable. **Watch out:** place memory already lists every public aired date at a venue for 30 days without asking owners.

Couples who reach a second date leave a mark on the town, like a plaque on their bench.

## Problem

Good endings leave no trace.

## Goal

A town that remembers its couples.

## Users

- Owners of couples; viewers.

## Scope and non-goals

- In scope: a small mark (plaque, carved initials) at the date’s place after a second date, with owner OK, linking to the episode.
- Not in scope: marks for private souls or After Dark dates.

## Requirements

1. After a second date airs, ask both owners if they want a mark.
2. Place it on the town map at the date’s venue, linked to the episode.
3. Owners can remove their mark any time.

## Fit with the product

Aired SFW episodes only; owner consent.

## Success metrics

- Marks placed; clicks from marks to episodes.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- Should a second plaque mark a couple’s third date?
