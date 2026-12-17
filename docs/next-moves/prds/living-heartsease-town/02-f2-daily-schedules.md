# PRD: Daily schedules

Type PRD · Effort S · Revenue rank 88 (score 0, none directly) · Coolness rank 69 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Each house character's day is written by hand across four slots, each a venue and what they're doing, with rain-only or never-in-rain slots (TOWN_HOURS in `lib/town-map.ts`, #2965), under one seeded weather a day (townWeather). Tonight's daters stand at their venue in the evening and the season's lead is at the house (whereIs in `lib/town-now.ts`), and owners can say where their own character lives, works or is a regular, which puts public ones on the street (`lib/social/declare.ts`, `lib/social/derive.ts`; #1935, #1911). **New here:** routines generated from every sheet, schedules owners edit for their own character, and a small chance of breaking them. **Watch out:** placement is a pure function of the day's facts and the visitor's local time, with no stored positions to break against.

Each resident has a daily routine (coffee at 8, pier at noon, karaoke on Thursdays). The comedy comes when routines break or two collide.

## Problem

The overnight run (F1) needs a reason for residents to be where they are.

## Goal

Simple routines that make encounters believable and predictable enough to break.

## Users

- Indirectly everyone; directly the simulation.

## Scope and non-goals

- In scope: a routine per resident (a few slots a day), generated from the sheet, editable by owners for their own character.
- Not in scope: owners editing other characters’ routines.

## Requirements

1. Generate a routine from each sheet; owners can edit their character’s.
2. The overnight run follows routines, with a small chance of breaking them.
3. Show a resident’s usual spots on their page.

## Fit with the product

Simulation input only.

## Success metrics

- Encounters per night that come from routines crossing.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- How many slots a day?
