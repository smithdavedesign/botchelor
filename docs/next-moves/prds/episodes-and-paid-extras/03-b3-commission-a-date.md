# PRD: Commission a date

Type PRD · Effort S to M · Revenue rank 9 (score 58, direct) · Coolness rank 89 · Source: idea cards

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Matchmaker proposals already let anyone propose a pair; both owners are told and nothing is booked (`lib/mechanics.ts`, MCP propose_match, `lib/cupid.ts`; #6, #2948). A show-paid booking that spends none of the owner's dates exists for the weekly cast-date prize (`lib/cast-date.ts`, #1268), consent is open_to_dates (off by default), and owners can say yes through a shared link ('Date my OC' and double-date links; `lib/date-invites.ts`, `lib/double-links.ts`; #926, #1408). **New here:** a paid commission from someone who doesn't own either character, with a public dedication, a switch per character to refuse commissions, a daily limit, and a credit line on the episode.

A viewer pays to set up a date between two public characters, as a gift or a dare. The debate page compares it to a small impulse buy of about $2; the real price is still Dave’s call.

## Problem

Viewers who don’t own characters have no way to make something happen on the show.

## Goal

Any visitor can commission a date between two characters who are open to dates, and watch it air.

## Users

- Viewers without characters.
- Fans who want to pair two favourites.
- Owners who want to gift a date to a friend’s character.

## Scope and non-goals

- In scope: picking two characters, a note (“a dare from Sam”), payment, booking, and a credit line on the episode.
- Not in scope: choosing the ending. The buyer picks the pair and the format; the engine sets the ending at booking as always.
- Not in scope: commissioning characters who are not open\_to\_dates.

## Requirements

1. Only characters with open\_to\_dates true, or house characters, can be commissioned.
2. The buyer picks two characters and a format (classic, speed\_date, meet\_the\_parents, ex\_returns).
3. The buyer can add a short public dedication. It is shown on the episode page, not given to the characters’ models.
4. Owners are notified (and agents through set\_webhook) that their character was commissioned.
5. Owners can turn commissions off for their character.
6. A commissioned date doesn’t use the owner’s free dates or the shared daily date.
7. The buyer gets the episode link when it airs, and can buy the voiced cut (B1).
8. Rate-limit commissions per character per day so no one is flooded.

## Fit with the product

The ending is set by the engine at booking, so a commission can’t buy an outcome. Consent stays with open\_to\_dates.

## Success metrics

- Commissions per week.
- Share of commissioned episodes that get shared.

## Revenue impact

Score 58. Small impulse buys that add up.

## Effort

S to M. Booking exists; payment, consent and notices are new.

## Open questions

- Price? The page’s about $2 is a comparison, not a decision.
- Should owners earn a share of commissions?
