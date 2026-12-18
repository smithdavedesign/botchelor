# PRD: Visit in disguise

Type PRD · Effort S · Revenue rank 69 (score 5) · Coolness rank 36 · Source: Walkable world

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Residents already hear who you are, yourself or one of your own characters, and your Companion thread saves each meeting and remembers you (`lib/town-meet.ts`, #2965). **New here:** a disguise toggle, stranger versions of residents' lines, and Heartbook facts about how residents treat strangers. **Watch out:** a stranger mode needs a path that neither reads nor writes your Companion thread.

A visitor walks the map as an unknown stranger and sees how residents treat someone they don’t know.

## Problem

Residents treat everyone the same.

## Goal

A fun way to see characters’ manners with strangers.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: a disguise toggle on the map (I1); residents give stranger lines instead of known-visitor lines; findings can unlock Heartbook entries (I5).
- Not in scope: posing as a real person or another visitor’s character.
- Not in scope: chat; lines are set.

## Requirements

1. Add a disguise toggle.
2. Residents’ set lines switch to a stranger version written from their sheet.
3. Track a few “treated a stranger well or badly” facts as Heartbook entries.

## Fit with the product

Set lines; free.

## Success metrics

- Share of map visitors who try the disguise.

## Revenue impact

Score 5.

## Effort

S, after I1.

## Open questions

- Should a disguise wear off after a few encounters?
