# PRD: Whisper the confession line

Type PRD · Effort S · Revenue rank 57 (score 10, helps sell a little) · Coolness rank 59 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Owners already pass a note of up to 200 characters into their side's prompt at booking (note_from_creator in `app/api/episodes/route.ts`, #20), write every line on their own dates (`lib/own-date.ts`, #72) or play a date live in Step in (`lib/step-in.ts`, #1277), and walking up to a character in town opens a Chat with them (`lib/town-meet.ts`, #2965). **New here:** one whispered line a day, used at the character's next town encounter, with a chance a rival interrupts. **Watch out:** there are no resident-to-resident encounters and no overnight town run yet.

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
