# PRD: Believe a rumour

Type PRD · Effort S · Revenue rank 51 (score 10, helps sell a little) · Coolness rank 20 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Claims already exist: house-scene retellings with one harmless untrue claim per scene, kept with a true/false flag (`lib/house-scenes.ts`, `lib/story-state.ts`; #1649, #1645), the producer's nightly beat and the situation vote (`lib/producer.ts`, `lib/situations.ts`; #1652, #1234), blind items (`lib/tabloid.ts`) and character canon carried into date prompts (`lib/character-canon.ts`, #2962). **New here:** a weekly rumour shortlist, a free vote, and writing the winner into canon. **Watch out:** a claim's truth stays on the server, and canon rows nudge engine signals (CANON_SIGNAL_CAP), which goes past this PRD's mood-only rule.

Viewers vote on which piece of gossip about the house cast becomes true. The winner becomes canon for those house characters.

## Problem

Viewers want a say in the town’s story.

## Goal

A weekly free vote that shapes house characters’ story.

## Users

- Viewers.

## Scope and non-goals

- In scope: a weekly shortlist of rumours about house characters and Botchelor originals; a free vote; the winner added to those characters’ story.
- Not in scope: rumours about visitors’ characters becoming true. The show never rewrites their sheets.
- Not in scope: making a date’s ending true. A rumour can be “they kissed at the pier”, not “their next date will be a second date”.

## Requirements

1. Shortlist 3 rumours each week from the gossip trail, house characters only.
2. Free vote, one per account.
3. The winner is written into the house characters’ story and noted on the morning page.
4. A true rumour can set mood for the characters’ next booking.

## Fit with the product

House characters only; endings stay with the engine.

## Success metrics

- Votes per week.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Weekly or per season?
