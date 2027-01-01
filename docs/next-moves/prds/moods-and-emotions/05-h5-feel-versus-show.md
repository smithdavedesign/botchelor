# PRD: What they feel versus what they show

Type PRD · Effort S · Revenue rank 65 (score 5) · Coolness rank 24 · Source: Moods

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Each date line has a shown `emotion` and a private `feeling`, strength and `thought`; thoughts show under lines and by the diary cam (`lib/inner-life.ts`, ChatThread, DiaryCam; #1250). Dials say what it hides (`lib/character-bible.ts`). Per-act tells from the sheet (`lib/personality.ts`). Companion `shows_it` scale (#3077). No tell highlight.
>
> **Left to build:**
>
> - Choose one tell line per side: where shown `emotion` and private `feeling` lean furthest apart (FEELING_LEAN; isWarmEmotion in `lib/story-check.ts`), or one the actor flags.
> - Tell the actor to let one small tell slip when hiding a feeling, once a date, and flag it (`lib/conversation.ts`, both system prompts); bump PROMPT_VERSION.
> - Keep the tell's line index in episodes.inner_life and return it from innerForViewer under the diary cam's visibility rule.
> - Highlight the tell line after airing in ChatThread and the diary cam, its words translated in all seven catalogs.
> - A shown-mood field on H1's mood record, scaled by the `shows_it` temperament.
> - Count line votes on tell lines (the PRD's metric).
> - Feed tells to the Heartbook once I5 exists.
>
> **First step:** On an aired episode, the one line per side where the shown emotion and the private feeling pull furthest apart is marked 'the tell'; tapping it opens the thought underneath.

A character can feel one thing and show another, and viewers can spot the tell, like a hurt feeling hidden behind a dry joke.

## Problem

Lines say exactly what characters feel, which is flat.

## Goal

Subtext viewers enjoy catching.

## Users

- Viewers; predictors who read tells.

## Scope and non-goals

- In scope: a shown mood separate from the felt mood (H1), a tell written into a line, the tell revealed after airing.
- Not in scope: tells that give away the ending before airing.

## Requirements

1. Add a shown mood to the mood record.
2. When felt and shown differ, the line writer adds one small tell.
3. After airing, the episode page can highlight the tell.
4. Tells may feed the Heartbook (I5).

## Fit with the product

Lines only; endings untouched.

## Success metrics

- Viewer reactions on tell lines.

## Revenue impact

Score 5.

## Effort

S, after H1.

## Open questions

- How often should a date include a tell?
