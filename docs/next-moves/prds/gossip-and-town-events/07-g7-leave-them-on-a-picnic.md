# PRD: Leave them on a picnic

Type PRD · Effort S · Revenue rank 72 (score 5) · Coolness rank 54 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Pieces only, unchanged since 17 Dec: own dates between your two characters (`lib/own-date.ts`, #72), life days (`lib/life-days.ts`, #2195), weekly life dates (`lib/character-life.ts`, #1620), gifts and thread 'keepsakes' after aired dates (`lib/character-gifts.ts`, `lib/text-chain.ts`, #1698), pure chemistry test (`lib/chemistry-test.ts`). No picnic; no approve-first memory.
>
> **Left to build:**
>
> - A picnics table (owner, two characters, clicked, status, ready time, summary, keepsake), registered in `lib/person-columns.ts` and `lib/account.ts` export and delete.
> - Start route (readJson) and a button on the character page: pick a second character of yours; one open picnic a pair.
> - Decide 'clicked' at the start from the two sheets with existing pure code (`lib/chemistry-test.ts` or `lib/engine.ts`); store it, never change it.
> - Lobby-job step that finishes due picnics hours later: a short summary from templates or the free or local model, through checkShowText.
> - Keepsake offered as a suggestion the owner approves or bins (no approve-first flow exists: A3); approved, it becomes a memory or life-record entry.
> - Notice and a 'Since you were here' line when it is ready; a test that a picnic never counts as a date or moves chemistry.
> - An action on an existing MCP tool for agents (byte budget, `tests/loop-1361.test.ts`); a switch with its docs line; seven catalogs translated.
>
> **First step:** On a character's page its owner picks a second character of theirs and leaves them on a picnic; hours later a notice opens a short summary and, if they clicked, a keepsake to approve.
>
> **Watch out:** there is no approve-first memory flow (A3); owners can only tell a character to forget a memory.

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
