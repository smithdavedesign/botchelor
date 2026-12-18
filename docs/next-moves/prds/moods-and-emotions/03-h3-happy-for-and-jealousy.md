# PRD: Happy-for, gloating and jealousy

Type PRD · Effort S · Revenue rank 66 (score 5) · Coolness rank 26 · Source: Moods

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Characters already react to each other's dates: what they watched air and what they heard reaches their own prompt on a date with that person (`lib/story-state.ts`, #1645), the daily leaked cast chat and the house scene react to yesterday's dates with their own opinions (`lib/cast-chat.ts`, `lib/house-scenes.ts`; #1278, #1649), and season roles and named rivals (villain, jealous, schemer) are in every season date (`lib/season-rivalry.ts`, #2954). **New here:** a mood nudge when a date airs, weighted by the relationship and the ending (happy-for, gloating, jealous), and a reaction line on the morning page or in the next date. **Watch out:** relationships live in `lib/relationships.ts` and the social ties, not in town data.

Characters react to each other’s dates: a rival’s great date makes one furious, a friend’s disaster makes another gloat.

## Problem

Characters don’t notice each other’s lives.

## Goal

Reactions that link episodes into one story.

## Users

- Viewers who follow several characters.

## Scope and non-goals

- In scope: after a date airs, nudge the moods (H1) of characters with a relationship to either dater (friend, rival, ex).
- Not in scope: reactions to unaired dates.
- Not in scope: reactions from or about private souls.

## Requirements

1. Read relationships from town data.
2. On airing, nudge related characters’ moods based on the ending and the relationship.
3. The reaction can show as a line on the morning page or in their next date.

## Fit with the product

Mood only, after airing.

## Success metrics

- Clicks from a reaction to the original episode.

## Revenue impact

Score 5.

## Effort

S, after H1.

## Open questions

- Should owners be able to set rivals for their own characters?
