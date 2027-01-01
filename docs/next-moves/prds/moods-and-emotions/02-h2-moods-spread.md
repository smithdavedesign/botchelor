# PRD: Moods spread through a crowd

Type PRD · Effort S · Revenue rank 77 (score 0) · Coolness rank 33 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Mixers are pairwise speed dates with a template room line and dealt beats (`lib/mixer-room.ts`, #1228); doubles share a table line (`lib/group-dates.ts`, #886). One-writer group scenes: house scene, confrontation, Wednesday challenge (`lib/house-scenes.ts`, `lib/house-conflict.ts`). No mood record; nothing spreads. The town has no group scene: computed, not simulated (`lib/town-now.ts`).
>
> **Left to build:**
>
> - H1's mood record and nudge call: nothing can spread until a character has a mood.
> - Mixer: store the room's strongest mood on the night when it's drawn (as group_nights.duos is) and put it into roomLine and the dealt beats.
> - Double date: add the other couple's strong mood to tableLine (`lib/group-dates.ts`).
> - House scene, confrontation and challenge writers: say whose strong mood is in the room and that it catches (`lib/house-scenes.ts`, `lib/house-conflict.ts`), their templates too.
> - Nudge the room after each round, capped by `swings`, fading by the next: rotations all book in one loop today (`lib/group-dates-run.ts`), before any line exists.
> - Show the spread on the night page (/mixers/[id]) as a room beat, built in `lib/mixer-night.ts` from the stored night.
> - Completion readout: date_watched by episodes.group_id exists per episode; add a night-watched event to MixerNight.tsx (it sends none) and split by spread.
> - Town scenes: spread inside F1's overnight encounters once those exist.
>
> **First step:** On a mixer's night page, when someone arrives in a strong mood, round two's room beat says it is catching at the next table, and those two daters' lines show it.
>
> **Watch out:** there is no shared turn loop, so a spread can only cross through the room or table line, or a new group writer.

In group scenes, panic or joy travels around the room.

## Problem

Group episodes feel like separate pairs standing near each other.

## Goal

Group scenes where one character’s mood visibly catches on.

## Users

- Viewers of mixers, parties and festivals.

## Scope and non-goals

- In scope: in group episodes and town scenes, a strong mood nudges nearby characters’ moods (H1) a little each turn.
- Not in scope: spreading moods changing any booked outcome.

## Requirements

1. In group scenes, each turn, nudge characters near a strong mood.
2. The line writer reflects the spread.
3. Cap the spread so it fades.

## Fit with the product

Lines only.

## Success metrics

- Group episode completion rate.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Do some characters resist moods more than others?
