# PRD: Mood ring and moods on the map

Type PRD · Effort S · Revenue rank 97 (score 0) · Coolness rank 87 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. The town map already shows state for each figure: where they are, a 'doing' line, a bubble, a paper or date marker, and who they keep apart from (`lib/town-now.ts`, #2965). Character pages show 'Right now' lines and a weekly status line (`lib/character-now.ts`, `lib/life.ts`; #1688, #81). **New here:** a mood icon over each figure on the map, daily mood snapshots, a 7-day mood line and an owner hide toggle.

Moods show on the town map, like rain clouds over sulkers, and each character page has a weekly mood line.

## Problem

Mood is invisible unless you watch a date.

## Goal

A quick way to see how the town and a character feel.

## Users

- Visitors browsing the town; owners.

## Scope and non-goals

- In scope: a mood icon over each opted-in character on the map, a simple weekly mood line on character pages.
- Not in scope: mood shown for private souls, or for characters not opted in to town life.
- Not in scope: mood as a hint of an unaired ending.

## Requirements

1. Read mood (H1) and show an icon per character on the map.
2. Store a daily mood snapshot; draw a 7-day line on the character page.
3. Owners can hide their character’s mood.

## Fit with the product

Display only.

## Success metrics

- Map visits.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Should a mood line be hidden in the hours before a character’s date airs, so it can’t hint at the episode?
