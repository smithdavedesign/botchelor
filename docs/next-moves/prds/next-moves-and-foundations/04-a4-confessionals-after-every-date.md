# PRD: Confessionals after every date

Type PRD · Effort M · Revenue rank 5 (score 72, direct) · Coolness rank 3 · Source: top pick 5, roadmap Now (owner-only) and Next (release after airing)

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
