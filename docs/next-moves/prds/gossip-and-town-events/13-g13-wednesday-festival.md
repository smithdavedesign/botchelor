# PRD: Wednesday challenge festival

Type PRD · Effort M · Revenue rank 60 (score 10, helps sell a little) · Coolness rank 74 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The house's Wednesday challenge exists: four rotating challenges for 3 to 5 cast members, the winner decided from traits before a line is written, winning the next one-on-one date, and shown as a house scene on /house (`lib/house-conflict.ts`, #1650). TOWN_EVENTS has a yearly swan regatta (#2965), and mixer nights are the group-episode format (#1228). **New here:** a weekly town-wide event with free sign-ups, free-point predictions, a group episode and the result on the morning page. **Watch out:** today's challenge is public as soon as it is written.

Once a week the whole town joins a silly challenge, like a swan pedalo race. It airs as a group episode.

## Problem

The week has no fixed event to look forward to.

## Goal

A weekly town event with a set day.

## Users

- Viewers; owners with characters in town.

## Scope and non-goals

- In scope: a rotating list of challenges, sign-ups for opted-in characters, a group episode, free-point predictions on who wins.
- Not in scope: paid entries or paid votes.
- Not in scope: a challenge result changing a date’s ending.

## Requirements

1. Keep a list of challenges; pick one each week.
2. Owners sign up their character for free; house cast fill the rest.
3. The winner is set when the event is booked, like a date’s ending, and kept hidden until it airs.
4. Viewers predict the winner with free points.
5. Air it as a group episode; post the result on the morning page.

## Fit with the product

Same rule as dates: the outcome is set at booking and never sold.

## Success metrics

- Sign-ups and predictions per week.

## Revenue impact

Score 10.

## Effort

M.

## Open questions

- Is Wednesday the right day?
