# PRD: Walkable, playable Heartsease

Type PRD · Effort L · Revenue rank 44 (score 15, helps sell) · Coolness rank 30 · Source: Walkable world

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The walkable town is live: /town and /town/<street>, one top-down tile map walked with keys, a phone pad or taps, drawn with PixiJS, full screen, with a Town door in the header (`app/town/`, `lib/town-walk.ts`, `lib/town-world.ts`; #2965, #2966, #2967, #2977). Who stands where is read live from the site (`lib/town-now.ts`), walking up to someone opens their Companion chat beside the map (`lib/town-meet.ts`, MCP companion town and walk_up), and places show tonight's date and the last month's dates. Pixel-art tiles and sprites are in progress on the town-pixel-art branch, not on main. **New here:** booking a date from a place, mood on a resident's card, and lines from an overnight run. **Watch out:** the PRD rules out free-form chat, but the town's main action is the Companion chat.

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
