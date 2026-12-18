# PRD: Moods spread through a crowd

Type PRD · Effort S · Revenue rank 77 (score 0) · Coolness rank 33 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Group nights are pairwise today: a double date is two couples' own episodes sharing a venue and a table line (`lib/group-dates.ts`, #886), and a mixer is a circle of pairwise speed dates with a template room line (`lib/mixer-room.ts`, #1228). Each line already carries a feeling a spread could nudge (`lib/inner-life.ts`, #1250). **New here:** a strong mood spreading through a group or town scene, capped so it fades. **Watch out:** there is no shared turn loop, so a spread can only cross through the room or table line, or a new group writer.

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
