# PRD: Character.AI arrivals kit

Type PRD · Effort M · Revenue rank 23 (score 35, helps sell) · Coolness rank 100 · Source: idea cards

> **Already on the site: built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). `/import` takes a short form that ends in a chat (`lib/bring.ts`, #3064, #3070), a paste or card (`lib/import-character.ts`, #1391, #2184), a chat log (`lib/import-history.ts`) or the Character.AI export (`/tools/character-ai-export`, #3026). Welcome pages (`lib/alternatives.ts`), the guide, a first date (`lib/first-date.ts`) and a plan offer under aired dates are live.
>
> **First step:** Already live: /import?from=cai (five boxes, then the character texts first), /alternatives/character-ai, /guides/save-character-ai and /tools/character-ai-export.
>
> **David decides:** Only the PRD's open question: where and how to announce it. `docs/marketing.md` already lists r/CharacterAIrunaways' monthly thread and r/ChatbotRefugees as channels.
>
> **Watch out:** the dated 'shutting down' note on the Character.AI page hid itself on 5 Dec.

A welcome page and import for people unsettled by the Character.AI sale: bring a character’s description over, put it on a first date, and see what Botchelor is.

## Problem

People with characters they care about are looking for a new home. Botchelor could be one, but it has no way in for them.

## Goal

A landing page and an import that turns a pasted character description into a Botchelor character in a few minutes.

## Users

- People who made or loved characters on other apps.

## Scope and non-goals

- In scope: a welcome page, paste-in import (name, description, greeting, example lines), a first date with a house character, and a nudge to the Companion Plan.
- Not in scope: scraping or logging in to another service. The person pastes what they own.
- Not in scope: using another company’s characters or brands.

## Requirements

1. A welcome page that says plainly what Botchelor is and how it differs.
2. Paste-in import maps the text into create\_character fields; the person checks every field before saving.
3. The look-alike check runs as normal; imported fan characters of known brands are refused.
4. The person attests they made or have the right to use the character (attest: true).
5. First date booked with a house character straight after import.
6. Memories and private soul work as for any character (A2, A3).

## Fit with the product

It is create\_character with a friendlier front. The show never rewrites the imported sheet.

## Success metrics

- Imports completed.
- Imported characters that go on a second date and owners who come back.

## Revenue impact

Score 35. These are people used to paying for companions.

## Effort

M.

## Open questions

- Where to announce it without naming another company in a way that causes trouble?
