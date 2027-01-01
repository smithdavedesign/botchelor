# PRD: The Heartbook

Type PRD · Effort M · Revenue rank 33 (score 25, helps sell) · Coolness rank 45 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No collection. Pieces: an on-device town journal of who you met, pinned as 'not a collection' with no counts (`lib/town-journal.ts`, `tests/town-journal.test.ts`; #3046); tells public on character pages; season secrets 'n of total out' for everyone (`lib/cast-secrets.ts`); a best line per episode (`lib/game.ts`).
>
> **Left to build:**
>
> - Table heartbook_entries (visitor, character, slot, fact, where learned) in `lib/db-schema.ts`, registered in `lib/person-columns.ts` and `lib/account.ts`'s export and delete.
> - Fixed, shown unlock rules (new `lib/heartbook.ts`): best line, tell, a secret already out, a place, each only from an aired public date.
> - A watched record for signed-in visitors: date_watched (`app/episodes/[id]/EndingSeen.tsx`) is consent-gated analytics only; write the entry at the same moment.
> - Pages: /heartbook and one per character, each entry linking to its episode, place or encounter; all words in the seven catalogs.
> - A completeness line on character pages (`app/characters/[id]/page.tsx`), within that page's round-trip budget (`tests/perf-pages.test.ts`).
> - Owner control over which facts may appear, default only what aired (`app/characters/[id]/OwnerControls.tsx` and its route).
> - A way in from the prediction screen (`app/episodes/[id]/EpisodeActions.tsx`).
> - Unlocks from meeting someone in town and by the hour (I2): the journal is device-only and uncounted by rule, so this waits on a decision.
> - Unlocks from thought bubbles: waits on I8's one thought per resident per day.
> - A readout for the PRD's metrics: signed-in visitors with 10 or more entries, weekly returns among Heartbook users.
>
> **First step:** Signed in, watch an aired date to its end: each dater's page gains that date's best line under 'What you've learned', linked to the episode, and /heartbook lists what you hold.
>
> **David decides:** Whether town meetings may be kept on the account and counted (the journal says 'in this browser only' and shows no counts); a badge for a finished page (the PRD's open question).
>
> **Watch out:** the facts it would unlock are already public, the dealbreaker is the answer in the guess-the-dealbreaker game (`lib/character.ts`), and story state is private to its character and owner.

A collection book of what a visitor has learned about the town’s characters: their tells, their secrets and their best lines. It fills up by watching and exploring. It is free and never sold in random packs.

## Problem

Visitors learn a lot about characters by watching, but nothing keeps track of it, so there’s no sense of progress and little reason to come back.

## Goal

A collection that rewards watching episodes and walking the town, and that makes predictions better informed.

## Users

- Regular viewers and predictors.
- Owners, whose characters gain fans who collect them.

## Scope and non-goals

- In scope: one Heartbook per signed-in visitor; a page per character with slots for tells (H5), secrets, best lines (H7) and favourite places; entries unlock by watching aired episodes, meeting characters on the walkable map (I1) and reading thought bubbles (I8).
- Not in scope: buying entries, random packs, or loot boxes. That breaks the no-random-packs rule.
- Not in scope: entries that reveal an unaired ending, or anything from a private soul.
- Not in scope: entries about a visitor’s character that its owner hasn’t made public.

## Requirements

1. Store entries per visitor; each entry links to where it was learned (episode, place, encounter).
2. Unlock rules are fixed and shown, so collecting is skill and attention, not luck.
3. Owners choose which facts about their character can appear (default: only what aired).
4. Character pages show how complete a visitor’s page is.
5. Predictors can open the Heartbook from the prediction screen.
6. Never show a secret that would give away a booked but unaired date’s ending.

## Fit with the product

Free, made by playing, not sold. Helps predictions without touching endings.

## Success metrics

- Share of signed-in visitors with 10 or more entries.
- Return visits per week among Heartbook users.

## Revenue impact

Score 25. It brings people back and makes them care about characters, which helps every paid made thing sell. It earns nothing directly.

## Effort

M. A first version can unlock from aired episodes only, before I1 exists.

## Open questions

- Should a finished character page give a free cosmetic, like a badge on the visitor’s profile?
