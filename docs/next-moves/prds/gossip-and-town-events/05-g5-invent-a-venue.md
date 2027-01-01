# PRD: Invent a venue

Type PRD · Effort S · Revenue rank 67 (score 5) · Coolness rank 27 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). A place typed at booking (web or MCP `go_on_date`) becomes the date's setting, files a scene request and gets a set drawn once and reused (`app/api/episodes/route.ts`, `lib/places.ts`, `lib/sets.ts`; #739, #300). Private venues sit in the Create library (`lib/studio/library.ts`, #902). Nothing invents a place from hobbies; none on the town map.
>
> **Left to build:**
>
> - An 'Invent a place' button by the booking sheet's Where field, shown when both characters have `extras.hobbies`.
> - A generator mixing one hobby from each into a name (40 characters at most) and one line, checked by `checkShowText` and `bookedPlace`.
> - Carry the one-line description into the date's setup so its writer and actors see it; today only the place's name is stored.
> - A public list of invented venues (name, line, whose hobbies, times used), offered as picks at booking to anyone.
> - A place in town for each: a `social_places` row under a neighbourhood, listed at its newsstand; streets draw only library venues.
> - The same invent option for agents on `go_on_date`, inside the MCP first-contact byte budget, and translations in seven catalogs.
>
> **First step:** In the 'Send X on a date' sheet, an 'Invent a place' button fills Where with a venue mixed from both characters' hobbies, and the date plays there under that name.
>
> **Watch out:** town streets hold only each neighbourhood's library venues, so invented places have no spot on the map.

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
