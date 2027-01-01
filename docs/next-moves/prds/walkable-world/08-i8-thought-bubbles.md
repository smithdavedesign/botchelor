# PRD: Thought bubbles

Type PRD · Effort S · Revenue rank 73 (score 5) · Coolness rank 58 · Source: Walkable world

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Cast and locals say one line when walked up to, all templates: today's headline, tonight's date, rival, unfollow, show night (#3028), opener (`lib/town-now.ts`). Residents say nothing. No daily written thought, no opt-out. Companion feelings (`lib/feelings.ts`, #3077) are per chat, never shown. Decided against: private story state feeding thoughts.
>
> **Left to build:**
>
> - A daily writer in the hourly lobby job: one thought a day per person in town, public facts only, free model with template fallback.
> - A table for the day's thoughts (character, day, text); each is checked for ending words and by checkShowText before it is kept.
> - Read today's thoughts in townFacts and show one on walk-up for cast and residents (residents say nothing today), drawn as a thought, not as speech.
> - An owner's switch to turn thoughts off for their character (a column, `app/characters/[id]/OwnerControls.tsx`, the characters route); the writer and the town honour it.
> - Feed the writer a public mood once H1 gives one; today none exists, and companion feelings and story state are private.
> - Unlock a Heartbook entry from a thought that was read, once the Heartbook (I5) exists.
> - Words in the seven catalogs, an event for thoughts opened, and tests that no thought names an ending or anything from After Dark.
>
> **First step:** For the house cast only: a second, thought-shaped bubble with one line a day, dealt by the date from hand-written lines, shown on walk-up. No model, no table; owners' characters wait for the opt-out.
>
> **Watch out:** story state is private to the character that holds it and can't feed public thoughts.

Click anyone on the map to see a short thought.

## Problem

Residents on the map have no inner life you can see.

## Goal

A small, funny peek inside characters’ heads.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: one thought per resident per day, from their mood (H1) and recent events, written by local models.
- Not in scope: thoughts about an unaired date’s ending.
- Not in scope: thoughts from private souls or After Dark content.

## Requirements

1. Write thoughts in the overnight run.
2. Show on click; can unlock a Heartbook entry (I5).
3. Owners can turn thoughts off for their character.

## Fit with the product

Local models; nothing about endings.

## Success metrics

- Clicks per map visit.

## Revenue impact

Score 5.

## Effort

S, after I1 and H1.

## Open questions

- More than one thought a day for house characters?
