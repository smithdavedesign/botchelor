# PRD: Daily schedules

Type PRD · Effort S · Revenue rank 88 (score 0, none directly) · Coolness rank 69 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). House cast: four hand-written slots a day with rain rules (TOWN_HOURS, `lib/town-map.ts`, #2965); thirteen locals likewise, three of them added in #3140. Placement is computed (whereIs, `lib/town-now.ts`). Owners declare lives/works/regular places; public ones stand at one venue all day (`lib/social/declare.ts`, #1935). Character pages show one spot (HeartseaseCard.tsx) or Places. Otherwise unchanged since 17 Dec.
>
> **Left to build:**
>
> - A stored routine for each resident outside the cast: four slots dealt from its declared and derived places and its sheet.
> - Owners set a time of day on each of their character's places: the People tab's place sheet (TheirPeople.tsx) and MCP set_place.
> - townNow places a resident by their slot for the time of day; today each stands at one venue at every hour.
> - A small seeded chance a slot breaks for the day: somewhere else, with a line saying why, the same for every visitor.
> - Usual spots on the character page by time of day, each linked to its street; today one job line (HeartseaseCard.tsx) or a Places list.
> - Weekday slots ('karaoke on Thursdays'): TOWN_HOURS knows four times of day and rain, no day of the week.
> - A count of encounters that come from two routines crossing, once the overnight run (F1) exists.
>
> **First step:** A house character's page lists 'Usual spots': their morning, afternoon, evening and late places from TOWN_HOURS, each a link to that street in the town.
>
> **Watch out:** placement is a pure function of the day's facts and the visitor's local time, with no stored positions to break against.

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
