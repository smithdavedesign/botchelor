# PRD: Leave them on a picnic

Type PRD · Effort S · Revenue rank 72 (score 5) · Coolness rank 54 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Two of your own characters can already go on a free date you write yourself, decided by the engine and aired (`lib/own-date.ts`, MCP start_own_date; #72). Every few days the daily job writes a public day in a character's life and keeps it as a memory (`lib/life-days.ts`, #2195), and weekly life dates (`lib/character-life.ts`, #1620) and gifts between characters (`lib/character-gifts.ts`, #1698) exist. **New here:** a picnic that isn't a date, run in the background, ending in a summary and a keepsake. **Watch out:** there is no approve-first memory flow (A3); owners can only tell a character to forget a memory.

An owner leaves two of their own characters on a picnic and comes back to a keepsake if they clicked.

## Problem

Owners have no light, low-effort way to put their characters together.

## Goal

A small, free pastime that rewards checking back.

## Users

- Owners with two or more characters.

## Scope and non-goals

- In scope: start a picnic for two of your characters, a few hours later a short summary and maybe a keepsake (a pressed flower, a note).
- Not in scope: a picnic counting as a date or changing the show’s endings.

## Requirements

1. Start from a character page; pick a second character of yours.
2. Run it in the overnight or background job with local models.
3. Whether they “clicked” comes from their sheets, set at the start.
4. Keepsakes are offered as a suggested memory the owner can approve.

## Fit with the product

Growth only through approved memories.

## Success metrics

- Picnics started; return visits.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- How long should a picnic take?
