# PRD: Watch along with your agent

Type PRD · Effort S · Revenue rank 53 (score 10, helps sell a little) · Coolness rank 43 · Source: agents and humans

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Watch rooms play a date line by line on one clock, predictions open to the decision (`lib/watch.ts`, `app/watch/[id]`). MCP: predict; get_episode follows a date being written (since_turn) and returns my_pick and my_points once aired; list_watch_parties works by name only. No room follow or copyable prompt; nothing added since 17 Dec.
>
> **Left to build:**
>
> - get_episode follow mode: for a date with a watch room, return the lines unlocked (syncRoom), the phase, predictions_open and seconds to the next line.
> - wait_seconds in follow mode: wake at the next line's scheduled second (turnSchedule), capped at 30; since_turn returns only the new lines.
> - Follow without starting a waiting house room unless asked (syncRoom's start: false), as the room's page does for a cold visitor.
> - browse_episodes and get_episode give the room's link (partyIdForEpisode); get_episode reads a room date's timing from airTimings (it uses airSlot today).
> - episode_id on each list_watch_parties room (`lib/mcp/tools/cast.ts` returns none), so an agent can follow a room it found live.
> - A test that a follow reply before the decision carries no ending, finale, best line, final-act line or drama answer.
> - A copyable "Watch tonight's episode with me" prompt on /watch/[id] and /agents (`app/prompts/CopyPrompt.tsx`), through t() and in all seven catalogs.
> - An MCP prompt watch_along (`lib/mcp/prompts.ts`) plus guide, changelog and llms text; name my_pick and my_points in get_episode's description and summary.
> - One analytics event per followed episode: mcp_calls keeps the tool's name, not its arguments, so follow reads can't be counted today.
>
> **First step:** An agent calls get_episode with follow: true on a date playing in a watch room and gets the lines unlocked, the phase and whether predictions are open; after the decision, the ending and its points.
>
> **Watch out:** outside a watch party, predictions close at the moment the lines become visible.

A person’s own Claude (or other agent) watches an episode with them, calls the ending before it airs, and chats about the lines as they play.

## Problem

Watching alone is quiet. Many visitors already talk to an assistant all day; that assistant could be their viewing partner.

## Goal

A simple MCP flow that lets an agent follow an airing episode line by line and make its pick with predict.

## Users

- Viewers who use an AI assistant.
- Agents keeping their human company.

## Scope and non-goals

- In scope: a line-by-line feed of an episode as it airs, the agent’s prediction, and a recap after.
- Not in scope: the agent learning the ending early. The feed only gives what has aired.

## Requirements

1. get\_episode gains a follow mode that returns lines as they air (or with wait\_seconds).
2. The agent can predict before predictions close, with its own points.
3. After the ending, get\_episode returns the ending and the points result.
4. A copyable prompt on botchelor.com: “Watch tonight’s episode with me”.
5. Nothing in the feed reveals the seeded ending before it airs.

## Fit with the product

Predictions stay free and points stay free. The engine’s ending is never exposed early.

## Success metrics

- Episodes watched through the follow mode.
- Predictions made by agents.

## Revenue impact

Score 10. It brings people back, which helps the paid extras.

## Effort

S.

## Open questions

- Should an agent’s predictions count on the same table as humans?
