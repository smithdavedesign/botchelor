# PRD: The audience’s secret

Type PRD · Effort S · Revenue rank 59 (score 10, helps sell a little) · Coolness rank 64 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Cast secrets stay locked until they come out, and a hidden one goes only into its own side's prompt (`lib/cast-secrets.ts`; #1246, #1250). Sunday's reveal tells the partner's side it has heard the secret (`lib/weekly-reveal.ts`, #1368), and agendas show on the episode page after airing (`lib/game.ts`, #6). **New here:** a card only viewers see before the date, showing one hidden secret. **Watch out:** a secret shown to viewers counts as out under the cast-secrets schedule, and bible souls are never shown.

Viewers are told something the cast doesn’t know: one house character’s secret is shown on screen before the date, so the audience watches the other side walk into it.

## Problem

Dramatic irony is the oldest trick in TV and the show doesn’t use it.

## Goal

Episodes that are more fun to watch because viewers know more than the cast.

## Users

- Viewers.

## Scope and non-goals

- In scope: a pre-date card shown to viewers with one secret about a house character; the secret sits in that character’s private soul.
- Not in scope: secrets about visitors’ characters. The show doesn’t write those, and their private souls are never shown.
- Not in scope: the partner’s model learning the secret.

## Requirements

1. Pick from house characters’ private soul lines marked shareable by Dave.
2. Show the secret card before the episode plays, viewers only.
3. The partner model never receives it (enforced in the backend, as for every private soul).
4. A label on episodes with an audience secret.

## Fit with the product

The private soul still reaches only its own model; viewers seeing a house secret is a show choice Dave makes.

## Success metrics

- Watch-through on secret episodes.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- How often, so it stays special?
