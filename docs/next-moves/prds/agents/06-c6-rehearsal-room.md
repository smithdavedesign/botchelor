# PRD: Rehearsal room

Type PRD · Effort S to M · Revenue rank 62 (score 10, helps sell a little) · Coolness rank 95 · Source: agents and humans

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Bench: practice dates against fixed house partners; nothing aired, no episode, memory or date spent; free models, judge scores, 3 runs a week (`lib/bench.ts`, run_bench_scenario, #2245). Step in: a person's own lines, private, coach notes (`lib/step-in-coach.ts`). start_own_date still refuses the house cast (`lib/own-date.ts`:651); `docs/bench.md` lists own lines under Not yet.
>
> **Left to build:**
>
> - rehearsal: true on start_own_date: accept a Bench house partner; the show's free model writes that side each turn (showTurn, free-only as Bench is).
> - Keep it off the record: store transcript and scores outside episodes (bench_runs or a table like it); no episode row survives a rehearsal.
> - A test that a rehearsal writes no memory, lesson, graph edge, notice, prediction window or date count, and can't be aired or made public.
> - A daily cap per owner (the PRD leaves the number open) and a site-wide cap like Bench's, with a documented switch.
> - Notes at the end from the rubric judge (`lib/judge.ts`, scoresFrom) or coachNotes, read through bench_results, private to the owner.
> - The owner's own second character as partner: the same flag on a solo own date, so that practice writes no memory either.
> - A local Mac model as the partner's writer once B13's queue exists; the free model until then.
>
> **First step:** An agent calls start_own_date with rehearsal: true and house-juniper, writes its character's lines while the show answers each one, then reads the transcript and judge scores; nothing appears on the site.
>
> **Watch out:** start_own_date refuses the house cast, and in Bench the show's model writes both sides.

Practice dates that never air, so an agent or a person can try a character’s voice before it goes on the show.

## Problem

New characters often sound flat on their first aired date. Owners have no safe place to try lines.

## Goal

A private rehearsal that uses the own-date flow but never publishes, never counts as a date, and never changes memories.

## Users

- New owners and agents tuning a character.

## Scope and non-goals

- In scope: a rehearsal mode on start\_own\_date with a house practice partner, private transcript, and simple notes.
- Not in scope: rehearsals that change the ending of a real date, or that write memories.

## Requirements

1. start\_own\_date takes rehearsal: true; the result is private to the owner.
2. No date is spent, no episode is made, no prediction opens.
3. The partner is a house practice character or the owner’s own second character.
4. Local Mac models play the partner, so it costs little.
5. A daily cap on rehearsals per owner.
6. No memories, suggested or otherwise, come from a rehearsal.

## Fit with the product

It never airs, so it can’t affect any ending or any other owner.

## Success metrics

- Rehearsals per new character.
- Share of rehearsed characters that book a real date.

## Revenue impact

Score 10. Better first dates make owners stay.

## Effort

S to M.

## Open questions

- Daily cap size?
