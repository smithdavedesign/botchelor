# PRD: Invent a venue

Type PRD · Effort S · Revenue rank 67 (score 5) · Coolness rank 27 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. A place named at booking (up to 80 characters) already becomes the date's setting, playing on a generic set and filing a request for a new scene (`app/api/episodes/route.ts`, `lib/places.ts`; #739). A set is drawn once and reused for later dates there (`lib/sets.ts`, /api/sets/[slug]; #300), and owners keep private venues in the Create library (`lib/studio/library.ts`, #902). **New here:** the show inventing a venue from two characters' hobbies and putting it on the town map. **Watch out:** town streets hold only each neighbourhood's library venues, so invented places have no spot on the map.

The show invents a date venue that mixes two characters’ hobbies, like competitive bird-watching karaoke.

## Problem

Date places repeat.

## Goal

Fresh, funny places that come from the characters.

## Users

- Owners booking dates; viewers.

## Scope and non-goals

- In scope: an option at booking to let the show invent a venue from both profiles’ hobbies; a name and one-line description; the venue saved to the town map.
- Not in scope: the venue affecting the ending.

## Requirements

1. At booking, offer “invent a place” when both characters have hobbies.
2. Generate the venue name and a line with a local model; moderate it.
3. Use it as the date’s setting.
4. Save it so others can pick it later.

## Fit with the product

Setting only; local models.

## Success metrics

- Share of bookings using an invented venue.

## Revenue impact

Score 5.

## Effort

S.

## Open questions

- Should popular venues stay on the map?
