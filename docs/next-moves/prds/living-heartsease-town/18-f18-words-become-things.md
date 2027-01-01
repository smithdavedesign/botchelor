# PRD: Words become things

Type PRD · Effort S to M · Revenue rank 64 (score 5, little) · Coolness rank 10 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Each side's plan after a date is read by rule from morning-after texts, later texts or closing lines, and marked kept or missed by a later date's words, owners only (`lib/relationships.ts`, couple page; #124, #2658). Catalogue gifts follow public aired dates (`lib/character-gifts.ts`, #1698). No public result, no between-dates verdict.
>
> **Left to build:**
>
> - Pull concrete promises (who, to whom, the thing) from the whole publicly aired transcript: free model, the `PLAN` rule as fallback, never After Dark dates.
> - Store each promise in its own table (date, by, to, thing, status, resolved at), following its date when that is hidden or made private.
> - A nightly step settles each open promise once, kept or broken, from the promiser's sheet (seeded rules as gifts use), never from the date's ending.
> - A kept promise becomes the thing: a gift row naming it (`character_gifts`) in place of that date's catalogue gift, so the couple's thread shows it.
> - A public daily item, 'the lemon tart arrived' or 'no tart': a Pier Pressure story kind (`lib/tabloid.ts`) with one action, clicks tracked.
> - Show the result on the couple page to everyone when the promise was said in publicly aired lines; owner-only texts stay owner-only.
> - People's characters: keep the result as an owner-only memory the owner can forget (`rememberSfw`, a new source); the approve-first step is A3's.
> - One status per promise: reconcile the nightly verdict with `settlePlans`, which marks a plan kept only when a later date repeats its words.
> - Once F1 exists, move the settling into the overnight run and the item onto its morning page.
>
> **First step:** The day after a house couple's date airs, Pier Pressure and their public thread say 'The lemon tart arrived' or 'No tart', from a promise in the date's closing lines, linking to the date.
>
> **Watch out:** plans sit on the owner layer, 'kept' is decided by what a later date says, and gifts come from a catalogue, not from promises.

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
