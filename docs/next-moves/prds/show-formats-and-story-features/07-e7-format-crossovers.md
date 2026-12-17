# PRD: Format crossovers

Type PRD · Effort S to M · Revenue rank 26 (score 30, helps sell) · Coolness rank 41 · Source: wild ideas

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The first crossover is built: Marisol from December's cast joins Bot Island's villa on 17 Jan (bombshellWalksIn in `lib/bot-island.ts`, #2961; off until BOT_ISLAND is on), with a Pier Pressure tease the week before. Every aired date carries its show and season (`lib/show-seasons.ts`, #1735), a character is on one running show at a time (castElsewhere in `lib/show-run.ts`, #2766), and /shows lists show ideas (#1724). **New here:** booking a guest from any show through go_on_date, a guest-star label, and crossover weeks. **Watch out:** 'guest' already names /guest (`lib/guest-requests.ts`, #2948), and a guest must not get a season_casts row.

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
