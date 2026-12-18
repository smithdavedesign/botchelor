# PRD: Words become things

Type PRD · Effort S to M · Revenue rank 64 (score 5, little) · Coolness rank 10 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Promises are already tracked: each side's plan for next time is read from the morning-after texts or the closing lines and marked kept when a later date picks up its words, else missed, shown to owners on the couple page (`lib/relationships.ts`; #124, #2658). Named things carry into the couple's next prompt (`lib/named-things.ts`, #2648), and small gifts turn up after public aired dates (`lib/character-gifts.ts`, #1698). **New here:** promises resolved between dates, kept or pointedly broken, shown publicly on the morning page. **Watch out:** plans sit on the owner layer, 'kept' is decided by what a later date says, and gifts come from a catalogue, not from promises.

When a character promises something on a date (“I’ll bake you a lemon tart”), it turns up the next day in town, or pointedly doesn’t.

## Problem

Promises on dates vanish once the episode ends.

## Goal

Follow-through that makes dates feel real and gives the morning page small payoffs.

## Users

- Viewers of a date and the morning page.

## Scope and non-goals

- In scope: extracting promises from aired transcripts, resolving them in the overnight run (kept or broken), and showing the result.
- Not in scope: kept or broken promises changing a past ending. They can feed the mood going into the pair’s next date.

## Requirements

1. A local model pulls concrete promises from each aired transcript.
2. The overnight run decides kept or broken from each character’s sheet.
3. The morning page shows “the lemon tart arrived” or “no tart”.
4. For visitors’ characters, the result is a suggested memory.

## Fit with the product

Town follow-up only.

## Success metrics

- Morning page clicks on promise items.

## Revenue impact

Score 5.

## Effort

S to M.

## Open questions

- Should viewers predict whether a promise is kept (free points)?
