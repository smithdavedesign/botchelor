# PRD: Memories that come back

Type PRD · Effort S · Revenue rank 81 (score 0, none directly) · Coolness rank 52 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Memory rows keep importance, an embedding and who they're about; recall ranks by meaning, recency, importance and partner (`lib/character-memories.ts`, #2186, #2189); dates, texts and After Dark nights carry up to four (#2191). Owners forget, never approve (LearnedPanel.tsx, #88). No place or season on a row. Unchanged since 17 Dec.
>
> **Left to build:**
>
> - Put the recalled memories in the date's lines: remembered() (`lib/memory.ts`) copies named keys and drops what_you_remember_from_your_life; only afterglow and texts get it.
> - A place on a memory row (character_episodes): the venue of the date behind a reflection (source_ref), with a backfill; season reads from created_at.
> - At booking, `lib/simulation.ts` passes the venue and season to lifeMemories, and rankEpisodes lifts a memory made there or then, as aboutId does.
> - Let a person, place or season trigger reach folded rows, or keep their tags on the chapter: foldCharacter writes no about_id and a new created_at.
> - Town chat: a prompt line for the character's aired dates at the venue stood at; airedDatesOf gives only the last four, reflections are 'self' rows.
> - A repeat limit: keep when a memory last came back and damp it in ranking, so one memory isn't carried on every date.
> - A test that a forgotten memory, or a chapter folded from it, never returns through a place or season trigger.
> - Place and season triggers in the overnight run's encounters, once F1 exists.
>
> **First step:** A date booked at a venue where either character has dated before puts that memory first in their own prompt, and the episode page says they have been here before.
>
> **Watch out:** memories are kept automatically and can be forgotten, not approved first, and recall already reaches the date prompt, so a separate mood note would be a second path into it.

Old memories resurface at the right moment: a bad October date still stings at Christmas when the character walks past that café.

## Problem

Memories are stored but rarely felt later.

## Goal

Approved memories that come back in town and on dates when something triggers them.

## Users

- Owners and long-time viewers.

## Scope and non-goals

- In scope: recall triggered by place, person or season, using Phase 0 embeddings and hybrid recall from the memory bridge decisions.
- Not in scope: recalling memories the owner reset or never approved.

## Requirements

1. Tag each approved memory with place, people and date.
2. When a trigger matches, pass the memory as a mood note at booking or in the overnight run.
3. Never recall a forgotten or reset memory (forget\_memory, veto\_growth).

## Fit with the product

Builds on the memory work Dave already started (Phase 0). Owner control kept.

## Success metrics

- Owners who notice and approve callbacks.

## Revenue impact

Score 0. Makes the Companion Plan feel deeper.

## Effort

S once Phase 0 recall exists.

## Open questions

- How often can one memory come back before it feels repetitive?
