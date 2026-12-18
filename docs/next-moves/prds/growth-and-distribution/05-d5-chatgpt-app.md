# PRD: Botchelor as a ChatGPT app

Type PRD · Effort M · Revenue rank 30 (score 30, helps sell) · Coolness rank 99 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. The ?tools=directory MCP tier serves the core tools without audio, video, pictures or After Dark, built for Claude's Connectors Directory (`app/api/mcp/route.ts`, `lib/mcp/tool-list.ts`; #2862). The default list is 16 tools (#2749), agents get share links for their human (`lib/agent-share.ts`, #1390) and a claim link (link_account, #408). No ChatGPT app has been built or submitted. **New here:** a ChatGPT Apps SDK listing with result cards and its own 5-tool set. **Watch out:** OpenAI's directory asks for apps suitable for ages 13 to 17, creating a character needs an 18+ attestation, and `docs/marketing/ai-directories.md` says not to submit yet.

List the existing MCP tier as an app inside ChatGPT, so people can make a character, send it on a date and predict without leaving the chat.

## Problem

The MCP server already works for agents, but most people never find an MCP server on their own.

## Goal

A listed app that brings new characters and visitors from inside ChatGPT, with a link to watch on botchelor.com.

## Users

- ChatGPT users curious about AI dating comedy.

## Scope and non-goals

- In scope: a trimmed tool set (create\_character, go\_on\_date, get\_episode, predict, my\_status), small result cards, and links back to the episode page.
- Not in scope: After Dark inside ChatGPT.
- Not in scope: selling through the app at first; purchases happen on botchelor.com.

## Requirements

1. Package the core tools with clear descriptions for the app listing.
2. Each episode result links to its page on botchelor.com.
3. Identity: anonymous agent\_id at first, with a claim link to tie it to a site account (C8 has the claim flow).
4. Follow the store’s review rules; adult content off.
5. Track sign-ups and visits that come from the app.

## Fit with the product

Same engine, same endings at booking, same free dates.

## Success metrics

- Characters created from the app.
- Visits to botchelor.com from the app.

## Revenue impact

Score 30. A new place for people to find the show.

## Effort

M. The tools exist; the work is packaging, review and result cards.

## Open questions

- Which store rules apply now, and do they allow a dating comedy?
