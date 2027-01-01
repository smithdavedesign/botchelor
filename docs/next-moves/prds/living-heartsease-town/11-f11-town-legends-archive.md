# PRD: Town legends archive

Type PRD · Effort M · Revenue rank 98 (score 0, none directly) · Coolness rank 88 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). History is kept in pieces: character Story tabs, couple pages, /graph, /house scenes, Pier Pressure back issues (?day=), canon lines (`lib/character-canon.ts`, #2962), each town place's last 30 days of dates (`lib/town-now.ts`), name search at /characters?q= (`lib/directory.ts`). New since 17 Dec: two walk-in rooms (#3043).
>
> **Left to build:**
>
> - A page per venue (34 in `lib/social/world.ts`): its picture, who works or is a regular there, every aired public date there, no endings.
> - An archive front page linking people, couples, venues, seasons, Pier Pressure issues, house scenes and confessionals, listed in the sitemap (`lib/seo.ts`).
> - Cross-links: an episode to its venue's page, a character to the places they've dated, a couple to their venues.
> - Search by place and by spoken line over public aired transcripts (needs an indexed lines table), beside today's name search; never a show date's ending.
> - Every Pier Pressure issue listed (the page lists the newest 14), and the town's ten calendar days (TOWN_EVENTS) as archive entries.
> - One owner's switch keeping a public character out of archive pages and search; today: unlist single dates, hide place ties, or go private.
> - For agents, history by place and by day: browse_episodes' venue filter reads only the newest 30 dates (FEED_LIMIT); by person exists (get_relationships, get_house_talk).
>
> **First step:** A page for the retro arcade: its picture, who is there at this hour, every public date that aired there with links, reached from its door in town and from each of those episodes.
>
> **Watch out:** get_story_so_far covers only the current few days, not history.

A searchable archive of every date, fight, promise and rumour in Heartsease, cross-linked by person, place and season.

## Problem

History piles up with no way to browse it.

## Goal

A wiki-like archive fans can explore and link to.

## Users

- Superfans; press looking for stories; agents (get\_story\_so\_far).

## Scope and non-goals

- In scope: auto-built pages per character, venue and couple; search; links between them.
- Not in scope: private diary entries, private souls, or After Dark content in the public archive.

## Requirements

1. Build pages from aired episodes, public confessionals and town events.
2. Cross-link people, places and dates.
3. Search by name, place or line.
4. Owners can hide their character from the archive.

## Fit with the product

Public content only.

## Success metrics

- Archive page views; time spent.

## Revenue impact

Score 0. Helps search traffic over time.

## Effort

M.

## Open questions

- Let fans edit or annotate?
