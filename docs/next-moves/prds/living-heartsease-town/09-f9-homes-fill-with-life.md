# PRD: Homes fill with life

Type PRD · Effort M · Revenue rank 75 (score 5, little) · Coolness rank 70 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No home page or item log. Sources exist: a photo wall on each character page, each photo linked to its date (`app/characters/[id]/DatePhotoWall.tsx`, #2301); gifts kept in the couple's thread (`lib/character-gifts.ts`, #1698); the life record with Pets and Milestones (`lib/life-record.ts`, #2193). Walkable rooms exist for two venues only (`lib/town-rooms.ts`, #3043).
>
> **Left to build:**
>
> - One read for a resident's item log: gifts received (no per-character read yet), plus the photos, milestones and goals its page already lists separately.
> - A Home page or tab per resident that lists the items, newest first, dropping any whose date left the air.
> - Owner control for their own character: hide or remove an item, and new items from town wait as suggestions until approved.
> - A room picture: one flat plan in `lib/town-rooms.ts` with a baked prop per item kind (`scripts/town-art`), placed per resident when the page is drawn.
> - A door to it: from the character page, and from where the resident lives or works in town.
> - Item sources that do not exist yet: town events, dream keepsakes (F19) and kept promises (F18).
>
> **First step:** On a house character's page, a 'Home' list: every gift they were given and every date photo, newest first, each linking to the date it came from.
>
> **David decides:** Text list first or the room picture too (the PRD's open question). Whether a visitor's items wait for approval or show until removed.
>
> **Watch out:** gifts are written only by the show and belong to a couple, not a resident.

Each resident has a flat that slowly fills with things from their life: a ticket stub from a good date, a dream keepsake (F19), a promised tart (F18). Reading a flat is like reading a diary.

## Problem

A character’s history is scattered across episodes.

## Goal

One page per resident that shows their story at a glance.

## Users

- Fans and owners.

## Scope and non-goals

- In scope: a home page per resident with items added by town and date events, each linking to its source.
- Not in scope: buying furniture or random item packs.
- Not in scope: adding items to a visitor’s home without the owner approving (they arrive as suggestions).

## Requirements

1. An item log per resident, each item linked to the event that made it.
2. A simple illustrated room view (made by local models), updated when items change.
3. Owners approve or remove items for their own character.

## Fit with the product

A view of history; owner control kept.

## Success metrics

- Home page views.

## Revenue impact

Score 5. A made thing (a printed room poster) could sell later.

## Effort

M.

## Open questions

- Text list first, picture later?
