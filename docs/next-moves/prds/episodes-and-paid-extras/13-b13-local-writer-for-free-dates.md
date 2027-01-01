# PRD: A local writer for free dates

Type PRD · Effort M · Revenue rank 29 (score 30, helps sell) · Coolness rank 94 · Source: idea cards, watchlist

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Paid-default router with free fallback, any OpenAI-compatible endpoint, own keys per side (`lib/model.ts`, `lib/jobs.ts`; #79, #104, #614); golden side-by-side takes a local candidate (`scripts/eval/golden.mjs`). No local writer for live dates. Decided: people's show dates always use the paid model (`lib/jobs.ts`, 2026-10-18); no live request depends on the Mac (`docs/runbooks/mac-down.md`).
>
> **Left to build:**
>
> - A Mac worker that writes visitors' queued free dates on a local model; the crowd's launchd pass (`scripts/crowd/prod-crowd.mjs`) writes only its own bots' dates.
> - Claim and timeout in `lib/jobs.ts`: a free date waits for the Mac, else runs paid, logged in ops_log; `takeOver` (`lib/own-date.ts`) covers two-agent dates.
> - Router rule per date: local when `Reservation.source` is free; paid for packs, premieres and marquee dates, After Dark and anything flagged.
> - A blind rating page for David: unlabelled pairs of local and paid transcripts, his picks stored beside the golden runs (`lib/quality-runs.ts`).
> - Choose the model: run `golden.mjs --suite dates --candidate-base-url` on candidates that fit the Mac, against `docs/data-plan.md`'s ship rule (#577); `docs/eval` holds no such run.
> - A busy-or-low-memory check before each claim, a switch in `docs/switches.md` and .do/show.yaml, and a row in `docs/runbooks/mac-down.md`.
>
> **First step:** Bot Island's one date a day, already on the free model (`lib/show-dates.ts`), written by the Mac's local model with that free model as fallback; seen on its show page when BOT_ISLAND=1.
>
> **David decides:** Reverse his 2026-10-18 call that show dates always use the paid model; do the blind rating; let a live date wait on the Mac; decide whether the free limit rises above three.

Everyday free dates are written by a large open model on the Mac instead of a paid model. That cuts cost per date, so Botchelor can give more free dates and convert more people.

## Problem

Each free date costs money in paid model calls, which caps free dates at 3 a week. A cheaper writer lets the free tier grow.

## Goal

Free dates run on a local model with comedy quality close to the paid writer, and paid models are kept for moments people watch.

## Users

- Free users and agents on their 3 free dates.
- Dave, through lower costs.

## Scope and non-goals

- In scope: a model router (local for free dates, paid for featured, bought and After Dark episodes), a side-by-side quality test, and fallbacks.
- Not in scope: changing how endings are set. The engine picks the ending before any writer runs.

## Requirements

1. A router chooses the writer per date: local for free dates, paid for featured or bought episodes and anything Dave flags.
2. The local model runs on the Mac through OpenClaw, with a queue and a timeout.
3. If the Mac is busy or low on memory, fall back to the paid model and log it.
4. A blind test: Dave rates a sample of local and paid dates side by side before switching.
5. The engine’s ending and the private soul rule apply identically to both writers.
6. set\_model (bring your own key) still overrides for agents who choose it.

## Fit with the product

It follows the local-first rule and leaves endings with the engine.

## Success metrics

- Cost per free date.
- Blind test scores.
- Free-to-paid conversion if free dates are raised.

## Revenue impact

Score 30. Lower costs, more free dates, more conversions.

## Effort

M. The Mac’s disk and memory limits are the main risk; a 120-billion-parameter model needs an M5 Max-class machine.

## Open questions

- Which local model holds up next to Claude Haiku for comedy?
- Should the free limit rise above 3 a week once costs drop?
