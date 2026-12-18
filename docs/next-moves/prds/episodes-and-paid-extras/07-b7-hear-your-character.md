# PRD: Hear your character

Type PRD · Effort S to M · Revenue rank 15 (score 45, direct) · Coolness rank 47 · Source: idea cards

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. A voice picker is built on /create: 10 stock Inworld voices with play samples, saved as extras.voice and settable over MCP (`app/create/SpokenVoicePicker.tsx`, `lib/voice-picks.ts`; #2221), and used for voice notes and After Dark voiced lines. It stays off until VOICE_PICKER is on. Without a pick, Kokoro voices are chosen from pronouns (`lib/voice.ts`, #1384), and show dates are read aloud in the device's own voices (#2449, #2872, #2875). **New here:** previews from a line of the character's own sheet rendered on the Mac, the picked voice in clips, episodes and calls, and voice tiers. **Watch out:** clips (Kokoro), calls (Aura) and read-aloud (device voices) ignore extras.voice today.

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
