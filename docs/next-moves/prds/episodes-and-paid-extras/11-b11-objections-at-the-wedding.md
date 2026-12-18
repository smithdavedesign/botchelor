# PRD: Objections at the wedding

Type PRD · Effort M · Revenue rank 12 (score 50, direct) · Coolness rank 12 · Source: wild ideas

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. At a season's close one couple may already be named ENGAGED and one previously engaged couple MARRIED, as milestones derived from what aired, which nobody chooses or pays for (`lib/season-finale.ts`, `lib/relationship-stages.ts`; #1694). The rose ceremony is filmed (`lib/ceremony.ts`, `lib/ceremony-film.ts`; #1621, #2757), and exes and rivals come from the graph (get_relationships). **New here:** a booked wedding episode with vows and objectors, owner opt-in and a wedding format. **Watch out:** a booked 'wed or called off' outcome would be a second source for the married stage, and formats and the engine are pairwise.

At a season finale, a lasting couple holds a mock wedding, and exes and rivals from the Constellation stand up to object. It is a finale episode people would buy.

## Problem

Seasons end quietly. The relationship graph (the Constellation) holds years of exes and rivalries that never pay off on screen.

## Goal

One wedding episode per season finale, built from the couple’s real history, that viewers watch and buy.

## Users

- Viewers of the finale.
- Owners of the couple and of the exes who object.

## Scope and non-goals

- In scope: a wedding format with the couple plus up to a few objectors, objector picking from the Constellation, owner consent, and placement in the live finale (B10).
- Not in scope: a real marriage mechanic, or objections that change whether the couple stays together. The engine sets the episode’s outcome at booking.

## Requirements

1. Eligible couples are those with repeated second\_date endings in the season.
2. Both owners must opt in for their characters to marry on air.
3. Objectors are picked from the couple’s exes and rivals in the Constellation; their owners are asked, and house characters can stand in.
4. The format is a multi-character episode: vows, objections, replies, the outcome. The outcome (wed, called off, chaos) is set at booking.
5. Released confessionals (A4) about the couple can feed objections.
6. The episode is the last slot of the live finale and can be bought (B1).
7. MCP: a new format value wedding for go\_on\_date, available only to eligible couples.

## Fit with the product

It reuses the Constellation and formats. Objections are color; the engine decides the outcome at booking.

## Success metrics

- Wedding episode views and purchases.
- Opt-in rate of eligible couples.

## Revenue impact

Score 50. A finale episode people would buy.

## Effort

M. Multi-character episodes are the new part.

## Open questions

- How many objectors per wedding?
- Is the wedding episode paid? Not set.
