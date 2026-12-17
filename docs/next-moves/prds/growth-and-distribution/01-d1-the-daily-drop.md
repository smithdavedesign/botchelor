# PRD: The daily drop

Type PRD · Effort S to M · Revenue rank 19 (score 40, helps sell) · Coolness rank 75 · Source: idea cards

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The daily drop runs. One aired date a day is cut into a 12 to 20 second vertical cliffhanger ('How did it end? Call it in the comments'), with the answer in the next day's caption (`scripts/clips/daily-episode.mjs`, `scripts/clips/cliffhanger.mjs`; #1838, #2084), opening on the spiciest clean exchange (#2950). The pick favours the season's lead and the producer's beat (`scripts/clips/daily-clip.mjs`; #757, #2741), and each clip ends on botchelor.com/text/<name>, tagged utm_source=clip (#2741). Clips are cut on the Mac; posting goes through the idea-factory marketing loop or by hand. **New here:** a morning approve/skip queue, picks by votes, and a landing page on the clipped episode. **Watch out:** only aired dates are clipped, so predictions have already closed.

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
