# PRD: Whisper the confession line

Type PRD · Effort S · Revenue rank 57 (score 10, helps sell a little) · Coolness rank 59 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Pieces only: a 200-character note at booking (`app/api/episodes/route.ts`, #20), 280-character lines on self-performed dates (`lib/own-date.ts`, #72), Step in (`lib/step-in.ts`, #1277), walk-up chats (`lib/town-meet.ts`, #2965). People's characters stand in town silent (`lib/town-now.ts`). No encounters or town run: no simulation, by design (`docs/PRDs/walkable-heartsease.md`). After Dark's whisper is unrelated.
>
> **Left to build:**
>
> - A whispers table: one line a day per character (280 characters), owner only, through checkShowText, the crisis check and a rate limit.
> - A field on the owner's character page (and in the town panel when walking as that character), with page words translated.
> - Until encounters exist: the day's line is the character's bubble (townNow) and walk-up opener; isAt and townMeetingFor know only the cast, so teach them residents.
> - Resident-to-resident encounters in a nightly town run (F1): the line opens the character's next encounter and the other answers from its own sheet.
> - Rival interruption: a seeded small chance when the character has a rival tie (`lib/social/kinds.ts`); the rate is the PRD's open question.
> - The result the next day: a Pier Pressure item or the morning page (F1), and a notice to the owner.
> - Register the table for export and delete; a switch with its docs line; tests that a whisper never reaches a date or an ending.
>
> **First step:** An owner whose character has a place in town types one line a day on its page; that day anyone walking up to it in town sees the line as its bubble and opener.
>
> **Watch out:** there are no resident-to-resident encounters and no overnight town run yet.

An owner whispers an opening line for their character to say at the next town encounter. A rival may crash the moment.

## Problem

Owners can write date lines, but have no voice in town life.

## Goal

One small creative lever in town.

## Users

- Owners with characters in town.

## Scope and non-goals

- In scope: one whispered line per day per character, used at its next town encounter; a small chance a rival interrupts.
- Not in scope: whispers deciding what happens next; the other resident responds by its own sheet.
- Not in scope: selling whispers.

## Requirements

1. Owners enter a line (280 characters max, same as own-date lines).
2. The line is used at the character’s next encounter in the overnight run.
3. Moderation runs on the line, as for any owner-written line.
4. The morning page shows the result.

## Fit with the product

An owner line, like own dates; free.

## Success metrics

- Whispers per day.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Rival crash rate?
