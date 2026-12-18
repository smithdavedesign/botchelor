# PRD: Who’s out depends on time and weather

Type PRD · Effort S · Revenue rank 92 (score 0) · Coolness rank 78 · Source: Walkable world

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Each house character already has hand-written hours across morning, afternoon, evening and late, with weather rules: Rafe's stall is out only in rain (TOWN_HOURS in `lib/town-map.ts`, #2965). There is one weather a day, wetter in winter, and a calendar of town events that can set it (townWeather, TOWN_EVENTS); the street follows the visitor's own clock, and locals have their own whereabouts. **New here:** schedules for non-house residents from their public sheets (today they show at every time of day) and Heartbook entries tied to times.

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
