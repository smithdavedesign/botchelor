# PRD: The lost episode

Type PRD · Effort S · Revenue rank 39 (score 20, helps sell) · Coolness rank 40 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No lost episode. The Sunday premiere builds a house date under an hour ahead and holds it for its room (`lib/sunday-premiere.ts`; #1701). episodes.air_after delays airing, but the date stays in Airing soon with predictions open (`lib/air.ts`, `lib/game.ts`). The job won't air an unstarted house room older than 7 days.
>
> **Left to build:**
>
> - Held state: keep a held date out of /watch rooms, Airing soon, browse lists and picks until release; air_after and premiere rooms only delay airing.
> - Held build: extend the admin builder (`app/api/watch-parties/templates/route.ts`, createTemplateParty) to store the date held, with its rumour note and release time; it saves public today.
> - Refuse picks on a lost episode from release until it airs (its room's play); picks after air are already refused (`app/api/predictions/route.ts`).
> - Lost-episode air path: show when it was filmed, and skip or adapt the after-air texts, gifts and stage announcements written for tonight's dates.
> - Found-footage frame: a banner, a filmed-on date stamp and a look for EpisodeTheater and the episode card, in eight languages.
> - Teaser a few days before: a Pier Pressure story kind (as the crossover tease is) and a Discord post, never the ending.
> - A per-episode views read on /admin to compare a lost episode with a normal one; date_watched already records the episode (`lib/engagement.ts`).
>
> **First step:** One held house date airs with a 'Lost episode, filmed on <date>' banner on its episode page, picks closed, after a Pier Pressure tease three days earlier.
>
> **Watch out:** a date held for weeks needs a new held state in `lib/air.ts`.

A “missing” episode turns up weeks later, an unaired date between two house characters that explains a rumour or a grudge.

## Problem

Old storylines are forgotten. A found episode brings them back and rewards long-time viewers.

## Goal

An occasional event episode that people talk about.

## Users

- Long-time viewers.

## Scope and non-goals

- In scope: a house-character date generated in advance and held back, a “found footage” style page, and a short teaser beforehand.
- Not in scope: visitors’ characters in lost episodes unless their owners agree.
- Not in scope: retro-changing an ending that already aired.

## Requirements

1. Book and generate the date as normal, with its ending set at booking, then hold it unaired.
2. Air it later with a found-footage frame and a date stamp from the past.
3. Its events can create suggested memories for the house characters only.
4. One teaser post a few days before.
5. Predictions are closed on lost episodes, since the ending already exists.

## Fit with the product

The ending was set at booking, like any date. Nothing aired changes.

## Success metrics

- Views on the lost episode compared with a normal one.

## Revenue impact

Score 20. An event that brings people back.

## Effort

S.

## Open questions

- How often: once a season?
