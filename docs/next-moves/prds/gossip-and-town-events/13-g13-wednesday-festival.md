# PRD: Wednesday challenge festival

Type PRD · Effort M · Revenue rank 60 (score 10, helps sell a little) · Coolness rank 74 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). The house's Wednesday challenge (`lib/house-conflict.ts` ensureChallenge, #1650): four rotating premises, 3 to 5 season cast, winner decided from traits before writing, prize the next one-on-one (`house_prizes`), public at once on /house. Since 17 Dec the town gathers for show nights (`lib/town-night.ts`, #3028). No sign-ups, hidden result or winner predictions.
>
> **Left to build:**
>
> - Town challenges with a venue each (a pedalo race on the lake) added to CHALLENGES; today's four are set inside the house.
> - Free sign-up for an owner's public character (table, button, MCP action), closing before the day; house cast fill the remaining places.
> - Book ahead: decide and store the winner when sign-ups close, and keep the scene and result hidden from every reader until its air time.
> - The readers of a scene's result must wait for air time: `lib/mcp/house.ts`, `lib/story-map.ts`, `lib/house-texts.ts`, `lib/character-now.ts`, `lib/character-talk.ts`, `lib/social/derive.ts`, `lib/show-since.ts`, `app/TonightBand.tsx`, `app/reunion/page.tsx`, `lib/town-now.ts`.
> - The prize and the pushes wait too: `house_prizes` (`lib/season-cast.ts`, Watch's card in `lib/ceremony.ts`), owners' and followers' notices (`lib/character-follows.ts`) and the cast's texts.
> - Winner predictions with free points: a table, a pick form that shuts at air time, and scoring added to getPointsBreakdown and the season pool.
> - The scene as a group episode with visitors' characters in it: their lines pass the house scene's checks, and their owners are told.
> - What a visitor's character wins: today's prize is the lead's next date or first pick (`house_prizes`); decide whether an entered character can take it.
> - The result where the morning is read: a Pier Pressure story (`lib/tabloid.ts`), a town notice and gathering (`lib/town-night.ts`), and a /calendar kind.
> - New words in all seven catalogs; the new tables registered in `lib/person-columns.ts` and `lib/account.ts`; clock-pinned tests for the weekly cycle.
>
> **First step:** On /house: 'Wednesday's challenge: enter your character, free'. Entered characters compete beside the cast in that week's scene, and their owners hear who won.
>
> **Watch out:** today's challenge is public as soon as it is written.

Once a week the whole town joins a silly challenge, like a swan pedalo race. It airs as a group episode.

## Problem

The week has no fixed event to look forward to.

## Goal

A weekly town event with a set day.

## Users

- Viewers; owners with characters in town.

## Scope and non-goals

- In scope: a rotating list of challenges, sign-ups for opted-in characters, a group episode, free-point predictions on who wins.
- Not in scope: paid entries or paid votes.
- Not in scope: a challenge result changing a date’s ending.

## Requirements

1. Keep a list of challenges; pick one each week.
2. Owners sign up their character for free; house cast fill the rest.
3. The winner is set when the event is booked, like a date’s ending, and kept hidden until it airs.
4. Viewers predict the winner with free points.
5. Air it as a group episode; post the result on the morning page.

## Fit with the product

Same rule as dates: the outcome is set at booking and never sold.

## Success metrics

- Sign-ups and predictions per week.

## Revenue impact

Score 10.

## Effort

M.

## Open questions

- Is Wednesday the right day?
