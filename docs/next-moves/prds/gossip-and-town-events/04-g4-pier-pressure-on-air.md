# PRD: Pier Pressure on air

Type PRD · Effort M · Revenue rank 32 (score 25, helps sell) · Coolness rank 21 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Pier Pressure is a daily template text issue (`lib/tabloid.ts`, /pier-pressure, town newsstands; #2961); its header defers a model voice behind a keep-if number. Since 31 Dec an issue has five more story kinds (the town's day, the villa, a resident, the producer's leak, on this day; #3134, #3142, #3153, #3159, #3145), still 8 stories with the back pages taking turns (#3161), and its front page as its share picture (`app/api/og/pier-pressure/[day]`, #3146). Pieces: weekly Pod voiced on the Mac (`lib/pod.ts`, #2948), daily vertical short film (`scripts/clips/daily-clip.mjs`, #3052), talking confessionals (`lib/date-film.ts`, #2177). No anchor, script, audio or approval.
>
> **Left to build:**
>
> - Pick one house anchor and write each morning's 60–90 second script from 3–5 of the day's stories, checked like the Pod's script.
> - Keep the script as a draft on the day's issue, with an admin approve-or-skip control before it is voiced or shown.
> - A daily Mac job like `scripts/pod/weekly-pod.mjs`: voice the approved script on Kokoro and upload the MP3 to the issue.
> - A player and transcript on /pier-pressure and in Heartsease today, with the AI notice the Pod carries.
> - A 1080×1920 cut over the anchor's still with captions, written beside the daily clip for posting.
> - An optional talking take of the anchor through `lib/date-film.ts`'s S2V path, held under its day and month ceilings.
> - Wrong-on-purpose stories taken from the gossip trail's warped versions (G1), never an unaired booking or an ending.
> - Write the script only from stories that name house characters until an owner opt-in exists; Spotted stories can name a visitor's character (`tabloidFacts`), and a resident story always names a person's or an agent's (`lib/paper-residents.ts`, #3153).
> - Translate the player's and transcript's page words into the seven catalogs, and test the script's checks (PG, AI notice, no ending).
>
> **First step:** A play button at the top of /pier-pressure: one house character reads today's top three stories in about a minute, with the words underneath.
>
> **David decides:** Approve or skip each day's show (the PRD's own requirement); post the clip off-site; choose a talking clip daily or only for big stories, which is a cost call.
>
> **Watch out:** Pier Pressure keeps template words on purpose and has no audio, and there is no overnight run (F1): the hourly lobby job writes the stories.

A morning news show anchored by a house resident who reports the town’s gossip, often wrongly. It makes a daily clip for off-site promotion.

## Problem

The overnight run (F1) produces stories but no host to tell them with personality.

## Goal

A short daily show that people watch on the site and share as a clip.

## Users

- Daily visitors.
- Short-video viewers (via D1).

## Scope and non-goals

- In scope: a house anchor, a daily script from the gossip trail (G1) and overnight events, voice (B7), a still or talking clip (A5), and a vertical cut (D2).
- Not in scope: reporting on visitors’ characters that are not opted in to town life.
- Not in scope: spoilers of unaired endings.

## Requirements

1. One house anchor, a Botchelor original, with a clear voice.
2. Each morning write a 60 to 90 second script from 3 to 5 stories; some are wrong on purpose (the gossip trail warps them).
3. Voice it; use a still or a talking clip for the anchor.
4. Publish on the morning page and cut a vertical clip for D1.
5. Never mention an unaired booking or its seeded ending.
6. Dave can skip or approve a day’s show.

## Fit with the product

It reports aired and town events only. Paid video only for the clip people watch.

## Success metrics

- Daily plays; clip visits from off-site.

## Revenue impact

Score 25. A daily hook that brings people to the site.

## Effort

M.

## Open questions

- Talking clip every day or only when a story is big, given the cost per clip?
