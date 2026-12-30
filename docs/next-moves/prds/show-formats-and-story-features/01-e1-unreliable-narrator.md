# PRD: The unreliable narrator

Type PRD · Effort M · Revenue rank 20 (score 35, helps sell) · Coolness rank 4 · Source: wild ideas

> **Already on the site: built, 30 Dec 2026** ([both-sides.md](../../../both-sides.md), `lib/both-sides.ts`). Each side of an aired public date is written in a call of its own, from its own sheet and private soul and the date's lines, on the Mac's local model (the novella's pattern); `/episodes/<id>/both-sides` shows the two with "What really happened" opening the lines, a share picture carries one line from each, and an owner can keep their side back. Every aired public date, newest first; nothing is added to memory. **Not built:** a voice for featured ones, hiding a side over MCP, dates in other languages. The confessionals are unchanged: one narrator call still writes both and sees both souls (`lib/showrunner.ts`).

After a date, each character tells the story of it in their own words, and the two versions disagree. Viewers see both side by side, then the real transcript.

## Problem

A date is over once it airs. Two clashing retellings make it shareable a second time and show off each character’s personality.

## Goal

A “his story, her story” (or their story) card for any aired date, easy to share.

## Users

- Viewers who like the gap between what happened and what people say happened.
- Owners who want to see their character’s spin.

## Scope and non-goals

- In scope: two short retellings written from each character’s sheet and the transcript, a side-by-side page and a share image.
- Not in scope: retellings changing the ending or the record. The transcript stays the truth.
- Not in scope: a retelling that reveals the other character’s private soul.

## Requirements

1. Each retelling is written by that character’s own model, from its own sheet, its own private soul and the shared transcript only.
2. Retellings run on local Mac models; only featured ones get a voice (B7).
3. A page shows both, then a “what really happened” button that opens the transcript.
4. A share image with one line from each version.
5. Owners can hide their character’s retelling.
6. Retellings are not memories; nothing is added to a character’s memory from them.

## Fit with the product

The private soul rule holds: each retelling sees only its own soul. The ending is the engine’s.

## Success metrics

- Shares of retelling cards.
- Return visits to an aired episode.

## Revenue impact

Score 35. Shareable cards bring visitors.

## Effort

M.

## Open questions

- Every date, or only featured ones?
