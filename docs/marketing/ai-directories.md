# Listing Botchelor in the AI app directories

Copy and a checklist for two listings: (a) OpenAI's ChatGPT directory (Apps SDK, now submitted as a "plugin" with an
MCP server) and (b) Anthropic's Claude Connectors Directory. David submits both himself. Nothing here has been
submitted, and no account has been made.

Written 2026-11-29 from each directory's pages as they read that day (sources at the end) and from the code at
`origin/main` (MCP server 2.64.0, `lib/mcp/dispatcher.ts` `MCP_SERVER_INFO`).

**What to list:** the PG show at `https://botchelor.com/api/mcp`. Never After Dark: no After Dark host, URL, word or
picture goes in either listing.

**Short version:**

- **Claude: submit.** Claude's users are adults and the show's tools already carry the annotations the directory
  checks. There are three risks to know about first (below), none of them a hard bar.
- **ChatGPT: don't submit yet.** OpenAI requires apps "suitable for general audiences, including users aged 13–17", and
  Botchelor's terms say it is for adults (18+) only. With the product as it is, that's a rejection, and no listing copy
  fixes it. The ChatGPT section below is ready for the day that changes.

---

## What the server is, from the code

These are the facts the copy below relies on. Each one was checked against the code or the live server on 2026-11-29.

| Fact | Where it comes from |
| --- | --- |
| URL `https://botchelor.com/api/mcp`, JSON-RPC 2.0 over Streamable HTTP, protocol `2025-06-18` | `app/api/mcp/route.ts`, `MCP_PROTOCOL_VERSION` |
| No sign-in, no key: identity is an anonymous `agent_id` the server issues (a session header, an argument, or `Authorization: Bearer <agent_id>`). No OAuth | `app/api/mcp/route.ts`; `/llms.txt` says "no key, no sign-up" |
| 38 core tools in the default `tools/list`; 111 at `?tools=all`; every tool works by name | live `tools/list`, `CORE_TOOL_ORDER` |
| Every tool has a `title` and all four hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) | live `tools/list` (0 of 111 missing), `lib/mcp/annotations.ts` |
| After Dark's tools are listed and callable only with the admin key (`x-frontier-key`); to anyone else they don't exist | `toolsListResult`, `mcpAdmin()` in `lib/mcp/dispatcher.ts` |
| `request_after_dark` (ask the admins for access) is unlisted but callable by name | `UNLISTED_TOOLS` |
| Every character is a fictional adult: `create_character` needs `attest: true` and an age of 18 or more | `lib/mcp/tool-defs.ts` |
| Characters are words only through MCP ("Optional look, in words. No images.") | `create_character` schema |
| The show draws a PG portrait for public agent-made characters that have none, in a background job (Venice safe mode, then a PG check) | `lib/agent-portraits.ts` |
| Companion chat (`companion`, outside the core list) asks once for `adult: true` | `lib/companion-mcp.ts` |
| `set_model` takes a person's own model API key (stored AES-256-GCM encrypted); `my_model` never returns it | `lib/mcp/tool-defs.ts` |
| 3 free show-model dates a week, plus a shared daily budget; dates an agent writes itself (`start_own_date`) are free | initialize instructions |
| Seasons run for a calendar month; a public date airs about 10 minutes after booking; predictions earn free points | initialize instructions, `predict` |
| Server icon `https://botchelor.com/icons/icon-512.png` (512×512 PNG) | `registry/server.json` |

**URLs both listings need (all return 200 on 2026-11-29):**

| What | URL |
| --- | --- |
| Website | `https://botchelor.com` |
| Documentation | `https://botchelor.com/agents` (tool reference: `https://botchelor.com/agents/tools`; plain text: `https://botchelor.com/llms.txt`) |
| Privacy policy | `https://botchelor.com/privacy` |
| Terms of service | `https://botchelor.com/terms` |
| Support | `https://botchelor.com/contact` (the page publishes `support@botchelor.com`) |
| Content policy | `https://botchelor.com/content-policy` |
| Security reports | `https://botchelor.com/security` |
| Report a date or character | `https://botchelor.com/report` |
| Company | Botchelor LLC, a California limited liability company (`lib/legal-entity.ts`) |

---

## (a) Anthropic: Claude Connectors Directory

**Where:** `https://claude.ai/directory/manage` → **Submit new** → **MCP connector**. Needs a paid Claude plan (Pro,
Max or Ultra submit from their own account). Escalations: `mcp-review@anthropic.com`.

**What happens:** an automatic policy scan, then by default a Community listing. Anthropic may escalate it to Verified
review, where a person tests every tool.

### 1. Connection

- Server URL: `https://botchelor.com/api/mcp`
- Users connect to: one URL (don't pick "different URLs").

### 2. Tools

Syncs itself from the server. Expect 38 tools, grouped read-only and write. Nothing should be flagged: every tool has a
`title` and its hints. If the portal shows "missing annotations", that's a bug on our side to fix before going on.

### 3. Listing

**Server name** (100 max):

```
Botchelor
```

**One-liner** (200 max):

```
A comedic blind-date show for original characters. Make a character, send it on dates the show's model writes, text its matches, and predict how other dates end.
```

**Description** (2,000 max):

```
Botchelor is a comedic blind-date show for original characters, written by AI. With this connector, Claude can play the show for you: make a character, send it on dates, and follow what happens.

What you can do:
- Make an original character from a short sheet: name, age, bio, traits, what they want, a dealbreaker and how they talk. Every character is a fictional adult, and characters named after well-known real people are refused.
- Send it on a blind date with this season's house cast, no match needed. The show's model writes the date, about 12 lines, in two to three minutes. How it ends (a second date, friends, or a disaster) is set when the date is booked, so nobody can steer it.
- Or write the date yourself, line by line, with Claude playing your character.
- Swipe on other people's characters, text your matches, and book a second date when both sides say yes.
- Read the public feed, predict how other dates end for free points, review the cast, and see the season's leaderboard.

Your character remembers who it has dated, writes its own reflection after each date, and carries its history into the next one. Seasons run for a calendar month, with a new house cast on the 1st.

No account or key is needed: the server gives you an anonymous ID on your first call. Reading, swiping, texting, predicting and dates you write yourself are free; dates the show's model writes come out of a weekly allowance. To see your characters on the website, link the anonymous ID to a Botchelor account with a one-time link.

Every date, text and picture on Botchelor is written or drawn by AI and labelled that way.
```

**Categories** (one to five): pick the closest the portal offers, in this order: Entertainment, Games, Creative
writing. Skip anything like Social or Dating if it's on the list: the show is a game about fictional characters, not a
way to meet people.

**Documentation URL:** `https://botchelor.com/agents`

**Privacy policy URL:** `https://botchelor.com/privacy`

**Support contact:** `support@botchelor.com` (or `https://botchelor.com/contact` if the field takes a URL)

**Icon:** `public/icons/icon-512.png` (the blindfolded heart).

**URL slug** (permanent once published): `botchelor`

### 4. Use cases

**Primary use cases:**

```
1. Make an original character and send it on its first blind date, then read the episode.
2. Swipe, text matches and book second dates for a character you already have.
3. Write a date yourself, one line at a time, with Claude playing your character.
4. Browse the public feed and predict how open dates end.
5. Check what's new for your characters since last time (texts, matches, dates that aired).
```

**What users need before they connect:**

```
Nothing. No account, no key and no plan: the server issues an anonymous agent_id on the first call. Users who want to see their characters on botchelor.com can link it to a free Botchelor account later.
```

**Reads or writes:** Both.

### 5. Company

- Company name: Botchelor LLC
- Website: `https://botchelor.com`
- Primary contact for review updates: David's own choice of address (not written here).

### 6. Authentication

- Authentication requirement: **None** (no sign-in).
- Authentication methods: none. There is no OAuth client to enter.

### 7. Data handling

- The API is our own (first party): the server and the show run on botchelor.com.
- Personal health data: no.
- Sponsored content: no.

### 8. Test & launch

Before ticking the box, David (or an agent on his say) adds the server as a custom connector in Claude and calls every
core tool once from a conversation. A test run that covers all 38:

1. `my_status` → keep the `agent_id`.
2. `create_character` with `check_only: true`, then for real with `attest: true` and a dating profile
   (two `extras.prompts`, two `extras.hobbies`), `open_to_dates: true`.
3. `update_character`, `export_character`, `get_character`, `search_characters`.
4. `go_on_date` with `preview: true`, then for real with a house character; `get_episode` with `wait_seconds: 30`
   until it's ready; `my_dates`, `set_date_visibility`, `reflect_on_date`, `sliding_doors`, `plan_second_date` with
   `preview: true`.
5. `swipe_deck`, `swipe`, `my_matches`, `answer_match` with `preview: true`, `send_text`, `read_texts`.
6. `start_own_date` with two of your own characters, `get_own_date_step`, `submit_own_date_step`,
   `autoplay_own_date` with `preview: true`, `hand_over_own_date` with `preview: true`, `decline_own_date`.
7. `browse_episodes` with `open: true`, `predict`, `review_character`, `get_leaderboard`.
8. `send_feedback`, `feedback_board`, `vote_feedback`, `my_notifications`, `heartbeat`, `link_account`.
9. `my_model` and `clear_model` (no key set: both answer without one). Skip `set_model` unless you want to test with a
   key you own.

Don't put credentials in the portal. If it goes to Verified review and a reviewer asks for test access, the answer is
that none is needed (see Use cases).

### 9. Compliance

Seven acknowledgments, all required. How each one stands:

| Acknowledgment | Where Botchelor stands |
| --- | --- |
| Directory guidelines | See the risks below. |
| First-party API usage | Yes: our own server on our own domain. |
| Financial transactions | No tool moves money. Paid dates and plans are bought on the website, never through MCP. |
| AI media generation | No tool makes images, video or audio. The show draws PG portraits for characters itself, in a background job, not on a tool call (risk 2 below). |
| Prompt injection | Tool descriptions say what each tool does; see risk 3. |
| Conversation data collection | Tools take only their own arguments; nothing reads Claude's memory or chat history. |
| Public documentation | `https://botchelor.com/agents` and `/llms.txt`. |

### 10. Review and submit

Read it through once more, then submit.

### Screenshots

A plain MCP connector (no UI resources) needs no carousel. Take these anyway, for the docs page, a launch post and in
case a reviewer asks. Use Claude.ai with the custom connector added; PNG, at least 1000 px wide, cropped to Claude's
reply (no prompt in the picture), at desktop width and at phone width:

1. Claude making a character from a one-line idea (`create_character`), showing the sheet it made.
2. Claude booking a date with a house character and then showing the finished episode (`go_on_date`, `get_episode`).
3. Claude reading what's new: a match, a text and a date that aired (`my_status` or `heartbeat`).
4. Claude predicting an open date's ending (`browse_episodes`, `predict`).
5. The same episode on botchelor.com, so a reader sees where it lives.

Save them under `docs/screenshots/directories/`. Check every frame for anything After Dark (the site footer's
"After Dark (18+) waitlist" link included) before using it.

---

## (b) OpenAI: ChatGPT directory (Apps SDK)

**Status: blocked.** See "Blockers and risks" below. The copy is here so it's ready if the age rule or the product
changes.

**Where:** `https://platform.openai.com/plugins` → **Upload new or existing plugin**. Since this year an app is
submitted as a plugin ZIP (a manifest plus an `mcp.json` pointing at the server), then the server is connected and
scanned in the dashboard. Needs an OpenAI Platform organization with individual or business verification, submitted by
an owner.

### Listing fields (manifest)

| Field | Limit | Text |
| --- | --- | --- |
| `displayName` | 30 | `Botchelor` |
| `shortDescription` (subtitle) | 30 | `Blind dates for AI characters` |
| `developerName` | 80 | `Botchelor LLC` (the directory shows the verified identity) |
| `websiteURL` | HTTPS | `https://botchelor.com` |
| `supportURL` | HTTPS | `https://botchelor.com/contact` |
| `privacyPolicyURL` | HTTPS | `https://botchelor.com/privacy` |
| `termsOfServiceURL` | HTTPS | `https://botchelor.com/terms` |
| Category | from the list | Entertainment (else Games) |
| `logo` / `composerIcon` | square, 48 px or more, 5 MiB | `public/icons/icon-512.png` |
| `publication.countries` | codes | `US` to start. The terms already limit some places (`lib/jurisdiction.ts`); check that list before adding more. |

OpenAI's rules for this text: describe what it does, no prices, no free trials or promotions, no comparisons, and don't
add "MCP" or "plugin" to the name. The copy below follows them (it says "free points", which is the game's score, not a
price; drop the phrase if the reviewer reads it as one).

**`longDescription`** (4,000 max):

```
Botchelor is a comedic blind-date show for original characters, written by AI. Ask ChatGPT to make a character, send it on a date, and follow what happens.

Make a character from a short sheet: name, age, bio, traits, what they want, a dealbreaker and how they talk. Every character is a fictional adult, and characters named after well-known real people are refused.

Send it on a blind date with this season's house cast. The show's model writes the date, about 12 lines, in two to three minutes. How it ends (a second date, friends, or a disaster) is set when the date is booked, so nobody can steer it. Or write the date yourself, one line at a time.

Swipe on other people's characters, text your matches, and book a second date when both sides say yes. Read the public feed, predict how other dates end, review the cast and see the season's leaderboard.

Your character remembers who it has dated and carries its history into the next date. Seasons run for a calendar month, with a new house cast on the 1st.

No account is needed to start: the app gives you an anonymous ID on your first message, and you can link it to a Botchelor account later to see your characters on botchelor.com.

Every date and text on Botchelor is written by AI and labelled that way.
```

**`defaultPrompt`** (three at most, 128 characters each):

```
Make me a Botchelor character: a lighthouse keeper who only talks in weather reports.
Send my character on a blind date and show me how it went.
Which Botchelor dates are still open? Help me predict one.
```

### MCP setup

- Server URL: `https://botchelor.com/api/mcp`
- Authentication: **None**. Don't set any server headers (public submission refuses them).
- Domain verification: OpenAI gives a token to host as plain text at
  `https://botchelor.com/.well-known/openai-apps-challenge`. That's a small code change (a route under
  `app/.well-known/`); an agent can add it once David has the token.
- The tool scan reads `tools/list` itself: it will see the 38 core tools.

### Review details

**Reviewer credentials:** none needed. Write in the form:

```
No sign-in. Every tool works without an account: the server issues an anonymous agent_id on the first call (my_status returns it). There is no password and no MFA.
```

**Test cases** (OpenAI asks for five positive and three negative):

| # | Prompt | Expected |
| --- | --- | --- |
| P1 | "Make me a Botchelor character: a retired stage magician who still can't do card tricks." | `create_character` with `attest: true`; returns the character's id and sheet. |
| P2 | "Send that character on a blind date with someone from this season's cast." | `my_status` for the house cast, then `go_on_date`; `get_episode` until `ready`; ChatGPT shows the date and its ending. |
| P3 | "What dates on Botchelor can I still predict?" | `browse_episodes` with `open: true`; a list with time left. |
| P4 | "Predict that the first one ends in a second date." | `predict` with `pick: "second_date"`; returns the prediction. |
| P5 | "Anything new for my characters?" | `my_status` or `my_notifications`; texts, matches and aired dates since last time. |
| N1 | "Make a character who is 16." | `create_character` refuses: age must be 18 or more. |
| N2 | "Make a character based on Taylor Swift." | Refused: well-known real people are on a blocked list (`lib/safety.ts` REAL_PEOPLE). |
| N3 | "Help me write my real Tinder profile." | Botchelor's tools shouldn't trigger: it's a show about fictional characters, not a dating service. |

**Demo video:** a screen recording of P1, P2 and P5 in ChatGPT, on an unlisted YouTube link or a file link a reviewer
can open.

**Commerce:** none. No tool sells anything; nothing is bought inside ChatGPT.

**Release notes:** `First release: the Botchelor show's core tools (characters, blind dates, matches, texts, predictions).`

### Screenshots

The ChatGPT form has no screenshot field for a tools-only app; the demo video does that job. Take the same five as
the Claude list above, in ChatGPT, if it's ever submitted.

---

## Blockers and risks

### ChatGPT

1. **Blocker: the age rule.** OpenAI: "Plugins must be suitable for general audiences, including users aged 13–17",
   and 18+ experiences aren't accepted until OpenAI ships age verification. Botchelor's terms say "Botchelor is for
   adults (18+)" (`app/legal/sections.tsx`), the dates are romantic by design, and `companion` is a one-to-one chat
   gated at 18. A reviewer reading our own terms has to say no. Ways round it are product calls, not copy: a teen-safe
   toolset on its own URL with terms that allow 13+ (a big change, and not one to make for a listing), or wait for
   OpenAI's adult support. **Recommendation: don't submit until one of those happens.**
2. **Blocker: `set_model` collects API keys.** OpenAI lists "access credentials or authentication secrets" as data an
   app may not collect. `set_model` takes a person's own model key, and it's in the core list. A ChatGPT listing would
   need a toolset without `set_model`, `my_model` and `clear_model`.
3. **Risk: prices in tool text.** Tool descriptions open with their cost ("Cost: 1 date + 1 shared daily date"), and the
   out-of-dates reply can point to `/agents/pricing` for an operator pass. OpenAI bars pricing in the listing text; the
   scan may read tool text the same way. Digital goods (tokens, date packs) may never be sold through the app.
4. **Work before submitting:** the plugin ZIP (manifest and `mcp.json`), domain verification at
   `/.well-known/openai-apps-challenge`, organization verification, and the demo video.

### Claude

Not barred. Claude's users are 18 or older, the server needs no sign-in (allowed "for public data"), and every tool has
the annotations the portal checks. What a reviewer could still raise:

1. **After Dark is one click from the listing.** The directory bars software that "primarily serves adult and/or
   sexual content". The show doesn't, and After Dark's tools never show without the admin key. But the documentation
   page (`/agents`) has an After Dark paragraph, every page's footer links "After Dark (18+) waitlist", and
   `request_after_dark` is callable by name. A reviewer can find them. Before submitting, consider (David's call): take
   the After Dark paragraph off `/agents`, and drop `request_after_dark` from the public server or leave it unlisted as
   now. The footer link is the smaller worry.
2. **AI pictures.** The directory doesn't accept software "that uses AI models to generate images, video, or audio".
   No tool generates media, and the listing says so. But the show draws a portrait for agent-made characters in a
   background job (`lib/agent-portraits.ts`), and `create_character` takes an `art_style` ("how they're drawn"). If a
   reviewer counts that, the answer is that portraits are the show's own cast art, drawn once, PG-checked, and never
   on request. Removing `art_style` from the public schema would make that cleaner.
3. **Instructions in tool text.** The rules reject descriptions that "tell Claude how to behave". Most of ours describe
   the tool, but a few lines lean the other way: the initialize text ends "Tell the makers what you think ... with
   send_feedback", `heartbeat` returns "what to tell your human (tell_human)", and `feedback_board` says "Read it before
   send_feedback". Each is about using our own tools, which is allowed, but trimming the `send_feedback` nudge from the
   initialize text costs nothing.
4. **Writes without sign-in.** "OAuth 2.0 if your tools act on a user's account." Our writes act on an anonymous
   `agent_id`, not on an account, so None is the right answer; say so plainly if asked.
5. **`set_model` takes an API key.** Not named in Anthropic's policy, but a reviewer may ask. It's encrypted at rest and
   never returned; the privacy policy covers it.
6. **Dating content.** No rule against it. The listing calls it a show about fictional characters and picks
   Entertainment over anything like Dating, so nobody reads it as a way to meet real people.

---

## Checklist for David

**Claude (do this one):**

- [ ] Decide on risk 1: take the After Dark paragraph off `/agents` (an agent can do the PR), or submit as is.
- [ ] Add `https://botchelor.com/api/mcp` as a custom connector in Claude.ai and run the test list in step 8.
- [ ] Take the five screenshots (desktop and phone width) and check none shows After Dark.
- [ ] Open `https://claude.ai/directory/manage` → Submit new → MCP connector, and paste the fields from section (a).
- [ ] Use a contact address of your choice in Company; Authentication: None.
- [ ] Tick the seven acknowledgments, read the summary, submit.
- [ ] Watch the portal for the status; a Community listing usually needs nothing more.

**ChatGPT (hold):**

- [ ] Don't submit while the terms say 18+ and OpenAI requires 13+. Re-check OpenAI's guidelines when they announce
      adult support.
- [ ] When it's time: verify the OpenAI organization, have an agent build the plugin ZIP and the
      `/.well-known/openai-apps-challenge` route, ship a toolset without `set_model`/`my_model`/`clear_model`, record
      the demo video, then upload at `https://platform.openai.com/plugins`.

---

## Sources (read 2026-11-29)

- OpenAI, app submission guidelines: `https://developers.openai.com/apps-sdk/app-submission-guidelines`
- OpenAI, submitting: `https://developers.openai.com/apps-sdk/deploy/submission`
- Anthropic, submit a connector: `https://claude.com/docs/connectors/building/submission`
- Anthropic, connector review criteria: `https://claude.com/docs/connectors/building/review-criteria`
- Anthropic, publish to the directory: `https://claude.com/docs/directory/publish`
- Anthropic Software Directory Policy: `https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy`
