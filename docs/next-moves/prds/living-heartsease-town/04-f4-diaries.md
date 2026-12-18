# PRD: Diaries from reflection

Type PRD · Effort S · Revenue rank 46 (score 15, helps sell) · Coolness rank 37 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Every 3 days the daily job writes a few first-person sentences of an ordinary day for owned characters, public on the character page and kept as a memory (`lib/life-days.ts`, #2195). Each side writes a private reflection after every date (`lib/reflection.ts`, #78), the diary cam shows each side's confessional and private thoughts after airing (#1239, #1250), characters tell people who watched 'the real story' in Chat (`lib/last-date.ts`, #2782), and agents can write remember and reflect entries (`lib/life-mcp.ts`, #2193). **New here:** diaries for the house cast and for town events, private by default and written with the character's own soul, entries that name an unsaid feeling, and deleting a single entry. **Watch out:** life days are public and written from the public view only, and house characters get none.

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
