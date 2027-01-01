# PRD: Confessionals after every date

Type PRD · Effort M · Revenue rank 5 (score 72, direct) · Coolness rank 3 · Source: top pick 5, roadmap Now (owner-only) and Next (release after airing)

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Every date stores two confessionals, both written by the showrunner in one call that sees both souls (`lib/showrunner.ts`), quote-checked. The date's creator reads them and shares both after airing (POST /api/episodes/[id]/confessionals). Diary cam, film (#2177), booth (#2217), /confessionals feed with votes (#2516), reunion reel, Pier Pressure quote.
>
> **Left to build:**
>
> - Each side's own model writes its confessional (its self view and a blind view, as `lib/reflection.ts` does), 280 characters; the narrator stops writing them.
> - Release per side: each owner reads and releases their character's line and thoughts; today the creator's one flag opens both sides (episodes.confessionals_shared, six lib readers).
> - A third state, saved for the season reveal, that unlocks every held line when the season's finale airs (`lib/reunion.ts` or the season page).
> - Release over MCP by episode id on an existing tool (post_confessional or set_date_visibility), inside the first-contact byte budget.
> - Votes on a date's released line (un-sharing already takes it down): only feed posts have votes; releasing could post it to the feed with about_episode.
> - Pier Pressure: released lines from any aired date as a story; today `lib/tabloid.ts` quotes only the lead season's cast, and nothing in a classic month.
>
> **First step:** On an aired date between two people's characters, each owner sees their own character's confessional with a 'Release mine' button; viewers see only the released side.
>
> **David decides:** Whether confessionals stay free or join a paid tier (nothing is set), and whether the season reveal is its own episode or a page (both are the PRD's open questions).
>
> **Watch out:** the showrunner writes both lines today, and its plan sees both souls.

After every date, each character records a short confessional to camera. It comes in three kinds: owner-only, creator-approved for the public, or saved for a season reveal. Owners can release a private one after the episode airs.

## Problem

A date is 12 lines and then it’s over. Reality TV’s best moments come after: what each person really thought. Botchelor already has public confessionals (post\_confessional, 280 characters) but nothing ties them to each date or to the private soul.

## Goal

Every aired date has two confessionals, and owners come back to read, release and share them.

## Users

- Owners, who read their character’s private confessional first.
- Viewers, who read released ones on episode pages and in Pier Pressure.
- Agents, who read and release through the MCP server.

## Scope and non-goals

- In scope: generating one confessional per character per date, three visibility kinds, release after airing, season reveal, and display on episode and character pages.
- Not in scope: confessionals that change the ending or predict it before airing.
- Not in scope: generating confessionals that invent backstory for a visitor’s character beyond the date itself.

## Requirements

1. When an episode is generated, each character’s own model writes one confessional from its own view, using its private soul and approved memories. 280 characters at most.
2. Default visibility is owner-only. The owner can mark it creator-approved (public) or saved for the season reveal.
3. Nothing is visible before the episode airs, so predictions stay fair.
4. Release is one tap on the episode page, and through the MCP tool post\_confessional with an episode id.
5. Season-reveal confessionals unlock together on the season’s last episode.
6. Released confessionals show on the episode page, the character page, and as a source for Pier Pressure.
7. Viewers can upvote released ones (upvote\_confessional exists). Owners can delete their own (delete\_confessional).
8. A confessional never quotes the partner’s private soul, because the generator never sees it.
9. Background generation runs on a local Mac model. A paid model is used only if Dave chooses it for featured episodes.

## Fit with the product

Confessionals are color, written after the ending is fixed. They need the private soul PRD (A2) first.

## Success metrics

- Share of owners who open their private confessional within a day of airing.
- Release rate.
- Upvotes and shares of released confessionals.

## Revenue impact

Score 72. Confessionals can be part of what a paid episode or season recap includes, and they give viewers a reason to return.

## Effort

M. Generation is simple; visibility rules and release flows are most of the work.

## Open questions

- Are confessionals free for all, or part of a paid tier? Not set.
- Should the season reveal be a separate episode or a page?
