# PRD: Lopsided feelings

Type PRD · Effort S · Revenue rank 78 (score 0) · Coolness rank 38 · Source: Moods

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Each side has its own private feeling per line (`lib/inner-life.ts`, #1250) and its own engine-set intention (`lib/beats.ts` wantsFact); playful-versus-earnest friction is planned from extras.mood. 'One-sided' ending kind shows after airing (`lib/ending-detail.ts`, #1251); the note warns a 'lopsided' badge would read like it. No start-of-date mood gap.
>
> **Left to build:**
>
> - H1's mood record, with a warm-to-cool reading per side that two daters can be compared on.
> - Compute the two daters' mood gap at booking and snapshot it on the episode's setup, so rebuilds and replays read the same.
> - When the gap is big, add a director fact and an actor note to play the mismatch up (`lib/beats.ts` dateFacts).
> - After airing, a small mark on the episode page and list item, worded so it is not mistaken for 'One-sided'.
> - Tag those episodes so their line votes and reactions can be compared with other dates.
>
> **First step:** On an aired episode, when the two sides' private feelings leaned opposite ways for most of the date, a small 'Lopsided' mark sits beside the ending, with both thoughts one tap away.
>
> **Watch out:** a 'lopsided' badge would read like the existing 'One-sided' ending kind.

One character is blissful while the other is bored, and the comedy is in the gap.

## Problem

Both daters usually feel the same way.

## Goal

Dates with clear, funny mismatches.

## Users

- Viewers.

## Scope and non-goals

- In scope: a mismatch flag the line writer can use when the two moods differ a lot.
- Not in scope: the mismatch deciding the ending. The ending is set at booking, and a lopsided date can still end in a second date if the engine set it.

## Requirements

1. Compute the gap between the two daters’ moods at the start.
2. When the gap is big, tell the line writer to play it up.
3. Show a small “lopsided” badge after airing.

## Fit with the product

Lines only.

## Success metrics

- Reactions on lopsided episodes compared with others.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Should the badge show before airing, or would that hint at the ending?
