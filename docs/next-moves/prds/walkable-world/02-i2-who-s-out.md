# PRD: Who’s out depends on time and weather

Type PRD · Effort S · Revenue rank 92 (score 0) · Coolness rank 78 · Source: Walkable world

> **Already on the site: mostly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). TOWN_HOURS gives all 17 cast with a town job four slots with rain rules; one dealt weather a day; a calendar; thirteen locals with hours (`lib/town-map.ts`, #2965; three locals added in #3140). Streets follow the visitor's clock (`app/town/TownStreet.tsx`). Strolls slow in rain and fog (#3024). Residents from outside the cast show at every hour.
>
> Since 1 Jan 2027: `town_open` carries the time of day the visitor sees the town at (their own clock's, or the one the address pins); before that it sent the evening for nearly everybody, so counts by time of day start then. `/town` lists who is out by the visitor's own clock too (`app/town/TownHour.tsx`): the page is sent all four times of day and shows theirs.
>
> **Left to build:**
>
> - Hours for residents from outside the cast, from the public sheet (occupation, their role at the place): townNow's residents loop ignores the time of day.
> - Heartbook entries that unlock only at certain hours: waits on I5.
>
> **First step:** A resident who works at the corner café stands there in the morning and afternoon and is gone late; a regular at the dive bar turns up in the evening.

The residents on the map change with the visitor’s time of day and the weather: night owls at the diner at 3 AM.

## Problem

A static map looks the same every visit.

## Goal

A reason to visit at different times.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: a schedule per resident (morning, afternoon, evening, late night) and a few weather rules; the map shows who’s out now in the visitor’s time zone.
- Not in scope: real-time movement; a few fixed time slots are enough.

## Requirements

1. Add a simple schedule to each resident, set by the show for house characters and from the public sheet for others.
2. Pick who’s shown from the visitor’s local time and the town’s weather.
3. Some Heartbook entries (I5) unlock only at certain times.

## Fit with the product

Display only.

## Success metrics

- Visits at more than one time of day.

## Revenue impact

Score 0.

## Effort

S, after I1.

## Open questions

- Use the visitor’s local time or one town time for everyone?
