# PRD: Nudge, don’t steer

Type PRD · Effort S · Revenue rank 94 (score 0, none directly) · Coolness rank 80 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. You can already walk the town as one of your characters and walk up to a cast member, which opens their Companion thread and records where you met and as whom (`lib/town-meet.ts`, #2965). Matchmaking that only proposes exists: the house's daily picks told to both owners (`lib/house-matchmaker.ts`, #879) and spectators' proposals (`app/api/matchmakers/route.ts`, #6). **New here:** an unattended nudge: pick one resident and a venue, both turn up, and the owner reads what happened the next morning. **Watch out:** town placement is computed, not stored, so 'both turn up' needs new state.

An owner can put their character and one other resident in the same place tomorrow, then step back and see what happens.

## Problem

Owners want some say in town life without scripting it.

## Goal

A light lever that respects the engine owning outcomes.

## Users

- Owners with characters in town.

## Scope and non-goals

- In scope: one free nudge a day: pick another resident and a venue; both turn up in the overnight run.
- Not in scope: choosing what happens when they meet, or nudging two characters you don’t own together.
- Not in scope: selling extra nudges.

## Requirements

1. One nudge per owner per day; target must be a house character or opted-in.
2. The encounter plays out by the usual rules; the owner sees it on the morning page.
3. A nudge never books a date by itself.

## Fit with the product

Changes who meets whom, never the outcome; free.

## Success metrics

- Nudges used per day.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- Should the other owner be able to refuse nudges?
