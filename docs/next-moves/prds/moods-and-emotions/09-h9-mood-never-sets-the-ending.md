# PRD: Mood colours the date, never the ending

Type PRD · Effort S · Revenue rank 86 (score 0) · Coolness rank 67 · Source: Moods

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The engine is pure: it decides from the sheets, signals, owner settings, the pair's running chemistry and trust, and a seed, and each date snapshots its signals (`lib/engine.ts`, #6). Features already guard it one at a time: tests prove the engine never reads lessons (`tests/character-lessons.test.ts`) or gifts (`tests/character-gifts.test.ts`), and the FAQ explains who decides endings (`lib/faq.ts`). **New here:** a mood-specific test, and a note on the episode page that mood changes the lines, not the ending. **Watch out:** endings aren't fixed by booking inputs alone: each side's see-again answer can move a close ending one step (`lib/choices.ts`), memory drift and ceremony canon move engine signals by design, and the dare vote rides an engine note, so the test must cover the choices and the signal snapshot.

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
