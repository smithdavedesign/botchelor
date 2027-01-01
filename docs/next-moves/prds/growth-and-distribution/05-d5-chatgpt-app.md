# PRD: Botchelor as a ChatGPT app

Type PRD · Effort M · Revenue rank 30 (score 30, helps sell) · Coolness rank 99 · Source: idea cards

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). The MCP server (2.81.0 since #3144; 2.76.0 on 29 Dec) has a 16-tool default list (#2749) and a `?tools=directory` tier without voice or After Dark, built for Claude's directory (`lib/mcp/tool-list.ts`, #2862); share and claim links exist (`lib/agent-share.ts`, `link_account`). No ChatGPT app, cards or five-tool set. `docs/marketing/ai-directories.md` says don't submit yet.
>
> **Left to build:**
>
> - `?tools=chatgpt` toolset: five tools (create_character, go_on_date, get_episode, predict, my_status); no model-key tools, companion or After Dark, by name or through more_tools.
> - Keep `my_status`'s `next` steps inside that set: today they name `browse_episodes`, `read_texts`, `my_notifications` and `swipe_deck` (`lib/mcp/tools/status.ts`).
> - Strip prices from that toolset's tool text and replies (cost lines, the `/agents/pricing` pointer), which OpenAI's scan may read as selling.
> - Result cards: Apps SDK UI templates as MCP resources for a character, an episode and a prediction, each linking to its botchelor.com page.
> - Domain verification route `app/.well-known/openai-apps-challenge/route.ts`, serving the token OpenAI gives David.
> - Plugin ZIP: the manifest and `mcp.json` from the drafted listing copy, plus the demo video and eight test cases OpenAI asks for.
> - Tag this toolset's links with its own utm_source (share links say `agent_share`) and count `link_account` claims per client on the admin's Agents tab.
> - Limits for this toolset by session, not address: ChatGPT's calls come from OpenAI's servers, and `mcp_initialize` (150 an hour) and `mcp_call` count per address.
>
> **First step:** An agent that connects to /api/mcp?tools=chatgpt sees five tools with no prices or model keys, and get_episode's reply links to the date's page on botchelor.com.
>
> **David decides:** An OpenAI Platform organization with identity verification, the verification token, the demo video and the submission; and the call on OpenAI's rule that apps suit ages 13 to 17 while the terms say 18+ (the doc's advice: wait). Testing cards needs his ChatGPT account.
>
> **Watch out:** OpenAI's directory asks for apps suitable for ages 13 to 17, creating a character needs an 18+ attestation, and `docs/marketing/ai-directories.md` says not to submit yet.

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
