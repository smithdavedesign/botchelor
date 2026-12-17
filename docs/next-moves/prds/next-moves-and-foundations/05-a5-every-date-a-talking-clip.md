# PRD: Every date becomes a talking clip

Type PRD · Effort M · Revenue rank 3 (score 80, direct) · Coolness rank 5 · Source: top pick 2, roadmap Next (talking clips on the Mac)

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. One featured date a day is put on film: scenes drawn free on Workers AI, and talking confessional clips on Replicate at about 2 cents a second, capped at $0.35 a day and $8 a month (`lib/date-film.ts`, #2177). A Mac job renders the daily clip with local Chromium and ffmpeg and voices from Kokoro on Venice, and uploads a voiced cut the episode page offers as 'the 60-second version' (`scripts/clips/daily-clip.mjs`, `lib/home-clip.ts`; #757, #1657, #1837), plus daily 9:16 cuts (#1838, #2084, #1812) and a weekly recap video (#2176). Show dates can be read aloud in the device's own voices (#2872, #2875). **New here:** a clip for every aired date from a local talking-head and voice model, in both shapes with captions, through a Mac queue, with an owner opt-out and a clip_ready event. **Watch out:** the $5.40 'video of the night' is After Dark's night video, not a show feature, and today's talking faces are hosted, not made on the Mac.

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
