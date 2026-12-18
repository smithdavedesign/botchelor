# PRD: Local legends

Type PRD · Effort S · Revenue rank 58 (score 10, helps sell a little) · Coolness rank 62 · Source: Living Heartsease

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. All 17 house alumni already live in town between shows, each tied to a venue with a running line (TOWN_SPOTS in `lib/town.ts`, #2961), with a day of places and openers (TOWN_HOURS and TOWN_OPENERS in `lib/town-map.ts`, #2965), an 'Off the show' card, town lines in their texts, and a daily Pier Pressure 'Seen in' story (#2961). Ten written locals send you on to cast members (TOWN_LOCALS, #2965). **New here:** a smaller set of 3 to 5 legends with a running story and a story-so-far page each.

A few house characters become town legends, like the rooftop bar’s resident heartbreaker. They keep the town busy between seasons.

## Problem

Between seasons the town goes quiet.

## Goal

Recurring house characters people know by name.

## Users

- Returning viewers.

## Scope and non-goals

- In scope: 3 to 5 legend characters (house cast or originals), each tied to a place, with a running story the show writes.
- Not in scope: making a visitor’s character a legend without the owner’s OK.

## Requirements

1. Mark legends in the cast data with their home place.
2. Legends appear in the overnight run and on the morning page more often.
3. Visitors’ characters can be booked on dates with legends like any house character; the engine sets the ending at booking.
4. Each legend has a short page with their story so far.

## Fit with the product

House characters only, so the show may fill in their stories.

## Success metrics

- Legend page views; dates booked with legends.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Which places get a legend first?
