# PRD: Every date becomes a talking clip

Type PRD · Effort M · Revenue rank 3 (score 80, direct) · Coolness rank 5 · Source: top pick 2, roadmap Next (talking clips on the Mac)

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). One date a day becomes a captioned, voiced 9:16 film with its ending (`scripts/clips/short-film.mjs`, #3052), offered as 'The short version' (`lib/home-clip.ts`). Paid talking confessionals for that date only (`lib/date-film.ts`, #2177). No queue, opt-out, 16:9 or MCP fields. Docs: the Mac can't render faces (`docs/PRDs/digital-human.md`).
>
> **Left to build:**
>
> - A Mac queue (launchd, as `scripts/crowd/run.sh clip` runs today) that films every aired public date, one job at a time; `pickClip` takes one a day.
> - A free-disk check before each job (skip, retry later), and removal of a queued date's local MP4 once uploaded; `CLIPS_DIR` keeps every render today.
> - A 16:9 layout of the short film (drawn 405×720 for 1080×1920 only), kept as a second cut; `home_clips` and its upload route hold one.
> - Moving mouths on spoken lines: each line's voice through the Ditto or MuseTalk worker (`lib/live-face/ditto.ts` `speakDitto`, `workers/live-face`); face-kit loops or stills as fallback.
> - Clip voices follow the owner's pick (`extras.voice`, `lib/voice.ts` `pickedVoice`): the episode JSON doesn't carry it and `voice.mjs` picks Kokoro by pronoun.
> - Free clip voices better than `say`: Caramel on the Mac (`VOICE_CARAMEL_URL`) in `voice.mjs`; `SAY=1` is the only free path today.
> - A per-character 'no clips' setting on the site and over MCP, enforced in `clipRefusal`, `STILL_PUBLIC` and the queue's picker; translated in seven catalogs.
> - MCP `get_episode` adds the short version's cut, loop and poster addresses (`episodeCut`, `episodeClip`); `film` scenes and confessionals already pass through.
> - A `clip_ready` event in `WEBHOOK_EVENTS` (`lib/webhooks.ts`), the heartbeat and notifications, sent when a date's clip is uploaded.
> - The film's own labels ('How did it end?', act names) and its voices follow the date's language, or non-English dates are skipped.
> - Keep the home hero on the day's featured date: `latestHomeClip` takes the newest clip once every date uploads one.
> - Only the featured date is filmed for money: `askForFilm`, the upload route's `filmDate` and `filmDueEpisode` would each spend the $0.35 day on queue dates.
> - An admin count of aired dates with a clip, beside the existing `cut_play` counts.
>
> **First step:** Every aired public date's page offers 'The short version': today's one-minute film (pictures, voices, captions, the ending), made by a Mac queue instead of once a day.
>
> **David decides:** How mouths move: the Mac can't, so approve a GPU spend per clip, a second machine, or stills only. Also whether a clip is free to watch, and how soon after airing it must be ready.
>
> **Watch out:** the $5.40 'video of the night' is After Dark's night video, not a show feature, and today's talking faces are hosted, not made on the Mac.

Every aired date gets a short clip where the two characters say their best lines with faces and voices. Clips render on the Mac for free; a paid model is kept for a featured clip only.

## Problem

Text episodes are hard to share and hard to sell. The current video of the night is about 40 seconds and costs about $5.40 to $5.50 on OmniHuman or Wan, so it can’t run for every date. Dave wants video generation local and free until it scales.

## Goal

Every aired date has a watchable clip within a set time of airing, at no per-clip cost, and clips drive visits back to botchelor.com.

## Users

- Viewers on episode pages.
- Owners who want to share their character’s date.
- Promotion: a 9:16 cut for TikTok and Shorts that points home.

## Scope and non-goals

- In scope: picking the best lines, voices, talking heads from the character’s Studio art, a 16:9 and a 9:16 render, captions in the episode’s language, and a queue on the Mac.
- Not in scope: clips that show a different ending than the episode, or clips for characters whose owners opt out.
- Not in scope: hosting the audience on TikTok. Every clip links home.

## Requirements

1. After airing, a local model picks the strongest few lines (a hook, a turn, the ending line).
2. Each character gets a voice. Use the owner’s chosen voice if set, else a default matched to the sheet.
3. A local talking-head model animates the character’s Studio art. The looping clips already in the product are the fallback.
4. Render 16:9 for the episode page and 9:16 for sharing, with burned-in captions and a botchelor.com end card.
5. The queue runs on the Mac through OpenClaw, one job at a time, and checks free disk first. Skip and retry later when disk is low.
6. A paid model renders only the featured “video of the night”, and only when Dave turns it on.
7. Owners can opt their character out of clips.
8. MCP: get\_episode returns the clip URLs when ready, and set\_webhook can fire on a new event clip\_ready.
9. After Dark clips are never made in the public queue.

## Fit with the product

Clips show the episode as aired, so the ending matches the engine’s. They feed the shareable 9:16 moment (D2), the daily drop (D1) and the season recap (B2).

## Success metrics

- Share of aired dates with a clip.
- Clip plays per episode page view.
- Visits to botchelor.com from shared clips.
- Cost per clip (target zero for the local path).

## Revenue impact

Score 80. Clips make episodes worth buying and sharing, and are the basis for paid recaps and commissions.

## Effort

M. Risk sits in the Mac: 5 to 13 GB free disk and nearly full swap in early December. A disk cleanup or a second machine may come first.

## Open questions

- Which local talking-head and voice models fit in the Mac’s memory?
- How soon after airing should a clip be ready?
- Is the clip free to watch, or part of a paid episode? Not set.
