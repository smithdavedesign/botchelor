# PRD: Fads and catchphrases

Type PRD · Effort S · Revenue rank 70 (score 5) · Coolness rank 39 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Pieces only, unchanged since 17 Dec: per-line reaction counts per episode (`lib/line-reactions.ts`, #2220; no cross-episode read), episodes.best_line (`lib/showrunner.ts`), Pier Pressure's daily quote story (`lib/tabloid.ts`, #2961), sheet catchphrase (`lib/extras.ts`, `lib/tics.ts`). No fad pick, credit or 7-day repeat. Town is computed, not simulated (`docs/PRDs/walkable-heartsease.md`).
>
> **Left to build:**
>
> - Weekly pick: the most-reacted line among the week's aired public SFW dates (new read in `lib/line-reactions.ts`), stored one row a week with speaker and episode.
> - Lobby-job step that claims the week's fad once, with a floor of taps and a fallback when nobody reacted (house-cast best_line, or none).
> - Owner opt-in before a visitor's character's line can be picked (the folder's rule; no town-life opt-in exists); exclude private, unlisted and After Dark dates.
> - Pier Pressure 'fad' story for 7 days crediting the character and linking the episode, also in Heartsease today (`lib/tabloid.ts`).
> - Residents repeat it for 7 days: locals' bubbles (`lib/town-now.ts`) and the cast's town-talk line (`lib/town-talk.ts`); in the overnight run once F1 exists.
> - Keep the fad out of date prompts, or exempt it from dateTic and stale_catchphrase (`lib/conversation.ts`, `lib/quality.ts`), which retire repeated phrases.
> - A switch with its `docs/switches.md` line and .do entry; tests: no ending word in the quoted line, 7-day fade, page words translated.
>
> **First step:** Pier Pressure runs 'What the Mile is saying this week': the most-tapped aired line, its speaker and a link to the episode; two locals on Neon Mile say it in their bubbles.
>
> **Watch out:** the date critic calls a third use of a phrase a tic and retires words leaned on across dates (dateTic in `lib/conversation.ts`, `lib/quality.ts`), which fights a week-long fad in date lines.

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
