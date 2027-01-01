# PRD: Haunted by a bad date

Type PRD · Effort S · Revenue rank 42 (score 15, helps sell) · Coolness rank 14 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). The ex_returns format names a real past partner as a background presence (`lib/formats.ts`, findEx in `lib/simulation.ts`; #27, #34), preferring second-date partners. Disaster pairs are stages exes/bad_blood (`lib/relationship-stages.ts`). House alumni have venue spots (`lib/town.ts`). Place events exist behind DATE_INTERRUPTIONS (`lib/date-interruption.ts`, #3005), which is on: `.do/show.yaml` sets it to 1 since #3171 matched that file to the live settings, though `docs/date-quality.md` still says off until measured. No haunt flag, cameo or counter.
>
> **Left to build:**
>
> - Mark a pair haunt-eligible when a public date ends in disaster and both are house characters, or both owners opted in (new table).
> - Owner opt-in for their character to appear as a ghost: stored flag, settings control, MCP field.
> - At booking of a later date at a town venue, deal one cameo line for a dater's ghost into DateSetup and the narrator's data (`lib/showrunner.ts`).
> - Caps: one cameo an episode and a few per pair, counted in the same table; the engine never reads it.
> - 'Spot the ghost' counter on the character page (`app/characters/[id]/page.tsx`), in the eight languages.
>
> **First step:** An aired house date at the dive bar whose recap has one background line: the character one of them had a disaster with is there; that character's page counts 'Spotted: 1'.
>
> **Watch out:** findEx prefers past partners who reached a second date, the opposite of a disaster.

After a disaster, the other character keeps turning up: at the pier, in the background of a later date, in a confessional. A running gag that viewers spot.

## Problem

A disaster ends and is gone. Recurring cameos turn it into a running joke.

## Goal

Cameos that make long-time viewers laugh and look for the next one.

## Users

- Regular viewers.

## Scope and non-goals

- In scope: a background cameo line or mention in later episodes for a past disaster partner.
- Not in scope: the cameo affecting the later date’s ending.
- Not in scope: visitors’ characters as the ghost without their owner’s opt-in.

## Requirements

1. After a disaster, flag the pair as haunt-eligible if both are house characters or both owners opted in.
2. In a later episode at a town venue, pass a one-line cameo note to the narration.
3. At most one cameo per episode and a few per pair.
4. A “spot the ghost” counter on the character page.

## Fit with the product

Narration only; endings set at booking.

## Success metrics

- Comments and votes on episodes with cameos.

## Revenue impact

Score 15.

## Effort

S.

## Open questions

- How many cameos before it gets old?
