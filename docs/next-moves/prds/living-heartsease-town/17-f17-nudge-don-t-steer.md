# PRD: Nudge, don’t steer

Type PRD · Effort S · Revenue rank 94 (score 0, none directly) · Coolness rank 80 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Walk the town as your own character and walk up to cast: their thread opens and records where and as whom (`lib/town-meet.ts`, #2965). Owners give a character a place (`set_place`, `lib/social/declare.ts`). The house matchmaker only proposes (`lib/house-matchmaker.ts`, #879). No stored meeting or encounter text; placement is computed by design.
>
> **Left to build:**
>
> - New table for a day's meeting (owner, own character, other character, venue, day; one a day per owner), registered in `lib/person-columns.ts` and `lib/account.ts`.
> - Rules for who may be picked: any house character; someone else's character only with a new per-character opt-in; never across a block.
> - Route and picker (a resident, then a venue) on the town's met card, in eight languages; an action on the `companion` MCP tool.
> - `townFacts` reads the day's meetings and `whereIs` stands both at the venue side by side, ahead of their hours, with no date marker.
> - The encounter itself is F1's writer; until F1, a short written exchange per meeting, each side's lines from its own public sheet, PG-checked and stored.
> - The owner's morning read: a notification and a text from their own character (`postFromCharacter`) linking to what happened; F1's morning page once it exists.
> - Tests that a meeting writes no episode, match, second-date request, relationship or story-state row, and that `lib/engine.ts` never reads it.
> - Name it something other than 'nudge' in code and on the page: `nudges`, `setNudge` and `leave_nudge` already mean the owner's standing note.
> - A switch documented in `docs/switches.md`, and a count of meetings asked for a day (the PRD's one metric).
>
> **First step:** With a character of your own: on a house character's card in town, pick a venue for tomorrow. Next day both stand there side by side, and you're sent the few lines they exchanged.
>
> **Watch out:** town placement is computed, not stored, so 'both turn up' needs new state.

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
