# PRD: The producer dial

Type PRD · Effort S · Revenue rank 52 (score 10, helps sell a little) · Coolness rank 28 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Only fixed knobs: at most 2 confrontations a week, 3 days' rest a pair, one challenge a week (`lib/house-conflict.ts`, #1650), one house scene a day, a gift-rate dial (CHARACTER_GIFTS_RATE, #1698), one written town surprise a week (`townSurpriseOn`, `lib/town-map.ts`, #3134), a producer panel that can skip tomorrow's beat (`app/admin/season/ProducerPanel.tsx`), next season's format vote (`lib/season-vote.ts`, #1354). No single setting.
>
> **Left to build:**
>
> - One stored setting (slow burn, villa, chaos) in a table of its own, and a three-way control on /admin/season beside the producer panel.
> - Numbers behind each setting, wired in: confrontations a week, pair rest days and threshold (`lib/house-conflict.ts`), interruption odds (`lib/date-interruption.ts`), gift rate.
> - Pier Pressure and /house show the current setting in one line, in eight languages.
> - The optional free weekly vote, built like next season's format vote (`lib/season-vote.ts`): one vote a viewer, a minimum count, the admin's pick wins.
> - The town's own levers (encounters a night, gossip spread) once F1's nightly run exists. One town lever exists already: how often a surprise drops, fixed at one a week (`townSurpriseOn`).
> - A readout of Pier Pressure visits by setting on /admin/analytics, the PRD's one metric.
>
> **First step:** Pier Pressure's masthead says 'The town is on: Chaos this week', and that week the house may stage three confrontations where it now stages two.
>
> **David decides:** Whether viewers get the weekly vote (the PRD's open question). The admin control needs nothing from him.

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
