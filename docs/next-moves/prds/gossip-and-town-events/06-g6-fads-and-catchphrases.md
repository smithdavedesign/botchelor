# PRD: Fads and catchphrases

Type PRD · Effort S · Revenue rank 70 (score 5) · Coolness rank 39 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Viewers already react to single lines (swoon, cringe, dead; `lib/line-reactions.ts`, #2220), every episode picks a best line (`lib/showrunner.ts`, #6), and Pier Pressure quotes one (#2961). Sheets have a catchphrase field (`lib/extras.ts`, #73). **New here:** a weekly fad line chosen from reactions, credited, repeated by residents for 7 days and shown on the morning page. **Watch out:** the date critic calls a third use of a phrase a tic and retires words leaned on across dates (dateTic in `lib/conversation.ts`, `lib/quality.ts`), which fights a week-long fad in date lines.

A phrase from an aired date catches on and spreads around Neon Mile for a week.

## Problem

Good lines vanish after one episode.

## Goal

Let the town pick up and repeat the best lines.

## Users

- Viewers.

## Scope and non-goals

- In scope: pick one aired line a week (most reactions), residents use it in town encounters, fade it after a week.
- Not in scope: lines from private souls or After Dark.

## Requirements

1. Choose the line from public reactions to aired SFW episodes.
2. Credit the original character and episode.
3. Residents use the phrase in the overnight run for 7 days.
4. Show the current fad on the morning page.

## Fit with the product

Colors lines only.

## Success metrics

- Visits to the credited episode.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- Should owners be asked before their line becomes a fad?
