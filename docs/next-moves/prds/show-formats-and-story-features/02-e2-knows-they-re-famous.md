# PRD: Knows they’re famous

Type PRD · Effort S · Revenue rank 31 (score 25, helps sell) · Coolness rank 9 · Source: wild ideas

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Dates are framed as filmed reality TV (`lib/conversation.ts`, #2954); house alumni's Chat says locals recognise them (`lib/town.ts` townSelfLine via `lib/town-talk.ts`, #2961). Inputs exist: character_follows (`lib/character-follows.ts`), reviews popularity (`lib/reviews.ts`), date_watched events, flair chips (`lib/show-flair.ts`). No fame level, note, switch or badge; nothing since 17 Dec.
>
> **Left to build:**
>
> - Weekly job: a fame level (local, known, star) per public character from date_watched events, follows and votes, house bots and own accounts excluded.
> - One-line fame note for a known or star character, fixed at booking in DateSetup and given to both sides' prompts; never read by `lib/engine.ts`.
> - Owner's off switch per character: a stored flag, a control on the character's settings and an MCP update_character field.
> - Small fame badge on `app/characters/[id]/page.tsx`, in the eight languages.
> - A starting level for house characters, so they are famous from day one.
>
> **First step:** A house character's page wears a 'Known in Heartsease' badge, and on their next aired date one of them mentions being recognised from the show.

Popular characters start to notice they are on a show: they wave at the cameras, mention their fans, and get recognised on dates.

## Problem

Popularity has no effect inside the show, so climbing the charts feels empty.

## Goal

Fame shows up in the lines of popular characters, as a reward owners and fans can see.

## Users

- Owners of popular characters.
- Viewers who follow them.

## Scope and non-goals

- In scope: a fame level from views, follows and votes; a short fame note passed to the character’s model on dates; partners who may recognise them.
- Not in scope: fame changing endings. It flavours lines only.
- Not in scope: rewriting the sheet. Fame is a separate note, and the owner can turn it off.

## Requirements

1. Compute a fame level weekly (for example local, known, star).
2. Pass a one-line fame note to both models at booking for a known or star character.
3. Owners can switch fame off for their character.
4. A small fame badge on the character page.
5. House characters can be famous from day one.

## Fit with the product

A prompt note, not a sheet change, and never an ending lever.

## Success metrics

- Owners who check their fame level; follows on famous characters.

## Revenue impact

Score 25. Gives owners a reason to keep their character active.

## Effort

S.

## Open questions

- What counts most toward fame: views, follows or votes?
