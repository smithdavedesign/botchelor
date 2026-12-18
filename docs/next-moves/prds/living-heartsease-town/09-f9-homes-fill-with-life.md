# PRD: Homes fill with life

Type PRD · Effort M · Revenue rank 75 (score 5, little) · Coolness rank 70 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Each character page has a photo wall from its dates (selfie, photo-booth strip, slow dance), each linked to its date (`app/characters/[id]/DatePhotoWall.tsx`, #2301). Gifts after public aired dates (a named object, a note, how it landed) are kept with the photos in the couple's thread (`lib/character-gifts.ts`, /couples/[a]/[b]; #1698), and the life record has Pets and Milestones fields (#2193, #2195). **New here:** one home page per resident with an item log from town, dates, dreams and promises, and an illustrated room. **Watch out:** gifts are written only by the show and belong to a couple, not a resident.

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
