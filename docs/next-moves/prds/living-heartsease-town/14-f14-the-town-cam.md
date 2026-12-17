# PRD: The town cam

Type PRD · Effort M · Revenue rank 37 (score 20, helps sell) · Coolness rank 34 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The house cam exists: an always-on YouTube or Twitch stream made on the Mac for $0, a still scene where the latest aired house-cast date is typed out and read aloud, with the open vote on screen (`lib/house-cam.ts`, GET /api/house-cam, `scripts/house-cam/stream.mjs`; #2948). No page links it until HOUSE_CAM_URL is set. Watch always keeps one room ready to start live (`lib/watch.ts`, #44). **New here:** a site page that follows live town encounters scored by drama, with a who's-on-now bar. **Watch out:** the house cam streams only aired dates between house characters, and the town is computed, not simulated, so there are no live encounters to follow yet.

A 24/7 channel that follows whichever resident is up to something right now. It could be a Companion Plan perk or a free stream.

## Problem

The town (F1) runs mostly unseen. A live view lets people drop in at any time.

## Goal

A always-on page people leave open.

## Users

- Fans who like background viewing.
- Companion Plan members, if it becomes a perk.

## Scope and non-goals

- In scope: a channel page that shows the current most interesting encounter as text, stills and occasional voice, switching between residents.
- Not in scope: live video for every minute; that would cost too much. Stills and text, with paid video only for watched highlights.
- Not in scope: After Dark on the town cam.

## Requirements

1. Score live encounters by drama and pick one to show.
2. Show lines as they are written, with the venue still and resident portraits.
3. A “who’s on now” bar and a button to follow that resident.
4. Optional voice for highlights (B7).
5. Decide whether the full cam is free or part of the Companion Plan; a free preview either way.

## Fit with the product

It shows town life; it never shows private souls or changes endings.

## Success metrics

- Time on the cam page; Companion Plan sign-ups from it if it is a perk.

## Revenue impact

Score 20.

## Effort

M.

## Open questions

- Free stream or Companion Plan perk?
