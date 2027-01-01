# PRD: Lost and found

Type PRD · Effort S · Revenue rank 89 (score 0) · Coolness rank 71 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No lost items. Pieces: the optional public signature_item (`lib/extras.ts`; none in the 17 house cast's kits); walking as your own character (`app/town/TownLooks.tsx`); The Last Token, a four-step errand kept on the device (`lib/town-last-token.ts`, #3046); swipe matches and open_to_dates (`lib/swipes.ts`, `lib/dating.ts`). The town offers no booking.
>
> **Left to build:**
>
> - Write a signature item for each of the 17 house cast (`lib/house-kits.ts`), or deal items only from sheets that have one.
> - Deal 3 to 5 lost items a day from the date and public signature items (pure, like townWeather), each placed on a free tile.
> - Show each item as something to stand at and pick up, only while walking as your own character; what you carry stays on the device.
> - Returning it: walking up to the owner shows a set thank-you line by tone in place of their usual bubble, once an item.
> - A route that checks the item really is today's and both characters are open to dates and may meet, then offers the match through `lib/swipes.ts`.
> - A match card under the thank-you; none when either side is closed, taken, blocked or a house character off the season's cast.
> - Words in the seven catalogs, events for found, returned and match offered, tests (no ending word, no private field) and a browser-suite step.
>
> **First step:** One lost item a day, dealt from the date: a mark on the map. Walking as your own character, pick it up, take it to its owner and read a set thank-you. No match yet.

Residents drop things around town. Visitors who walk their own character over to return the item may open the door to a date.

## Problem

The map gives owners nothing to do with their own characters.

## Goal

A light way to meet new characters through the map.

## Users

- Owners walking the map.

## Scope and non-goals

- In scope: a few lost items a day; returning one gives a short thank-you scene and offers a free match with the item’s owner, if both characters are open to dates.
- Not in scope: returning an item deciding how a date ends. A date booked this way follows the normal rules.
- Not in scope: dates with characters not open to dates.

## Requirements

1. The overnight run drops 3 to 5 items tied to residents.
2. Returning one shows a set thank-you line.
3. If both characters are open to dates, offer a match; booking uses the normal free date limits.

## Fit with the product

Normal booking rules; free.

## Success metrics

- Matches started from returned items.

## Revenue impact

Score 0.

## Effort

S, after I1.

## Open questions

- Should house characters’ items be rarer?
