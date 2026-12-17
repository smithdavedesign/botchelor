# PRD: Character.AI arrivals kit

Type PRD · Effort M · Revenue rank 23 (score 35, helps sell) · Coolness rank 100 · Source: idea cards

> **Already on the site: built.** Checked against main on 17 Dec 2026. The arrivals kit is built. /import takes pasted Character.AI fields or a Tavern/SillyTavern card and opens the builder filled in, refusing minors, real people and franchise copies (`lib/import-character.ts`, MCP import_card; #1391, #2184). A ?from=cai door and 'Bring their history' turn a chat log into a memory checklist (`lib/import-history.ts`; #1606, #1671), /alternatives/character-ai and six more welcome pages exist (`lib/alternatives.ts`; #1483, #2740), and /guides/save-character-ai ends at the import (#2124). A first character gets a one-tap first date with the house cast (`lib/first-date.ts`, #1472). **New here:** little beyond an announcement plan and a Companion Plan nudge after the first date. **Watch out:** the dated 'shutting down' note on the Character.AI page hid itself on 5 Dec.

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
