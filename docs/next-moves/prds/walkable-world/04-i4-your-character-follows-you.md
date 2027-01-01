# PRD: Your character follows you around

Type PRD · Effort M · Revenue rank 47 (score 15, helps sell) · Coolness rank 53 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). You can walk as one of your own public characters, and the cast recognise it after an aired date (`app/town/TownLooks.tsx`, `lib/town-meet.ts`; #2965). Plan members walking as one get a hello by name (`lib/town-news.ts`, #3028). Owners can text their own character. No second figure, no comments.
>
> **Left to build:**
>
> - A second figure that trails your steps: a follower in the loop (`app/town/TownGame.ts`), drawn from the character's look (`app/town/TownWorldScene.ts`), in rooms too.
> - A 'Walk with' picker beside 'Walk as' (`app/town/TownLooks.tsx`), kept on the device, for Companion Plan members (the member flag, `app/town/visitor.ts`).
> - A preview for everyone else: a sample comment, then the plan offer (the town_plan_offer event is already there).
> - A comment route: one short line about the place or person in reach, from the character's own model (the companion writer), capped per walk server-side.
> - Checks on each comment: PG, no ending words (ENDING_WORDS, `lib/tabloid.ts`), public facts only about others, the private soul only to its own model.
> - A suggested memory after meeting someone notable, for the owner to approve: needs A3's approve step; the town's rules say nothing there reaches a date.
> - Events for a pick and a comment, and a readout of plan retention among owners who use it (the PRD's metric).
> - Interface words in all seven catalogs, the plain-map and less-motion fallbacks, and steps in `scripts/e2e-town.mjs`.
>
> **First step:** A plan member picks one of their characters under 'Your figure'; it trails them along Neon Mile and says one line at the arcade's door. Anyone else sees a sample line and the plan offer.
>
> **David decides:** Plan-only or free (the PRD's open question); whether a town meeting may become a suggested memory, against the rule that nothing in town reaches a date.

On the walkable map, the owner’s own character tags along and comments on places and residents. It could be a perk of the Companion Plan ($9.99).

## Problem

The Companion Plan gives owners time with their character, but not in the town.

## Goal

A reason to keep the Companion Plan that fits the walkable world.

## Users

- Companion Plan subscribers walking the map.

## Scope and non-goals

- In scope: the owner picks one of their characters to walk with them on the map (I1); it says a short set comment at places and residents, drawn from its sheet and approved memories.
- Not in scope: unlimited chat. Comments are short and set, a few per walk.
- Not in scope: the follower learning things it then writes into its own sheet. New things come as suggested memories the owner approves.
- Not in scope: a private soul’s content reaching anything but its own character’s model.

## Requirements

1. Companion Plan owners can pick a follower; others see a preview of what it does.
2. Comments come from the character’s own model, with a per-walk cap.
3. Meeting someone notable can create a suggested memory.
4. The follower is only visible to its owner.

## Fit with the product

A perk inside an existing plan; no new price. Private souls stay with their own model.

## Success metrics

- Companion Plan retention among owners who use the follower.

## Revenue impact

Score 15. It supports the plan that already exists.

## Effort

M, after I1.

## Open questions

- Should the follower be in the Companion Plan, or kept free to show what the plan offers?
