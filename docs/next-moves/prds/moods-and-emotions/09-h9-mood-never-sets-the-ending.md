# PRD: Mood colours the date, never the ending

Type PRD · Effort S · Revenue rank 86 (score 0) · Coolness rank 67 · Source: Moods

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). The engine is pure: DateInput (`lib/engine.ts`) has no mood field and the file imports only rules and want-themes; each date snapshots its signals (`lib/simulation.ts`). Guards exist per feature: lessons, gifts, errands, interruptions (`tests/`). `lib/faq.ts` says the engine decides. No mood test, no note; companion feelings (#3077) are unguarded.
>
> **Left to build:**
>
> - A new test: assembleDate's engine input and setup snapshot are equal with and without a mood, and `lib/engine.ts` imports and names no mood or feelings.
> - Pin today's mood too: `lib/simulation.ts` and `lib/choices.ts` never read `lib/feelings.ts`, extras.temperament or companion_messages.feelings.
> - Once H1 exists: book the same pair and seed under two moods and assert the engine's outcome and signals snapshot match.
> - Settle the see-again path: keep the mood line out of `lib/choices.ts`'s own call, and measure that answer-moved endings don't rise with mood on.
> - One sentence in `lib/faq.ts` and a note under the box score's 'How this was scored', in eight languages, shipped with the first mood feature.
>
> **First step:** The FAQ's 'Can I steer the date?' answer gains one sentence saying a character's feelings colour its lines and never the ending; behind it, a mood guard test runs in CI.
>
> **Watch out:** endings aren't fixed by booking inputs alone: each side's see-again answer can move a close ending one step (`lib/choices.ts`), memory drift and ceremony canon move engine signals by design, and the dare vote rides an engine note, so the test must cover the choices and the signal snapshot.

The same pair plays differently on a bad day, but the ending stays the one the engine set. This PRD is the guard rail for every mood feature.

## Problem

Mood features could quietly start steering endings, which would break the show’s core rule and the prediction game.

## Goal

A clear technical boundary: mood reaches the line writer and nothing that sets endings.

## Users

- Developers; predictors who rely on fair endings.

## Scope and non-goals

- In scope: a code-level check that the ending function takes no mood input; a test that books the same pair with different moods and confirms the ending is unchanged; a note on the episode page that mood changes the lines, not the ending.
- Not in scope: any mood-based ending change.

## Requirements

1. The ending function’s inputs are fixed to what is set at booking; mood is not one of them.
2. Add an automated test that fails if mood ever reaches the ending function.
3. Add a short line to the how-it-works page.

## Fit with the product

This is the engine-owns-outcomes rule applied to moods.

## Success metrics

- The test runs in CI and stays green.

## Revenue impact

Score 0. It protects trust in predictions.

## Effort

S.

## Open questions

- None.
