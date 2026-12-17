# PRD: The mood engine

Type PRD · Effort M · Revenue rank 100 (score 0) · Coolness rank 91 · Source: Moods

A small system that gives every character a few stacked feelings, plus needs and wants, that drift over time. The other mood PRDs (H2 to H10) read from it.

## Problem

Characters feel the same on every date, so repeat pairings play alike.

## Goal

One shared mood state per character that any feature can read and nudge, cheaply.

## Users

- Viewers, who see more varied episodes.
- Developers of the other mood features.

## Scope and non-goals

- In scope: a mood record per character (2 to 3 feelings with strengths, one need, one want), drift over time, events that nudge it, and a prompt snippet passed to the line writer.
- Not in scope: mood choosing or changing an ending. The engine sets endings at booking from the sheets and booking settings, as today.
- Not in scope: writing mood into a visitor’s sheet.
- Not in scope: mood for private souls outside their own character’s model.

## Requirements

1. Store mood as a small record next to the character, not inside the sheet.
2. Drift moods toward the character’s baseline in the overnight run (local models or plain rules).
3. Expose a nudge call other features use (a good date, gossip, weather).
4. Pass a short mood line to the date’s line writer so lines reflect it.
5. Owners can see their character’s current mood and reset it.
6. Log changes so a coding agent can debug why a mood moved.

## Fit with the product

Mood colors lines only, which matches the engine-owns-outcomes rule. Background drift runs locally.

## Success metrics

- Viewers rate repeat pairings as less samey (feedback board).
- No added paid-model cost per episode.

## Revenue impact

Score 0. It is a base layer for watchability.

## Effort

M.

## Open questions

- Which feelings are in the starting set?
- Should house characters start with stronger moods than visitors’ characters?
