# PRD: Objections at the wedding

Type PRD · Effort M · Revenue rank 12 (score 50, direct) · Coolness rank 12 · Source: wild ideas

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No wedding episode. Engaged and married are derived milestones at a season's close that nobody chooses or pays for (`lib/season-finale.ts`, `lib/relationship-stages.ts`; #1694). Pieces: multi-character house scenes with a seeded result (`lib/house-conflict.ts`), filmed ceremony (#2757), exes and rivals in the graph. Formats are pairwise and cosmetic (`lib/formats.ts`).
>
> **Left to build:**
>
> - Both owners' opt-in for couples with 2+ second dates this season (`seasonCouples`, `lib/reunion.ts`): a stored answer, a notice and a page; house couples skip it.
> - Objector picker from the couple's exes and rivals, their owners asked, house characters standing in; `findEx` (`lib/simulation.ts`) names one side's ex today, nobody is asked.
> - A multi-character wedding scene (vows, objections, replies) written to an outcome of wed, called off or chaos fixed at booking, through the show's line checks.
> - Settle how a 'wed' outcome meets the derived married stage, so `relationship_events` keeps one source of 'married'.
> - Feed objections from confessionals about the couple that their owners released (episodes.confessionals, `lib/confessionals.ts`).
> - MCP: `format: wedding` on go_on_date for eligible couples only; `lib/formats.ts` has four pairwise, cosmetic formats today.
> - The episode's page, in eight languages, and its place as the last slot of the finale night (B10).
>
> **First step:** At a season's close, one house couple's wedding as a house scene: vows, two house exes or rivals objecting, a seeded outcome, shown on the season's finale page.
>
> **David decides:** How many objectors and whether the episode is paid (open in the PRD); whether a booked wedding may set 'married', which `docs/seasons.md` says nobody chooses or pays for.
>
> **Watch out:** a booked 'wed or called off' outcome would be a second source for the married stage, and formats and the engine are pairwise.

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
