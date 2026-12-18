# PRD: Memories that come back

Type PRD · Effort S · Revenue rank 81 (score 0, none directly) · Coolness rank 52 · Source: Living Heartsease

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Memories already come back. Shared memory keeps one row per remembered thing with a room, visibility, importance and an embedding; recall ranks by meaning, recency, importance and who it is about, and old rows fold into chapters (`lib/character-memories.ts`, `lib/recall.ts`; #2186, #2189). Every date, text between dates and After Dark night carries up to four recalled memories, the partner's first (#2191). Owners can forget memories and veto growth (forget_memory, character_life veto_growth; #88, #2195), and each town venue lists its last 30 days of dates (#2965). **New here:** place and season tags on memories, and triggers on them. **Watch out:** memories are kept automatically and can be forgotten, not approved first, and recall already reaches the date prompt, so a separate mood note would be a second path into it.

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
