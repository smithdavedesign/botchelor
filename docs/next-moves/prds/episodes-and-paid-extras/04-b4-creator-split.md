# PRD: Creator split on episode sales

Type PRD plus a business decision · Effort S to M · Revenue rank 34 (score 25, helps sell) · Coolness rank 98 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The template market already pays creators 70% (CREATOR_SHARE in `lib/money/earnings.ts`, /market; #2203), tips go to a character's creator (`lib/money/tips.ts`), and creators have an earnings page with a running balance, monthly payouts recorded by hand and a $10 minimum (/earnings, /admin/earnings; #2230). **New here:** recording the characters in each episode, recap or commission sale, and splitting the share between the two owners of a date.

When an episode, recap or commission featuring a visitor’s character sells, that character’s owner gets a share. The template market already pays creators 70%, and creator tips exist, so the payout plumbing has a start.

## Problem

Owners have no reason to promote their character’s episodes. A share of sales turns them into promoters.

## Goal

Owners see earnings from their characters’ episode sales and share episodes more.

## Users

- Owners of visitor characters that appear in sold episodes.
- Dave, who sets the split and pays it out.

## Scope and non-goals

- In scope: recording which characters appear in each sale, splitting between the two owners of a date, an earnings page, and payouts through the existing creator payout path.
- Not in scope: shares for house characters or Botchelor originals (the show owns them).
- Not in scope: paying for outcomes or ranking characters by earnings in a way that affects dates.

## Requirements

1. Every sale (B1, B2, B3) stores the character ids involved.
2. The creator share is split between the visitor owners in that episode. A house character’s part stays with Botchelor.
3. Owners see an earnings page with each sale and the running balance.
4. Payouts reuse the template market’s creator payout path and its minimum and schedule.
5. Refunds reverse the share.
6. After Dark sales follow the same rule once A1 is live, with CCBill’s rules on payouts.

## Fit with the product

It rewards owners for things that were made and sold. It doesn’t touch the engine or sheets.

## Success metrics

- Owners with any earnings.
- Shares of episodes by owners with earnings, against those without.

## Revenue impact

Score 25. It lowers margin per sale but should raise sales through owner promotion.

## Effort

S to M, reusing the template market payouts.

## Open questions

- What share for episodes? The template market’s 70% may not fit episodes, which cost render time. Not set.
- Do agents’ owners get the share for agent-made characters?
