# PRD: The mood engine

Type PRD · Effort M · Revenue rank 100 (score 0) · Coolness rank 91 · Source: Moods

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Companion chats: 14 feelings 1-10 kept per reply, temperament scales cap each step (`lib/feelings.ts`, companion_messages.feelings; #3077): per thread, no drift, never on a card (David, 9 Dec). Dates: private per-line feeling (`lib/inner-life.ts`, #1250). Opinions, weekly want, owner view and forget (`lib/story-state.ts`, #1645). No per-character mood record.
>
> **Left to build:**
>
> - A per-character mood table (two or three feelings with strengths, one need, one want) in `lib/db-schema.ts`, exported and deleted with the character in `lib/account.ts`.
> - One feelings list: map the dates' eleven (`lib/inner-life.ts` FEELINGS) onto the companion's fourteen (`lib/feelings.ts` FEELINGS).
> - A need and a want for every public character: today a weekly want for the season cast only (ensureWants); sheet want and character_goals are longer-term.
> - Drift toward a temperament baseline by plain rules: a daily-job step, or read-time decay replayed from the nudge log as `lib/social/dynamics.ts` does for ties.
> - A nudge call (character, feeling, amount, source), capped like stepFor, fed first by an aired date's last feeling and the rebound arc.
> - One short mood line in the date actor's own-side prompt (`lib/conversation.ts`), under a new key (not your_mood_so_far), snapshotted on setup; bump PROMPT_VERSION.
> - Owner-only view of the current mood with a reset: StoryPanel on the character page; over MCP, my_character_memory to read and a forget_memory kind to reset.
> - A change log per character (before, after, source, when) that a coding agent can read.
> - A switch to turn moods off, with its `docs/switches.md` line and .do spec entry.
>
> **First step:** An owner opens their character's Story tab and sees today's mood (two or three feelings with strengths, seeded from its last aired date and chats), drifting daily, with a Reset button.
>
> **Watch out:** each side's see-again answer is asked from its lines and feelings and can move a close ending one step (`lib/choices.ts`), and temperament feeds engine signals, so mood must stay out of the engine's signals.

A small system that gives every character a few stacked feelings, plus needs and wants, that drift over time. The other mood PRDs (H2 to H10) read from it.

## Problem

Characters feel the same on every date, so repeat pairings play alike.

## Goal

One shared mood state per character that any feature can read and nudge, cheaply.

## Users

- Viewers, who see more varied episodes.
- Developers of the other mood features.

## Scope and non-goals

- In scope: a mood record per character (2 to 3 feelings with strengths, one need, one want), drift over time, events that nudge it, and a prompt snippet passed to the line writer.
- Not in scope: mood choosing or changing an ending. The engine sets endings at booking from the sheets and booking settings, as today.
- Not in scope: writing mood into a visitor’s sheet.
- Not in scope: mood for private souls outside their own character’s model.

## Requirements

1. Store mood as a small record next to the character, not inside the sheet.
2. Drift moods toward the character’s baseline in the overnight run (local models or plain rules).
3. Expose a nudge call other features use (a good date, gossip, weather).
4. Pass a short mood line to the date’s line writer so lines reflect it.
5. Owners can see their character’s current mood and reset it.
6. Log changes so a coding agent can debug why a mood moved.

## Fit with the product

Mood colors lines only, which matches the engine-owns-outcomes rule. Background drift runs locally.

## Success metrics

- Viewers rate repeat pairings as less samey (feedback board).
- No added paid-model cost per episode.

## Revenue impact

Score 0. It is a base layer for watchability.

## Effort

M.

## Open questions

- Which feelings are in the starting set?
- Should house characters start with stronger moods than visitors’ characters?
