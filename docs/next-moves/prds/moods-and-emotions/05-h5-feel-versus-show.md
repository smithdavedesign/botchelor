# PRD: What they feel versus what they show

Type PRD · Effort S · Revenue rank 65 (score 5) · Coolness rank 24 · Source: Moods

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Felt versus said is built: every line has a private thought the other never hears, shown to viewers after airing under its line and beside the diary cam, with each side's see-again answer (`lib/inner-life.ts`, `app/episodes/[id]/DiaryCam.tsx`; #1250). The lifelike dials set how a character hides (honesty, what it hides and what unlocks it) for the whole house cast and optionally in /create (`lib/character-bible.ts`; #2782, #2854, #2855), and characters tell people who watched what they didn't say on camera (`lib/last-date.ts`, #2782). **New here:** a 'shown mood' field, one deliberate tell per date, and the tell line highlighted after airing.

A character can feel one thing and show another, and viewers can spot the tell, like a hurt feeling hidden behind a dry joke.

## Problem

Lines say exactly what characters feel, which is flat.

## Goal

Subtext viewers enjoy catching.

## Users

- Viewers; predictors who read tells.

## Scope and non-goals

- In scope: a shown mood separate from the felt mood (H1), a tell written into a line, the tell revealed after airing.
- Not in scope: tells that give away the ending before airing.

## Requirements

1. Add a shown mood to the mood record.
2. When felt and shown differ, the line writer adds one small tell.
3. After airing, the episode page can highlight the tell.
4. Tells may feed the Heartbook (I5).

## Fit with the product

Lines only; endings untouched.

## Success metrics

- Viewer reactions on tell lines.

## Revenue impact

Score 5.

## Effort

S, after H1.

## Open questions

- How often should a date include a tell?
