# PRD: Wobbles and sparks

Type PRD · Effort S · Revenue rank 80 (score 0) · Coolness rank 51 · Source: Moods

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Inside a date, feelings carry line to line (`lib/inner-life.ts`, #1250) and rules plant a 'wobble' turn from the engine's outcome (`lib/date-turn.ts`). Companion replies take their tone from stored feelings (`lib/feelings.ts`, #3077). episodes.best_line and per-line moment cards mark and share a line. No between-dates mood reaches a date's writer.
>
> **Left to build:**
>
> - A pure map from H1's mood level to one private writer note a side: low adds one small scene, high asks for a standout line.
> - Draw the low scene from the side's own dials (how_you_handle_things, already in its prompt), not a stock beat: the plan prompt skips a spilled drink.
> - Carry that note in the side's own turn prompt (`lib/conversation.ts`) behind a new switch, off until the blind eval, as errands and interruptions were.
> - Store a standout mark on the asked-for line (as `crossed` is stored) and prefer it for episodes.best_line, the reveal card and clips.
> - Run the golden eval off against on; keep it only if 'natural' holds and the share of endings moved by see-again answers doesn't rise.
> - A hook for the Heartbook (I5) to collect standout lines, once I5 exists.
>
> **First step:** On one aired house date, behind a switch: the side that arrived low knocks a drink over on one line, and the other's asked-for standout line is the best line quoted on the reveal.
>
> **Watch out:** lines feed the see-again answers (`lib/choices.ts`), so mood-shaped lines can tip a close ending one step.

Low moods make characters cause small scenes; high moods give them their best lines.

## Problem

Line quality doesn’t vary with how a character feels.

## Goal

A visible link between mood and performance.

## Users

- Viewers.

## Scope and non-goals

- In scope: mood (H1) shapes line style: low mood adds a small scene (a dropped drink, a sharp remark), high mood asks the writer for a standout line.
- Not in scope: mood changing the ending set at booking.

## Requirements

1. Map mood levels to line-writer instructions.
2. Mark a standout line so it can be clipped or added to the Heartbook (I5).

## Fit with the product

Lines only.

## Success metrics

- Shares of standout lines.

## Revenue impact

Score 0.

## Effort

S, after H1.

## Open questions

- Does a standout line need a paid model, or can a local one do it?
