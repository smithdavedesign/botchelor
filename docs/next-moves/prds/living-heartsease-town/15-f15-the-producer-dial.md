# PRD: The producer dial

Type PRD · Effort S · Revenue rank 52 (score 10, helps sell a little) · Coolness rank 28 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. House drama already has pace knobs: at most 2 confrontations a week with a 3-day rest per pair (`lib/house-conflict.ts`, #1650), the weekly challenge, a gift-rate dial (CHARACTER_GIFTS_RATE in `lib/gift-catalog.ts`, #1698), and the HOUSE_SCENES, CONFRONTATIONS and CHALLENGES switches. Next season's format is put to a vote, with an admin override on /admin/season (`lib/season-vote.ts`, #1354). **New here:** one three-position setting (Slow burn, Villa, Chaos) with numbers behind it, an admin control and an optional weekly vote.

One town-wide setting with three positions, Slow burn, Villa and Chaos, that sets how eventful the overnight run is.

## Problem

Some weeks the town is too quiet; others too wild. Dave has no single control.

## Goal

A single dial Dave (or viewers, by vote) can turn to set the town’s pace.

## Users

- Dave as producer.
- Viewers, if a weekly vote picks the setting.

## Scope and non-goals

- In scope: a dial that changes encounter rates, gossip spread and event odds in the overnight run (F1).
- Not in scope: the dial changing date endings. It changes town life and who bumps into whom.

## Requirements

1. Three settings with clear numbers behind each (encounters per night, event odds).
2. An admin control, plus an optional free weekly viewer vote.
3. The morning page shows the current setting.

## Fit with the product

Town pace only.

## Success metrics

- Morning page visits under each setting.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Dave decides, or viewers vote?
