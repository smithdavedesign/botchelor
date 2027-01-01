# PRD: Happy-for, gloating and jealousy

Type PRD · Effort S · Revenue rank 66 (score 5) · Coolness rank 26 · Source: Moods

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). On airing, the season cast get a 'watched it air' row and daters a firsthand opinion (`lib/story-state.ts` afterAired, #1645), brought up on later dates. Cast chat (#1278, #3004) and house scene (#1649) react. Season rivals (#2954); friend, rival, ex ties, rivals owner-declarable among own characters (`lib/social/`). No relationship-weighted reaction.
>
> **Left to build:**
>
> - H1's mood record and nudge call.
> - A pure rule: happy-for, gloating or jealous, from the tie to either dater (friend, rival, ex; `lib/social` ties, `lib/relationships.ts`) and the aired ending.
> - In afterAired (`lib/story-state.ts`), nudge each related public character's mood once per episode, and undo it when the date leaves the air.
> - Name the reaction in the speaker's Undercurrents note (`lib/house-scenes.ts` scenePrompt) or the cast chat's facts, and let pickRoom seat a dater's friend, not only tensions.
> - Carry the reaction into the reactor's next date with anyone via its own-side prompt (today: only the aired claim, only opposite a dater).
> - Keep public reaction lines to house and season cast; show a person's character's reaction only in its owner's StoryPanel.
> - Count clicks from a reaction line to its episode (house scene links already carry data-track).
>
> **First step:** The day after a date airs, the house scene seats a rival or friend of one dater, whose line is jealous, gloating or glad for them, beside the existing link to that episode.
>
> **Watch out:** relationships live in `lib/relationships.ts` and the social ties, not in town data.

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
