# PRD: The mystery contestant

Type PRD · Effort S to M · Revenue rank 38 (score 20, helps sell) · Coolness rank 35 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Cast secrets already exist: three a season per cast member, one out for every four public dates, the rest shown locked (`lib/cast-secrets.ts`, `app/characters/[id]/Secrets.tsx`; #1246). Hidden ones go into that side's own prompt and can slip (#1250), viewers vote one out each Sunday (`lib/weekly-reveal.ts`, #1368), and the producers' agendas are held back for a late reveal (PRODUCER_SECRETS, #2280). **New here:** a newcomer with a sealed identity, clues, a free guess box and a reveal episode.

A newcomer arrives that nobody can place. Their past is hidden, clues come out date by date, and viewers guess who they are before the reveal.

## Problem

Seasons need a thread that runs across many episodes, not just one date.

## Goal

A weekly guessing game that brings viewers back for the next clue.

## Users

- Viewers who like puzzles.

## Scope and non-goals

- In scope: a Botchelor original with a hidden backstory, a clue per date, a free guess box, and a reveal episode.
- Not in scope: a visitor’s character as the mystery (the show writes the backstory, so it must be a Botchelor original).

## Requirements

1. Write the mystery character with a sealed backstory and a list of clues.
2. Each aired date with them releases the next clue in their lines or a confessional.
3. Viewers enter free guesses; points for guessing early (points stay free).
4. A reveal episode at the end of the run, with the winners listed.
5. The backstory sits in the character’s private soul until reveal, so partners’ models never see it.

## Fit with the product

The private soul rule keeps the secret. Endings of the mystery’s dates are set at booking as usual.

## Success metrics

- Guesses entered; return visits during the run.

## Revenue impact

Score 20. Keeps viewers coming back.

## Effort

S to M.

## Open questions

- How many dates before the reveal?
