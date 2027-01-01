# PRD: The 9:16 moment

Type PRD · Effort S to M · Revenue rank 22 (score 35, helps sell) · Coolness rank 76 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). One featured date a day becomes a 1080x1920 captioned clip on the Mac (`scripts/clips/short-film.mjs`, #3052); its loop and voiced cut are kept per date (`lib/home-clip.ts`) and play on its page (`app/episodes/[id]/CutPlayer.tsx`). Report cards save at 9:16 (#1902); the theater shares one line as a picture. No clip share button.
>
> **Left to build:**
>
> - Clip queue: a table of aired public dates to cut (watched, or asked for), worked by a Mac job that runs `short-film.mjs` and uploads.
> - Keep queued clips out of the home hero: `latestHomeClip` takes the newest row, so mark which clip is the day's.
> - Share button on a clipped date's page: hand `/api/home-clip/<id>/cut.mp4` to the phone's share sheet, or download it.
> - Pick the moment from line reactions (`GET /api/episodes/<id>/reactions`) and line votes, before the spice words and the writer's best line.
> - Episode's language: the show's own cards and host lines from the i18n catalogs, and voices that speak it (the scripts' voice list is English).
> - Disk-space check before a render: stop the job when the Mac's free space is under a floor.
> - One-tap clip for an owner: a button on their own aired date that queues its clip and notifies them when ready.
>
> **First step:** On a date that has a clip, a 'Share the clip' button beside 'Share this date' hands the vertical cut to the phone's share sheet, or downloads it on a computer.
>
> **David decides:** Decide Mac or server for cutting (the PRD's open question; the server has ffmpeg but no Chromium) and a daily ceiling on clips. The Mac has to stay on.
>
> **Watch out:** clips are made on the Mac for one featured date a day, and they never quote talk about the ending.

Every episode gets a ready-made vertical clip of its best moment, sized for phones, with captions burned in, so the daily drop (D1) and anyone sharing have something to post.

## Problem

The video of the night is about 40 seconds and made for the site. Short-video apps want vertical, captioned and under a few seconds to hook.

## Goal

One vertical clip per watched episode, made cheaply and automatically.

## Users

- Dave posting clips.
- Owners and viewers sharing their favourite moment.

## Scope and non-goals

- In scope: picking the moment, framing to 9:16, burned-in captions, the Botchelor mark, a share button on the episode page.
- Not in scope: new paid video for every episode. Use the existing video or talking clips (A5), and local models for the rest.

## Requirements

1. Pick the moment by line votes or the line with the most reactions; fall back to the line before the ending.
2. Reframe to 9:16 and burn in captions in the episode’s language (the site speaks 8).
3. Add the botchelor.com mark and a short link.
4. A share button on each episode page downloads or shares the clip.
5. Run on the Mac’s local tools where possible; check disk space first (the Mac has had 5 to 13 GB free).
6. SFW only.

## Fit with the product

It re-cuts what already aired. Nothing changes the ending.

## Success metrics

- Clips made per day.
- Shares from episode pages.

## Revenue impact

Score 35. It feeds D1 and sharing, which bring visitors.

## Effort

S to M.

## Open questions

- Cut on the Mac or on a server, given the Mac’s disk and swap?
