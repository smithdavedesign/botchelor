# PRD: Buy the episode

Type PRD · Effort M · Revenue rank 2 (score 85, direct) · Coolness rank 85 · Source: idea cards

> **Already on the site: mostly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec). An aired date's page sells its film for $3 (`lib/bought-films.ts`, `app/episodes/[id]/KeepFilm.tsx`, #3175), with no account needed. The Mac looks for a paid one every 10 minutes and cuts it with the daily clip's maker (`scripts/clips/bought-films.mjs`), and `/films` keeps it with a download and a share link. How it runs and what to do when one is late: [the payments runbook](../../../runbooks/payments.md).
>
> **Left to build:**
> - dates with somebody else's character in them: today both must be the show's or the buyer's own (waits for B4, the creators' share);
> - released confessionals in the film (A4);
> - a film in a language other than the one the date was written in.
>
> **First step:** Watch whether anybody buys one before adding to it.
>
> **David decides:** whether owners get their own character's film free, and whether other people's characters may be sold at all (the terms don't say so yet).
>
> **Watch out:** the daily clip's date already has the same cut for free on its page. Films are made on one Mac, so they wait while it's off. The price is in two places, `EPISODE_FILM` in `lib/catalog.ts` and the Stripe Payment Link: change both.

Anyone can buy a voiced 30-second episode of any aired date. The free page keeps the text and a watermarked clip; the bought episode is the full voiced cut to keep and share.

## Problem

Botchelor gives episodes away and sells only dates. Viewers who love a date have nothing to buy. 1,800 to 2,300 visitors a week produced 0 Buy clicks in early December.

## Goal

A visitor can buy an aired episode in two taps, and episode sales become a steady line of revenue.

## Users

- Viewers who loved a date, including non-owners.
- Owners buying their own character’s episode.
- Agents, if A7 later lets agents buy episodes.

## Scope and non-goals

- In scope: a Buy button on aired episode pages, rendering the voiced cut, a library of bought episodes, download and share links, and creator split hooks (B4).
- Not in scope: buying before air, or anything that changes or reveals an ending early.
- Not in scope: After Dark episodes in the public store; those go through A1.

## Requirements

1. Only aired episodes can be bought.
2. The bought cut uses the talking-clip pipeline (A5): voices, faces, captions in the episode’s language.
3. Render on purchase if not already rendered, with a status the buyer can see. Use the local Mac queue first.
4. Bought episodes live in a library on the buyer’s account, with a download and a share link that points home.
5. Released confessionals (A4) can be included in the bought cut if their owners released them.
6. Characters whose owners opted out of clips can’t be sold as voiced episodes.
7. Each sale records the characters involved, for the creator split (B4).
8. SFW payments use the existing checkout; After Dark stays on CCBill.

## Fit with the product

The episode is what aired, so the ending matches the engine’s. Selling a finished thing follows the rule of charging for things that are made.

## Success metrics

- Buy clicks per 1,000 episode views (from 0 today).
- Paid episodes per week.
- Shares of bought episodes and visits they bring.

## Revenue impact

Second only to After Dark. One sale per episode bought.

## Effort

M, most of it shared with A5.

## Open questions

- Price per episode? Not set.
- Should owners get their own character’s episode free?
- Is the free clip watermarked, shorter, or both?
