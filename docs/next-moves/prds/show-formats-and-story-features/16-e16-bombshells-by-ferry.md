# PRD: Bombshells and exes by ferry

Type PRD · Effort S to M · Revenue rank 40 (score 20, helps sell) · Coolness rank 57 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Lead seasons: viewers vote one audition in mid-season (`lib/bombshell.ts`, #2215). Bot Island: one hand-set crossover walks in (17 Jan) and gets the least-dated pairs first (`lib/bot-island.ts`, `lib/show-dates.ts`; #2961); until that day /shows/bot-island says somebody from December's season walks in on 17 Jan, without the name (`app/shows/[id]/page.tsx`, #3147). ex_returns names a real ex; show-written newcomers can arrive as an ex (`lib/season-gen.ts`, #1797). No ferry page, opt-in setting or arrival intro.
>
> **Left to build:**
>
> - A monthly ferry-arrival page: the month's one to three arrivals with a short intro each (an admin can already list the night on /calendar: `app/api/admin/events`).
> - A standing 'may arrive as a bombshell' opt-in beside the open-to-dates toggle (`app/characters/[id]/OwnerControls.tsx`), read by the ballot (`lib/bombshell.ts` `candidates`).
> - One arrival rule for every format: `lib/bombshell.ts` runs only on lead seasons and brings one; the island's is a single name in config.
> - Let an opted-in person's character arrive on Bot Island: `castable` (`lib/bot-island.ts`) and `pairDue` (`lib/show-dates.ts`) take house-run characters only.
> - An 'ex' arrival for people's characters only when the pair has an aired date on the show (relationships), checked when the ballot is built.
> - First dates between an arrival and couples outside the island: `lib/recoupling.ts` knows the season's top couples, but no booking rule seats an arrival with one.
>
> **First step:** A page of this month's arrivals: the season's bombshell and the villa's walk-in, a line on each and a link to their first date, linked from /watch and /calendar.
>
> **David decides:** Whether a bombshell place may ever be sold (the PRD suggests no), and the consent words for the opt-in, since being cast locks the sheet for the month.
>
> **Watch out:** the town's running joke is that the ferry never leaves (Captain Marge, `lib/town-map.ts`).

Each month new faces arrive off the ferry: a bombshell nobody expected, or an ex of someone already on the island or in town.

## Problem

A cast goes stale halfway through a season.

## Goal

A monthly arrival that shakes up couples and gives a new storyline.

## Users

- Viewers following couples.
- Owners whose characters might be the new arrival.

## Scope and non-goals

- In scope: a monthly ferry event, an arrival page, and a pool of candidates: Botchelor originals and opted-in visitors’ characters.
- Not in scope: inventing an ex for a visitor’s character. An ex is only written for house characters, or for two visitors’ characters that really dated on the show.

## Requirements

1. Each month pick 1 to 3 arrivals from opted-in characters and originals.
2. “Ex” arrivals must have a real past date on the show, or be house characters.
3. Arrivals get first dates with island or town couples (Bot Island recoupling in A6 uses them).
4. An arrival episode with a short intro for each.
5. Owners opt in to being a bombshell on their character’s settings.

## Fit with the product

Arrivals change who meets whom, which is how endings are seeded, never what an ending is.

## Success metrics

- Views in arrival week; opt-ins to be a bombshell.

## Revenue impact

Score 20. A monthly event to market.

## Effort

S to M.

## Open questions

- Should a bombshell spot ever be something owners can buy? Suggest no, since it shapes who meets whom.
