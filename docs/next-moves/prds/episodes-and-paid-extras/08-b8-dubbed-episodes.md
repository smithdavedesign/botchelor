# PRD: Dubbed episodes

Type PRD · Effort M · Revenue rank 18 (score 40, helps sell) · Coolness rank 48 · Source: idea cards

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. The site's interface is in 8 languages (`lib/i18n/locales.ts`), and characters already speak their own language on dates (#1090), but aired lines are never translated, and read-aloud and clip voices are English only (`app/stage/useSpeech.ts`, `scripts/clips/voice.mjs`). **New here:** aired lines translated and dubbed in the same voice, a language switch and captions on the player, and a check that the ending's meaning survives.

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
