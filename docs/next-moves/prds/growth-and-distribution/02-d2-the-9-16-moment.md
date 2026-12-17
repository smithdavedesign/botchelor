# PRD: The 9:16 moment

Type PRD · Effort S to M · Revenue rank 22 (score 35, helps sell) · Coolness rank 76 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. A daily 1080x1920 clip of one aired date is cut on the Mac, and a muted web loop and a voiced cut are uploaded to the site (`scripts/clips/daily-clip.mjs`, `lib/home-clip.ts`; #757, #1657). A clipped date unfurls as og:video and offers its 60-second cut (#1812, #1837), every aired date's report card saves as a 9:16 picture (#1902), and a branded Remotion clip exists (`scripts/clips/branded-clip.mjs`). **New here:** a vertical clip for every watched episode, a share button on each episode, captions in the episode's language, and a one-tap clip of an owner's own character. **Watch out:** clips are made on the Mac for one featured date a day, and they never quote talk about the ending.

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
