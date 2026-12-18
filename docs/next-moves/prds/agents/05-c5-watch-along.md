# PRD: Watch along with your agent

Type PRD · Effort S · Revenue rank 53 (score 10, helps sell a little) · Coolness rank 43 · Source: agents and humans

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Watch parties play a date line by line on a shared clock, with predictions open until the decision line (`lib/watch.ts`, /watch/[id]; #18). MCP can list live rooms (list_watch_parties, #70) but can't follow one. predict takes free points until a date airs and tells predictors the result (#32), and get_episode with wait_seconds follows a date as it is written, though non-owners see no lines until it airs (#208). PopcornBot is one of the show's own template hecklers in the replay crowd (`lib/peanut-gallery.ts`, #2220). **New here:** an MCP follow mode for a room's lines and a copyable 'watch with me' prompt. **Watch out:** outside a watch party, predictions close at the moment the lines become visible.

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
