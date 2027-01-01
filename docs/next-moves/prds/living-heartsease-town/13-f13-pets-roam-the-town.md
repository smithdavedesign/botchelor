# PRD: Pets roam the town

Type PRD · Effort S to M · Revenue rank 50 (score 10, helps sell a little) · Coolness rank 15 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). The four pets exist only in Pawchelor: name, kind, owner, loves, hates, alter ego (HOUSE_PETS, `lib/pawchelor.ts`, #2948), listed on /pawchelor. They appear nowhere in town, dates or Pier Pressure. Decided against: a pet as a character row (`docs/pawchelor.md`). A date's interruption exists (`lib/date-interruption.ts`, #3006) and is on: `.do/show.yaml` sets DATE_INTERRUPTIONS=1 since #3171 matched that file to the live settings, though `docs/date-quality.md` still says off until measured.
>
> **Left to build:**
>
> - Each pet's day by hand, like TOWN_HOURS (`lib/town-map.ts`): a venue for each time of day, near its owner's job or off on its own.
> - Pets as figures in the walkable town, like TOWN_LOCALS: four animal sprites drawn by code (`lib/town-sprite.ts`), a line when walked up to, never a chat.
> - A page per pet with its profile and recent sightings: where it was each day and which aired dates it shared a venue with.
> - A pet cameo as one narration line when its hour puts it at the date's venue: via the narrator (`lib/narrate-date.ts`, default on) or `lib/date-interruption.ts` (on since #3171).
> - A Pier Pressure story kind for a pet seen with a cast member, worded so it never says how a date ended.
>
> **First step:** In town, Soufflé sits by Rafe's stall at the night market when it rains and The Dowager waits outside the old cinema: walk up and each has one written line.
>
> **Watch out:** Pawchelor keeps pets out of the characters table on purpose, so a pet never reaches swipes, companions, Studio or After Dark (`lib/pawchelor.ts`); this PRD would make them characters with sheets.

Town pets (Soufflé, Footnote, Mayhem and The Dowager) wander Heartsease, meddle in dates, comfort the heartbroken and become fan favourites.

## Problem

The town needs a few characters everyone likes, outside the dating.

## Goal

Four house pets that show up in episodes and on the morning page.

## Users

- All viewers.

## Scope and non-goals

- In scope: pet profiles, a wandering schedule in the overnight run, occasional cameos in dates as narration, pet pages.
- Not in scope: pets deciding endings. A pet can interrupt a date in the narration only.
- Not in scope: owners adopting pets for money at launch.

## Requirements

1. Four pet profiles as house characters with simple sheets.
2. Pets move between venues in the overnight run.
3. A pet at the same venue as a date may appear in one narration line.
4. A pet page with recent sightings.
5. Pets comfort characters after disasters in the morning page.

## Fit with the product

House characters, narration only.

## Success metrics

- Pet page views; clips featuring pets.

## Revenue impact

Score 10. Could sell pet merchandise or a pet clip pack later (made things, not random packs).

## Effort

S to M.

## Open questions

- Let owners give their character a pet later?
