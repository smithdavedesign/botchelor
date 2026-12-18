# PRD: Live finale night

Type PRD · Effort M · Revenue rank 13 (score 50, direct) · Coolness rank 23 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Watch rooms already play a date on one shared clock with a countdown, closing predictions at the decision beat (`lib/watch.ts`, /watch; #18). The Sunday premiere shows the lead's last-chance date to everyone in one room at 23:00 UTC (`lib/sunday-premiere.ts`, #1701), 30-second audience polls run in the room (#2877), and the staged rose reveal, exit interviews and fantasy league (#2215), the filmed ceremony, the week's replay page and the Tell All (#2757) exist. **New here:** several finale dates back to back in a running order, a live scoreboard of predictors, and a replay of the whole night.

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
