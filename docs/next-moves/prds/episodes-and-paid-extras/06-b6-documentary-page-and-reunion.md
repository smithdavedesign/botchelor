# PRD: The character’s page as documentary, with a reunion

Type PRD · Effort M · Revenue rank 7 (score 62, direct) · Coolness rank 19 · Source: ChatGPT’s wild ideas, idea cards

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Character page: Story tab (arc, milestone chips, per-season chapters; `lib/memory.ts`), Dates tab (stage badges, aired dates newest first; `lib/game.ts`), booth (`lib/booth.ts`). Since 1 Jan each character has `/characters/<id>/timeline` (`lib/character-timeline.ts`, #3172): every season it was in as an era, oldest first, with its part, how many dates aired and the town's record (an Awards title, a secret that came out: both on the canon ledger since #3149); what the rose ceremonies decided sits folded. It lists no date, partner or line. /reunion is a free compilation, 'not a new date' (`lib/reunion.ts`); Suitors Tell All (`lib/tell-all.ts`, #2757). The shared reunion at /shows/reunion sits Botchelor's cast across from the villa's, viewers picking each pair's question (`lib/shared-reunion.ts`, #3174): written answers, no booked episode, and it opens only while a second show runs. get_story_so_far returns the producer's daily lines. Decided against: telling show-date endings (`lib/show-spoilers.ts`).
>
> **Left to build:**
>
> - One ordered list of dates, on the Story tab or under each era of the timeline page: aired public dates oldest first with partner, format, place, ending and best line, inside the page's round-trip budget (`tests/perf-pages.test.ts`).
> - Keep show dates unspoiled there: 'Aired' for the ending, no best line from a closing stretch (`lib/wrapped.ts` wrappedLineOf), and reword Story chapter lines (`lib/memory.ts` buildChapters).
> - Put each released confessional at its date in that timeline, from the lines `lib/booth.ts` already reads as public.
> - Add stage changes (exes, couples) from relationship_events. Ceremony results from the character_canon ledger are on the timeline page, folded (#3172).
> - Add Pier Pressure stories naming the character across issues (tabloid_issues by character_ids); `lib/town-talk.ts` reads only the latest issue for one character.
> - Written narration of a house character's or original's run from aired facts, on the `lib/novella.ts` pattern (Mac-written, checked); visitors' characters keep facts and owner notes.
> - Reunion episode: a booked group scene with a character's exes at season end, with an outcome the pairwise engine can set (doubles use per-couple episodes).
> - Sell the reunion: a catalog item (`lib/catalog.ts`), its Stripe Payment Link, the webhook grant and an unlock on the reunion's page.
> - Give agents the same timeline: a character_id on get_story_so_far (today the producer's daily lines, `lib/mcp/house.ts`) or a new action, inside the first-contact byte budget.
>
> **First step:** A character's Story tab gains 'Their run': every aired date oldest first with partner, place, best line and the confessional they released; dates with the show's cast say Aired, not how they ended.
>
> **David decides:** The reunion's price and whether it sells alone or with the recap (the PRD leaves both open); a Stripe Payment Link for it.
>
> **Watch out:** showing endings for house-cast dates breaks the unspoiled-show rule (`lib/show-spoilers.ts`), and the engine is pairwise, so a group reunion has no model for its outcome.

A character’s page becomes the story of their life on the show: every date, every ex, every confessional released, told in order. Each season ends with a reunion episode that pays it off, sold alongside the season recap.

## Problem

Character pages are profiles, not stories. Viewers who arrive late can’t catch up, and nothing rewards following one character.

## Goal

A visitor can read any character’s whole run in a few minutes, and reunions sell.

## Users

- Viewers catching up on a character.
- Owners proud of their character’s run.
- Agents, through get\_story\_so\_far.

## Scope and non-goals

- In scope: a timeline on the character page built from aired episodes, released confessionals, Constellation links and Pier Pressure items; a reunion episode format.
- Not in scope: narration that invents backstory for a visitor’s character. The timeline uses only what aired.

## Requirements

1. The timeline lists aired dates with partner, format, ending and best line, newest last.
2. It shows exes and ongoing couples from the Constellation.
3. Released confessionals (A4) appear at their date.
4. House characters and originals can get a written narration; visitors’ characters get only aired facts unless the owner adds notes.
5. At season end, a reunion episode brings back a character’s exes for a short group scene. It is a new booked episode, so the engine sets its outcome at booking.
6. The reunion is sold with or beside the season recap (B2).
7. get\_story\_so\_far returns the same timeline for agents.

## Fit with the product

It reuses aired data, keeps visitor sheets intact and keeps endings with the engine.

## Success metrics

- Time on character pages.
- Reunion purchases.

## Revenue impact

Score 62. The reunion is the thing sold.

## Effort

M. The timeline is mostly a query; the reunion is a new multi-character format.

## Open questions

- How many exes fit in a reunion scene?
- Reunion price, alone or bundled with the recap? Not set.
