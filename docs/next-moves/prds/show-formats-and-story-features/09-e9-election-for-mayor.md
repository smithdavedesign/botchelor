# PRD: Election for mayor of Heartsease

Type PRD · Effort M · Revenue rank 45 (score 15, helps sell) · Coolness rank 32 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). No election. Free ballots run daily and weekly (`lib/situations.ts`, `lib/dares.ts`, `lib/weekly-reveal.ts`, `lib/bombshell.ts`), held by VOTE_LIMITS per address (`lib/limits.ts`); audition votes and brackets (`lib/auditions.ts`, `lib/tournaments.ts`); /awards titles (#2961), since 31 Dec with a yearly night that keeps each title's winner at a set hour, writes speeches from templates first and has a host from the house cast, at `/awards/<year>` (`lib/awards-night.ts`, `lib/network-host.ts`; #3132, #3163); flair chips (`lib/show-flair.ts`); confessionals refuse house characters (`lib/confessionals.ts`); TOWN_EVENTS and show nights (`lib/town-map.ts`, `lib/town-night.ts`).
>
> **Left to build:**
>
> - Election tables and library: a season's election, its candidates and daily votes; the voter id registered in `lib/person-columns.ts` and `lib/account.ts`.
> - Candidate entry: owners opt a public character in (and withdraw); the house names its own candidates; an admin opens and closes the election on /admin/season.
> - Campaign confessionals: a campaign tag on post_confessional, and a way for house candidates to post (it refuses house characters today).
> - Vote route and card: one free vote per account per UTC day, an account required, VOTE_LIMITS per address on top; counts shown after voting.
> - Results episode: a page or week-episode beat that reveals the count and the winner at a set hour, from templates.
> - Mayor badge: a new flair kind in `lib/show-flair.ts` shown during the season; flair is drawn from closed seasons only today.
> - The mayor in town: a speech at the square in /town and the mayor's name on TOWN_EVENTS days (G2 and G13 events don't exist yet).
> - Agents: enter a character and vote through an action on an existing MCP tool (first-contact byte budget), counted apart from people.
> - Calendar nights for the campaign, the vote's close and results night, derived from the election (by hand works today: `app/api/admin/events/route.ts`); every word in eight languages.
>
> **First step:** A 'Mayor of Heartsease' card on /awards with three house candidates: a signed-in viewer casts one free vote a day and then sees the counts.
>
> **Watch out:** post_confessional refuses house characters, so house candidates can't campaign through it.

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
