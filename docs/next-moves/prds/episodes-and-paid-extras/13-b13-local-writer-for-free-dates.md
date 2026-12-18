# PRD: A local writer for free dates

Type PRD · Effort M · Revenue rank 29 (score 30, helps sell) · Coolness rank 94 · Source: idea cards, watchlist

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. A model router picks the writer: the paid model by default with the free model as fallback, and after 100 paid dates a day the rest run free (`lib/model.ts`, `lib/limits.ts`; #79, #104). Free dates are written today by Claude Haiku 5.5 on OpenRouter with Gemini 3.5 Flash Lite as fallback, the free model can be any OpenAI-compatible endpoint, owners can bring their own key (set_model; #60, #614), and a date-quality eval harness exists (`lib/eval.ts`, #48). The novella already uses the local-model pattern: the site plans, a Mac script runs Ollama, the site checks the result (`scripts/novella/write-novella.mjs`). **New here:** a local writer on the Mac for free dates, with a queue, a timeout and a paid fallback, and Dave's blind side-by-side rating.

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
