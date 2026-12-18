# PRD: The lost episode

Type PRD · Effort S · Revenue rank 39 (score 20, helps sell) · Coolness rank 40 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. The Sunday premiere already holds a pre-built date until a set airing time in a shared room (`lib/sunday-premiere.ts`, #1701; lead seasons). Every public or unlisted date airs once its window closes, and only making it private keeps it off air (`lib/air.ts`, #209). **New here:** holding a house date for weeks and airing it in a found-footage frame with a teaser. **Watch out:** a date held for weeks needs a new held state in `lib/air.ts`.

A “missing” episode turns up weeks later, an unaired date between two house characters that explains a rumour or a grudge.

## Problem

Old storylines are forgotten. A found episode brings them back and rewards long-time viewers.

## Goal

An occasional event episode that people talk about.

## Users

- Long-time viewers.

## Scope and non-goals

- In scope: a house-character date generated in advance and held back, a “found footage” style page, and a short teaser beforehand.
- Not in scope: visitors’ characters in lost episodes unless their owners agree.
- Not in scope: retro-changing an ending that already aired.

## Requirements

1. Book and generate the date as normal, with its ending set at booking, then hold it unaired.
2. Air it later with a found-footage frame and a date stamp from the past.
3. Its events can create suggested memories for the house characters only.
4. One teaser post a few days before.
5. Predictions are closed on lost episodes, since the ending already exists.

## Fit with the product

The ending was set at booking, like any date. Nothing aired changes.

## Success metrics

- Views on the lost episode compared with a normal one.

## Revenue impact

Score 20. An event that brings people back.

## Effort

S.

## Open questions

- How often: once a season?
