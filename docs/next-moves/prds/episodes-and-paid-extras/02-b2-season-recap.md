# PRD: Season recap of your character

Type PRD · Effort M · Revenue rank 6 (score 65, direct) · Coolness rank 86 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Free keepsakes: a closed season's finale page (`lib/season-recap.ts` #1243), Wrapped per character per year, six cards and a share picture (`lib/wrapped.ts` #2948), per-season credits (`lib/profile/credits.ts`), a weekly recap video cut on the Mac (`scripts/clips/weekly-recap.mjs` #2176). Since 30 Dec a closed season also plays through in order: a lead season by its weeks, any other as up to ten numbered episodes cut from its couples' dates, each date told in beats with its own lines, its takes to camera and its ending, the finale folded under them (`lib/season-guide.ts`; #3115, #3118, #3130): per season, not per character, free and not a video. A character's timeline lists each season it was in with how many dates aired, not the dates (`lib/character-timeline.ts`, #3172). No per-character season video, recap page, preview, exclusions or purchase.
>
> **Left to build:**
>
> - Recap plan per character per closed season: aired public dates in order, each date's best line and ending, the confessionals its owner shared. `guideEpisode` (`lib/season-guide.ts`) builds such beats for a season's episode, not for one character.
> - Edit list and Mac render from that plan, reusing weekly-recap.mjs recapEdl and episode-cut.mjs renderCut; an upload route and storage like week_recaps.
> - The character's own voice in the recap: clips speak Kokoro voices picked by pronouns and ignore extras.voice (B7).
> - Recap page per character and season with a free preview and a Buy button; SKU, Payment Link and purchase row shared with B1.
> - Owner's screen to leave out named dates before the render is queued.
> - Who may buy: the owner for a visitor's character, anyone for a house character; the sale row keeps the character id for B4.
> - Season-end offer: a notice to owners whose character had enough aired dates that season (the minimum is an open question).
> - Link from the recap to the documentary page once B6 exists.
>
> **First step:** A character's season as a free page (dates in order, each one's best line, shared confessionals), linked from its credits; the video and the Buy button come after.
>
> **David decides:** The price (not set). The fewest dates a character needs for a recap to be offered. A Stripe Payment Link for the SKU. The Mac kept on to render.
>
> **Watch out:** Your Season (#2948) is a private step-in season, not a recap, and Wrapped is already a free keepsake per character beside any paid one.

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
