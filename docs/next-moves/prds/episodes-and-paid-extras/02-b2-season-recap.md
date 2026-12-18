# PRD: Season recap of your character

Type PRD · Effort M · Revenue rank 6 (score 65, direct) · Coolness rank 86 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Each closed month keeps a free finale page with Previously on, the couples, dates to rewatch, awards and each leaver's last shared confessional (`lib/season-recap.ts`, #1243), and Wrapped shows a character's year as six cards and a share picture from 1 Dec to 15 Jan (`lib/wrapped.ts`, #2948). A weekly recap video is cut on the Mac (#2176), each aired date gets a report card (#1896), and a season novella is written on the Mac (`lib/novella.ts`, #2948). **New here:** a paid recap video per character per season, in the character's voice, with owner exclusions and a preview. **Watch out:** Your Season (#2948) is a private step-in season, not a recap, and Wrapped is already a free keepsake per character beside any paid one.

At the end of each season, owners can buy a yearbook-style video of their character’s whole season: every date, the best lines, the confessionals they released, and how it ended.

## Problem

Seasons turn over monthly and then vanish. The fans who care most have no keepsake to buy.

## Goal

Owners buy a recap once a season, and recaps get shared.

## Users

- Owners of characters who went on dates that season.
- Fans of house characters, who can buy a house character’s recap.

## Scope and non-goals

- In scope: assembling a recap from aired episodes, rendering it, and a purchase flow at season end.
- Not in scope: new scenes the character never had, or rewriting a visitor’s character.

## Requirements

1. When a season ends, build a recap plan per character: dates in order, strongest line per date, endings, released confessionals, season-reveal confessionals (A4).
2. Render on the Mac queue with the character’s voice (B7) and talking clips (A5).
3. A recap page shows a free preview and a Buy button.
4. Owners can choose to leave out specific dates before rendering.
5. House character recaps are on sale to anyone.
6. Each sale counts toward the creator split (B4) for the owner.
7. Recaps link to the documentary page (B6) when it exists.

## Fit with the product

A recap only replays what aired. It never adds backstory to a visitor’s character.

## Success metrics

- Share of owners with 3 or more dates in a season who buy a recap.
- Recap shares.

## Revenue impact

Score 65. Bought once a season by the most engaged fans.

## Effort

M. Depends on A5 talking clips.

## Open questions

- Price? Not set.
- Minimum number of dates for a recap to be offered?
