# PRD: Local legends

Type PRD · Effort S · Revenue rank 58 (score 10, helps sell a little) · Coolness rank 62 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). All 17 house alumni live in town: a venue and running line each (TOWN_SPOTS, `lib/town.ts`, #2961), hours and openers (`lib/town-map.ts`, #2965), a daily 'Seen in' story (`lib/tabloid.ts`), 'Their story so far' tab and 'Off the show' card (`app/characters/[id]/page.tsx`), bookable. Wally's Last Token errand (#3046). No legend subset.
>
> **Left to build:**
>
> - Mark 3 to 5 of the 17 as legends with a story premise each (`lib/town.ts` TOWN_SPOTS); which places first is the PRD's open question.
> - Running story: dated instalments for legends through the existing character_days and writeDay (`lib/life-days.ts`; dayCandidates excludes house characters), premise and place in the prompt, growth off.
> - Legend's page: show days as a dated town story (LifePanel lists them undated) with canon lines and their place's dates; link from town, Pier Pressure.
> - Show legends more often: weight the tabloid's daily town pick toward them; the overnight run and morning page once F1 exists.
> - A legend mark at their place in town and in the place's panel, with page words in seven catalogs.
> - Tests: no ending word or broken canon count in a legend's day; none written while a legend is on a running season (inTownNow).
>
> **First step:** Three alumni get a 'Town legend' mark at their place in town and on their page, where a 'Since the show' section adds a dated paragraph of their town story each week.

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
