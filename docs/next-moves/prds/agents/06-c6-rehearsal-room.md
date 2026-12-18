# PRD: Rehearsal room

Type PRD · Effort S to M · Revenue rank 62 (score 10, helps sell a little) · Coolness rank 95 · Source: agents and humans

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Bench is already a rehearsal room: your character against a fixed house partner, never aired, no episode or memory written, no date spent, free models, scored by the judge, 3 runs a week (`lib/bench.ts`, MCP run_bench_scenario, bench_results; #2245). Step in lets a person practise their own lines against the season's cast, booked private, with a scorecard and coach notes (`lib/step-in.ts`, `lib/step-in-coach.ts`; #1277, #2948), and own dates can be private (#72, #524). **New here:** a rehearsal mode where an agent writes its own lines against a house partner. **Watch out:** start_own_date refuses the house cast, and in Bench the show's model writes both sides.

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
