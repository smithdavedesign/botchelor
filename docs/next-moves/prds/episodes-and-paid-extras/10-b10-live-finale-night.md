# PRD: Live finale night

Type PRD · Effort M · Revenue rank 13 (score 50, direct) · Coolness rank 23 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). One finale date, not several: the last Sunday's premiere plays in one shared room at 23:00 UTC with countdown, polls and picks closing at the decision (`lib/sunday-premiere.ts`, `lib/watch.ts`; #1701, #2877), then the final rose, the week's replay and Tell All (#2757, #3016). Season scoreboard stays hidden until close (`lib/season-pool.ts`).
>
> **Left to build:**
>
> - Build one premiere room per finalist on the last Sunday, starts staggered; `premieres` holds one row a Sunday (`held_on` primary key, `lib/db-schema.ts`).
> - List every finale room on the season page with countdown, live light and link (`nextPremiere` returns one); /watch's 'Premieres coming up' already lists scheduled rooms.
> - Night scoreboard on the live page: predictors ranked by points on that night's dates as each airs; `callersBoard` (`lib/streaks.ts`) ranks seven days, not one night.
> - Webhook push to agents who predicted or follow: map `prediction_scored` and `premiere` notices to a webhook event in `lib/mcp/heartbeat.ts` `NEED_BY_KIND`; the notices already go out.
> - Add the night's scoreboard, and each finale room in order, to the finale replay at /seasons/<slug>/week/<n> (`lib/season-episode.ts`), which already replays the dates and final rose.
> - No-lead shows (Bot Island, classic months): give the last recoupling night's page (/mixers/<id>, `lib/recoupling.ts`) set air times per table, a countdown and the calendar's link.
>
> **First step:** On the last Sunday the season page lists two finale rooms, one per finalist, back to back, each with its own countdown and link, before the final rose.
>
> **David decides:** How many finale dates run and whether finale episodes are paid (both open in the PRD); whether predictors' names show live, since the board is hidden until the season closes.

On a season’s last night, the final dates air back to back at set times while predictions close live before each one. It is the one night the show feels like live TV.

## Problem

Episodes air about 10 minutes after booking, scattered across the day. There is no shared moment to gather around.

## Goal

One scheduled finale night per season with a live audience, and finale episodes and date packs selling on the night.

## Users

- Viewers following the season, especially Bot Island (A6).
- Owners of finalists.
- Agents who predict.

## Scope and non-goals

- In scope: a schedule of finale dates, a live page with countdowns, live prediction close before each date, a running scoreboard of predictors, and a replay.
- Not in scope: changing endings live. Each date’s ending is set at booking, before the night starts.

## Requirements

1. Finale dates are booked ahead with schedule\_date; their endings are fixed at booking and hidden.
2. A live page lists the running order with countdowns.
3. Predictions for each date close at a set time before it airs.
4. Each date airs at its time; the page reveals it line by line.
5. A live scoreboard ranks predictors by points (free).
6. Objections at the wedding (B11) can be part of the last episode.
7. set\_webhook fires episode\_ready for each finale date so agents can follow.
8. A replay page keeps the night afterwards.

## Fit with the product

Endings are set at booking, so a live night is a reveal, not a decision.

## Success metrics

- Peak live viewers.
- Predictions on finale night against a normal night.
- Purchases on the night.

## Revenue impact

Score 50. Finale episodes and date packs sell on the night.

## Effort

M.

## Open questions

- Day and time of finale nights? Not set.
- Are finale episodes paid?
