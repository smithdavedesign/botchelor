# PRD: The character rates you back

Type PRD · Effort S · Revenue rank 16 (score 40, helps sell) · Coolness rank 16 · Source: wild ideas

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Pieces: the bond level counts an owner's days, lines, scenes, calls, voice notes and facts (`lib/companion-bond.ts`, #2255); the step-in coach (`lib/step-in-coach.ts`); Wrapped's share card (`lib/wrapped.ts`, /api/og/wrapped); a character's texts to its owner (`lib/after-date-text.ts`) and Sunday's character_week notice (`lib/character-life.ts`). No monthly review of the owner exists.
>
> **Left to build:**
>
> - Monthly gather per owner and character: visit days, chat lines, calls, dates booked, predictions and memories kept, in one statement beside `lib/companion-bond.ts`.
> - Writer: under 150 words in the character's voice from its sheet, soul and memories plus those counts, PG and crisis checked, with a template fallback.
> - Store one review per owner, character and month (new table, registered in `lib/person-columns.ts` and `lib/account.ts` export and delete).
> - Owner-only card on the character page with a share picture route (the /api/og/wrapped pattern), in all eight languages.
> - A monthly step in the daily job for Companion Plan members (`lib/paid-plans.ts` planState), a notification kind with opt-in email, and an off switch per owner.
> - If it must run on a local Mac model (PRD), a Mac script on the `scripts/novella` pattern; the private soul would then leave the server.
>
> **First step:** An owner opens their character's page and reads a card, written by the character, on how they did this month: under 150 words from their own chats, calls and dates, with an off switch.
>
> **David decides:** Companion-only or a free teaser for everyone (the PRD's open question); whether a private soul may go to a model on his Mac.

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
