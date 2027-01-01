# PRD: The town cam

Type PRD · Effort M · Revenue rank 37 (score 20, helps sell) · Coolness rank 34 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). The house cam only: a public feed of the latest aired house-cast dates (`lib/house-cam.ts`, GET /api/house-cam) and a Mac script streaming it to YouTube or Twitch (`scripts/house-cam/stream.mjs`, #2948). HOUSE_CAM_URL is commented out in .do/show.yaml: nothing links it. No cam page on the site. Decided against: a rented streaming server.
>
> **Left to build:**
>
> - A cam page that plays the feed's dates back to back unprompted, reusing the theater stage and its Listen (`app/watch/[id]/WatchRoom.tsx`, ShowListen.tsx).
> - A wider feed than aired house dates: house scenes, confrontations and Pier Pressure stories, ordered by a drama score (story-state tensions), not newest first.
> - A who's-on-now bar from townOverview (`lib/town-now.ts`) with a follow button per resident (`lib/character-follows.ts`).
> - The free preview and, if David picks the perk, the full cam behind the Companion Plan (`lib/paid-plans.ts` planState).
> - Ways in from /town, /house and Watch, in eight languages; the page never shows an ending or a visitor's own character.
>
> **First step:** A cam page: the latest aired house-cast date typed out line by line over its venue's picture with both faces, ending on 'How did it end?', with who is out in town now underneath.
>
> **David decides:** Free for everyone or a Companion Plan perk (PRD requirement 5). A YouTube or Twitch channel and stream key only if the outside stream should go live; whether it has ever run: unknown.
>
> **Watch out:** the house cam streams only aired dates between house characters, and the town is computed, not simulated, so there are no live encounters to follow yet.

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
