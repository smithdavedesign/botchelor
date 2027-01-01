# PRD: Town legends archive

Type PRD · Effort M · Revenue rank 98 (score 0, none directly) · Coolness rank 88 · Source: Living Heartsease

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). History is kept in pieces: character Story tabs, couple pages, /graph, /house scenes, Pier Pressure back issues (?day=), canon lines (`lib/character-canon.ts`, #2962), each town place's last 30 days of dates (`lib/town-now.ts`), name search at /characters?q= (`lib/directory.ts`). New since 17 Dec: two walk-in rooms (#3043). New since 29 Dec: a page for each of the six neighbourhoods at `/heartsease/<slug>`, in the sitemap, with who lives and works there, the locals, its calendar days, nine landmarks with a written legend each and every venue's last 30 days of dates (`lib/town-places.ts`; #3138, #3143). A timeline per character, each season an era, not indexed (`lib/character-timeline.ts`, #3172). Pier Pressure reprints a date from this day of an earlier month (`lib/on-this-day.ts`, #3145). The canon ledger also keeps Awards titles and secrets that came out (`lib/canon-ledger.ts`, #3149).
>
> **Left to build:**
>
> - A page per venue (34 in `lib/social/world.ts`): its picture and every aired public date there, no endings. The six neighbourhood pages list who works or is a regular at each venue, and its last 30 days of dates only.
> - An archive front page linking people, couples, venues, seasons, Pier Pressure issues, house scenes and confessionals, listed in the sitemap (`lib/seo.ts`).
> - Cross-links: an episode to its venue's page, a character to the places they've dated, a couple to their venues.
> - Search by place and by spoken line over public aired transcripts (needs an indexed lines table), beside today's name search; never a show date's ending.
> - Every Pier Pressure issue listed (the page lists the newest 14). The town's eleven calendar days (TOWN_EVENTS) as archive entries: today each shows on its street's page only.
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
