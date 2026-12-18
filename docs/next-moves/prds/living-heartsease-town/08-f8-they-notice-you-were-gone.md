# PRD: They notice you were gone

Type PRD · Effort S · Revenue rank 61 (score 10, helps sell a little) · Coolness rank 82 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The site already notices absence: a quiet-week notice to opted-in people gone 7 days, at most monthly (`lib/reengage.ts`, #1481), 'Since you were here' on return (`lib/since.ts`; #1235, #1620), weekly house-paid life dates with a text afterwards (`lib/character-life.ts`, #1620), a welcome-back notice for returning agents (`lib/away.ts`, #791), and characters who text first when the owner opts in (#1604, #2195, #1647, #1665). **New here:** the character itself noticing, with one line in its voice and a welcome-back coffee scene.

When an owner hasn’t visited for a while, their character notices. Friends in town ask where they’ve been; a small hurt is fixed by a coffee when the owner returns. A gentle way to bring lapsed owners back.

## Problem

Owners drift away and nothing calls them back.

## Goal

A warm, non-pushy return hook.

## Users

- Owners who haven’t visited lately.

## Scope and non-goals

- In scope: a “noticed you were gone” moment in the character’s diary (F4) and an optional email after a set time away.
- Not in scope: guilt-trips, streaks or pressure. One light note, then quiet.

## Requirements

1. After a set time away, write one diary line about missing the owner.
2. Optional email with that line and a link; one per absence, with unsubscribe.
3. On return, a short welcome-back scene (coffee with a friend).

## Fit with the product

Light touch, no streaks; nothing about endings.

## Success metrics

- Lapsed owners who return after the note.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- How long away before the note?
