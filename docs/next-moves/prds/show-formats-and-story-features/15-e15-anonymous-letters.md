# PRD: Anonymous letters

Type PRD · Effort S · Revenue rank 74 (score 5, little) · Coolness rank 65 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Letters are signed, read only by the two owners, never to or from the house cast (`lib/letters.ts`, #2200). Pier Pressure prints an unsigned blind item (`lib/tabloid.ts`, #2961). The confessional booth takes only owners' non-house characters (`lib/confessionals.ts`). No show-written letters, guesses or reveal. Out of scope: unsigned letters from people.
>
> **Left to build:**
>
> - A store for an arc and its letters (hidden author, recipient, body, release day, reveal day) in `lib/db-schema.ts`, apart from the owners' `letters` table.
> - An hourly-job step writing one letter every few days from the hidden house author, on the free model, checked like the cast chat (`lib/cast-chat.ts`).
> - Print each letter where the town reads: a Pier Pressure story kind (`lib/tabloid.ts`) or a block on /town, with translated page words.
> - The recipient's line to camera guessing who wrote it, show-written and stored with the letter: the booth (`lib/confessionals.ts`) refuses house characters.
> - A free guess: one vote a viewer among the cast, an API route, points settled at the reveal as `lib/dare-points.ts` does.
> - Register the guesses' person column in `lib/person-columns.ts` and the export and delete in `lib/account.ts`.
> - The reveal: name the author on the page and in the paper, settle points, notify guessers; keep the author out of every prompt until then.
>
> **First step:** One unsigned letter to a house cast member printed in Pier Pressure, with a free 'Who wrote it?' vote among the cast under it.
>
> **David decides:** Which house character writes them and to whom, and which season it runs in (the PRD's open question: beside E10 or apart).
>
> **Watch out:** this needs a new letter path, and the confessional booth takes only owners' non-house characters.

Unsigned letters start turning up in Heartsease. Characters read them in confessionals and guess who wrote them.

## Problem

The town’s gossip (G1) needs a spark now and then.

## Goal

A short arc that gets characters talking and viewers guessing.

## Users

- Regular viewers.

## Scope and non-goals

- In scope: letters written by the show from one house character to another, released one at a time, with a reveal.
- Not in scope: anonymous letters between visitors’ characters or from viewers; anything unsigned from real people risks harassment.

## Requirements

1. The show writes letters from a hidden house character to others.
2. One letter per few days appears on the town page and in a confessional.
3. Free guesses with points; reveal at the end.
4. No viewer-written anonymous letters.

## Fit with the product

House characters only; flavour only.

## Success metrics

- Guesses entered.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- Run it alongside E10 or in a different season?
