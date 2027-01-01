# PRD: Places and weather set the mood

Type PRD · Effort S · Revenue rank 95 (score 0) · Coolness rank 83 · Source: Moods

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Daily town weather (townWeather, `lib/town-map.ts`) moves figures, slows strolling (`lib/town-stroll.ts`, #3024) and is drawn. Since 31 Dec it reaches two prompts as colour, in the season's words: the house scene's writer and a house character's texts (`lib/town-day.ts`, `lib/house-scenes.ts`, `lib/town-talk.ts`; #3134). No date prompt gets it, and it carries no mood. Venues carry stage directions, no mood tag (`lib/venues.ts`); their own trouble can interrupt a date (#3005), which is on: `.do/show.yaml` sets DATE_INTERRUPTIONS=1 since #3171 matched that file to the live settings, though `docs/date-quality.md` still says off until measured. Booking's 'Where?' is free text. Decided: a venue never sways an ending.
>
> **Left to build:**
>
> - Add a mood tag to every venue in DATE_VENUES and to each of the five TOWN_WEATHERS.
> - Decide the tag for places with their own words (set@words, home@…, elsewhere@…) and for the place a date moves to mid-date (`lib/moves.ts`).
> - Apply the tag as an H1 nudge, or a prompt word for both sides, at a date's start; snapshot it in setup for replays.
> - Pass the day's weather into a date, and its mood into a date and a walked-up town chat (townHereLine). A date gets neither today; a typed chat with a house character gets the weather in words through its town lines, with no mood.
> - Show the place's mood where places are picked: PlacePicker's tiles and the date forms' typed 'Where?', resolved as booking does (bookedPlace, server-side); eight languages.
> - Ship behind a switch with the blind eval; test that venue and weather never enter DateInput and answer-moved endings don't rise.
>
> **First step:** Under 'Where?' on the booking form, a typed place that matches one of the show's sets shows its mood ('The jazz bar: flirty'), and that date's first lines are told the same word.

The jazz bar makes people flirty; sea fog makes them wistful.

## Problem

Places and weather are only backdrops.

## Goal

Settings that change how a date feels.

## Users

- Owners picking a date place; viewers.

## Scope and non-goals

- In scope: each place and weather type carries a small mood nudge (H1) applied at the start of a date or town scene.
- Not in scope: a place making an ending more likely. Picking the jazz bar is not a way to buy or steer a second date.

## Requirements

1. Add a mood tag to each place and weather type.
2. Apply the nudge at the start of a scene.
3. Show the place’s mood on the booking screen as flavour.

## Fit with the product

Lines only; booking settings that set endings stay as they are.

## Success metrics

- Variety of places picked.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Does the town have a weather system yet, or does this need one?
