# PRD: The daily drop

Type PRD · Effort S to M · Revenue rank 19 (score 40, helps sell) · Coolness rank 75 · Source: idea cards

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). A Mac job cuts one aired date a day: a one-minute film (`scripts/clips/short-film.mjs`, #3052) and a cliffhanger post kit with question and caption (`scripts/clips/cliffhanger.mjs`, #2950). Decided 2026-12-08: clips close on a character to text (`/meet/<name>`, tagged, #3018); only the caption links the episode. Posting runs in idea-factory, outside this repo.
>
> **Left to build:**
>
> - Daily pick by crowd signals: `pickClip` scores prediction counts (`lib/discord-posts.ts` `dropRows` already reads them), line reactions, confessional upvotes and split see_again, served by `GET /api/story`.
> - Read `?s=<channel>` on `/episodes/<id>` and `/week/<id>` as the visit's source: captions carry it, only `/meet`, `/text` and `/vote` read it.
> - Admin readout per clip: visits, short-version plays and predictions made in those visits, grouped by `web_events.episode_id` and source.
>
> **First step:** Nothing a visitor sees changes much: the smallest slice is the caption's episode link arriving tagged per clip, shown in admin analytics; next, the day's clip picked by viewers' reactions.
>
> **David decides:** Approve or skip each morning; stay signed in to TikTok, YouTube and Instagram (TikTok uploads paused since 2026-11-23, posted by hand); choose the posting time (the loop releases from 18:00 Los Angeles). The posting loop's code is in idea-factory.
>
> **Watch out:** only aired dates are clipped, so predictions have already closed.

One short clip a day from the best date, cut on a cliffhanger right before the ending, posted to TikTok and Shorts with a link back to botchelor.com to see how it ends and predict.

## Problem

The site gets 1,800 to 2,300 visitors a week, mostly direct, and 0 Buy clicks. Nobody outside finds it by chance.

## Goal

A steady daily habit of clips that bring new visitors to the site and into predictions.

## Users

- People scrolling short video.
- Existing fans who share the clip.

## Scope and non-goals

- In scope: picking the day’s best moment, cutting a vertical clip (D2), a caption with the cliffhanger, posting, and a landing page that opens on that episode.
- Not in scope: posting full episodes off-site, or After Dark content anywhere off-site.

## Requirements

1. Each day pick a candidate episode by votes, confessional upvotes and see\_again drama.
2. Cut the clip so it stops before the ending (D2 builds the clip).
3. Generate a caption and an on-screen question (“Second date, friends or disaster?”).
4. A link per clip opens a landing page with that episode, the prediction buttons (if still open) or the ending.
5. A queue Dave can approve or skip each morning; posting can be manual at first.
6. Track visits and predictions per clip with a UTM tag.
7. Clips are SFW only.

## Fit with the product

Promotion only; the home stays botchelor.com. The ending in the clip is the engine’s, never edited for drama.

## Success metrics

- Visits per clip, and visitors who predict.
- Week-on-week visitors from short video.

## Revenue impact

Score 40. More visitors means more chances to sell episodes and the Companion Plan.

## Effort

S to M. The video of the night already exists; this adds picking, cutting and a landing page.

## Open questions

- Post by hand or connect posting tools?
- What time of day to post?
