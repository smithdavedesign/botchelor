# PRD: Small talk and rare blow-ups

Type PRD · Effort S · Revenue rank 82 (score 0, none directly) · Coolness rank 60 · Source: Living Heartsease

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The small talk and the blow-ups exist for the season's cast in the house. A daily house scene has 2 or 3 cast members retell aired dates, and what they retell becomes something the others heard (`lib/house-scenes.ts`, /house, MCP get_house_scene; #1649, #1656). Confrontations are staged when a tension reaches its threshold, at most 2 a week with a 3-day rest per pair; the result (cleared the air, agreed to disagree, worse than before) is dealt from trust and temperament before writing, and trust moves afterwards (`lib/house-conflict.ts`, #1650). The aftermath lasts as Swoon unfollows, pairs keeping apart in town, feud ties (#2961, #1911) and the story state in the pair's next date (`lib/story-state.ts`, #1645). **New here:** the same rhythm for town residents between shows. **Watch out:** blow-ups come from story-state tensions, not dice, and the aftermath may only reach prompts: the pair's running chemistry and trust is an engine input.

Most town encounters are small talk. Now and then, at low odds, two residents have a real fight, and the aftermath is a coin flip: make up or fall out.

## Problem

If every encounter is dramatic, nothing is.

## Goal

A believable rhythm: mostly quiet, with rare big moments.

## Users

- Morning page readers.

## Scope and non-goals

- In scope: encounter types with set odds in the overnight run; a blow-up and its aftermath.
- Not in scope: blow-ups between visitors’ characters without opt-in to town life.

## Requirements

1. Encounter odds: mostly small talk, a few warm moments, rare blow-ups (tuned by the producer dial, F15).
2. A blow-up rolls an aftermath next night: make up or fall out.
3. The result feeds the pair’s mood at their next booking.

## Fit with the product

Town only; the mood is read at booking like any input.

## Success metrics

- Morning page clicks on blow-up items.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- What blow-up rate feels right?
