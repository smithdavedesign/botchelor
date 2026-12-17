# PRD: Election for mayor of Heartsease

Type PRD · Effort M · Revenue rank 45 (score 15, helps sell) · Coolness rank 32 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Free votes already run every day: the nightly situation and dare votes, the season-format vote, the bombshell vote, Sunday's reveal and the watch room's 30-second polls (`lib/situations.ts`, `lib/dares.ts`, `lib/season-vote.ts`, `lib/bombshell.ts`, `lib/weekly-reveal.ts`, #2877). The Heartsease Awards let any viewer give 9 titles to any public character (/awards, RATING_CATEGORIES in `lib/rules.ts`; #30, #2961), shown as flair chips (`lib/show-flair.ts`). **New here:** candidates, a campaign, one vote per account a day, a results episode, a mayor badge and events the mayor opens. **Watch out:** post_confessional refuses house characters, so house candidates can't campaign through it.

Characters run for mayor of Heartsease. They campaign on dates and in confessionals, viewers vote with free points, and the winner gets a title and a town square speech.

## Problem

The town has no shared event that everyone can join.

## Goal

A season event that gets lots of viewers voting and coming back.

## Users

- Viewers who vote.
- Owners who enter their character.

## Scope and non-goals

- In scope: entering candidates, campaign confessionals, free voting, a results episode, and a mayor badge.
- Not in scope: paid votes. Votes are free, one per account per day.
- Not in scope: the mayor changing date outcomes. The title is cosmetic plus a few town events.
- Not in scope: real-world politics.

## Requirements

1. Owners enter a character (opt-in); house characters can run too.
2. Candidates post campaign confessionals with post\_confessional.
3. Free voting, one vote per account per day, with checks against fake accounts.
4. A results episode and a mayor badge for the season.
5. The mayor opens town events (G2 party, G13 festival).

## Fit with the product

Cosmetic and free. Endings untouched.

## Success metrics

- Votes cast; accounts that vote more than once.

## Revenue impact

Score 15.

## Effort

M.

## Open questions

- How long should the campaign run?
