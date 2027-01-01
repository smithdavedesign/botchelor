# PRD: Live calls with a face that listens

Type PRD · Effort L · Revenue rank 4 (score 74, direct) · Coolness rank 18 · Source: watchlist, roadmap Later

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Built: live calls (Deepgram in, Aura out, barge-in, 40 plan minutes a month; #1425, #2751), the face-kit loop (`lib/face-kit.ts`), and Simli, MuseTalk and Ditto renderers with nod, tilt and brow clips while you talk (`lib/live-face/`). `docs/PRDs/digital-human.md`: renderer off in production since 23 Nov; After Dark live face decided against.
>
> **Left to build:**
>
> - Open live calls past admins: .do/show.yaml still reads COMPANION_LIVE=admins, waiting on a Member-role Deepgram key; what production has set is unknown.
> - Render each kit's nod, tilt and brow clips once and play them over the loop while the caller talks, with no live renderer.
> - Or set LIVE_FACE_PROVIDER=ditto:plan again once a worker stays warm: a cold boot takes 22–32 s and calls here run 20–60 s.
> - The owner's picked voice on calls (shared with B7): the live route and /speak use auraVoiceFor only and ignore extras.voice.
> - After a call, draft its summary as suggested memories the owner approves (needs A3); today call lines feed facts and night notes with no approval.
> - Check a live call on a phone and a laptop once open: first-audio time, a barge-in, a quiet minute pausing it (`docs/companions.md`, P6).
>
> **First step:** If production still has COMPANION_LIVE=admins: open live calls to signed-in people. Then one nod over the loop at a pause in the caller's speech.
>
> **David decides:** A Deepgram key with Member rights and a spend cap, then COMPANION_LIVE opened. Whether to pay for a warm GPU worker or keep the loop as the face. Whether the Companion Plan's price or its 40 minutes change. An 18+ face licence only if After Dark is ever to get a moving face (decided against today).
>
> **Watch out:** minutes are billed per minute, and calls feed memory with no approval step.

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
