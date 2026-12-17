# PRD: Live calls with a face that listens

Type PRD · Effort L · Revenue rank 4 (score 74, direct) · Coolness rank 18 · Source: watchlist, roadmap Later

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Companion calls exist: turn-taking calls in the browser's own speech (#1409), and live calls with Deepgram speech to text, Aura voices, barge-in and per-minute billing from the plan's minutes (`lib/companion-live.ts`, #1425; admins only while COMPANION_LIVE=admins). A face kit shows the portrait and a 5-second listening loop (`lib/face-kit.ts`; #2077, #2080). Live-face renderers are built (Simli, and MuseTalk and Ditto on Runpod; `lib/live-face/`), with MuseTalk on for admins only (LIVE_FACE_PROVIDER=musetalk:admins); Ditto's nod, tilt and brow clips cued while you talk (`lib/live-face/ditto-clips.ts`; #1593, #1617) run only when Ditto is the renderer. Call turns feed companion memory (#2189). **New here:** opening live calls and the listening face to everyone, call summaries as suggested memories, and the picked voice on calls. **Watch out:** minutes are billed per minute, and calls feed memory with no approval step.

Companion calls where the character’s face nods and reacts while the owner talks, not just when it speaks. That is what makes a call feel alive. It makes the Companion Plan worth more; rivals charge $14 to $16 a month for calls.

## Problem

The Companion Plan ($9.99, fair-use cap) is text and voice. A face that only moves while talking feels dead during the owner’s turn.

## Goal

Companion Plan members can make short live calls with their character’s face, within the fair-use cap, at a cost per minute Botchelor can carry.

## Users

- Companion Plan members.
- Later, “step into a date” moments where a viewer joins a scene.

## Scope and non-goals

- In scope: a call screen, a listening face (talk and listen level), voice in and out, minute limits, and call summaries that feed suggested memories (A3).
- Not in scope: unlimited calls. Calls count against the fair-use cap.
- Not in scope: camera input from the user (the see-you level) in the first version.

## Requirements

1. A call uses the character’s Studio art and chosen voice (B7).
2. The face reacts while the owner speaks: nods, small expressions, eye contact.
3. Speech in and out with interruption support.
4. Calls count minutes against the Companion Plan’s fair-use cap, shown on screen.
5. After a call, a summary is drafted as suggested memories for the owner to approve (A3). Calls shape growth from the owner’s thread only.
6. The character’s model gets only its own private soul (A2).
7. Provider choice is a setting: a hosted live-face service or Botchelor’s own face setup.
8. After Dark calls only for verified adults, and only with a face model licensed for 18+ use.

## Fit with the product

Calls are companion time, not dates, so no ending is involved. Visitors’ sheets stay untouched; growth goes through suggested memories.

## Success metrics

- Companion Plan conversion and retention after calls launch.
- Minutes per member and cost per minute.

## Revenue impact

Score 74. A visible reason to pay for the Companion Plan.

## Effort

L. Hosted live faces cost about 1 to 35 cents a minute; Botchelor’s own setup was estimated at 2.3 to 4 cents. Avaturn said AVTR-1 needs its paid yearly license for 18+ use.

## Open questions

- Hosted service or own setup first?
- Does the Companion Plan price change with calls? Not set.
- How many call minutes fit the fair-use cap?
