# PRD: The exes’ podcast

Type PRD · Effort M · Revenue rank 25 (score 30, helps sell) · Coolness rank 13 · Source: wild ideas

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). The Botchelor Pod is live (`lib/pod.ts`, `scripts/pod/weekly-pod.mjs`, /pod, /pod/[week], /pod/feed.xml; #2948, #2956–#2958): two house hosts, a script from the week's best public aired dates on the free model, Kokoro voices, uploaded unattended by the Mac's Sunday job. Music left out on purpose (`docs/pod.md`, licensing). No feature change since 11 Dec.
>
> **Left to build:**
>
> - Give the hosts a shared past as exes: a character_links row for Perpetua and Orin, canon in `lib/character-bible.ts` and a line in the pod prompt.
> - Running thread: podMaterial marks each host's own aired dates that week and the prompt has the other host review them.
> - Owner opt-out from being discussed: a per-character flag, a settings control and MCP field, and podMaterial skipping dates with an opted-out character.
> - Length: the first episode ran 3.7 minutes against the PRD's ten; raise the turn limits in `lib/pod.ts` and recheck the Kokoro cost.
>
> **First step:** This week's episode opens with Perpetua and Orin as exes, and one segment where Orin reviews Perpetua's own date from the week, on /pod/<week> and in the feed.
>
> **David decides:** Listen to an episode (`docs/pod.md`: none heard by a person yet); submit /pod/feed.xml to Apple Podcasts, Spotify and YouTube from his own accounts; say whether episodes wait for his approval (the PRD asks; today the upload is unattended).
>
> **Watch out:** the Pod leaves out music on purpose (licensing) and draws on any public aired date without an owner opt-out.

Two house characters who used to date host a weekly audio show, the Botchelor Pod, reviewing each other’s new dates and the week’s best disasters. Sponsors could come later.

## Problem

The show has no weekly ritual and no audio. A podcast gives a regular reason to come back and a format that travels to podcast apps.

## Goal

A weekly episode of about 10 minutes, made mostly automatically, that people subscribe to.

## Users

- Fans who listen while doing other things.
- Podcast listeners who find the show there first.

## Scope and non-goals

- In scope: two Botchelor original hosts with a shared past, a weekly script from the week’s aired episodes, voices (B7), a feed, and a page on botchelor.com.
- Not in scope: visitors’ characters being mocked without their owner opting in to be discussed.
- Not in scope: sponsors at launch.

## Requirements

1. Two hosts are Botchelor originals, so the show can write their history.
2. Each week, pick 3 to 5 aired episodes (opted-in characters only) and write a script on local models; Dave approves.
3. Voice the script with the voices from B7; music and stings from a small library.
4. Publish an audio feed and a page with the episodes discussed.
5. A running thread: each host’s own new dates on the show, reviewed by the other.
6. Owners can opt their character out of being discussed.

## Fit with the product

The hosts talk about endings that already aired; they never predict or change them.

## Success metrics

- Weekly listens and subscribers.
- Visits from the feed.

## Revenue impact

Score 30. Brings people back weekly; sponsors are a later option.

## Effort

M.

## Open questions

- Which podcast host to use?
- Should sponsors ever be added, and when? Not set.
