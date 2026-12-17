# PRD: The character rates you back

Type PRD · Effort S · Revenue rank 16 (score 40, helps sell) · Coolness rank 16 · Source: wild ideas

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. A companion bond level is already computed from the owner's own activity with a character (`lib/companion-bond.ts`, #2255), the step-in coach rates how a person played a date (`lib/step-in-coach.ts`, #2948), Wrapped is the share-card pattern (`lib/wrapped.ts`), and characters text their owners off the show when the owner opts in (`lib/after-date-text.ts`; #1602, #1604). **New here:** a monthly review of the owner, written in the character's voice, as a card and an opt-in email, with an off switch.

Once a month, a Companion Plan member’s character writes a candid, funny review of them as an owner: how often they visited, what they chatted about, which dates they sent the character on.

## Problem

Companion chats feel one-way. A review from the character’s side is a reason to keep the plan and a moment to share.

## Goal

Monthly reviews that members open and share, and lower Companion Plan churn.

## Users

- Companion Plan members.

## Scope and non-goals

- In scope: a monthly review card, written in the character’s voice from the owner’s own activity, shown on the character page and sent by email if the owner opts in.
- Not in scope: reviews of other people, or any judgement of the owner’s personal life beyond their activity on Botchelor.

## Requirements

1. Once a month, gather the owner’s activity with that character: visits, chat count, dates booked, predictions, memories approved.
2. The character’s own model writes a short review (under about 150 words) in its voice, kind but candid, comedic.
3. Inputs are only this owner’s activity and the character’s own sheet, private soul and approved memories.
4. The review appears on the character page and can be shared as an image card.
5. Owners can turn reviews off.
6. Runs on a local Mac model.

## Fit with the product

No dates involved. Uses only the owner’s own data.

## Success metrics

- Open rate and share rate of reviews.
- Companion Plan retention for members who get reviews.

## Revenue impact

Score 40. A good perk for the Companion Plan.

## Effort

S.

## Open questions

- Companion-only, or a free teaser for everyone?
