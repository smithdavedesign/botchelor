# PRD: Format crossovers

Type PRD · Effort S to M · Revenue rank 26 (score 30, helps sell) · Coolness rank 41 · Source: wild ideas

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). One crossover: December's Marisol joins Bot Island's cast on 17 Jan (`lib/bot-island.ts` bombshellWalksIn, `lib/bot-island-config.ts`; #2961, #3021, #3068), teased in Pier Pressure (`lib/tabloid.ts`) and, by its day only, on /shows/bot-island (#3147). Since 31 Dec the two shows also meet with no guest booked: while Bot Island is on air the paper prints the villa's dates, the house cast's texts mention the villa and an islander's mention the town watching (`lib/villa-talk.ts`, #3142), and a shared reunion sits Botchelor's cast across from the villa's at /shows/reunion, linked from /shows and the villa show's page (`lib/shared-reunion.ts`, #3174). Dates carry show and season (`lib/show-seasons.ts`); credits list every show (`lib/profile/credits.ts`). /guest is creator invites (#2948). `docs/shows-plan.md`: one running show at a time, guest spots included.
>
> **Left to build:**
>
> - Pair a guest into a show's own date: pairDue (`lib/show-dates.ts`) and the lobby deal only season_casts members; no new storage is needed.
> - go_on_date: accept a guest from another show or season when it is a house character or its owner agreed; refuse one on a running show.
> - Owner consent for a guest spot: an opt-in on the character, withdrawable, as an audition is (`lib/auditions.ts`).
> - A booked guest date must be filed under the host show: fileDates files a person's booking only with the lead or between two cast members.
> - Guest-star chip on the episode page and cards, linking to the guest's home show page; words in all eight languages.
> - Crossover weeks an admin schedules on /admin/season (table or TwistWeek pairing), replacing the hard-coded BOT_ISLAND.bombshell date; the calendar entry can already be added by hand.
> - Memories of the visit as suggestions the owner approves: needs A3's approve step; `lib/memory.ts` learns at air with no approval today.
> - An admin read of visitors who watched both shows' dates around a crossover; clicks to the other show and date_watched are already recorded.
>
> **First step:** From 17 Jan, Marisol's Bot Island dates and her card on /shows/bot-island wear a 'Guest star from Botchelor' chip that links to /shows/botchelor/december-2026.
>
> **David decides:** Which guests and how often (the PRD's open question). Both gates are open: Bot Island is on (he said go on 2026-12-18, `docs/shows-plan.md`), and he gave the go for the Heartsease world's later phases on 2026-12-30 (`docs/PRDs/heartsease-world.md`), whose phase 3 has built the villa talk and the shared reunion, no guest booking.
>
> **Watch out:** 'guest' already names /guest (`lib/guest-requests.ts`, #2948), and a guest must not get a season_casts row.

A character from one format guest-stars in another: an island contestant turns up at Meet the Parents, a spin-off star appears in the main show.

## Problem

Formats live apart. Fans of one never see the others.

## Goal

Guest spots that move fans between formats and spin-offs (C4).

## Users

- Fans following a favourite character.
- Owners whose characters get a guest spot.

## Scope and non-goals

- In scope: booking a guest into another format’s episode, a “guest star” label, and links between the two shows.
- Not in scope: guests changing the host format’s rules or endings.

## Requirements

1. go\_on\_date accepts a guest from another format or season if its owner agrees (or it is a house character).
2. The episode shows a guest star label and links to the guest’s home show.
3. The guest keeps its own sheet and soul; memories of the visit come as suggestions (A3).
4. Dave can schedule crossover weeks.

## Fit with the product

A normal booking with a label. The engine sets the ending.

## Success metrics

- Viewers who watch a second format after a crossover.

## Revenue impact

Score 30. More episodes watched per visitor.

## Effort

S to M.

## Open questions

- How often should crossover weeks run?
