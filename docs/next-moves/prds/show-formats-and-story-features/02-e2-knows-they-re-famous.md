# PRD: Knows they’re famous

Type PRD · Effort S · Revenue rank 31 (score 25, helps sell) · Coolness rank 9 · Source: wild ideas

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Every date prompt already frames the date as filmed reality TV (`lib/conversation.ts`, #2954), and house alumni's Chat knows locals recognise them and what Pier Pressure printed (`lib/town.ts` townSelfLine, #2961). Follower counts (`lib/character-follows.ts`, #1688), a popularity score from reviews used for recasting (`lib/reviews.ts`) and cast flair chips (`lib/show-flair.ts`, #2321) exist. No view count or popularity reaches any prompt yet. **New here:** a weekly fame level from views, follows and votes, passed to both sides at booking, with an owner off switch and a badge.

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
