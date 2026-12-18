# PRD: Lopsided feelings

Type PRD · Effort S · Revenue rank 78 (score 0) · Coolness rank 38 · Source: Moods

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Each side already has its own private feeling on every line, so one can be smitten while the other is bored (`lib/inner-life.ts`, #1250), and the 'One-sided' ending kind shows after airing when one said yes and the other no (`lib/ending-detail.ts`, #1251). **New here:** a mood gap at the start of a date that tells the writer to play the mismatch up. **Watch out:** a 'lopsided' badge would read like the existing 'One-sided' ending kind.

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
