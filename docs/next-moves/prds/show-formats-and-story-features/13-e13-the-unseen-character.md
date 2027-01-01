# PRD: The unseen character

Type PRD · Effort S · Revenue rank 56 (score 10, helps sell a little) · Coolness rank 56 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Each house bible has two or three off-camera people, texts only by design (`lib/character-bible.ts`; #2782, #2854), shown on 'Off the show' (`app/characters/[id]/HeartseaseCard.tsx`, #2961). Date prompts carry 'You both know X' lines (`lib/social/people-lines.ts`, #1937). The town has thirteen written locals (`lib/town-map.ts`; three added in #3140). Nobody is shared across the cast or unseen.
>
> **Left to build:**
>
> - Write the unseen original's short sheet as data, with no `characters` row until a reveal, so no picker can book it.
> - A seeded, occasional one-line mention note on a house character's own side at booking (`lib/simulation.ts`, `lib/conversation.ts`); never on a visitor's character's side.
> - A town entry, 'Has anyone actually met them?': a block on `app/town/page.tsx` plus a line for two or three locals (`lib/town-map.ts`).
> - Reveal: put the sheet on the producers' shortlist (SHORTLIST_NAMES, `lib/season-shortlist.ts`); /admin/season's existing button drafts, draws, checks and queues it. Or E10's mystery contestant.
> - Tests that the note never reaches the engine or a visitor's character's prompt; the town entry translated in the seven catalogs.
>
> **First step:** On /town, a 'Has anyone actually met them?' entry names the unseen person, and two locals you walk up to mention them in their written lines.
>
> **David decides:** Who the unseen person is (name and short sheet), and if and when a reveal happens (the PRD's requirement 4).
>
> **Watch out:** the bible's people are for texts only, by design.

Everyone in town talks about someone nobody has met. House characters drop hints in their lines; viewers wonder if the person will ever appear.

## Problem

The town needs small shared jokes that run across episodes.

## Goal

A running mystery that costs almost nothing to run.

## Users

- Regular viewers.

## Scope and non-goals

- In scope: an unseen Botchelor original with a short sheet, mentioned by house characters now and then; an optional reveal later (it could become E10’s mystery contestant).
- Not in scope: mentions in visitors’ characters’ lines unless their owners opt in.

## Requirements

1. Write the unseen character’s sheet; it is never booked until a reveal.
2. House characters get an occasional one-line mention note at booking.
3. A town page entry: “Has anyone actually met them?”
4. Dave decides if and when a reveal happens.

## Fit with the product

Flavour lines only.

## Success metrics

- Comments mentioning the unseen character.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Reveal ever, or keep it a joke forever?
