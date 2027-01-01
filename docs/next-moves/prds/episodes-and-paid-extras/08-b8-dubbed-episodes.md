# PRD: Dubbed episodes

Type PRD · Effort M · Revenue rank 18 (score 40, helps sell) · Coolness rank 48 · Source: idea cards

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Eight site languages (`lib/i18n/locales.ts`); characters speak their own on dates. Aired lines are never translated (`app/episodes/[id]/page.tsx`). Device read-aloud takes a language since #3086 (`app/stage/useSpeech.ts`), but ShowListen passes none; only Gemini voices speak other languages (`lib/companion-voice.ts`). Clips are English. Decided: After Dark stays English (`docs/languages.md`).
>
> **Left to build:**
>
> - Translate aired lines into a site language once, names and jokes kept (pattern: `lib/said-abroad.ts`; PG check: `lib/pg-abroad.ts`); store per episode and language (new table).
> - Ending check: read the translated closing lines back to an ending and refuse a translation whose ending differs from episodes.ending.
> - A language switch on the episode player and transcript that shows the translated lines as captions (`app/episodes/[id]/EpisodeTheater.tsx`, TranscriptRead.tsx).
> - Pass the chosen language from ShowListen to speakParts, so the free device read-aloud speaks the translated lines.
> - Dub: each translated line said in the character's voice on an engine that speaks the language, on first request, kept by voiceKey.
> - The Mac's clip scripts (`scripts/clips`/, one launchd run a day, no request queue) cut the day's clip per language: translated captions and dubbed voices.
> - A bought episode carries all eight languages: waits on B1, which has no product yet.
>
> **First step:** On an aired date's page, a visitor reading the site in Spanish switches the lines to Spanish and presses Listen: the device reads the translated lines aloud, free.
>
> **David decides:** Which voice provider speaks all eight languages in one voice, and its spend (the PRD's open question); whether featured episodes are rendered in every language up front.

Each voiced episode plays in the viewer’s language with the same character voice. Botchelor already speaks 8 languages in text, so this extends it to audio.

## Problem

Voiced clips (A5) and bought episodes (B1) would be in one language, while the site’s readers use eight.

## Goal

A viewer in any of the 8 site languages can watch or buy a voiced episode in their language.

## Users

- Viewers reading the site in a language other than the episode’s.
- Owners sharing with friends abroad.

## Scope and non-goals

- In scope: translating the episode lines, rendering audio in the same voice per language, captions, and a language switch on the player.
- Not in scope: re-lip-syncing faces per language in the first version; captions plus dubbed audio are enough.

## Requirements

1. Translate the aired lines into the viewer’s site language with a local model, keeping jokes and names.
2. Render the same voice id (B7) in that language where the voice model supports it.
3. Render on demand the first time a language is requested, then cache.
4. The player shows a language switch and captions.
5. Bought episodes include all 8 languages.
6. The meaning of the ending line never changes in translation; a check compares the ending field, not just text.

## Fit with the product

Only the language changes; the aired episode and its ending stay the same.

## Success metrics

- Plays in a non-default language.
- Episode purchases from non-English visitors.

## Revenue impact

Score 40. Sells episodes in all eight languages.

## Effort

M. Voice models with good multilingual support decide quality.

## Open questions

- Which voice model keeps one voice across 8 languages on the Mac?
- Render all languages up front for featured episodes only?
