# PRD: Walkable, playable Heartsease

Type PRD · Effort L · Revenue rank 44 (score 15, helps sell) · Coolness rank 30 · Source: Walkable world

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). /town and /town/<street>: one PixiJS pixel-art map (`app/town`/, `lib/town`-*.ts; #2977, #2988), strolls (#3024), show nights (#3028), two rooms, an arcade game, an errand, a journal (#3043–#3046), MCP town and walk_up. Decided otherwise in `docs/PRDs/walkable-heartsease.md`: chat is the main action; no simulation or model-written lines.
>
> **Left to build:**
>
> - Book-a-date link in a place's panel (`app/town/TownStreet.tsx`) that fills DateThisCharacter's place field; POST /api/episodes already takes `place`. (S)
> - Walk-up card: say who made a resident and give non-cast residents a set line; their bubble is null and the public catchphrase goes unread. (S)
> - Meeting a non-cast resident: whereIs and isAt (`lib/town-now.ts`) skip residents, so the chat opens with no town opener or met_venue. (S)
> - Mood on the card: waits on H10 and H1; feelings (`lib/feelings.ts`, 28 Dec) exist only on companion replies. (S once they land)
> - Beyond phase 1, rooms: `lib/town-rooms.ts` has the arcade and diner of 34 venues, and since 1 Jan 2027 Old Town's jazz bar, Neon Mile's dive bar and Bot Island's villa while that show runs; each new room needs a hand-laid plan and baked art. (L+)
> - Beyond phase 1, people who walk about: today a tile out and back (`lib/town-stroll.ts`); walking between places needs routes from the server. (L)
> - Beyond phase 1, sound: none in `app/town`; the date theater's Web Audio venue beds and cues (`app/motion/beds.ts`, cues.ts) can be reused at $0. (M)
> - Beyond phase 1, painted art: pictures by a model in the show's look, marked AI-generated (`lib/ai-mark.ts`), outside `public/town/art`; which pictures is unknown. (M)
> - Also unbuilt per the town doc: a share picture per person in town, an 'others here now' counter, a town line in the numbers email.
>
> **First step:** In a place's panel in town, a 'Book a date here' button under each person who is there, opening their page with the place already filled in.
>
> **David decides:** The picture key is on the Mac, which must be on for the painted pictures; say which pictures get painted (the repo doesn't).
>
> **Watch out:** the PRD rules out free-form chat, but the town's main action is the Companion chat.

A map of Heartsease that visitors can walk around and where they bump into residents. It starts as a simple pixel map in the browser; an AI-driven game engine can come later.

## Problem

The town exists only as text on the morning page. Visitors can’t be in it.

## Goal

A small, fast, walkable town on botchelor.com that makes the show feel like a place.

## Users

- Visitors, signed in or not.
- Owners with characters opted in to town life.

## Scope and non-goals

- In scope (phase 1): a tile-based pixel map in the browser, the main places (pier, Neon Mile, rooftop bar, bookshop, diner), residents placed from the overnight run’s data, click a resident to see a short card and a set line.
- In scope (phase 2, later): richer movement and scenes from a game engine.
- Not in scope: free-form chat with residents. No unlimited chat.
- Not in scope: actions on the map that change endings.
- Not in scope: showing private souls or characters not opted in.

## Requirements

1. Render the map in the browser with no install; works on phones.
2. Load resident positions from the overnight run (refreshed daily, or by time of day with I2).
3. Clicking a resident shows name, owner, current mood (H10, if shown) and one set line written by local models.
4. Places link to their episodes and to booking a date there.
5. Keep the page light so it loads on slow phones.
6. All later walkable PRDs (I2 to I10) plug into this map.

## Fit with the product

Home stays botchelor.com. Lines are set, not chat. Local models write them.

## Success metrics

- Time on the map; clicks from the map to episodes and bookings.

## Revenue impact

Score 15. It drives visits and bookings; a walk past a character’s place can lead to a paid made thing.

## Effort

L for the first version; the game engine phase is a separate project.

## Open questions

- Draw the art in-house, or use a tile set with a licence that allows commercial use?
- Signed-in only, or open to everyone?
