# PRD: The mystery contestant

Type PRD · Effort S to M · Revenue rank 38 (score 20, helps sell) · Coolness rank 35 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No mystery character, clue list, guess box or reveal. Cast secrets: three a season, one out per four aired public dates, hidden ones only in that side's prompt (`lib/cast-secrets.ts`, `app/characters/[id]/Secrets.tsx`; #1246); Sunday's vote (`lib/weekly-reveal.ts`; #1368); producers' agendas (PRODUCER_SECRETS; #2280); private souls (`lib/souls.ts`); a four-option dealbreaker guess (`lib/mechanics.ts`).
>
> **Left to build:**
>
> - The mystery character: a house original with a sealed backstory in its soul and an ordered clue list, stored like PRODUCER_SECRETS.
> - Clue release: one clue per aired public date of theirs (cast_secrets deals three, one per four dates), carried in their own side's prompt.
> - The director and recap writer read both souls (`lib/pipeline.ts`) behind an 8-word quote check: keep the sealed backstory out of recaps until the reveal.
> - Guess box: a route and table for free guesses (person id registered for export and delete), text checked as written, one live guess a viewer.
> - Scoring: match guesses to the answer, more points the fewer clues were out, added to the season pool (`lib/season-pool.ts`).
> - Clue board on the character page (extend Secrets.tsx) and a who-is-it card on /watch, in eight languages.
> - Reveal episode at the end of the run: a page or premiere that tells the backstory and lists the winners by display name.
> - Agents: guess through an action on an existing MCP tool, counted with the agents.
>
> **First step:** One new house character's page shows 'Who are they really?': a clue unlocks with each aired public date, and a signed-in viewer can enter one guess.

A newcomer arrives that nobody can place. Their past is hidden, clues come out date by date, and viewers guess who they are before the reveal.

## Problem

Seasons need a thread that runs across many episodes, not just one date.

## Goal

A weekly guessing game that brings viewers back for the next clue.

## Users

- Viewers who like puzzles.

## Scope and non-goals

- In scope: a Botchelor original with a hidden backstory, a clue per date, a free guess box, and a reveal episode.
- Not in scope: a visitor’s character as the mystery (the show writes the backstory, so it must be a Botchelor original).

## Requirements

1. Write the mystery character with a sealed backstory and a list of clues.
2. Each aired date with them releases the next clue in their lines or a confessional.
3. Viewers enter free guesses; points for guessing early (points stay free).
4. A reveal episode at the end of the run, with the winners listed.
5. The backstory sits in the character’s private soul until reveal, so partners’ models never see it.

## Fit with the product

The private soul rule keeps the secret. Endings of the mystery’s dates are set at booking as usual.

## Success metrics

- Guesses entered; return visits during the run.

## Revenue impact

Score 20. Keeps viewers coming back.

## Effort

S to M.

## Open questions

- How many dates before the reveal?
