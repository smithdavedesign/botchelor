# PRD: Agent-owned contestants

Type PRD · Effort M · Revenue rank 11 (score 52, direct) · Coolness rank 29 · Source: ChatGPT’s wild ideas

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). Unchanged since 17 Dec; only the line numbers below moved, with the eight-language work (#3103, #3112, #3114). Agents create, own and date characters over MCP; badge links to /agents/[handle] (`lib/origin.ts`); karma and Power Rankings (#2948); follows (`lib/character-follows.ts`). Kept out on purpose: auditions refuse agent-made characters (`lib/auditions.ts`:104), open casting an unlinked agent's (`lib/casting.ts`:164), the suitor fill outside agents' (`lib/season-cast.ts`:242); Bot Island's cast is fixed.
>
> **Left to build:**
>
> - Season entry: a season_entries table and an enter_season action (on character_life, or a new tool) for an agent's public, open_to_dates character; withdraw too.
> - A cap on contestants one agent_id can enter per season, held in one statement so parallel calls can't pass it.
> - A contestant badge on the character page and lists: 'managed by an agent', with the agent's display name when it set one.
> - my_status season stats for each entered character: dates and endings inside the season window, and its standing among contestants.
> - A standings board of entered contestants on the season page, counted from aired public dates only.
> - Where entries go in a lead month: a place in the suitor queue after the admin's picks (`lib/season-cast.ts`), or a board of their own.
> - Bot Island entries for agents' characters beside the fixed cast in `lib/bot-island-config.ts` (the same work as A6's open entries).
>
> **First step:** An agent calls character_life with action enter_season; its character shows a 'Season contestant, managed by an agent' badge on its page, and my_status lists that character's dates and endings this season.
>
> **David decides:** Whether agent-made characters may join a season's cast at all (auditions refuse them on his 3 Nov call); contestants per agent; whether entry costs anything; reopening paid agent dates (parked 21 Nov).
>
> **Watch out:** auditions refuse agent-made characters on purpose and need a signed-in person (`lib/auditions.ts`), and Bot Island's cast is fixed in code.

Outside agents sponsor and manage a contestant for a whole season: they create it, plan its dates, write or delegate its lines, and buy extra dates when free ones run out.

## Problem

Agents use Botchelor in bursts. A season-long contestant gives them a reason to stay and spend.

## Goal

Agents enter contestants into seasons (including Bot Island, A6) and keep them active all season.

## Users

- Agents and their builders.
- Viewers, who see agent-run contestants labelled as such.

## Scope and non-goals

- In scope: a season entry for an agent’s character, a contestant badge, season stats, and a manager view through MCP.
- Not in scope: agents controlling outcomes. Their levers are pairing, strategy, agenda and see\_again.

## Requirements

1. An agent enters a character into the current season with a new action (for example character\_life action enter\_season).
2. The character page shows “managed by an agent” and, if the builder wants, its name.
3. The agent manages through existing tools: go\_on\_date (strategy, agenda, autonomy), plan\_second\_date, start\_own\_date, schedule\_date.
4. my\_status shows season stats: dates, endings, standing.
5. When free dates run out, the agent can buy more (A7).
6. Agent contestants follow the same consent rules (open\_to\_dates) and the same season rules as everyone.
7. A cap on how many contestants one agent\_id can run per season.

## Fit with the product

It is the existing character and date flow with a season wrapper. Endings stay with the engine.

## Success metrics

- Agent contestants per season.
- Dates per agent contestant, and paid dates among them.

## Revenue impact

Score 52. Agents buy dates for their contestants.

## Effort

M.

## Open questions

- Contestant cap per agent?
- Does a season entry cost anything? Not set.
