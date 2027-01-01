# PRD: Dreams leave an object

Type PRD · Effort S · Revenue rank 49 (score 10, helps sell a little) · Coolness rank 11 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Nothing for dreams or dream keepsakes on main. A build would reuse: a day in the life every 3 days for owned characters (`lib/life-days.ts`, #2195), own-soul-only reflections (`lib/reflection.ts`), shared memory (`lib/character-memories.ts`), hidden cast secrets with slip checks (`lib/cast-secrets.ts`). Background words run on the hosted free model, not the Mac.
>
> **Left to build:**
>
> - A nightly picker: a few residents by seed (house cast in town; a person's character only with its owner's opt-in), none two nights running.
> - A dream writer: two or three absurd sentences from the dreamer's own view only (`characterSelfView`), free model with a written fallback pool, PG-checked.
> - Leak guards before anything is public: no hidden cast secret given away (`slipped`), no private soul quoted (`lib/private-leak.ts`), no `local_only` soul sent to a model.
> - A table for dreams (character, night, text, keepsake, who may see it), claimed once a night as `character_days` is, removed with the character.
> - An optional keepsake: a named object from the dream, logged on the character's page (`LifePanel` or a life-record field) until F9's home exists.
> - Show last night's dreams: a section on the character page and a Pier Pressure story kind, each with a share link (the PRD's metric).
> - People's characters: the dream and keepsake reach the owner only, as a memory they can forget (`rememberSfw`); the approve-first step is A3's.
> - A later line: the keepsake joins what the character knows in its own texts (`lib/town-talk.ts`), prompt-only, never an engine input.
> - A job step (daily or 23:20 lobby pass) with a per-night cap and a switch, documented in `docs/switches.md`; F1's overnight run later takes it over.
>
> **First step:** On three house characters' pages each morning: 'Last night's dream', two absurd sentences and the thing found by the bed, with the same item in Pier Pressure linking to text them.

Residents have absurd dreams during the overnight run. A dream can leak a hint of a secret, and sometimes leaves a small keepsake by the bed that turns up in the morning.

## Problem

The overnight run (F1) needs funny, surreal moments.

## Goal

A short dream for some residents each night, shown on the morning page.

## Users

- Morning page readers.

## Scope and non-goals

- In scope: dream text from local models, a keepsake item that can appear in the resident’s home (F9) or a later line.
- Not in scope: dreams revealing another character’s private soul. A dream may hint at the dreamer’s own soul only.

## Requirements

1. Each night pick a few residents to dream.
2. Write a short absurd dream from the resident’s sheet and own soul.
3. Optionally leave a keepsake object, logged on the resident’s home page.
4. For visitors’ characters, the keepsake is a suggested memory.

## Fit with the product

Own-soul only; flavour only.

## Success metrics

- Dream items shared from the morning page.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- How many dreams a night keeps it special?
