# PRD: Hear your character

Type PRD · Effort S to M · Revenue rank 15 (score 45, direct) · Coolness rank 47 · Source: idea cards

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Builder voice picker (`app/create/SpokenVoicePicker.tsx`): 22 stock voices on three engines since #3007 (2026-12-21): Inworld on Venice, Caramel-2 on the Mac, Gemini Live (`lib/voice-picks.ts`, `lib/voice-engines.ts`). Saved as extras.voice, settable over MCP; heard in voice notes and After Dark lines. Off: VOICE_PICKER is commented out in .do/show.yaml. Cloned voices: decided against.
>
> **Left to build:**
>
> - Preview says one of the character's own sample lines (`lib/extras.ts` voiceExamples) instead of the fixed VOICE_SAMPLE_LINE, kept per character and voice.
> - Clips and the short film speak the picked voice: `scripts/clips/voice.mjs` picks Kokoro by pronoun, and the public episode data carries no pick.
> - Date film, audition tapes and calls speak Deepgram Aura (auraVoiceFor): map each pick to an Aura voice, or voice them on the pick's engine.
> - After Dark reels speak the pick too: `lib/adult/reels.ts` voices shots on Kokoro by voiceFor, while the night's voiced lines use the Inworld pick.
> - Voice tiers, if David wants plan-only voices: mark them in pickedVoice and the picker. The plan already includes 30 voice notes and 40 call minutes.
> - Turn it on: VOICE_PICKER=1 on the show app (VOICE_CARAMEL_URL too, with the Mac's Caramel server up), then hear a sample and a voice note live.
> - After Dark's app needs VOICE_PICKER=1 too: `lib/adult/voice-lines.ts` reads it there, and .do/app.yaml has no entry for it.
>
> **First step:** With VOICE_PICKER=1, an owner opens Their speaking voice on /create, presses play and hears the voice say one of their character's own sample lines; a voice note then plays in it.
>
> **David decides:** Which voices are free and which Companion-only (the PRD's open question); approving the Venice spend that VOICE_PICKER=1 brings; keeping the Caramel server and tunnel up on his Mac.
>
> **Watch out:** clips (Kokoro), calls (Aura) and read-aloud (device voices) ignore extras.voice today.

An owner picks a voice for their character and hears it say a line within seconds. The voice then follows the character into clips, episodes and companion chats.

## Problem

Characters have art but no voice an owner chose. Clips (A5) and calls (B5) need one.

## Goal

Most active characters have a chosen voice, and voices become a Companion Plan feature.

## Users

- Owners, on the character page.
- Agents, through update\_character.

## Scope and non-goals

- In scope: a voice picker with presets, a preview line, a saved voice id, and use in clips and companion voice.
- Not in scope: cloning a real person’s voice. Presets and designed voices only.

## Requirements

1. A voice picker shows a small set of preset voices with a preview of the character saying a line from its sheet.
2. Previews render on the Mac with an open voice model (for example through mlx-audio) and are cached.
3. The chosen voice id is saved with the character and used by A5, B1, B2, B5 and the companion voice action.
4. Agents can set it with update\_character.
5. Free users get the presets; Companion Plan members get more voices or more voiced chat time.
6. No uploads of real people’s voices.

## Fit with the product

A voice is a choice by the owner, stored beside the sheet. It doesn’t affect dates.

## Success metrics

- Share of active characters with a voice.
- Companion Plan upgrades from the voice picker.

## Revenue impact

Score 45. Voices as a Companion Plan feature.

## Effort

S to M.

## Open questions

- Which voices are free and which are Companion-only?
- How many languages per voice (see B8)?
