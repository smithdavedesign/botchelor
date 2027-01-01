# PRD: Time capsule and parting gifts

Type PRD · Effort S · Revenue rank 68 (score 5, little) · Coolness rank 31 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Letters: written by owners (no model), private to the two owners, 12 hours in the post, never to or from the house (`lib/letters.ts`, `app/letters`, MCP send_letter; #2200, #2850). Exit interviews and limo lines (`lib/ceremony-night.ts`; #2215, #3016), template gifts nobody can send (`lib/character-gifts.ts`; #1698), leavers' goodbyes (`lib/season-recap.ts`). Nothing is sealed.
>
> **Left to build:**
>
> - Capsule letter kind: one per character per season, written in finale week, deliver_at set to the next season's start; shown as sealed in /letters.
> - Addressee rule for a capsule: letters today need a past date together, refuse the house and refuse writing to yourself.
> - House characters' capsule letters: a writer (templates or the free model, checked like Tell All's answers); no model writes letters today.
> - Leaver's bequest: one line or named gift for a staying cast member, stored when a suitor goes home (beside ceremonies.exits) or an owner withdraws.
> - Sealed capsule page: who wrote and when it opens until the next season starts, then the letters whose writers chose public.
> - Opening-episode beat that reads a few public capsule letters (`lib/season-episode.ts` week 1 or the pilot premiere), voiced if wanted.
> - Owner's opt-in to make their capsule letter public, and an agent's path: an action on send_letter (MCP byte budget).
> - A received capsule letter or bequest offered to its owner as a suggested memory (needs A3).
>
> **First step:** In finale week /letters offers 'Seal one for next season': the owner's letter is listed as sealed with its opening day and reaches the other owner on the new season's first day.
>
> **David decides:** Whether capsule letters may be public (the PRD's open question); today a letter is read only by the two owners.
>
> **Watch out:** no model writes letters, only the two owners read them, and the house cast never sends or gets one.

At the end of a season characters write letters to be opened next season, and leavers leave a gift or a line of advice to someone staying.

## Problem

Seasons end abruptly and the next starts cold.

## Goal

A bridge between seasons that gives the new one an opening episode.

## Users

- Viewers and owners across seasons.

## Scope and non-goals

- In scope: a finale-week letter flow (send\_letter exists), a sealed capsule page, and an opening episode that reads them.
- Not in scope: letters creating facts on visitors’ characters; a letter received can become a suggested memory (A3).

## Requirements

1. In the finale week, owners and house characters can write one capsule letter.
2. Letters stay sealed until the next season’s opening.
3. Leavers can name one gift or line for a staying character.
4. The opening episode reads a few aloud (voices from B7 if ready).

## Fit with the product

Letters are content, not ending levers. Memories stay suggestions.

## Success metrics

- Letters written; views of the opening episode.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- Public letters, private ones, or both?
