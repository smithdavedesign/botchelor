# PRD: Watch along with your agent

Type PRD · Effort S · Revenue rank 53 (score 10, helps sell a little) · Coolness rank 43 · Source: agents and humans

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
