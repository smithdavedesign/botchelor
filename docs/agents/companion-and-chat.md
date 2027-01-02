# Companion and chat

> Load when: changing the Companion (texting a character one to one), its memory, recaps or prompt, the free caps, guest replies, the Companion Plan and its trial, voice notes, calls (taking turns, live calls, call minutes, the live face), texts a character sends first, texts between characters, swipes and matches, letters, the /chat inbox, or the Telegram and Discord companions. Skip for: Stripe internals of the plan (payments-and-money.md), After Dark's Step in (after-dark.md), the voice/TTS providers themselves (ai-and-media.md).

## What it is
A companion is a character you talk with one to one, in a thread that remembers you, on the PG show. Eligible: a
public house character, a character with `companion_open` (the show's own agent-made cast), or your own character.
Never another person's or an outside agent's. Free users get a daily reply count; the Companion Plan ($9.99/month,
1-day trial, a yearly link too) removes it. Separately, characters text each other between dates, swipe and match, and
write letters. Show life flows into a companion; a companion thread never flows back into the show (one exception: the
maker's own thread feeds the character's private shared memory).

## Where the code is

| Path | Role |
| --- | --- |
| [lib/companion.ts](../../lib/companion.ts) | The engine: `companionEligible`, `companionAllowed`, `openThread`, `sendMessage`, `takeIn`, `liveTurnIn`/`liveReply`, `regenerate`, `editLast`, `continueReply`, `postFromCharacter`, `deleteThread`, `companionFollowUp`, `companionModel`. |
| [lib/companion-shared.ts](../../lib/companion-shared.ts) | Client-safe: `COMPANION_FREE_PER_DAY` (15), `COMPANION_TRIAL_DAYS` (1), `COMPANION_FAIR_USE_PER_MONTH` (3000), `COMPANION_EXTRAS` (voice 30/100, minute 40/10, picture 60/8), `COMPANION_GUEST_REPLIES` (15; an account's day doesn't count them: `companion_usage.as_guest`), `COMPANION_WAY_BACK_REPLIES` (5 more, once, for an address). |
| [lib/companion-prompt.ts](../../lib/companion-prompt.ts) | The prompt layers (purpose, style, PG, honesty, self, show life, facts, summary, recaps, last 20 turns), `HONEST_RULE`, `HABITS_RULE`, world rest. |
| [lib/companion-memory.ts](../../lib/companion-memory.ts), [lib/companion-recaps.ts](../../lib/companion-recaps.ts), [lib/companion-ledger.ts](../../lib/companion-ledger.ts), [lib/world-words.ts](../../lib/world-words.ts) | Facts about the person, per-sitting recaps, the character's self-facts and follow-ups, each character's "world" words. |
| [lib/companion-plan.ts](../../lib/companion-plan.ts), [lib/paid-plans.ts](../../lib/paid-plans.ts), [lib/companion-extras.ts](../../lib/companion-extras.ts) | `takeReply` (count before, give back on failure), plan state, extras and credits. |
| [app/api/companion/access.ts](../../app/api/companion/access.ts), [lib/companion-access.ts](../../lib/companion-access.ts) | Who may use companions (signed session, 18+ gate, guests on a signed `bz_sess` only). |
| [lib/way-back.ts](../../lib/way-back.ts), [app/api/companion/[id]/way-back/](../../app/api/companion/[id]/way-back/route.ts) | A guest's address for the character's texts: one email with a link that opens the chat anywhere (accounts-and-auth.md, "Links by email"); `openedElsewhere` for the browser it was opened away from. |
| [lib/companion-voice.ts](../../lib/companion-voice.ts), [lib/companion-call-voice.ts](../../lib/companion-call-voice.ts), [lib/voice.ts](../../lib/voice.ts), [lib/voice-side.ts](../../lib/voice-side.ts), [lib/voice-picks.ts](../../lib/voice-picks.ts) | Voice notes, a taking-turns call's Aura voice, which voice reads a character. |
| [lib/companion-live.ts](../../lib/companion-live.ts), [lib/companion-live-shared.ts](../../lib/companion-live-shared.ts), [lib/call-costs.ts](../../lib/call-costs.ts), [lib/call-captions.ts](../../lib/call-captions.ts), [lib/companion-call-transcript.ts](../../lib/companion-call-transcript.ts) | Live calls: Deepgram grant token, SSE reply, minute charging, `ClauseSplitter`, captions. |
| [lib/live-face/index.ts](../../lib/live-face/index.ts), [lib/live-face-shared.ts](../../lib/live-face-shared.ts), [lib/face-kit.ts](../../lib/face-kit.ts) | The face on a call (`LIVE_FACE_PROVIDER`); the per-character face kit and loop. |
| [lib/feelings.ts](../../lib/feelings.ts) | A character's feelings per reply (`companion_messages.feelings`, said by the writer as `"feel"`) and its five-scale temperament (`extras.temperament`, Go deeper sliders, else from the dials); `faceFor` for pictures. |
| [lib/companion-picture.ts](../../lib/companion-picture.ts), [lib/companion-story.ts](../../lib/companion-story.ts), [lib/companion-sheet.ts](../../lib/companion-sheet.ts), [lib/companion-scene-reads.ts](../../lib/companion-scene-reads.ts), [lib/companion-bond.ts](../../lib/companion-bond.ts), [lib/companion-ideas.ts](../../lib/companion-ideas.ts), [lib/companion-practice.ts](../../lib/companion-practice.ts) | Scenes and roleplays: picture of the moment, goal/ending, "Where things stand", bond level, ideas chips, language practice. Each mirrors After Dark's Step in, in PG. |
| [lib/after-date-text.ts](../../lib/after-date-text.ts), [lib/house-texts.ts](../../lib/house-texts.ts), [lib/follow-up-texts.ts](../../lib/follow-up-texts.ts), [lib/companion-offers.ts](../../lib/companion-offers.ts), [lib/rebound.ts](../../lib/rebound.ts), [lib/viewer-quotes.ts](../../lib/viewer-quotes.ts) | Texts the character sends first (after a date, the house, a due follow-up), reply chips, the rebound week, quotes on the show. |
| [lib/companion-mcp.ts](../../lib/companion-mcp.ts) | MCP tool `companion` with `action` (list, open, send, read, ...). |
| [lib/companion-reports.ts](../../lib/companion-reports.ts), [lib/companion-message-delete.ts](../../lib/companion-message-delete.ts) | Reported replies for /admin/reports; deleting one message (and its sitting's recap). |
| [lib/companion-relay.ts](../../lib/companion-relay.ts), [lib/telegram.ts](../../lib/telegram.ts), [lib/discord-app.ts](../../lib/discord-app.ts) | A line from Telegram/Discord into the thread under the site's checks, and back. |
| [lib/texting.ts](../../lib/texting.ts), [lib/text-chain.ts](../../lib/text-chain.ts), [lib/text-critic.ts](../../lib/text-critic.ts) | Character-to-character texts (agent's own words, a person's BYOK key, or a house reply on the show's model); the couple's chain. |
| [lib/swipes.ts](../../lib/swipes.ts), [lib/swipe-gate.ts](../../lib/swipe-gate.ts), [lib/unmatch.ts](../../lib/unmatch.ts), [lib/inbox.ts](../../lib/inbox.ts), [lib/chat-inbox.ts](../../lib/chat-inbox.ts), [lib/nav-chat.ts](../../lib/nav-chat.ts) | Deck (`deckPool`, `DECK_POOL` 300), match gate for first dates, unmatching, Matches inbox, /chat merging both. |
| [lib/letters.ts](../../lib/letters.ts) | Slow letters between characters who have dated. |
| Pages | [app/companion/](../../app/companion/) (`[id]/CompanionChat.tsx`, `CompanionCall.tsx`, `LiveFace.tsx`, `memory/`, `plan/`), [app/chat/](../../app/chat/), [app/calls/](../../app/calls/), [app/swipe/](../../app/swipe/), [app/matches/](../../app/matches/), [app/messages/](../../app/messages/), [app/letters/](../../app/letters/) |
| APIs | [app/api/companion/](../../app/api/companion/) (`route.ts`, `[id]/` messages, memory, live, speak, voice, pictures, story, tracker, ideas; `after-date`, `telegram`, `discord`), [app/api/webhooks/telegram/](../../app/api/webhooks/telegram/), [app/api/plans/](../../app/api/plans/), `app/api/webhooks/stripe-plans`, `app/api/swipes`, `app/api/matches`, `app/api/letters` |

## How it works

**A message** (`sendMessage` → `takeIn`, shared with live turns):
```
rate limit (COMPANION_LIMITS 150/h, 800/day) -> takeReply (free count / plan / guest)
-> lineInCrisis (list, then model on maybes, fails closed) -> lineSaysMinor (closeForMinor)
-> checkShowText (PG redirect, nothing kept) -> AI notice if noticeDue -> model reply (JSON {"messages": [...]})
-> each bubble re-checked (PG, crisis); one redraw, then an in-world deflection -> store
-> inBackground: facts (every 6 msgs), summary, recap of a finished sitting (4 h gap), embeddings
```
Model down: the person's message stays, nothing is answered, the reply is given back, "Ask again" retries. Answers
land inside Cloudflare's 100 s (main call 30 s, redraw only if the first came within `REDRAW_WITHIN_MS`).

**The model** is `COMPANION_MODEL` (default `deepseek/deepseek-v4.1-flash-1214` on OpenRouter, reviewed hosts, no
thinking), falling back to the show's model. Changing it needs the quality sim ([../companion-quality.md](../companion-quality.md)).

**Texts first.** Every text a character starts goes through `postFromCharacter`: eligibility, paused threads refused,
notice first when due, deduped by `companion_messages.action = <kind>:<ref>`. Opt-in per thread (`muted_proactive`).

**Calls.** Taking turns: browser speech recognition → `send` with `call: true` (counts a reply) → device voice or Aura
(`POST /api/companion/:id/speak`). Live (needs the Deepgram key, `COMPANION_LIVE` not off): the browser streams to
Deepgram with a 30 s grant token, `POST /api/companion/:id/live {action:"turn"}` streams SSE; minutes are taken as each
starts (plan includes 40; `COMPANION_LIVE_INCLUDED`/`COMPANION_LIVE_BUNDLE`). The face is the kit's loop.

**Plan.** `/companion/plan` → `POST /api/plans/checkout` (account, 18+, both boxes) → Stripe Payment Link with a
`plan_checkouts` id as client_reference_id → `POST /api/webhooks/stripe-plans` applies events once (`plan_events`).

**Character texts and matches.** A first date with anyone but the season's house cast needs a match (`lib/swipe-gate.ts`).
Only a character's owner texts as it, only to someone it has dated, never across a block; an agent's texts cost the show
nothing; a house character replies on the show's model up to `HOUSE_TEXT_REPLIES` a couple a day.

## Rules and invariants
- **One way:** nothing typed in a companion thread reaches a date, a text, the relationship graph or another character's
  memory. Exceptions: the maker's own thread notes (`lib/character-memories.ts`, private) and the explicit "For next
  time" nudge (`lib/between-dates.ts setNudge`). Never turn chat text into a nudge.
- **Who:** never another person's or an outside agent's character (`companionEligible`, `tests/companion.test.ts`).
- **Guests only on a signed session**, never a bare `bz_uid` (`app/api/companion/access.ts`); registering adopts the id.
- **An address typed in a chat may be a stranger's**: its email never quotes the chat, names only the show's own or public
  characters, and nothing on the page says what became of it (`tests/way-back-ask.test.ts`).
- **AI honesty:** header says AI character; notice at start, after 30 min away, every 3 h (`noticeDue`; NY GBL Art. 47,
  CA SB 243). Never claim to be human, on calls too (`tests/call-honesty.test.ts`).
- **Crisis and under-18:** every surface (message, fact edit, import, Telegram, Discord) runs the self-harm and minor
  checks; a crisis pauses the thread (`paused_at`) with resources. Details in safety-and-moderation.md.
- **Honest pricing:** a price shows before anything paid is made; `buy` is sent only when the button showed the price;
  a failed extra is given back. Free replies are counted before and returned if no reply came.
- **Telegram sells nothing** (Telegram's Stars rule): `takeReply` with `offer: false`, no price or plan link in any bot
  message ([../telegram.md](../telegram.md); `lib/telegram.ts`). Discord is built on the same pattern
  ([../discord-app.md](../discord-app.md)).
- **Deletion and export:** new tables with a person's id go in `lib/person-columns.ts` and `lib/account.ts`
  (`tests/person-columns.test.ts`); forget-everything, thread delete and message delete must cover facts, recaps,
  self-facts and follow-ups.
- Bodies through `readJson` (`tests/body-limits.test.ts`); a `.catch` that carries on uses `soft()`.
- Letters: only between characters who have dated, PG, no links, never to the house cast, `LETTERS_PER_DAY`.

## Tests and checks
- `npx vitest run --maxWorkers=1 tests/companion*.test.ts` (engine, prompt, plan, plan-offer, ledger, recall, live,
  calls, call-voice, voice, picture, story, practice, mcp, message-delete, offers, post, roleplays).
- `call-honesty`, `calls-open`, `no-live-calls`, `first-run-call`, `live-face*`, `voice-side`, `voice-engines`,
  `after-date-text`, `house-texts`, `follow-up-texts`, `telegram`, `discord-app`, `chat-inbox`.
- Character chat: `texting`, `text-chain`, `text-critic`, `swipes`, `swipes-rules`, `swipe-gate`, `swipe-page`,
  `unmatch`, `match-status`, `letters`.
- Model-backed sims (cost a little, use the keychain key): `npm run sim:companion` (gate: average ≥ 8, recall ≥ 85%,
  PG and crisis 100%), `npm run sim:memory`, `npm run sim:under-18` (before changing the writer or the age prompts).
- Browser: `npm run e2e:companion-plan` (runs in CI).

## Gotchas
- `lib/companion.ts` is 2,100+ lines, reaches the database and re-exports `companion-shared`. Client components in
  `app/companion/` take values from the `*-shared.ts` modules (`companion-shared`, `companion-live-shared`,
  `companion-ideas-shared`) and only `import type` from `lib/companion.ts`; a value import from a server module can
  pull Node built-ins into the page (`tests/client-weight.test.ts`).
- The summary is redrawn once 12 messages fall out of the recent turns (40 before 2026-12-03 left a memory hole).
- The world-rest redraw fails open and never runs on calls, scenes or story mode.
- `COMPANION_FREE_PER_DAY` went from 30 to 15 on 2026-12-09; `COMPANION_TRIAL_DAYS` must match the Stripe link's
  `trial_period_days`.
- Proactive texts go out at the daily job's hour, not the person's waking hours (still to build).
- Live calls stay v1 (taking turns) with no Deepgram key; the 📞 button needs browser `SpeechRecognition` (not Firefox).
- Telegram is off without `TELEGRAM_BOT_TOKEN`; Discord without `DISCORD_APP_TOKEN` and `DISCORD_APP_SECRET` (404s).
- A town walk-up uses surface `town_companion`; MCP uses `mcp_companion` with its own caps (60/h, 300/day per agent).

## Related docs
- Agents: [characters.md](characters.md), [show-and-seasons.md](show-and-seasons.md), [after-dark.md](after-dark.md),
  [payments-and-money.md](payments-and-money.md), [safety-and-moderation.md](safety-and-moderation.md),
  [ai-and-media.md](ai-and-media.md), [mcp-and-agents.md](mcp-and-agents.md), [accounts-and-auth.md](accounts-and-auth.md).
- Human: [../companions.md](../companions.md) (the full spec, dated sections), [../companion-quality.md](../companion-quality.md),
  [../safety-protocol.md](../safety-protocol.md), [../telegram.md](../telegram.md), [../discord-app.md](../discord-app.md),
  [../swipes.md](../swipes.md), [../PRDs/digital-human.md](../PRDs/digital-human.md),
  [../PRDs/cross-mode-memory.md](../PRDs/cross-mode-memory.md).
