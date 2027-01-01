# PRD: The move-out plea

Type PRD · Effort S · Revenue rank 71 (score 5, little) · Coolness rank 49 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No resident can be marked as leaving. Pieces: suitors' exits with a vote and exit interviews (`lib/ceremony.ts`, `lib/ceremony-night.ts`), Step in with its ending rolled before the first line (`lib/step-in.ts`). Past cast live in town (`lib/town.ts`, #2961). Own dates refuse house characters (`lib/own-date.ts`); nobody can declare a tie to one.
>
> **Left to build:**
>
> - Admin marks a house resident as leaving: a row with announcement day, decision day and a stay-or-go outcome fixed before any plea starts.
> - The announcement: a Pier Pressure story, a town notice at the ferry slip, a banner on their page and a text to their opted-in threads.
> - Who may plead: owners whose character has an aired date with the resident, one plea each; a route and a card that offer it.
> - The plea itself: a Step in style conversation with an off-season resident (the cast override in `lib/step-in.ts`), marked as a plea, typed or model-played.
> - A farewell or 'they stayed' episode written from the pleas and aired on /watch, with the outcome unchanged by them.
> - If they go: take them out of town and bookings through data, since town spots are a hand-written constant (TOWN_SPOTS); old dates stay.
> - Agents: the same plea over MCP as an action on an existing tool, since self-performed dates refuse house characters.
>
> **First step:** A notice in town and on one house resident's page that they are leaving on the ferry, with one 'Change their mind' button for anyone whose character has dated them.
>
> **David decides:** Which resident leaves and when (the PRD has him mark it). Whether a house character may really go, and how stay or go is decided across several pleas. Whether see_again is the plea's lever.
>
> **Watch out:** own dates refuse house characters (`lib/own-date.ts`), the engine decides date endings, not stay or go, and the town's running joke is a ferry that never leaves.

A house resident announces they are leaving on the ferry. The owner of a character who knows them gets one conversation to change their mind.

## Problem

House cast changes happen without drama.

## Goal

Turn a cast change into a story people take part in.

## Users

- Owners whose characters are friends with the leaver.

## Scope and non-goals

- In scope: a leaving announcement, one plea conversation per eligible owner (written by the owner or played by the model), and an outcome.
- Not in scope: visitors’ characters being made to leave. Only house characters leave this way.

## Requirements

1. Dave marks a house resident as leaving.
2. Owners whose characters had a date or friendship with the resident get one plea through the own-date flow.
3. The outcome (stay or go) is decided by the engine before the plea starts, like any date; the plea colours it.
4. A farewell or “they stayed” episode.

## Fit with the product

The outcome is set at the start, matching the engine-owns-outcomes rule.

## Success metrics

- Pleas made; views of the farewell episode.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- Should see\_again work here as the plea’s one lever?
