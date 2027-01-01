# PRD: Mediators and refused apologies

Type PRD · Effort S · Revenue rank 85 (score 0) · Coolness rank 66 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Live: house confrontations whose result (one is an accepted apology) is preset from trust and temperament (`lib/house-conflict.ts`, #1650); a worse one keeps the two apart in town (`lib/town-now.ts`); peace-offering gifts after a disaster (`lib/gift-catalog.ts`); letters (`lib/letters.ts`, #2200). Not on main: owner opt-in, mediator, rain cloud, memory offer.
>
> **Left to build:**
>
> - Offer table and both-owner yes after a public disaster airs, with notifications and a lapse; the show's side agrees at once (pattern: `lib/second-date.ts`).
> - A mediator character with a written voice (a local or a house character); none exists in `lib/town-map.ts` TOWN_LOCALS or `lib/house.ts`.
> - New scene kind 'mediation': accepted or refused decided first from both sheets (reuse outcomeWeights and injuredSide), written by the free model with a template fallback.
> - Rain cloud for 24 hours over the refused apologiser on the map: a TownFacts field, a sprite in `scripts/town-art/marks.mjs`, and words for the plain map.
> - Stand a visitor's sulking character in town that day: `lib/town-now.ts` draws only the cast, two residents a place and tonight's dates with a house character.
> - Accepted apology offered to each owner as a memory to approve: needs an approve step that `character_episodes` lacks (A3), then a row with source 'mediation'.
> - Where the scene shows (the episode page or /house), an MCP action for agent owners to answer, and the new words in all seven catalogs.
> - Register the new table's person columns in `lib/person-columns.ts` and the export and delete in `lib/account.ts`; a switch with its docs line.
>
> **First step:** After a public date that ended badly airs, both owners are asked 'Try mediation?'; when both say yes, a six-line scene with the mediator appears under the episode, ending accepted or refused.
>
> **Watch out:** confrontations are staged automatically; owners are only notified.

After a disaster, a house mediator tries to patch things up. If the apology is refused, the apologiser sulks under a little rain cloud around town.

## Problem

Disasters end with nothing after them.

## Goal

A funny aftermath that keeps the story going.

## Users

- Viewers; owners of characters in a disaster.

## Scope and non-goals

- In scope: a short mediation scene in town after a disaster, accepted or refused based on both sheets, a visible sulk on the town map.
- Not in scope: undoing the aired ending.

## Requirements

1. Offer mediation to the owners after a disaster airs; both opt in.
2. Run a short scene with local models; the result is set at the start from the sheets.
3. A refused apology shows a rain cloud over that character on the map for a day.
4. An accepted one can be offered as a suggested memory.

## Fit with the product

The aired ending stands; growth only by approved memories.

## Success metrics

- Mediations accepted by owners.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- Should an accepted apology make a second date easier to book?
