# PRD: The gossip trail mutates

Type PRD · Effort M · Revenue rank 41 (score 15, helps sell) · Coolness rank 7 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). One-hop gossip runs daily: house scenes retell aired dates, listeners hear it from the speaker, one harmless untruth a scene (`lib/house-scenes.ts` #1649; `lib/story-state.ts` #1645), fed to date prompts, confronted (#1650). Public: /house, /graph Gossip lens, /pier-pressure (#2961). Docs rule out: saying publicly which claims are true; a simulated town.
>
> **Left to build:**
>
> - Add an origin id and hop count to `character_heard`, so a claim one character heard can be passed on as a linked new version.
> - A lobby-job step where a holder passes a heard claim to someone sharing its house room or town spot that hour.
> - A warp writer: each pass may exaggerate one detail, held to the HARMLESS kinds and the scene line checks, with a template fallback.
> - A public trail page: the aired date, then every version in order with who told whom, linked from /house and Pier Pressure.
> - A Pier Pressure story kind that prints the latest drifted version, inside `ENDING_WORDS` and the never-an-ending rule.
> - An owner setting that keeps a visitor's character out of gossip; today any public character with a public aired date can be talked about.
> - Town encounters as a second gossip source: derive who shares a place from `whereIs` (`lib/town-now.ts`); nothing writes resident-to-resident meetings today.
> - Take passed-on versions down with their root: `retractLine`, `forgetAired` and `houseUpkeep` delete heard rows by `source` only, so a chain needs deleting by origin id.
> - Translate the trail page's words into the seven catalogs and add tests for the chain and its checks.
>
> **First step:** Under a scene on /house, a 'How this story travelled' strip: the aired date, then each retelling of it across scenes in order, with who said it to whom.
>
> **David decides:** Whether a public trail may show the original beside its warped versions: that reveals which claims are untrue, which `lib/producer.ts` and `lib/story-state.ts` keep server-side. Also whether gossip about visitors' characters needs an owner opt-in.
>
> **Watch out:** no public line may say whether a claim is true (`lib/producer.ts`), which a trail page beside the original would do.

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
