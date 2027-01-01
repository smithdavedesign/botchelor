# PRD: They notice you were gone

Type PRD · Effort S · Revenue rank 61 (score 10, helps sell a little) · Coolness rank 82 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). The show notices absence, not the character: a quiet-week notice after 7 days, monthly at most (`lib/reengage.ts`, #1481); 'Since you were here' (`lib/since.ts`, #1235); weekly life dates and days texted to opted-in owners (`lib/character-life.ts`, `lib/life-days.ts`). Decided against: any 'missed you' or 'where were you' (`docs/companions.md`, `lib/note-pressure.ts`).
>
> **Left to build:**
>
> - A welcome-back scene: the daily job writes one short scene (their character, a friend, coffee) for owners away a set time; shown once on return.
> - Show it in the 'Since you were here' card and the character's phone, held to notePressure so it never mentions the absence.
> - Quiet-week notice: lead with the person's own character's newest public day when there is one, in place of only the week's best date.
>
> **First step:** Back after a set time away, an owner finds one new card on the home page: a few lines of their character having coffee with a friend, with a link to its texts.
>
> **David decides:** Whether a character may ever mention the absence: `docs/companions.md` and `lib/note-pressure.ts` forbid it, and the PRD's diary line and its email need it. How long away counts.

When an owner hasn’t visited for a while, their character notices. Friends in town ask where they’ve been; a small hurt is fixed by a coffee when the owner returns. A gentle way to bring lapsed owners back.

## Problem

Owners drift away and nothing calls them back.

## Goal

A warm, non-pushy return hook.

## Users

- Owners who haven’t visited lately.

## Scope and non-goals

- In scope: a “noticed you were gone” moment in the character’s diary (F4) and an optional email after a set time away.
- Not in scope: guilt-trips, streaks or pressure. One light note, then quiet.

## Requirements

1. After a set time away, write one diary line about missing the owner.
2. Optional email with that line and a link; one per absence, with unsubscribe.
3. On return, a short welcome-back scene (coffee with a friend).

## Fit with the product

Light touch, no streaks; nothing about endings.

## Success metrics

- Lapsed owners who return after the note.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- How long away before the note?
