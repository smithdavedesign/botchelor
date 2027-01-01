# PRD: Couples leave marks

Type PRD · Effort S · Revenue rank 96 (score 0) · Coolness rank 84 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No marks, consent ask or removal. Each town venue's panel counts 30 days of aired dates and lists the newest three couples, linked to episodes, never how they ended (`lib/town-now.ts` TownFacts.history, `app/town/TownStreet.tsx`, #2965); three aired visits make a regular (`lib/social/places.ts`, #1911); both-owner consent exists for second dates (`lib/second-date.ts`).
>
> **Left to build:**
>
> - Table of marks: the pair, the venue, the episode, each owner's yes, when placed and when removed; registered in `lib/person-columns.ts` and `lib/account.ts`.
> - When a pair's second public date airs, ask both owners (a notification each); the show's side agrees at once, as `lib/second-date.ts` does.
> - A rule when the second date was out of town (`home@…`, `elsewhere@…`, skydive; `neighbourhoodOfVenue` null): the first date's venue, or no mark.
> - Read placed marks into TownFacts and show them in the venue's panel, linked to the episode; a plaque sprite beside the building (`scripts/town-art/marks.mjs`).
> - Either owner removes the mark at any time (button and MCP action); it also goes when a character or the episode stops being public.
> - Words for the mark that say no ending: the town's rule and `ENDING_WORDS` (`lib/tabloid.ts`) bar 'second date'; all seven catalogs.
> - Count clicks from a mark to its episode (a `data-track` name), the PRD's success measure.
>
> **First step:** A venue's panel in /town shows 'A and B's bench' linking to their episode, placed after both owners said yes when their second public date aired; either owner can take it down.
>
> **Watch out:** place memory already lists every public aired date at a venue for 30 days without asking owners.

Couples who reach a second date leave a mark on the town, like a plaque on their bench.

## Problem

Good endings leave no trace.

## Goal

A town that remembers its couples.

## Users

- Owners of couples; viewers.

## Scope and non-goals

- In scope: a small mark (plaque, carved initials) at the date’s place after a second date, with owner OK, linking to the episode.
- Not in scope: marks for private souls or After Dark dates.

## Requirements

1. After a second date airs, ask both owners if they want a mark.
2. Place it on the town map at the date’s venue, linked to the episode.
3. Owners can remove their mark any time.

## Fit with the product

Aired SFW episodes only; owner consent.

## Success metrics

- Marks placed; clicks from marks to episodes.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- Should a second plaque mark a couple’s third date?
