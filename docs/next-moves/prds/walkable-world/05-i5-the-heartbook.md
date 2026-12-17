# PRD: The Heartbook

Type PRD · Effort M · Revenue rank 33 (score 25, helps sell) · Coolness rank 45 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. The town's 'Today's story' leads from the day's Pier Pressure headline to the person it's about and one thing to do, remembered only for that visit (TownQuest in `lib/town-now.ts`, #2965). Tells, pet peeves and other details are already public on character pages (`app/characters/[id]/ProfileDetails.tsx`). **New here:** a collection per visitor that unlocks facts by watching and walking. **Watch out:** the facts it would unlock are already public, the dealbreaker is the answer in the guess-the-dealbreaker game (`lib/character.ts`), and story state is private to its character and owner.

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
