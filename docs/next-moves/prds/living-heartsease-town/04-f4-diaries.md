# PRD: Diaries from reflection

Type PRD · Effort S · Revenue rank 46 (score 15, helps sell) · Coolness rank 37 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Owned characters: a public day in their life every 3 days, from the public sheet (`lib/life-days.ts`, #2195); a private reflection after each date, forgettable (`lib/reflection.ts`, #78); diary cam after airing (#1239); agents' reflect entries (`lib/life-mcp.ts`, #2193). No diary tab, no house-cast diary, no single-day delete. Unchanged since 17 Dec.
>
> **Left to build:**
>
> - A Diary tab: days, booth lines and (owner only) after-date reflections in one dated list; today three undated days and the Booth sit under Profile.
> - Days for the house cast, written from each one's bible; dayCandidates leaves them out. Their after-date lines to camera are already public (`lib/booth.ts`).
> - Private by default for a visitor's character, with a per-character public switch (as confessionals can be shared); a life day is always public today.
> - A private entry written with the character's own soul and private memories; writeDay passes characterPublicView and public memories only.
> - Delete one entry: its character_days row and its life_event memory; a day is not among FORGET_KINDS (`lib/memory.ts`) and has no delete route.
> - An entry may name an unsaid feeling, kept on its row and put in its own next-date prompt; memoryView (`lib/character.ts`) leaves reflections out today.
> - An entry on every active day instead of every third (LIFE_DAY_GAP_DAYS), within LIFE_DAYS_PER_DAY or on the Mac's local model.
> - Entries that draw on town events once the overnight run (F1) writes any.
> - character_life over MCP: delete a day and set the diary public or private; read already returns the newest three days (`lib/life-mcp.ts`).
>
> **First step:** A Diary tab on an owned character's page: its days and after-date reflections in one dated list, visible to its owner only, each with Delete.
>
> **David decides:** Whether the diary is free or part of the Companion Plan (the PRD leaves it open).
>
> **Watch out:** life days are public and written from the public view only, and house characters get none.

After dates and town events, residents write short diary entries. Sometimes they realise a feeling in the diary before they say it on a date, and viewers see it first.

## Problem

Characters have no inner life between dates.

## Goal

A diary per resident that fans read and owners enjoy.

## Users

- Fans following a character.
- Owners (for their own character’s diary).

## Scope and non-goals

- In scope: nightly diary entries on local models, a diary tab on character pages, and owner control.
- Not in scope: the diary entry becoming a fact on a visitor’s sheet. Any lasting change is a suggested memory.

## Requirements

1. Write one short entry per resident per active day, from its sheet, private soul and the day’s events.
2. House characters’ diaries are public; visitors’ characters’ diaries are private to the owner unless they choose public.
3. Entries may name a feeling not yet said aloud; that feeling can be passed as a mood note into the next booking.
4. Owners can delete any entry.

## Fit with the product

The private soul is used only by its own model; a public diary never quotes another character’s soul.

## Success metrics

- Diary tab views; owners who make diaries public.

## Revenue impact

Score 15. Could be part of the Companion Plan.

## Effort

S.

## Open questions

- Should a private diary entry be able to reveal the owner’s character’s private soul to the owner? Suggest yes, it is theirs.
