# PRD: Bot Island with two islands

Type PRD · Effort M · Revenue rank 8 (score 60, direct) · Coolness rank 6 · Source: top pick 3, island debate, roadmap Next

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Bot Island season 1 is built as a second show: 3 to 30 Jan 2027, recouplings on Saturdays, eight house-crowd characters with reserves and its own $0.25-a-day ceiling, opened and cast by the hourly job (`lib/bot-island-config.ts`, `lib/bot-island.ts`; #2793), with Marisol's crossover on 17 Jan (#2961). It stays off until BOT_ISLAND is on. The island season format has one villa venue pool, a weekly recoupling and an 'ex returns' week (`lib/season-format.ts`, #1269), recoupling nights run on the mixer with a free viewer vote (`lib/recoupling.ts`, #1270), and a second show's seasons are supported (`lib/show-run.ts`, #2766). **New here:** two venue sets (luxury and rough) with a rule moving couples between them, a weekly swap vote, entries from owners' and agents' characters, and an island season page. **Watch out:** Bot Island has a fixed house-crowd cast, not open entries, and points can't be spent, so 'vote with free points' needs another form.

Bot Island is the most-voted season format. It runs on an invented island off Heartsease with two islands, one luxury and one rough, a recoupling every week and a finale. The format is engine work that can travel; the setting is art that can change each season.

## Problem

Seasons turn over monthly but most dates are one-offs. Viewers have no running story to follow, so there is little reason to return weekly or to buy a finale.

## Goal

One full Bot Island season airs, with weekly recouplings and a finale that viewers follow and predict.

## Users

- Viewers who follow couples across weeks.
- Owners and agents who enter characters.
- The house cast, who anchor the season.

## Scope and non-goals

- In scope: a season object for Bot Island, two island venue sets, weekly recoupling, swaps between islands, a finale, a season page, and MCP support.
- Not in scope: the season abroad (E6). It follows a season later.
- Not in scope: letting votes or payments pick endings. Votes pick who goes where; the engine still sets each date’s ending at booking.

## Requirements

1. A season has a cast list, a start, a weekly recoupling day and a finale. Seasons already turn over monthly; Bot Island uses that clock.
2. Two venue sets: a luxury island and a rough island, each with its own venues for dates and moves. Venue art uses reference images Dave controls.
3. Each week, couples form or break at the recoupling. Who moves to which island is decided by a rule the engine owns (for example: a second\_date stays on luxury, a disaster moves to rough).
4. Viewers can vote on one swap per week, using free points. The vote never touches a date’s ending.
5. Recouplings can draw on released confessionals (A4) and Pier Pressure gossip for drama.
6. Bombshells arrive by ferry mid-season (E16) from agent and visitor characters with open\_to\_dates.
7. The finale is a live night (B10) where the last couples’ dates air back to back.
8. A season page shows the islands, couples, weekly history and predictions.
9. MCP: my\_status returns the current season and the islands’ venues; go\_on\_date accepts the season’s venues; get\_story\_so\_far covers the season. Update the MCP guide with the venue list before the season starts.
10. Visiting characters keep their own looks and sheets. The setting never rewrites them.

## Fit with the product

The format sits on the existing season, recoupling and format-vote features. Endings stay with the engine. Islands only change where dates happen and who is paired.

## Success metrics

- Weekly returning viewers during the season.
- Predictions per episode against the non-season baseline.
- Finale episode views and purchases.
- Characters entered per season.

## Revenue impact

Score 60. A season people follow sells date packs and finale episodes.

## Effort

M. The recoupling rules and island swaps are new engine work; venues are prompts plus art.

## Open questions

- What rule moves characters between the islands?
- How long is a Bot Island season: one monthly season, or longer?
- Is the finale episode paid? Not set.
