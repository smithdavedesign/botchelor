# PRD: Island blackout

Type PRD · Effort S · Revenue rank 55 (score 10, helps sell a little) · Coolness rank 55 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Show formats are prompt notes plus a badge (`lib/formats.ts`: classic, speed_date, meet_the_parents, ex_returns; #27). Bot Island's daily date takes its week's twist and villa venues (`lib/show-dates.ts`, `lib/season-format.ts` #1269; #3017, #3021). No blackout format, night flag or candlelit text. After Dark's 'Power cut' scene (`lib/adult/scenarios.ts`) is unrelated.
>
> **Left to build:**
>
> - Add a show-only `blackout` format to `lib/formats.ts` (candlelit, 'truth in the dark' note, label), kept out of the builder's picker and MCP's format enums.
> - A per-night flag for Bot Island (a date in `lib/bot-island-config.ts`) that `lib/show-dates.ts` reads; twists are per week today.
> - Candlelit wording for that night's place wherever the venue's words reach a prompt (`lib/beats.ts`, `lib/conversation.ts` `where`, `lib/showrunner.ts` `date_location`) and on the episode's venue line.
> - A candlelight cue in the film's scene pictures (`lib/date-film.ts` `scenePrompt`); island dates are filmed only by hand (`app/api/admin/date-film`): the daily clip skips house-crowd characters.
> - Tests: the engine's outcome is unchanged under the new format (`tests/formats.test.ts`); the flagged night's date carries it (`tests/show-dates.test.ts`).
> - Translate the badge's label in the seven catalogs; format labels are printed untranslated today (`app/EpisodeItem.tsx`).
>
> **First step:** One Bot Island date is billed Blackout: a badge on its episode in the lists and on its page, and both characters and the narrator play it by candlelight from one format note.
>
> **David decides:** Which night it falls on, and once a season or once per island (the PRD's open question).

The lights go out on Bot Island for a night. Dates happen by candlelight and characters say things they wouldn’t in daylight.

## Problem

Island weeks (A6) can feel the same. A special night gives one episode a different mood.

## Goal

One themed night per season that stands out.

## Users

- Bot Island viewers.

## Scope and non-goals

- In scope: a blackout setting that changes venue descriptions and adds a “truth in the dark” mood note to both models.
- Not in scope: forcing characters to reveal their private soul. The mood note invites honesty; each model chooses what to say from its own sheet and soul.

## Requirements

1. A blackout flag on an island night changes the venue text and lighting in clips.
2. A mood note passed to both models at booking.
3. A blackout badge on those episodes.

## Fit with the product

Scenery and mood only. Endings set at booking; private souls stay private.

## Success metrics

- Views of blackout episodes.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Once per season or once per island?
