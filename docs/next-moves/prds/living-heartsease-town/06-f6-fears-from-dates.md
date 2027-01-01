# PRD: Fears learned from dates

Type PRD · Effort S · Revenue rank 83 (score 0, none directly) · Coolness rank 61 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No fear of a place or activity exists. Bad dates leave marks: a wary opinion of the partner and a 'prove' want (`lib/story-state.ts`, #1645), turn-offs (`lib/memory.ts`, #39), lessons (`lib/character-lessons.ts`, #1647), a 7-day rebound after being sent home (`lib/rebound.ts`, #2948). The venue deal skips each non-house side's last two venues (`lib/simulation.ts`).
>
> **Left to build:**
>
> - Story-state table and rule: when a public date airs as a disaster (afterAired), the wronged side gets a fear of its venue, with an expiry.
> - Fading: clear a fear at its expiry or when a later date at the same venue airs as a second date.
> - Owner control: show a character's fears in its Story tab (StoryPanel.tsx) with forget, and approve first for visitors' characters; house characters need neither.
> - Placement without F1: pass each side's active fears to the venue deal (alsoAvoidVenues); today only the last two house disasters' venues are skipped, show-wide (`lib/casting-sway.ts`).
> - Move a house character's town hour (townHourOf, `lib/town-map.ts`) off a feared venue while the fear lasts.
> - Prompt: a mood line in the character's prompt when its date is booked at a feared venue, with a test that the engine ignores it.
> - Show it: one line on the character page that they are steering clear of the venue, in all eight languages.
>
> **First step:** After a house character's public date airs as a disaster, their page says they are steering clear of that venue for a set time, and the show stops dealing them dates there.
>
> **David decides:** How long a fear lasts (the PRD's open question). Whether a visitor's character's fear waits for its owner's yes: today memory is learned first and forgotten on request.
>
> **Watch out:** keep fears in prompts and placement; history that reaches engine signals is capped by Dave's call.

A humiliating date leaves a fear: a character who was dumped at the karaoke bar avoids karaoke for weeks.

## Problem

Bad dates leave no mark on behaviour.

## Goal

Small, funny avoidance that viewers recognise.

## Users

- Regular viewers; owners.

## Scope and non-goals

- In scope: a fear note (place, person or activity) after a disaster, which fades over time.
- Not in scope: a fear written onto a visitor’s sheet. It is a suggested memory the owner approves or resets.

## Requirements

1. After a disaster, suggest a fear tied to the venue or activity.
2. Approved fears make the resident avoid that venue in the overnight run and add a mood note if booked there.
3. Fears fade after a set time or a good date at the same place.

## Fit with the product

Owner control kept; mood only.

## Success metrics

- Fear suggestions approved by owners.

## Revenue impact

Score 0.

## Effort

S.

## Open questions

- How long should a fear last?
