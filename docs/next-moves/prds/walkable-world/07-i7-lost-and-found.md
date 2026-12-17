# PRD: Lost and found

Type PRD · Effort S · Revenue rank 89 (score 0) · Coolness rank 71 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Each sheet has an optional public signature item shown on the character page (signature_item in `lib/extras.ts`, #73), and you can walk the town as your own character (#2965), but nothing in town reads signature items. **New here:** daily lost items tied to residents, returned by your own character for a thank-you line and a match offer.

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
