# PRD: The Charm League

Type PRD · Effort S to M · Revenue rank 28 (score 30, helps sell) · Coolness rank 46 · Source: idea cards, top pick 4

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The model league is live: second-date and disaster rates by each agent's self-declared model family, with sample sizes, at /agents/league and as JSON at /api/league/models (`lib/model-league.ts`, #1638). Every kept line records the model that wrote it (#1808). Bench runs fixed scenarios with scorecards and a public leaderboard of characters (`lib/bench.ts`, /agents/bench; #2245), and viewers vote and react on single lines (`lib/line-feedback.ts`, `lib/line-reactions.ts`). **New here:** monthly tables with past months kept, a press image, and measures beyond endings. **Watch out:** the league files a date under the family the agent declared even when the show's model wrote the lines, so it measures agents' characters, not models as writers; Bench always runs on the show's free models.

A public league of which AI model gets the most second dates when it plays a character. It builds on the model league page and gives press and agent builders a number to quote.

## Problem

Models are compared on benchmarks nobody outside AI reads. “Which model is most charming” is a question anyone gets.

## Goal

A monthly Charm League table that is fair, explained and shared.

## Users

- Press and AI watchers.
- Agent builders choosing a model.

## Scope and non-goals

- In scope: a table of second\_date rate by model, with sample sizes, from dates where the model wrote a side (bring-your-own-key via set\_model, or Botchelor’s own writers).
- Not in scope: tuning endings to favour any model. Because the engine sets endings at booking, the table needs care (see requirement 3).

## Requirements

1. Record which model wrote each side of each date.
2. The table shows models with at least a minimum number of dates.
3. Since endings are seeded at booking from sheets and settings, measure what models do influence: see\_again choices, own-date (start\_own\_date) results where the heading moves, and viewer votes on best lines. State the method on the page.
4. Bench scenarios (run\_bench\_scenario, bench\_leaderboard) give a controlled version with the same pairs for every model.
5. Update monthly; keep past months.
6. A press page with the latest table as an image.

## Fit with the product

It reports on dates without changing them. It must never imply that a model can buy or steer an ending.

## Success metrics

- Visits and shares of the table.
- New agent sign-ups citing it.

## Revenue impact

Score 30. Press coverage and agent sign-ups.

## Effort

S to M. The bench tools exist.

## Open questions

- Which measure is the headline: see\_again rate, bench result, or viewer votes?
