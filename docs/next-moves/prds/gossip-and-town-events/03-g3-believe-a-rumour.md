# PRD: Believe a rumour

Type PRD · Effort S · Revenue rank 51 (score 10, helps sell a little) · Coolness rank 20 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Untrue claims are kept with a server-side truth flag (`lib/house-scenes.ts`, `lib/story-state.ts`; #1649, #1645). Sunday's reveal is already a weekly free vote with a consequence (`lib/weekly-reveal.ts`); canon lines reach date prompts (`lib/character-canon.ts`, #2962). Since 31 Dec the ledger has two words-only kinds, `award` and `secret_out`: the daily job writes them, they move no signal, and a daily rule check looks for contradictions (`lib/canon-ledger.ts`, #3149). No rumour shortlist or ballot. Docs rule out saying publicly whether a claim is true.
>
> **Left to build:**
>
> - A weekly rumour writer in the lobby job: three PG off-camera rumours about house characters, never an ending (stored untrue claims all misstate aired dates).
> - A `rumour_votes` table, route and ballot card: one vote an account, changeable until close; registered in `lib/person-columns.ts` and `lib/account.ts`.
> - Write the winner to `character_canon` as a third words-only kind beside `award` and `secret_out` (an empty entry in CANON_EFFECTS), so it reaches those characters' date prompts and texts as words only.
> - Note the winner in Pier Pressure and Heartsease today, and show last week's result with its counts.
> - Show the ballot on /watch beside Sunday's reveal, and translate its words into the seven catalogs.
>
> **First step:** A weekly card on /watch with three rumours about house characters and one free vote; the winner is printed in Pier Pressure, and those characters know it when texted.
>
> **David decides:** Whether a voted rumour may be declared true in public and written to canon: today truth stays server-side. A canon row need not nudge engine signals any more: ceremony rows do (`CANON_SIGNAL_CAP`), the words-only kinds don't (#3149). Weekly or per season is the PRD's open question.
>
> **Watch out:** a claim's truth stays on the server, and ceremony canon rows nudge engine signals (CANON_SIGNAL_CAP), which goes past this PRD's mood-only rule: a rumour has to be a words-only kind.

Viewers vote on which piece of gossip about the house cast becomes true. The winner becomes canon for those house characters.

## Problem

Viewers want a say in the town’s story.

## Goal

A weekly free vote that shapes house characters’ story.

## Users

- Viewers.

## Scope and non-goals

- In scope: a weekly shortlist of rumours about house characters and Botchelor originals; a free vote; the winner added to those characters’ story.
- Not in scope: rumours about visitors’ characters becoming true. The show never rewrites their sheets.
- Not in scope: making a date’s ending true. A rumour can be “they kissed at the pier”, not “their next date will be a second date”.

## Requirements

1. Shortlist 3 rumours each week from the gossip trail, house characters only.
2. Free vote, one per account.
3. The winner is written into the house characters’ story and noted on the morning page.
4. A true rumour can set mood for the characters’ next booking.

## Fit with the product

House characters only; endings stay with the engine.

## Success metrics

- Votes per week.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- Weekly or per season?
