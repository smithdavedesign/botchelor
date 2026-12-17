# PRD: The unseen character

Type PRD · Effort S · Revenue rank 56 (score 10, helps sell a little) · Coolness rank 56 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Every house character's bible already has two or three people off camera, used in its Chat prompt (offCameraLines in `lib/character-bible.ts`; #2782, #2854), shown on an 'Off the show' card with a family line (`app/characters/[id]/HeartseaseCard.tsx`, #2961) and in a Pier Pressure family story. The social network has off-screen people who can become full characters, and 'You both know X' lines in date prompts (`lib/social/people.ts`, `lib/social/people-lines.ts`; #1911, #1937). **New here:** one unseen person the whole cast mentions, a town entry and a reveal. **Watch out:** the bible's people are for texts only, by design.

Everyone in town talks about someone nobody has met. House characters drop hints in their lines; viewers wonder if the person will ever appear.

## Problem

The town needs small shared jokes that run across episodes.

## Goal

A running mystery that costs almost nothing to run.

## Users

- Regular viewers.

## Scope and non-goals

- In scope: an unseen Botchelor original with a short sheet, mentioned by house characters now and then; an optional reveal later (it could become E10’s mystery contestant).
- Not in scope: mentions in visitors’ characters’ lines unless their owners opt in.

## Requirements

1. Write the unseen character’s sheet; it is never booked until a reveal.
2. House characters get an occasional one-line mention note at booking.
3. A town page entry: “Has anyone actually met them?”
4. Dave decides if and when a reveal happens.

## Fit with the product

Flavour lines only.

## Success metrics

- Comments mentioning the unseen character.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Reveal ever, or keep it a joke forever?
