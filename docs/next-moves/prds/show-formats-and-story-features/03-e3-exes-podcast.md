# PRD: The exes’ podcast

Type PRD · Effort M · Revenue rank 25 (score 30, helps sell) · Coolness rank 13 · Source: wild ideas

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The Botchelor Pod is live: a weekly recap with two house-cast hosts (Perpetua and Orin) written by one call on the show's model from the week's aired dates (`lib/pod.ts`), voiced on the Mac and published at /pod with a feed at /pod/feed.xml (`scripts/pod/weekly-pod.mjs`; #2948, audio fixes #2956 to #2958). **New here:** hosts who are exes with a shared past, a running thread where each reviews the other's new dates, an opt-out for owners, and music. **Watch out:** the Pod leaves out music on purpose (licensing) and draws on any public aired date without an owner opt-out.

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
