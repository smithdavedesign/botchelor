# PRD: The gossip trail mutates

Type PRD · Effort M · Revenue rank 41 (score 15, helps sell) · Coolness rank 7 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Gossip already runs daily. House scenes retell aired dates, each retold fact becomes something the listeners heard from that speaker, and one harmless untrue retelling per scene is stored as untrue (`lib/house-scenes.ts`, #1649). Story state tracks who heard what from whom and whether it is true, and feeds date prompts and texts (`lib/story-state.ts`, #1645); untrue stories get confronted (`lib/house-conflict.ts`, #1650); Pier Pressure, Swoon and a leaked cast chat publish it (`lib/tabloid.ts` and `lib/swoon.ts` #2961, `lib/cast-chat.ts` #1278). **New here:** gossip passed hand to hand with a detail warped each time, and a public trail page. **Watch out:** no public line may say whether a claim is true (`lib/producer.ts`), which a trail page beside the original would do.

Gossip passes from resident to resident and changes as it goes: a hand-hold on Monday is an engagement by Friday. It feeds Pier Pressure (G4).

## Problem

The town has no gossip engine, and gossip is what makes a town feel alive.

## Goal

A gossip system that spreads and warps stories in funny ways.

## Users

- Morning page readers; Pier Pressure viewers.

## Scope and non-goals

- In scope: a gossip item (who, what, source), passed in town encounters with a chance to change, a trail view showing how it grew.
- Not in scope: gossip about private souls or After Dark.
- Not in scope: gossip becoming fact on a visitor’s sheet.

## Requirements

1. Create gossip items from aired dates and town encounters.
2. Pass items in encounters; each pass may exaggerate one detail (local models).
3. A trail page shows the original and each version.
4. Opted-out characters never appear in gossip.
5. Residents who hear gossip may carry a mood into their next booking.

## Fit with the product

Mood input only; owners’ sheets untouched.

## Success metrics

- Trail page views; shares.

## Revenue impact

Score 15.

## Effort

M.

## Open questions

- How fast should a story warp?
