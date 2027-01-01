# PRD: Birthdays and anniversaries

Type PRD · Effort S · Revenue rank 76 (score 5, little) · Coolness rank 81 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Only pieces: a yearly town calendar of eleven days (TOWN_EVENTS, `lib/town-map.ts`, #2965; one added in #3134), a star sign on the sheet (`lib/extras.ts`), each pair's first date time (relationships.first_at), dated milestones in the life record, and Pier Pressure as the daily page (`lib/tabloid.ts`). Since 31 Dec the paper reprints a date that aired on this day of an earlier month, and a house character's texts remember its own (`lib/on-this-day.ts`, #3145): any aired date with a house character, not a pair's first, and nobody remembers or forgets. No birthday field, first-date anniversary or who-remembers anywhere.
>
> **Left to build:**
>
> - An optional day-and-month birthday on the sheet, no year: `lib/extras.ts` beside star_sign, the create and edit forms, MCP create and update, the character page.
> - Birthdays for the 17 house cast, written by hand to agree with their star signs (`lib/house-profiles.ts`).
> - First-date anniversaries computed from each pair's first public aired date (the public history in `lib/relationships.ts`); `daysBack` (`lib/on-this-day.ts`) already finds this day in earlier months.
> - A seeded who-remembers rule on the day, written by the hourly lobby job as a new Pier Pressure story kind (`lib/tabloid.ts`).
> - The day shown in town and on /calendar: a notice on the character's street (`lib/town-now.ts`), an entry in `lib/events-calendar.ts`.
> - For a visitor's character, the moment offered as a memory the owner approves; that approve step (A3) is not built: memories are learned, then forgettable.
>
> **First step:** A house character's page shows their birthday; on the day Pier Pressure runs one story saying who in the house remembered and who forgot, ending on a link to text them.

Residents have birthdays, and couples have anniversaries of their first date. The town notices who remembers and who forgets.

## Problem

Time passes in town without markers.

## Goal

Small recurring moments that feel personal.

## Users

- Owners and fans.

## Scope and non-goals

- In scope: a birthday field (owner-set, in-story only), first-date anniversaries from records, and a remembered or forgotten moment in the overnight run.
- Not in scope: real birthdays of real people. These are the characters’ fictional birthdays.

## Requirements

1. Optional fictional birthday on the character sheet, set by the owner.
2. Anniversaries computed from first aired dates.
3. On the day, the overnight run decides who remembers, and the morning page shows it.
4. Visitors’ characters get any resulting memory as a suggestion.

## Fit with the product

Flavour only.

## Success metrics

- Owners who set a birthday.

## Revenue impact

Score 5. A made birthday clip could be a paid extra later.

## Effort

S.

## Open questions

- Should the owner get an email on their character’s birthday?
