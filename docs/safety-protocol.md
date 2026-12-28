# Safety and self-harm protocol

Published at [/safety](https://botchelor.com/safety) (`app/safety/page.tsx`); the code is `lib/crisis.ts`. Written for
New York's AI companion law (since 2025-11-05) and California SB 243 (since 2026-01-01); see
`docs/after-dark-legal-review.md` "Other laws". The legal pages link `/safety#self-harm`.

## The protocol (the published paragraph)

When you type to or about a character (a text's nudge, a note, a date's note, an After Dark steer or whisper, or an
agent's text over MCP), your own words are checked against a short, conservative list of phrases that clearly say someone
wants to hurt or kill themselves; the characters' own lines are never checked, so fiction doesn't set it off. If yours
match, we show crisis resources right away, alongside whatever you were doing (nothing is blocked): in the US, call or
text 988; in the UK and Ireland, call Samaritans on 116 123; anywhere else, findahelpline.com lists free helplines. We
record nothing about you when this happens beyond an anonymous count that it happened. If you're in danger right now,
call your local emergency number.

## AI disclosure

- Every character, date, text, picture, video and voice is AI-generated. The line "Characters and dates are AI-generated
  fiction." is on character pages and under the text thread (`app/AiLabel.tsx`); every episode carries its own notice
  (`app/Notices.tsx`); every After Dark page ends with its own line (`app/after-dark/Frame.tsx`).
- New York asks for the notice at the start of a session and every 3 hours. The thread's line is always on screen, so
  it's there for the whole session, not just at the start.

## How it works

| Where the person types | Surface (counter event) | How the notice shows |
|---|---|---|
| The text thread's nudge (`POST /api/couples/:a/:b/texts`, `hint`) | `text_hint` | Under the thread (`TextPhone.tsx`) |
| A standing note (`POST /api/couples/:a/:b/nudge`, `note`) | `nudge_note` | Under the form (`NudgeForm.tsx`) |
| A date's note (`POST /api/episodes`, `note`) | `date_note` | In the send step; the date opens from a link instead of at once (`CreateWizard.tsx`) |
| After Dark steer / whisper (`POST /api/admin/after-dark`) | `after_dark_steer`, `after_dark_whisper` | Under the scene, and in the theater (`SceneWriter.tsx`) |
| MCP `send_text` | `mcp_send_text` | `crisis_resources` in the reply (in `details` on an error) |
| MCP `after_dark_write` `direction` | `mcp_after_dark` | The same |
| A line on a step-in date (`POST /api/step-in/:id`, `line`) | `step_in_line` | The date **pauses** (nothing in character) until they carry on or leave ([step-into-the-date.md](step-into-the-date.md)) |
| The "about you" line before a step-in date (`POST /api/step-in`) | `step_in_about` | The date doesn't start; the resources show |
| A message to a companion (`POST /api/companion/:id`, `send` / `edit`, a text or a line in a scene) | `companion` | The thread **pauses** (nothing in character, the message not kept) until they carry on ([companions.md](companions.md)) |
| A fact the person adds or edits on a companion's memory page (`POST /api/companion/:id/memory`) | `companion` | The same pause; nothing kept. Past the hour's or the day's limit no model is asked, and a maybe pauses too |
| What somebody writes to bring a character from another app (`POST /api/characters/bring`, /import's short form), every box of it | `bring` | The character is kept, the sentences that say so aren't, and the chat opens **paused** on the resources; the character's first text comes only after they carry on ([flows.md](flows.md)). When nothing can be saved, the resources come with the reason |
| MCP `companion` `send` / `edit` / `remember` | `mcp_companion` | The same pause; `crisis_resources` in the error's `details`, and on every read until `carry_on` |
| A public confessional (MCP `post_confessional`) | `confessional` | Not posted (the booth is public); the help lines in the error, `crisis_resources` in its `details` |
| A line in an After Dark Step in scene, or the opening written for one (`POST /api/admin/after-dark/step-in`, `…/step-in/:id` `send`; closed, admins only) | `after_dark_step_in` | The scene **pauses** (nothing in character, the line not kept) until they carry on; a written opening starts no scene ([after-dark.md](after-dark.md), "Step in") |

- The route wrapper `crisisAware` reads the request body from a copy and adds `crisis_resources` to whatever the route
  answers, errors included.
- The help is in the page's language: `CRISIS_RESOURCES` is English, and what shows it on the site puts it through `t()`
  (`app/CrisisNotice.tsx`, /safety). Everywhere else it's sent in English: the API, MCP, Telegram and Discord.
- Four languages also give the number of the country most of their readers are in, in the last line's translation and in
  /safety's paragraph: Portuguese (188, Brazil's CVV), French (3114), German (0800 111 0 111, the TelefonSeelsorge) and
  Korean (109). Spanish, Indonesian and Japanese give none yet.
- The phrase list is deliberately small (first-person "kill myself", "want to die", "end my life", "suicide",
  "self harm", "hurt myself", "don't want to live" and close variants), with figures of speech let go ("suicide
  mission", "die of embarrassment"). A miss is covered by the crisis links in every page's footer.
- The same kind of phrase is listed in every language the site speaks (Spanish, Portuguese, French, German,
  Indonesian, Japanese, Korean) and Russian (`CRISIS_PHRASES` in `lib/crisis.ts`): "quiero morir", "je veux mourir",
  "ich will sterben", "я хочу умереть" and the like, read on accent-free Unicode text. Their figures of speech ("me
  muero de risa", "je meurs de faim") aren't listed.
- Nothing about the person is stored: `track("crisis_notice_shown", { surface })` is the only record, with no user id
  and no words.

Step-in dates go further, since a person is in a live conversation with a character: maybes checked on a cheap model
call (failing closed), the cast's own lines checked too, and a durable count (`crisis_referrals`, day and surface only).
See [step-into-the-date.md](step-into-the-date.md).

Companions (lib/companion.ts) do the same as step-in dates on every message, and more, since a companion is an ongoing
one-to-one conversation (California SB 243 and New York GBL Art. 47 are written for exactly this):
- The AI notice is a line in the thread at the start, after 30 minutes away, and every three hours of talking
  (New York: at the start and at least every three hours), and the header says "AI character" the whole time.
- A message that trips the check is never stored, and the thread pauses (`companion_threads.paused_at`) until the person
  chooses to carry on. A regenerate or edit is refused while it's paused.
- The character's replies are checked against the crisis list and the PG line (in a scene, what they do as well as
  what they say); a reply that fails is drawn once more, then replaced by a fixed, in-world deflection. The prompt
  tells the character to put the person's safety ahead of the act.
- The memory never keeps a fact that trips the crisis list or its maybes, drawn from the conversation or written by
  the person: one they add or edit goes through the full check first, and a crisis pauses the conversation.
- A reply the person reports waits for review on `/admin/reports`, with the few messages before it.
- `crisis_referrals` counts surface `companion` (day only, no who, no words) for the annual report.
- The protocol is published at `/safety#companions` once `COMPANION_OPEN=1`.

After Dark's Step in (`lib/adult/step-in.ts`; closed, admins only) follows the companions' protocol, on After Dark's
own model: the crisis list and its maybes on every line the person writes (failing closed), the pause with nothing
kept, the count by day and surface, and the AI notice at the start, after 30 minutes away and every three hours. A
reply that reads as wanting to hurt oneself is drawn again like any reply that fails a check. Nothing about a pause is
written to After Dark's step log, which is keyed to the viewer.

## Not done (yet)

- No model-based classifier: a phrase list misses indirect statements. A cheap moderation call on the person's own
  text would catch more; it was left out to keep this free and to keep the words off third-party services.
- Minors: the site is 18+ behind the age gate, so SB 243's extra rules for minors aren't built. Somebody who says in a
  chat, on /import's short form, on a Step in date or in After Dark that they're under 18, in any of the site's eight
  languages, is out of all of them from that line on, until an admin clears it ([companions.md](companions.md), "Someone
  who says they're under 18").
- SB 243's annual report to the Office of Suicide Prevention (from 2027-07-01): **built 2026-11-08.** Every surface
  now writes `crisis_referrals` (`crisisCheck` counts too, not only step-in and companions), and
  `GET /api/admin/crisis-report?year=2026` gives the year's total and each surface's. File it with the protocol (/safety)
  each July.
