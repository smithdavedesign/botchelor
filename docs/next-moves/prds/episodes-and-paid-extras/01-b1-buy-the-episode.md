# PRD: Buy the episode

Type PRD · Effort M · Revenue rank 2 (score 85, direct) · Coolness rank 85 · Source: idea cards

> **Built on 31 Dec 2026** at $3 (David's price): `lib/bought-films.ts`, [runbook](../../../runbooks/payments.md). An aired date's page sells its film, the Mac makes it after it's paid for, and it's kept at `/films` with a download and a share link. Left out: dates with somebody else's character in them (the terms don't say we may sell those; they wait for B4, the creators' share), a watermarked free clip, and owners getting their own free.
>
> **Before that: partly built.** Checked against main on 17 Dec 2026. Nobody can buy a show date's video today, but the date the daily clip picks already gets a free voiced cut, 'the 60-second version', on its episode page (`lib/home-clip.ts`, #1837), made on the Mac from public episode data (`scripts/clips/`; #757, #1490, #1812, #2084). One featured date a day is put on film (`lib/date-film.ts`, #2177), receipts make a share picture of a date's lines (/api/og/receipt/[id], #2948), and the shop sells through one Stripe Payment Link per product, including date packs of 5 for $4 and 15 for $10 (`lib/catalog.ts`, `lib/payments.ts`; #2, #1623). **New here:** an episode product with a Buy button, rendering on purchase, a buyer's library and opt-out handling. **Watch out:** the cut this would sell is already free for the daily clip's date, and the Mac jobs are daily runs, not an on-demand queue.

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
