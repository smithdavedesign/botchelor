# PRD: Couples leave a newcomer

Type PRD · Effort S to M · Revenue rank 43 (score 15, helps sell) · Coolness rank 17 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). `lib/season-gen.ts` writes two house newcomers a month from the 20th, reviewed on /admin/season (#307), one linked to a returning cast member as rival, ex, fake partner or best friend (`lib/character-links.ts`, #1797). Stages run to married (`lib/relationship-stages.ts`, #1694). Newcomer twist weeks exist (`lib/season-format.ts`). No couple trigger, owner approval or intro episode.
>
> **Left to build:**
>
> - Pick the lasting stage (`lib/relationship-stages.ts` STAGE_RUNS; C1's bonus isn't built) and, on that step up in refreshAndAnnounce, store a newcomer offer.
> - Couple brief in `lib/season-gen.ts`: draftCharacter with the couple as the circle's `knows` (sibling, old friend exist as relations), the couple's sheets untouched.
> - Offer on /admin/season when a couple reaches the mark, beside the monthly candidates.
> - Visitors' couple: the show proposes the newcomer's tie to each owner through `lib/social/declare.ts` proposals (notice, yes/no exist); the newcomer waits for both.
> - Intro episode where the newcomer meets the couple: a new three-person format, or the chaperone slot of meet_the_parents (`lib/formats.ts`).
> - Any memory the couple gains arrives as a suggestion the owner approves (needs A3's suggested status, not built).
>
> **First step:** On /admin/season, a house couple that has moved in together gets an offered newcomer written as their friend; once approved, the newcomer's public page names the couple among the people they know.

When a couple lasts, it inspires a new Botchelor original: a friend, a sibling or someone they set up, who joins the cast with a story tied to the couple.

## Problem

Lasting couples have nowhere to go. A newcomer tied to them keeps their story alive.

## Goal

A small stream of new house characters with built-in fans.

## Users

- Fans of a lasting couple.
- Owners of the couple, if visitors’ characters.

## Scope and non-goals

- In scope: a newcomer written as a Botchelor original, inspired by the couple, with an intro episode.
- Not in scope: writing new facts into a visitor’s character. The newcomer’s sheet may mention the couple, but the couple’s sheets stay as they are.

## Requirements

1. When a couple reaches the lasting mark (C1 defines it), offer a newcomer.
2. If the couple is visitors’ characters, both owners approve the newcomer and its link to them.
3. The newcomer is a house character the show can fill in.
4. An intro episode where the newcomer meets the couple.
5. Any memory the couple gains comes as a suggestion (A3).

## Fit with the product

Only Botchelor originals get filled in by the show. Owners keep control of their own characters.

## Success metrics

- Views on newcomer intros; follows on newcomers.

## Revenue impact

Score 15.

## Effort

S to M.

## Open questions

- Should owners get credit on the newcomer’s page?
