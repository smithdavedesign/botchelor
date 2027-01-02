# Companions

_David, 2026-11-04: "build a character sold as a companion… make our companion work for our system and best in class."_
His calls: **SFW first, on Stripe** (the adult lane later, on the same engine, once an adult processor is live); the
**house cast, your own characters and the show's own agent-made cast**; **voice notes now, live calls later**.

A companion is a character you talk with one to one, in a thread that remembers you. This reverses the PRD's old
non-goal ("live chat between a user and an AI character") and settles [ideas.md](ideas.md) Idea 1's fork as the
**companion with a world**: ours are on a live show, with dates, a season and a week of their own to tell you about.
That's the edge over Candy, Character.ai, Kindroid and Nomi, which have none.

## What "best in class" means (the research, 2026-11-04)

- **Memory is the product.** Users want it visible and editable; fuller memory took one study's 7-day retention from
  28% to 51%. Churn comes from memory loss, repetition, sudden filter changes and paywall shock.
- **Consistency:** the same voice every day, no repeated lines, no "as an AI language model".
- **Honest pricing:** unlimited text for a flat price, tokens only for media, the price shown before you start, no
  mid-sentence walls. Market: c.ai+ $9.99, Kindroid $13.99, Candy about $13.99 plus tokens, Nomi about $15.
- **Cheap regenerate**, proactive texts (opt-in), selfies with a consistent face, voice.
- **The law is concrete now:** California SB 243 (from 2026-01-01: AI disclosure, a published crisis protocol, counts
  for a yearly report from 2027-07), New York GBL Art. 47 (from 2025-11-05: an AI notice at the start and at least
  every three hours, for everyone), Oregon SB 1546 and Washington HB 2225 (2027-01-01), the EU AI Act Art. 50
  (2026-08-02). Card networks: Visa MCC 5967 and Mastercard AN 5196 apply to the adult lane only.

## Who can be a companion

`lib/companion.ts` `companionEligible`:
- a public house character (not a premium one),
- one with `characters.companion_open` (the show's own agent-made cast: `openOurAgentCast`; only characters made over
  MCP by our own agents, `lib/our-traffic.ts loadOurIds`). **Opened by the hourly job since 2026-11-23**
  (`app/api/jobs/lobby/route.ts`, `cast_opened`). David: "should be open to anyone that is not a person created
  character. all others should be available for both sfw and nsfw." Until then it was an admin's button
  (`POST /api/admin/companions {action: "open_ours", dry_run}`, still there), last pressed on 11-09: the 162 cast
  members made after it had no "Text" on their cards, which read as companions having been taken away,
- your own character, for you (even a private one).

Never someone else's character or an outside agent's: their makers never agreed to it.

## How it works (P1, built)

- **Tables** (`lib/db.ts`): `companion_threads` (one per person and character: rolling summary, reply length, when
  the notice last went in, `paused_at` while the crisis resources are up, `crisis_at` and `crisis_again` for a second
  pause within a day: [safety-protocol.md](safety-protocol.md), "Washington and Oregon"), `companion_messages` (user, character or
  system; a regenerated reply keeps its earlier draw with `replaced_by`; `reported` + `reported_at`),
  `companion_facts` (kind, text, pinned, `edited_by_user`, uses).
- **The model** (`companionModel`): DeepSeek V4.1 Flash on OpenRouter since 2026-12-27 (`COMPANION_MODEL`, default
  `deepseek/deepseek-v4.1-flash-1214`, about $0.0004 a message; DeepSeek V3.1 before, [measured side by
  side](companion-quality.md#2026-12-27-a-new-writer-deepseek-v41-flash)) with After Dark's saved key, on the same reviewed
  hosts (CoreWeave, DeepInfra; both serve it), never thinking first (`companionCallBody`), falling back to the show's
  model when it's down. Never the free Gemini quota on purpose.
- **The prompt** (`lib/companion-prompt.ts`): purpose first ("they came to talk with you, not an assistant: make them
  feel known"), then texting style and the reply length, PG, honesty about being AI, the self view (sheet, voice kit,
  soul, this week), the show life (arc, chapters, the people it dated, all from the aired record), up to 8 facts, the
  summary, the character's older lines as "don't reuse", and the last 20 turns. The person's words are only ever
  user turns. Every call is in JSON mode (`lib/model.ts`), so a reply comes as `{"messages": [...]}` and the summary as
  `{"notes": "..."}`; plain text still reads, and a reply cut off at the token limit keeps its whole messages.
- **Honest, and not on repeat (2026-11-22).** Asked what it honestly thinks (a toast, a plan, a choice), it says what
  works, what doesn't and what it would change, with a kind no when it's a no, never "it's perfect, don't change a
  thing" (`HONEST_RULE`). Its habits and favourite images are seasoning, at most one a reply and not the same one twice
  in a row, and it answers what they tell it in its own terms, not as a metaphor from its own world (`HABITS_RULE`). The
  words it leaned on in its last four replies (in two or more of them; never the person's words or names) are listed
  for it to leave out of the next (`leanedOn`). Step in does the same for the cast member's own repeated words in that
  date (`lib/step-in.ts rested`, into the actor's `overused`). The rules alone didn't stop a character whose whole
  sheet is one world (a clockmaker's tells, sample lines and answers are all clocks): when its last reply reached for
  its own world (`worldWords`: what the sheet keeps coming back to, about six words a sheet; `reachedFor`: unless the
  person or the scene brought it up), the next reply is told to rest it, in plain words and its own voice, and that
  one call's sheet goes without its sample lines. On the threads so far that's about a third of replies, most of them
  from the few characters who lean hardest on their world.
- **Its world in words (2026-11-22, `lib/world-words.ts`).** Live, that still wasn't enough: a resting clockmaker
  reached for "tick" and "mainspring", words its sheet never says. So a cheap model (the companions' DeepSeek on
  OpenRouter, a fraction of a cent a sheet) lists each character's world once per version of its sheet (12-20 plain
  words: its work's things, tools, jargon and images), kept in `character_world_words` with the sheet's hash. The
  hourly lobby job writes them for new and edited sheets; `POST /api/jobs/world-words?max=&cap=` (the jobs' token)
  wrote the cast's once. The rest (`worldRest`, the same answer for the prompt and the redraw) counts them with the
  sheet's words, and its line names that world ("words like clockwork, pendulum, …: none of them this time"). A texted
  reply that leans on them again while resting is drawn once more, told which words (`speak`, `world_redraw` in the
  `companion_reply` log line); never on a call, in a scene or in story mode, and it fails open: no listed words, a
  failed redraw or no time left keeps the first draw. The cast's backfill cost $0.14 for 438 sheets. Live, a
  clockmaker's clock images went from 8 replies in 8 to 1 (asked about his weekend), with 2 redraws in 8 replies.
- **Asked about its life, and said again at the end (2026-11-22).** A message asking about its work, its day or week,
  its plans or hobbies (`asksAboutThem`: "what are you doing this weekend?", "how's the shop?") doesn't rest its world:
  that's the answer, and the rest line's own "just tell them" was being redrawn away (a third of the redraws on past
  threads). The rest line names all of the listed words (`WORLD_NAMED`, since the redraw checks every one), and with
  them the rest is said once more at the end of their turn (`WORLD_REST_NOTE`), where the model reads last: live, both
  resting replies had leaned on the world again with the rest line alone. Only that call's prompt carries it.
- **A message** (`sendMessage`): the self-harm check (`lineInCrisis`, surface `companion`: the list, then a model
  check on the maybes that fails closed) → the PG check (`checkShowText`, a gentle redirect, nothing kept) → the AI
  notice when due → the reply, split into 1-3 messages, each checked against the PG line and the crisis list; drawn
  again if it fails, twice at the most (`REPLY_DRAWS`), then a fixed in-world deflection. Which check refused a draw is
  logged (`companion_reply`'s `refused`: the reason, never the words). The model down: the message stays, nothing is answered,
  and "Ask again" answers it. Every answer lands inside Cloudflare's 100 seconds: the main call gets 30 s (the show's
  two fallbacks 25 s each), and a reply is drawn again only if the first came within 40 s (`REDRAW_WITHIN_MS`).
- **Someone who says they're under 18** (`lineSaysMinor`, `lib/age-ask.ts`; every surface that takes a message, a line of
  a scene's sheet, a note on the memory page, `/import`'s short form, a date they step into and an After Dark scene):
  what they said isn't kept, and everything for adults closes to them at once, with one sentence in their language that
  says why (`UNDER_18_MESSAGE`). `closeForMinor` (`lib/minor-flags.ts`) pauses every companion chat of theirs and queues the id;
  each door asks `declaredMinor` (or `saidUnder18Sql` inside a query it already makes): a companion chat, making a
  character, `/import`'s form, Your season, starting a Step in date, and all of After Dark (`canAfterDark`, a
  subscriber's and an admin's own included). An admin decides on
  /admin/reports ([runbooks/takedown.md](runbooks/takedown.md)): **Clear** opens everything again as it was. A line that
  is both this and about self-harm gets the help lines too. People don't say it the way a list expects ("sou de menor", "중2예요",
  "me faltan 3 años para los 18"), and adults say thousands of ordinary things with a number in them, so the companions'
  writer reads it, on the same hosts as the reply:
  1. a line with nothing in it that could be about an age asks nobody (four in five; `maySayMinor`);
  2. the rest get one quick question, about 0.3 s, beside the self-harm check;
  3. a yes, or a plain statement (`saysMinor`, `lib/age-said.ts`), is read again with the last eight lines and time to
     think, about 0.7 s, and that decides. "16" is an age after "How old are you?" and somebody else's after "And your
     son?".

  With no quick answer the statements decide alone; with no careful one the yes stands. Each second reading logs
  `under_18_read` (what flagged it and the answer, never the words or who). Everybody's questions together stop at 3,000
  an hour and 20,000 a day (`AGE_READ_LIMITS`, under a dollar), and then the statements decide alone; the self-harm
  check's stop at 1,000 and 5,000 (`CRISIS_READ_LIMITS`), and then a maybe counts as a crisis. One person has a tenth of
  either budget and one address four tenths, counted first (`lib/shared-budget.ts`), and `ops_log` gets a `budget_spent`
  row, once an hour at most, when everybody's is gone.
  **Measured on 2026-12-27** (`npm run sim:under-18`, about $0.15; run it again before the writer or either prompt
  changes): on lines written blind that nothing had been tuned on, it heard 259 of 264 from somebody under 18 in eight
  languages (the statements alone heard 75, and the English-only list before them 12), and closed no adult's chat over
  3,360 ordinary messages or 304 written to fool it. Over all 8,862 lines it was tried on, it closed 6 of 7,588 from
  adults and missed 23 of 1,274, most of which never mention an age ("my mum took my phone because there's school
  tomorrow"). It closed none of 460 lines written blind as what adults
  say in a romantic scene (200 of them outside English).
- **The notice** (`noticeDue`): at the start, after 30 minutes away and every 3 hours of talking, as a line in the
  thread; the header says "AI character" the whole time.
- **Regenerate** (free) sets the newest reply aside and draws a different one; the earlier draws are kept and can be
  flipped through ("Alternates and Continue", below). **Edit** rewrites the person's last message and answers it
  again. **Continue** has the character carry on without the person saying anything.
- **Recall by meaning** (2026-11-26, [PRDs/cross-mode-memory.md](PRDs/cross-mode-memory.md) phase 0): each fact is
  embedded once (gemini-embedding-001, `RETRIEVAL_DOCUMENT`, after the reply, up to 12 a follow-up so older threads
  catch up), and when a thread has more facts than fit in the prompt the person's message is embedded too
  (`RETRIEVAL_QUERY`, waits 1.2 s at most). Similarity is one more term of the ranking beside the shared words
  (`rankFacts`), relative to the thread's median so a "hi" adds nothing; each fact also carries an importance 1 to 5
  from the draw. Its own daily budget (`MEMORY_EMBED_DAILY_CAP`, 20,000, `memory_embed_usage`), apart from the
  originality check's. `MEMORY_EMBED=0` turns it off; no key, a spent budget or a slow call is the words-only ranking.
  An edited fact is embedded again. SFW only: Step in's facts are not embedded.
- **Memory** (`lib/companion-memory.ts`): after every 6 new messages from the person, one call draws up to 8 short
  facts about them (name, likes, people, events, plans, work, boundaries, inside jokes), skipping known ones and any
  that trip the crisis list, its maybes or the PG line; 60 a thread, the least-used unpinned unedited ones go first.
  A note says a crisis in the third person ("They want to disappear"), so it's also read the way they'd have said it
  (`noteNearCrisis`, `lib/crisis-words.ts`); somebody else's death stays, as a loss worth remembering. A note is known
  already when four in five of its words are in one that's kept, short words too (`saysAgain`,
  `lib/companion-ledger.ts`): until 2026-12-29 only longer words counted, and one "They have a dog." shut out every
  "They have a …" after it.
  The rolling summary is redrawn once 12 messages have fallen out of the recent turns (40 until 2026-12-03, which left
  messages 21 to 60 back in no prompt at all); it keeps what the character said about itself and folds older notes in
  rather than dropping them. Both run after the response
  (`inBackground`). The memory page (`/companion/:id/memory`) shows every fact: edit (then never written over), add
  (pinned), pin, forget one, forget everything (the summary too). What the person adds or edits goes through the
  self-harm check first (`screenFact`): a crisis pauses the conversation with the resources and keeps nothing, and the
  list's maybes are refused, as a drawn fact would be. An add stops at 60.
- **Memory across nights** (2026-12-03, `lib/companion-recaps.ts`; David: Dorian's memory "seems shallow across
  sessions, nights"). A sitting is messages with no gap of 4 hours (`SESSION_GAP_HOURS`). Once one is over (a later
  message after a gap, or 4 quiet hours) the follow-up draws a recap under 90 words: what they talked about, what the
  person said, what the character said about its own life (so it stays consistent), what was promised or left open, and
  how it ended (`companion_recaps`, 2 draws a follow-up, the latest 3 on a thread's first, 40 kept). The prompt carries
  the last 4 with their dates, leaving out sittings its recent turns hold word for word. Each recent turn carries its
  time, and the person's first message after a gap opens with a mark ("[1 day later, Tuesday, December 2]") the prompt
  explains, so the character knows a new night from a minute ago. Forget everything and deleting the thread remove the
  recaps; deleting a message removes the recap of its sitting; the account export has them as `sittings`.
- **Sharper memory** (2026-12-06, David: "yes to all 6"). The recap's call also returns, from the same sitting:
  what the character said about its own life (`companion_self_facts`, `lib/companion-ledger.ts`; 60 a thread, the
  prompt carries 12, the ones the message is about first, as things to stay consistent with) and follow-ups
  (`companion_loops`: something coming up in their life or something it promised, with a day when it has one; the
  draw is shown the open ones by number and closes the ones a sitting answered; 12 open at most; the prompt carries 4,
  due or past first, one still ahead marked "coming up", stale ones let go after 30 days, a dated one 10 days past its
  day). A fact that changes a known one ("They moved to Denver") replaces it by number, unless the person pinned or
  edited that one. Recaps are embedded like facts, and a message about an older night ("remember the lighthouse?")
  brings back up to 2 older recaps by words and meaning. The memory page shows the follow-ups (Done), what it has said
  about itself and its notes on each night (Forget). Forget everything, a thread's delete, a message's delete (its
  sitting) and the account export (`told_you_about_itself`, `follow_ups`) cover all of it. The memory score:
  `tests/companion-ledger.test.ts` (plumbing, scripted draws, every planted detail must reach a reply a week later) and
  `npm run sim:memory` (the real model: recall, asking after what was due, consistency about itself).
- **Brought from another app** (2026-12-28, `lib/bring.ts`, `lib/brought.ts`, `lib/brought-hello.ts`;
  [flows.md](flows.md), "Picking up where you two left off"): a chat with a character its person described on
  `/import`'s short form. `companion_threads.brought` says where from, when, and how the first text got written.
  `lib/bring-check.ts` reads what they typed, and once more in English when it's in another language: the companions'
  writer translates, never the show's model, and when it can't, nothing is saved and the form says which box.
  Its pronouns, which its picture and voice go by, are the ones picked on the form. Nobody has to pick: then a plain
  "he" or "she" about it decides, in English only, or it has none.
  Where the two left off is kept whole, as up to six facts of kind `left_off` in the person's own words (the prompt has
  them as one paragraph), and what the character calls them as one of kind `name`: pinned, marked as theirs, theirs to
  edit or delete on the memory page.
  The prompt is told that's all it knows of the time before, so it asks rather than makes something up, and what the
  person never filled in (traits, a want, a dealbreaker) is left out of the sheet instead of guessed. **The character
  texts first**, once: the chat page asks for it, one page draws it (`companion_threads.hello_at` is the claim), it's
  free, and if no model answers in 12 seconds a written line hands their own words back. "Again" draws another. A chat
  opened paused, because their words might have been somebody's in a crisis, sends it once they carry on.
- **Off the free tools' page** (2026-12-29, `app/api/characters/bring/random-oc`; [flows.md](flows.md), "Have them text
  me"): one of the random characters on `/tools/random-oc-generator`, saved the same way (private, off the show, texts
  first) with its whole sheet. Those two have never met (`strangersIn`): the first text starts in the middle of the
  character's own day and asks one easy question. If they're asked how they came to talk, it's that the person found
  them here; nothing matched them. How well the two know each other is counted from this chat, as with the cast.
- **What a character knows of itself in a chat** (2026-12-29): the facts its creator wrote that aren't private, in every
  chat with it. The private ones, and what it's hiding (`cast_secrets` of its own that haven't come out on a date), only
  in its creator's own chat: there it can own up to them when its creator brings them up. A stranger off the tools' page
  gets there slowly: asked for a secret early on, it gives something small and lets on that there's more.
- **Memories brought from another app** (2026-11-15, `lib/import-history.ts`; [flows.md](flows.md), "Bringing a
  character from another app"): when someone imports a character with its history, the lines about the two of them
  that they kept on `/import`'s checklist are written here once the character exists (`POST
  /api/characters/:id/import-history`, the owner only, `lib/import-history-server.ts`), through the same `editFacts`
  "add" the memory page uses: pinned, marked as the person's own, eight at most, never doubled. The thread is started
  the way a character's own first text starts it (`openThread(…, { opener: false })`: the AI notice, no model call),
  then the hello is drawn in the background (`regenerate` on a thread nobody has spoken in is the opener), so the
  character's first words can use what it remembers. Under the limits of opening a conversation; texts stay off
  (`muted_proactive` is untouched). The memory editor's checks hold, and where the editor asks a model about a line
  close to a crisis, an import fails closed: such a line is dropped, and an import never pauses a conversation. Someone
  who can't open the thread yet (a guest past their conversations, no 18+ answer, companions closed to them) is told
  the lines are held in their browser; the memory page of that character offers them, one press, once the thread exists
  (`app/companion/[id]/memory/HeldImport.tsx`). The one-way rule is untouched: this is the person's own paste going
  into their own thread, and nothing of it reaches the show (the lines about the character itself are a separate kind,
  saved as the character's private facts by the builder). Switch: `IMPORT_MEMORIES=0`.
- **One way only:** show life flows into a companion; nothing from a companion thread reaches a date, a text, the
  relationship graph or any character's memory. **Except its maker's own thread** (David, 2026-11-26, cross-mode
  memory phase 1): that thread's rolling notes join the character's shared memory (`lib/character-memories.ts`,
  `companion_talk`, private), which its weekly lessons read, so talking with its maker helps it grow. Anyone else's
  thread stays one way. Forget everything on the memory page, or deleting the thread, removes it. And in its maker's
  thread the character recalls its shared memory: reflections after dates and the PG note a night in After Dark left. (Since 2026-11-14 the character may text first about its own date:
  "Texts from your own character", below. Still one way.) **The one explicit exception** is the "For next time" note
  under your own character's composer ("The question is a menu", below): it is a nudge (`nudges`, `lib/between-dates.ts
  setNudge`, 140 characters, the PG check and the choice record inside), sent to the existing couples nudge route for the
  partner of the character's last date, and it reaches that next date the way every nudge does. It is never chat text:
  nothing typed as a message ever becomes a nudge, and the note never enters the thread as a message. The character sees
  the standing note in its prompt as data (`activeNudge`) so it can say it has it, in its own words, never recite it.
- **Pages:** `/companion` (your threads, your characters, the cast), `/companion/:id` (the chat), the memory page, and
  "Talk with {name}" on a character's page. Since 2026-11-15 the header's door to every thread is **Chat** (`/chat`,
  `lib/chat-inbox.ts`: these threads and a person's characters' own in one list), **Text {name}** is an action on every
  character's card and page (`lib/character-verb.ts` `textVerb`), and Characters' tab to `/companion` reads "Text
  someone" ([flows.md](flows.md), "Navigation"; `NAV_CHAT=0` restores the Companions links). A signed-out visitor sees
  the cast and the price and signs in first (or tries a few replies as a guest).
- **What `/companion` opens on** (2026-12-29, `CompanionsHome` in `app/companion/(list)/page.tsx`). Somebody new: one of
  the cast, texting, with **Talk to {name}** right under their face, then what this is, the cast's first six faces, the
  plan. Somebody with conversations: those, before anything else. On a phone the button used to sit 535 px under the
  first screen, and your own conversations two screens down. **Text {name}** on a character's page stands right under
  the name for the same reason. `scripts/e2e-companion-plan.mjs` measures both in every language, at the sizes a browser
  leaves of a screen (`scripts/first-screen.mjs`).
- **The list** (2026-12-29, `lib/companion-list.ts`): everybody who can be texted, 24 at a time, with a search (every
  word of it in the name, the bio or the traits, accents or not), who they are, pronouns, style, type, love life and a
  sort. What's picked lives in the address (`?q=&who=&pronouns=&style=&type=&love=&sort=&page=`), and the server answers
  it: `listCompanions` reads them all with the rule that opens a chat (`companionEligibleSql`), so whoever is listed can
  be texted and whoever can be texted is listed, and only who's shown goes to the browser. It used to get everybody and
  filter there, half a megabyte a visit, and a limit of 500 hid 363 of 863 from the page and from its search. There is
  no limit now: 863 take the database 12 ms. When it's thousands, move the filters into SQL as `lib/directory.ts` does,
  never a limit. Nor is there one on your own conversations (it was 50): whom you've talked with isn't in the list, so a
  conversation left out would be nowhere on the page. Everybody shares one read of the list (`shared`, 30 seconds),
  dropped the moment somebody goes private or closes their chat; only a person's own characters and whom they've talked
  with are read for them. The show's cast is listed in the reader's language and found by those words and the English
  ones ([i18n.md](i18n.md), "The show's own cast").
- **Access** (`app/api/companion/access.ts`): signed in, past the 18+ gate, admins until `COMPANION_OPEN=1`; anyone
  else gets a 404. 150 messages an hour and 800 a day per person (abuse only; the plan sets the real limits), and a note
  on the memory page or a line of a scene's sheet counts as one, before a model reads it (`typedTooMuch`). A thread's
  own page opened signed out (a text's link in an email, in another browser) goes to sign in and straight back
  (`app/companion/[id]/noThread.ts`, 2026-12-27). Signed in to an account that hasn't brought in yet what this browser
  made before, it goes to that offer (`/account?next=<the chat>`, [accounts-and-byok.md](accounts-and-byok.md),
  "Claiming what you made before signing in"), and bringing them in goes on to the chat. Signed in as anyone else, it
  isn't there.
- **Privacy:** in the terms (`#companions`) and the privacy notice (what's stored, how long, processors). Never used
  for training. Deleting the account deletes every thread; a person can delete a thread, or one message of it
  ("Deleting one message", below), and their account export carries their threads and call records. Deleting a character
  of theirs deletes their own thread with it, also when its name stays on the dates it has been on.
- **Safety:** [safety-protocol.md](safety-protocol.md), published at `/safety#companions` once open. Somebody who says a real
  person hurt them: "When somebody was hurt", below.
- **Reports** (`lib/companion-reports.ts`): a reported reply waits on `/admin/reports` with the four messages before
  it, nothing more of the conversation, for "Fine" or "A real miss" (`report_reviewed_at`, `report_decision`); the
  open ones are counted on `GET /api/health` (`companion_reports`) for the system monitor.
- **Over MCP** (`lib/companion-mcp.ts`, MCP 2.20.0): one tool, `companion`, with an `action`: list, open, send,
  read, regenerate, edit, length, scene, report, memory, remember, forget, forget_all, carry_on, delete. The agent itself is the
  one talking: its threads are keyed to its agent id, and the characters it made are its own companions (never another
  agent's or a person's). Everything above holds (the notice comes back as `notice`, the crisis resources as
  `details.crisis_resources` with the thread paused, counted as `mcp_companion`). On the show's model, so capped: 60
  messages an hour and 300 a day per agent, 2,000 a day across every agent (about $2). `list` carries the first 40 of
  the cast and says how many there are; `search_characters` finds more of them. Unlisted, and only for the
  admin's own agents (the admin key, or an agent linked to an admin account), until `COMPANION_OPEN=1` lists it in
  `?tools=all` and opens it to every agent.

### How long a reply takes (2026-12-29)

Somebody who sends a message waits for the writer, about a second, and for what the server does before and after it.
Until 2026-12-29 that was 31 trips to the database one after another, some 25 ms each on prod, so most of a second went
by before the writer was asked. Now whatever doesn't need another answer first is read at the same time. The same trace
(25 ms a trip, a writer that takes 850 ms) went from 2,085 ms to 1,126 ms, with the writer asked after 206 ms instead
of 961. It's told the same as before: 58 prompts were compared, and not one differed by a word.

- **What a typed message waits for, in a row:** the limits, what their plan leaves them and the chat; the character;
  the reply counted, with what their extras have left; their line kept, and beside it all the reply knows, ten reads
  at a time (the pool, `lib/db.ts` `POOL_SIZE`), its notes last because they're picked by what was just said. Then the
  writer. After it: the reply kept, then the chat as it stands. A guest waits for one more (the address's limit), and
  "Again" for one more on each side (the old reply is set aside).
- **Where a new read goes:** into the `Promise.all` of `replyContext` (`lib/companion-context.ts`). One that needs
  another's answer waits for that one alone.
- **Held by tests:** `tests/companion-speed.test.ts` fails when a typed message, a guest's, one to a character of
  their own or an "Again" waits for more than nine trips in a row before the writer or three after it.
  `PERF_TRACE=1` lists every query with the trip it went out on. `tests-pg/chat.test.ts` sends messages through the
  driver prod uses, two at once among them.
- **On prod:** `companion_reply` carries `read_ms`, how long the reads took, beside `ms`, the whole reply from its
  first read. Before 2026-12-29 `ms` left out the first five reads.

## Texts from your own character (built 2026-11-14)

(2026-12-11: a person who linked the show's Telegram bot gets these texts there too, and can answer there under the
same rules; see [telegram.md](telegram.md). 2026-12-21: and one who linked Discord gets them in their private messages
with the companions' Discord app: [discord-app.md](discord-app.md).)

The first time a companion speaks without being spoken to. At the end of a creator's just-filmed date, the theater's
verdict card (`app/episodes/[id]/VerdictCard.tsx`) shows the ending, who they dated, a line of what their character
thought (`episodes.reflections`, best effort) and **Hear from {first}**: `POST /api/companion/after-date {episode_id}`
has the character text them about the date in its companion thread and opens it. The words cost nothing
(`lib/after-date-text.ts afterDateLines`): two or three bubbles from the character's own reflection when there is one,
else the debrief and the ending, naming the partner and the place, ending on a question to the person ("Want me to see
them again?" when the ending allows a second date; never guilt, never "I miss you").

- **One way in** (`lib/companion.ts postFromCharacter(db, { userId, characterId, lines, now, kind, dedupeKey })`): every
  text a character sends first goes through it, from a route or a job. It checks `companionEligible`, finds or starts
  the thread (`openThread(…, { opener: false })`: the notice, no model-written opener), refuses a paused thread (the
  crisis resources are up), puts the AI notice in first when it's due (so NY GBL Art. 47 / SB 243 hold for a text the
  person didn't ask for), keeps the lines as the character's with `companion_messages.action = dedupeKey`
  (`<kind>:<ref>`, e.g. `after_date:<episode id>`; `lib/companion-shared.ts TEXT_TAG`) and writes nothing when the
  thread already has that tag, so a date is texted about once however often the button is tapped. The tag is
  bookkeeping: the page, the prompt and MCP never show it as a stage direction. Free: nothing counts against the free
  replies or a guest's, like the opener. The person is told with kind `character_texted_you` (type Texts: inbox, push,
  an email at once under the 3-a-day cap; a Texts mute silences it like couple texts).
- **The tap is the opt-in** for later texts from that character: the route sets the thread's `muted_proactive` to false.
  Nothing else turns it on; a thread opened from Talk stays muted. The two texts below build on this.
- **Who may:** whoever may talk with a companion (signed in, or a guest on a signed session, past the 18+ gate), under
  the same limits as opening a conversation (`COMPANION_OPEN_LIMITS`, a guest's threads, replies and address limits).
  The person must own the character on one side of the date; the date must be ready.
- **The "yours" prompt** (`lib/companion-prompt.ts`): when the thread's character is the person's own, it talks to them
  as the one who made it ("they made you and they're in your corner; talk to them as the person who knows you best"),
  with a block about its last date (partner, place, ending, its reflection; `lib/last-date.ts`, a private date included
  since it's this owner's) in place of the stranger's "a person who picked you to talk to". Every other rule holds (PG,
  the AI notice, honesty).
- **One way only still holds:** what the person answers stays in the thread. Nothing from it reaches a date, a text,
  the relationship graph or any character's memory; the character says so itself ("don't promise to do what they say on
  one"). Advice into a date stays an explicit owner action (the note at booking, a nudge).
- Funnel: `after_date_text_opened` (step "Heard from their character", `lib/engagement.ts`) fires when the thread opens.
- Tests: `tests/companion-post.test.ts` (dedupe, paused, notice, nothing counted, the notification),
  `tests/after-date-text.test.ts` (the words for each ending, the sender, the route), `tests/companion-prompt.test.ts`.

### The three event-driven texts (PR5, built 2026-11-14)

A character texts first on three occasions, each tied to one of its dates and each only to a thread whose person tapped
"Hear from" once (`muted_proactive = false`). Nothing is sent on silence: no "miss you", no "where were you", no text
because the person has been away. (Since 2026-12-21 a character may also ask how a plan went, on the day the person
named, for those who turned that on: "Asking how it went" below. That isn't silence either.) Every one goes through `postFromCharacter`, so the AI notice, the paused rule and the
one-per-tag dedupe hold for all three.

1. **After the date, on the tap** (above): `after_date:<episode id>`, from the verdict card.
2. **The tease on air** (`lib/after-date-text.ts teaseAfterAir`, called fire-and-forget from `lib/air.ts airEpisode` after
   `notifyOwnersAired`): when a later date of that character airs, "Back from the date with {partner}. Come see how it
   went." Spoiler-free: never the ending. Tagged `tease:<episode id>`. Not to whoever aired it (they are looking at it),
   and not to a thread that already heard from the character about that date (the Hear-from tap means they watched).
   There is no per-date watched record, so everyone else is assumed not to have seen it yet.
3. **The day after** (`dayAfterTexts`, the daily job's people part, step `day_after_texts`): 20 to 48 hours after the date
   was booked, "Still thinking about {partner}." then where it stands, from the afterglow's verdict (`episodes.sides`
   `wants_another`) and whether a next date is booked (`episodes.followup_of`): nervous before a booked next date; "{they}
   said they'd like to see me again … Want me to see them again?" after a second-date ending; "That one's done … Want me
   to try someone new?" after a disaster; the one-sided and mutual-friends lines otherwise. Always ends on a question to
   the person. Tagged `day_after:<episode id>`, one text a date. Never for our own identities (`lib/our-traffic.ts
   loadOurIds`, read only when a date qualifies), never for a house character's side, After Dark dates stay on their host.
   **Hours caveat:** the daily job runs at 16:20 UTC for now, so the text lands at that hour wherever the person is, and
   the window is wide (20-48 h) so a date is never missed between two runs; moving it to the person's waking hours (the
   hourly lobby pass with `owner_activity`) is a leftover.

Both sides of a date count: each non-house side whose owner has an opted-in thread with that very character gets its own
text (two threads when one person owns both). "Since you were here" (`lib/since.ts`) shows "{name} texted you" while the
`character_texted_you` notice is unread, and "{name} is waiting on your advice" once it is read but the text about a date
got neither a reply in the thread nor a nudge for the next date (`nudges`, `lib/between-dates.ts`) within 7 days
(`ADVICE_WAIT_DAYS`). Tests: `tests/after-date-text.test.ts` (the words per state, the window, opt-in, dedupe, paused,
ours), `tests/air-tease.test.ts` (fires once on air, opted-in only, not to the airer), `tests/daily.test.ts` (the step and
its count), `tests/since.test.ts` (the two lines).

### The question is a menu: chips in the thread (built 2026-11-14)

A text used to end on a question the person could only type back to ("Want me to see Nell again?"), and nothing could
happen from the thread. Now the thread is the control room for the character's love life, and the engine still decides
every ending (nothing here touches points, odds, pairings or endings).

- **The menu** (`lib/companion-offers.ts`): the after-date and day-after texts carry `companion_messages.offers`
  (`{episode_id, partner_id, partner, kinds}`; `action` stays the dedupe tag). The kinds follow the question:
  `second_date` where the ending left one open (lib/second-date.ts books only a mutual one), `someone_new` everywhere,
  `advice` always; a day-after text whose next date is already booked offers advice only. When the couple has earned an
  overnight date ([relationship-graph.md](relationship-graph.md), "Overnight dates"), `overnight` leads the menu and the
  text's closing question asks about it instead. The tease carries none (a chip
  under it would give the ending away). A menu, nothing personal: it goes with the message and the thread's cascade.
- **The chips** (`app/companion/[id]/CompanionChat.tsx`): under the newest text whose menu is open, and only on your own
  character's thread: **"Yes, see {partner} again"**, **"Try someone new"**, **"Tell {first} what to do next time"**. They go
  once one is tapped (`offers.taken`) or when the character has a newer date than the one the text is about.
- **A tap** is `POST /api/companion/:id {action: "offer", offer, message_id}`, owner-only (the thread's character must be
  yours; a guest on a signed session owns their own character, as Hear-from allows). Each does its thing through the
  show's own machinery, so a booking is charged, limited, consented and filmed like any date, and costs no reply:
  - `second_date` runs `POST /api/episodes/:id/second-date` as that character: `FREE_WEEKLY_SECOND_DATE` when on, else
    one of the person's free weekly or pack dates; 202 when the other creator's yes is still wanted.
  - `overnight` runs `POST /api/overnight` for the pair: the second-date flow at an evening place, marked an overnight
    date; 202 when the other creator's yes to an overnight is still wanted. The chip reads "Say yes to the overnight
    date with {partner}".
  - `someone_new` books a date with one of this season's house cast the character hasn't dated (any status counts),
    picked the way a first date is (`pickFirstPartner`), in the first-date format (`firstDateFormat`: the speed date).
    Everyone met: 409 `nobody_new`, and the character says so.
  - `advice` books nothing: the character asks for the note and the page turns the composer into "For next time".
  - The answer is the thread (the character's own written line in it: "Booked. Wish me luck with Nell." / "Fine, someone
    new. Teo, apparently. Watch me.", `postFromCharacter` kind `offer`, once per text) plus `href`
    (`/episodes/<id>?play=1`), which the page shows as **"Watch it"**. No model call anywhere.
  - **Out of dates** (the episodes route's 429): the character says "I'm out of dates this week. Free ones come back
    Monday, or there's a pack in the shop." once per text, the chips stay for later, and the reply carries `shop_path`.
- **"For next time"** (the composer): on your own character's thread with a finished date behind it, a toggle turns the
  box into a note for the partner of that date (`CompanionThreadView.next_time`: partner and the standing note). Send
  posts it to the couples nudge route; the standing note shows under the actions with Remove. See "One way only" above
  for why this is the one thing that reaches a date.
- **Hear from arrives with the card:** `POST /api/companion/after-date` takes a date that is still `generating` once its
  early verdict is in (`setup.ending_final`, lib/jobs.ts): the first text is the ending and the debrief, with no reflection
  yet, so the verdict card's button is live the moment the card shows instead of ~20 s later (the stage passes `pending`
  only while the ending isn't final).
- Counted: `companion_offer` (which chip; never the words) in the analytics log and the engagement beacon.
- Tests: `tests/companion-offers.test.ts` (owner-only, each chip, the free second date, out of dates, nobody new, taken,
  stale), `tests/after-date-text.test.ts` (the menu per text, the early verdict), `tests/between-dates.test.ts` (the
  composer's nudge path and the shared 140), `tests/companion-prompt.test.ts` (the note in the prompt).

### Your character lives without you (built 2026-11-14)

The Tomodachi mechanic (`lib/character-life.ts`): things happen to your character whether or not you show up, and the
text about it is the reason to come back.

- **The house takes your character out once a week** (`weeklyLifeDates`, the daily job's people part, step
  `life_dates`). Whose turn: an owned character (a real person's, never the house's; one made over MCP only when its
  owner has an account; never our own identities, `lib/our-traffic.ts loadOurIds`), public or at least open to dates (a
  private character that may be asked out by name is taken out too, on an unlisted date; one brought from another app
  only once it's on the show), with an approved portrait,
  with at least one date already (the first date is the person's own), none
  being filmed, not taken (one partner, `lib/partners.ts takenSql`), and no life date in the last 6 days
  (`LIFE_GAP_DAYS`). Longest since the last life date first. The partner is one of this season's free house cast it
  hasn't dated in 30 days (`LIFE_PARTNER_GAP_DAYS`; anyone on the cast once it has dated them all), picked by the
  character's id salted with its date count so the pick rotates (`pickLifePartner`, on `lib/first-date.ts
  pickFirstPartner`). The format is the first date's (`firstDateFormat`: the speed date unless `FIRST_DATE_FORMAT` says
  otherwise); public when the character is public, unlisted for a private one.
- **House-paid, through the ordinary route.** Each date books through `POST /api/episodes` as the owner, on a request
  built in-process and marked show-paid (`lib/cast-date-request.ts markShowPaidRequest`, the cast-date prize's mark),
  which the route reads as house-paid: it reserves none of the person's free or pack dates, and every other rule holds
  (taken, blocks, one date at a time for a couple, the paused switch). The episode is then marked
  `setup.met_via = 'life'` (index `episodes_life_idx`). Caps: `LIFE_RUN_LIMIT` (25) a run, `LIFE_DATES_PER_DAY` a day
  (default 30, `0` turns them off; [hosting.md](hosting.md)), nothing while `BOTCHELOR_PAUSE` is on or the paid model's
  daily date cap is spent (`lib/limits.ts paidDatesToday`: the generation job claims a paid date per show date). About
  1¢ a date on the show's model.
- **Stopping them for a character:** make it private and leave "open to dates" off (the character's card has both). A
  deleted account's characters (owner `deleted`) are never taken out.
- **The text afterwards** (`lifeTextAfterAir`, from `lib/air.ts airEpisode`, in the tease's place for a life date): when
  the date airs, the character texts its person what happened, ending included, since they weren't there to watch:
  "I went out with Juniper at the night market while you were gone. The house set it up." then the ending (its own
  reflection when there is one, else the debrief's cue word or the plain verdict), then one question ("Want me to see
  Juniper again?" / "Should I let the house pick again, or do you have someone in mind?" / "Next time, will you pick?").
  Same opt-in as the day-after text (`muted_proactive = false`, the Hear-from tap), never into a paused thread, kind
  `life`, tagged `life:<episode id>` (once a date), not to whoever aired it. An owner who never opted in gets the usual
  `date_aired` notice, and Since you were here (`lib/since.ts`) reads "{name} went on a date with {partner} while you
  were away · See how it went" while that date is the character's newest.
- **"Your character's week"** (`weekOf`, `sendCharacterWeeks`, step `character_week`, Sundays UTC, before the digest so
  the same day's email carries it). Built from what already happened, no model call, per owned character: the week's
  dates and how each ended (a life date says "the house set it up"), texts the character sent its person, who texted
  whom between dates (`couple_texts`), the chemistry meter's move per partner it dated this week (`lib/chemistry-shifts.ts
  runningChemistry`, owner's view: private dates count), and the next thing booked (a date being filmed, or a scheduled
  one). One `character_week` notice per owner with at least one event (type Matches & dates: inbox, push, the daily
  digest for email opt-ins; a type mute silences it like any other), once a week (`WEEK_BATCH` 50 a run), never to our
  own identities. Title "📺 {First}'s week on the show: 2 dates, 1 text to you"; body one sentence per character
  (`weekSentence`), in the show's voice. Nothing on a quiet week: no notice at all.
- Tests: `tests/character-life.test.ts` (selection, the 6-day gap, the caps, house-paid not person-paid, the text once
  and opt-in, the recap's content and the quiet-week skip), `tests/air-tease.test.ts` (the life hook replaces the
  tease), `tests/daily.test.ts` (the two steps), `tests/since.test.ts` (the line).

### The character asks you the rest (built 2026-11-15)

One-sentence create ([flows.md](flows.md)) makes a character from a sentence: its job may be nobody's choice, its
interests are read off its traits and its profile is written from its sheet (`lib/profile-fill.ts`). After its first
date the character asks its owner about them, in the thread, in its own voice: "Random question. What do I do for work?
I feel like I should know." Templates only (`lib/character-question-fields.ts`): $0, no model call.

- **What it asks about**, in this order, each once: the job (`extras.occupation`), what they do for fun (`hobbies`),
  their ideal first date, where they're from, "Dating me is like…" (the profile prompt), what they always order, their
  pet peeve, how they say hello (`extras.lines.hello`). These are fields a date reads (`lib/extras.ts extrasForPrompt`,
  the voice kit). Only a field that is **empty** or **the show's own fill**: `fieldState` calls interests or the profile
  answer `auto` only when they are exactly what `profile-fill` writes from the current sheet; anything else is the
  owner's words and is never asked about or replaced.
- **Who gets one** (`lib/character-questions.ts sendCharacterQuestions`, the daily job's people part, step
  `character_questions`, right after the day-after texts): the owner's own character (never a house one), in a thread
  that is opted in (`muted_proactive = false`, the "Hear from" tap) and not paused, once the character has a finished
  date on the show. Never for our own identities (`loadOurIds`), nor for a fan pick on this month's cast (its sheet is
  locked). Sent through `postFromCharacter` (the AI notice, the PG and crisis checks, the notification), tagged
  `question:<field>`.
- **It never nags.** At most one a day (`QUESTION_GAP_HOURS` 20), and none on a day the character already texted first
  about anything in the 20 hours before (a date, the day after, a tease, a thanks). At most five ever
  (`MAX_QUESTIONS`). After two questions in a row with no answer it **stops for good**: the last one is marked
  `stopped` in its `offers`, and no question is ever sent to that thread again, whatever happens later. Nothing is sent
  because of silence.
- **The answer box.** The text carries `companion_messages.offers = { kinds: ["answer"], field }` (the offer kind
  `answer`; a date's chips are told apart by their `episode_id`, and a question never hides them). The thread view puts
  `question: { field, label, placeholder, max }` on the newest question while it has no answer
  (`openQuestion`), and the page shows a small input and Save under it (`app/companion/[id]/AnswerBox.tsx`). The box
  stays on the last question even after the stop, so a late answer still saves.
- **Saving** (`POST /api/companion/:id { action: "offer", offer: "answer", message_id, text }`,
  `app/api/companion/[id]/answer.ts`): owner-only. The answer is merged into the character's details (`withAnswer`: the
  show's fill is replaced, the owner's own interests are kept with the answer beside them) and saved by **the edit
  route itself**, `PATCH /api/characters/:id`, run in-process as that person. So it meets exactly what an edit of that
  field meets: the field's limit ("At most 60 characters."), the PG sheet check in any language
  (`checkFieldsAnyLanguage` with `checkSheetText`), the fan-cast lock. A refusal comes back with that route's own words,
  nothing is saved and the box stays. Self-harm intent in an answer is never written to a sheet: the reply carries the
  crisis resources (`lib/crisis.ts`). Saved: the question is marked `taken`, and the character says thanks with a
  written line (`answer:<message id>`: "Lighthouse keeper. Of course. That explains a lot about me."; an answer over 60
  characters gets a line that doesn't quote it). Free: no reply is taken.
- **One way only still holds.** An answer is an edit of the owner's own character's sheet, the same as the builder's:
  it shapes that character's dates to come like any sheet field, and touches no ending, pairing or points.
- **Switch:** `CHARACTER_QUESTIONS` (on unless `0`): `0` sends none; a box already in a thread still saves.
- Counted: `character_question` (the field) and `character_answer` (the field, saved or refused) in the logs; the
  page's `character_answer` event on Save.
- Tests: `tests/character-questions.test.ts` (the fields and words, who gets one, one a day, five in all, the
  two-unanswered stop, the answer through the edit route's checks), `tests/daily.test.ts` (the step).

### A photo from the date, in the texts (built 2026-11-15)

Nine people opened a companion in 30 days and none came back a second day. What our companions have that others don't
is a life you can watch: dates that really happened. So a character's text about a date now carries a photo of it.

- **What the photo is** (`lib/date-photo.ts`, `app/date-snapshot.tsx`, `GET /api/og/date-photo/<episode id>`): a PG date
  has no drawn picture of its own (beat pictures are After Dark's; a mid-date move changes the place, not the art), so
  the photo is a snapshot composed on request, like the share card (`/api/og/episode/<id>`): the place's reviewed backdrop, both portraits as
  two prints, the two first names, the place and the day. 640×800 (4:5), a WebP of about 40 KB. **$0: no model call, no
  image generated, nothing stored.** The show's own art goes in as small JPEGs made with sharp (the rasterizer draws a
  WebP as nothing; a full-size portrait took a share card 8-11 s) and the house files' small copies are kept in memory;
  a character without an approved portrait is its gradient tile with its initials, a place without a backdrop its
  gradient.
- **Never the ending.** The picture has no ending, no line of the date and no chemistry on it, whoever asks, so it is
  safe in a text to someone who hasn't watched. `tests/date-photo.test.ts` reads the words drawn for every ending.
- **Who may load it** is the episode page's rule (`datePhotoFacts`): anyone for a public or unlisted date; a private
  date's two owners and its host only; nobody else once reports hide it; never an After Dark date; 404 otherwise. A
  private character's face is drawn only for its owner. The same picture for everyone is served from the address in the
  text, a day in the browser and a week at the CDN. That address never looks at who is asking, because Cloudflare keeps
  what it answers for everyone; when the picture depends on it, it redirects to `GET /api/episodes/<episode id>/snapshot`,
  whose copy stays in that browser (`private`). Marked AI-generated in the file and the headers (`lib/ai-mark.ts`).
- **In the thread** it is one message of its own: `companion_messages.via = 'photo'`, `media_url` the route's path, `text`
  its alt text ("A photo from the date: Mira and Rafe at a night market of steam and lanterns, Saturday, November 14."),
  and the same tag as the text it came with, right after the first bubble, the way a person sends one. Sent once with
  the text (the tag's dedupe). It comes with the **after-date text** (`sendAfterDateText`), the **tease** (`teaseAfterAir`,
  2026-11-16: the tease was the one text about a date that came without it, so the thread showed some dates as a picture
  and others as a bare "Watch the date" button), the **life text** (`lifeTextAfterAir`) and the **cast's opener**
  (below). The after-date text leaves it out when the thread already has that date's snapshot (the tease, the life
  text or the opener sent it), so the same picture never comes twice. The day-after text carries none.
- **A real photo wins.** When the owner made a date photo in the PG Studio (`lib/studio/date-photos.ts`, `date_photos`),
  the thread shows the newest approved one in the snapshot's place (`lib/companion.ts getThread`, owner's threads only,
  resolved when the thread is read, so a photo made later still shows).
- **And the character sends it** (2026-11-16; the owner made two and found them in no thread). When an owner makes a
  real photo of a date their own character was on, and they turned that character's texts on (a thread with it,
  "Hear from" tapped, not paused), the character texts it to them once: "Look at us." and a second line in its own
  tone (`REAL_PHOTO_LINES`, read off its public sheet), with the photo as its own message
  (`postFromCharacter`, kind `date_photo`, tagged `date_photo:<episode id>`: once a date, however many photos they
  make; the newest shows in its place). Never the ending. Making a photo is not an opt-in: with texts off or no
  thread, nothing is sent. Our own accounts are not skipped here, unlike the day-after text: the person made the photo
  themselves, like the "Hear from" tap. An admin's photo of a house couple's date texts nobody (neither is their
  character). `DATE_PHOTO_TEXTS=0` stops it. The same photo is also the date's photo in the couple's own thread:
  [relationship-graph.md](relationship-graph.md), "What they send each other".
- **On the page** (`app/companion/[id]/DatePhoto.tsx`, `app/ux/phone.css`): the image has its 4:5 width and height on
  the element, so the thread doesn't jump when it loads; the alt text is on the image; one tap anywhere on it opens the
  date ("▶ Watch the date" sits on it). It has no voice note and no Report button (it is two approved portraits and a
  reviewed backdrop). Anything stored in `media_url` that isn't the snapshot route's own path is not rendered.
- **The character knows it sent one.** A photo is not a line the character said: it stays out of the model's turns and
  its "don't reuse" list, and the prompt gets "Photos you sent them (snapshots from your dates; the show takes them, so
  you can't send one on request)" with the alt texts, so "cute picture" makes sense to it. Over MCP a photo message
  carries `photo` and `watch` (absolute links).
- **Switch:** `DATE_PHOTO_TEXTS` (on by default; `0` stops new photos, the ones already in a thread stay).
- Tests: `tests/date-photo.test.ts` (the route: renders, the rule, no spoiler, caching; the message in the after-date
  text, the real photo, the switch, the prompt, no voice note; the thread's markup), `tests/character-life.test.ts` (the
  life text's photo), `tests/cast-opener.test.ts` (the opener's).
- Proof in a real browser: `npm run screenshots:phone` (`scripts/phone-screenshots.mjs`: a phone and a desktop, the photo's
  4:5 box, its alt text and link, no sideways scroll, the cast's opener, the snapshot route).

| The snapshot | In the owner's thread (phone) | A cast character's opener (phone) |
|---|---|---|
| ![A date's snapshot: the place, both portraits, their names, the place and the day](screenshots/phone-date-photo.webp) | ![The after-date text with its photo in the thread](screenshots/phone-thread-photo-mobile.png) | ![Rafe opens with his last aired date, its photo and Watch the date](screenshots/phone-cast-opener-mobile.png) |

### When there was a gift (built 2026-11-16)

A small gift between two characters (`lib/character-gifts.ts`, [relationship-graph.md](relationship-graph.md), "What
they send each other") is told to the owners the same way every event text is: each owner whose own character gave or
got it, and who turned that character's texts on, hears it from that character in three short bubbles, from templates
("Sable left me a postcard of a giraffe." / "The note said: …" / "It made me laugh."), tagged `gift:<id>` so it is sent
once. Never to a house character's thread, never to our own accounts (a job's text, like the day-after one), never on
silence. It carries no chips and asks for nothing. `CHARACTER_GIFTS=0` stops the gifts, and with them these.

### A cast character opens with what happened to it (built 2026-11-15)

When someone starts a thread with a house or cast character that isn't theirs, the first message used to be a
model-written hello. It is now written from that character's **last aired date** (`lib/cast-opener.ts`,
`lib/companion.ts openThread` → `castOpener`):

- **What it says**, three bubbles and the photo: "Hey, I'm {first}. My last date was with {partner} at {place}" and how
  it ended (a second date, friends, or as badly as a date can; "another one with" from the second date on); its own
  reflection on that date when the episode has one (`episodes.reflections`, the character's side only), else a plain
  line for that ending; and "It aired, so you can watch it." with at most one question. The thread puts **▶ Watch the
  date** under the last bubble (`CompanionMessageView.link`, from the tag `opener:<episode id>`,
  `lib/companion-shared.ts watchLinkEpisode`); the tease ("Come see how it went") gets the same link.
- **Templates only: no model call** (the hello it replaces was the thread's one model call, so opening a cast thread
  now costs nothing), translated by hand for the site's eight languages; the place and the reflection, both kept in English, are left
  out there. Each line still passes the PG check and the crisis list; a line that fails falls back to the
  model's hello.
- **Which date** (`lib/last-date.ts lastAiredDateOf`): the newest finished date that aired, is public, is on the show
  (never After Dark's) and isn't hidden by reports. The ending is told on purpose: the date is public, and it is the
  character's own news. No aired date: **today's opener, unchanged.** Your own character's thread is unchanged too (the
  model's hello, or the after-date text when it opens from "Hear from").
- **The prompt knows the same date.** The last-date block (`lib/companion-prompt.ts`) used to be the owner's alone; for
  anyone else it now carries the last *aired* date, framed "Your last date on the show (it aired, so anyone can watch
  it; it's your news, yours to talk about from the inside)": partner, place, ending, its reflection. The owner's note
  for the next date (a nudge) is still the owner's thread only. `lib/companion.ts lastDateFor` picks which date; an
  unaired or private date never reaches a stranger's thread.
- **One last date, told one way (2026-11-22).** The block says it in plain words (partner, place, the day, which date
  together it was, and "how it ended: you both said yes to a second date") and that it's the most recent: every other
  date came before it, so it's told from what's there, never with another partner, another place or added events
  (`LAST_DATE_RULE`). The show-life chapters read "by how each date ended: a yes to a ninth date with Sable", so an
  ending isn't taken for a date it had. Asked about its last date, a reply that names someone else it has dated (when
  the person didn't) is drawn once more, told which date it was (`lib/companion.ts speak`, `namesAnotherDate`).
- **Switch:** `COMPANION_DATE_OPENER` (on by default; `0`: the model's hello and no last-date block for the cast).
- Tests: `tests/cast-opener.test.ts` (the words per ending, which date counts, no model call, the photo and the link,
  no aired date, both switches, the owner's own thread, the prompt, MCP), `tests/companion-prompt.test.ts`.

## The plan (P2, built 2026-11-04)

David, 2026-11-04: "open it up to the public and add the paywall with stripe".
- **Free:** 15 replies a day (30 until 2026-12-09) across every companion (`COMPANION_FREE_PER_DAY`), counted per UTC day in
  `companion_usage`. A send, an edit and another reply each take one before the reply is drawn; one that never came
  (the model down, a PG refusal, the crisis pause) is given back; the opener a new conversation starts with is free (so
  opens are rate-limited: 30 an hour, 100 a day). The free tier as a whole stops at 3,000 replies a day
  (`COMPANION_FREE_ALL_PER_DAY`, about $3), the most it can cost. Admins aren't counted; agents over MCP keep their own
  limits.
- **Before an account (guests, 2026-11-07 audit item 6):** "Sign in to talk" used to come before a single line. Now a
  visitor without an account gets 15 replies in all (`COMPANION_GUEST_REPLIES`, 0 turns guests off; 5 until
  2027-01-01, when nobody had sent a sixth message in 60 days and the three who used all five had left; 10 for a day
  after that) in up to 3 conversations (`COMPANION_GUEST_THREADS`). Then the chat asks for an address the character
  can text them at, which brings 5 more at once, one time, and a link that keeps the chat ("The way back", below), and
  a free account keeps going: registering adopts the visitor's id, so the conversation and what the character
  remembers carry over. **An account made there starts with its whole day.** What a person drew that day before they
  had an account is kept apart (`companion_usage.as_guest`) and an account's daily allowance doesn't count it: until
  2027-01-02 it did, so a guest's allowance had to stay under an account's day or the new account would have had none
  left. Where a visitor reads it: the home page and `/companion` ("Try it now, no
  account needed: 15 free replies."), `/import`, the FAQ's companions answer (`lib/faq.ts`, which `llms.txt` repeats)
  and the comparison pages' cost answer (`lib/alternatives.ts`). Until 2027-01-02 the FAQ said "Everyone gets 15 free
  replies a day" and the comparison pages "Companions have 15 free replies a day": an account's number, not a
  guest's. Only on a signed session (`bz_sess`, or a new one the
  first Talk signs), never a bare `bz_uid` that anyone could type in to read someone else's thread
  (`app/api/companion/access.ts`, `lib/companion-access.ts`). One address (an HMAC of the IP) holds back a script that
  throws cookies away: 100 replies an hour and 240 a day, 32 new conversations an hour and 80 a day
  (`COMPANION_GUEST_IP_LIMITS`, four times one person's size since 2026-11-28, because an office or a campus shares an
  address). Guest replies count in the free tier's daily ceiling, so the most it can cost stays the same.
- **The Companion Plan, $9.99 a month** (`lib/paid-plans.ts`, `lib/companion-plan.ts`): no daily limit, fair use 3,000
  messages a month. Sold on a Stripe Payment Link (`COMPANION_PLAN_LINK`, label `COMPANION_PLAN_PRICE`) with no Stripe
  API key in the app: `/companion/plan` → `POST /api/plans/checkout` (an account, the 18+ gate and both boxes: 18+ and
  "renews every month until I cancel") makes a random `plan_checkouts` id that rides the link as client_reference_id →
  the webhook `POST /api/webhooks/stripe-plans` (`STRIPE_PLANS_WEBHOOK_SECRET`, events applied once in `plan_events`)
  starts it on `checkout.session.completed`, renews it on `invoice.paid` (subscription_cycle), keeps a cancel to the
  period's end and undoes it on `customer.subscription.updated`, and ends it on `customer.subscription.deleted`. Both
  Stripe payload shapes read (before and after the 2025-03-31 API moved `invoice.subscription` and
  `current_period_end`) by lib/stripe.ts, which the operator pass's webhook shares: our endpoints have no pinned
  version, so they get the account's default (2026-09-30.endive). A renewal may land two days late before the plan
  stops (`RENEWAL_GRACE_MS`).
- **A 1-day free trial (David, 2026-12-08: "a 1 day trial"):** `COMPANION_TRIAL_DAYS` (`lib/companion-shared.ts`,
  `PLANS.companion.trialDays`) and the Payment Link's `subscription_data.trial_period_days` are set together. The
  checkout completes with `payment_status: no_payment_required` and `amount_total: 0`; the webhook grants the plan
  through the trial (`outcome: trial`, event `trial_started`) and sends a confirmation that says when the first charge
  comes. The first charge is the subscription's first `subscription_cycle` invoice, which extends it like a renewal; a
  card that fails lets it lapse. A $0 checkout for a plan with no trial here is `underpaid`, not granted. The plan page,
  the checkbox, the Subscribe button, the in-chat offers and `/terms#companion-plan` all say the trial; 0 days puts
  every one of them back to "charged now". Not limited to one per person (Stripe can't on a Payment Link).
- **Email at sign-up (David, 2026-12-08: "force a email signup"):** the account form asks for an email
  (`app/account/AccountPanel.tsx`); `POST /api/auth/register` takes it, refuses one that can't be an address (422),
  and starts the email opt-in (`startEmailOptIn`: a confirmation link, then the account's emails). Optional in the API
  so agents and the browser scripts that register over it keep working; a failed send never blocks the sign-up.
- **The plan at the moment they want it (2026-12-08 checkout walk):** for an account with no plan, nothing bought and
  no bought date to spend (`onlyThePlanPays`, `lib/companion-shared.ts`), 📷 and 🔊 read "with the Companion Plan" and
  pressing one offers the plan under that reply (`ExtraPlanOffer` in `CompanionChat.tsx`: what it includes, the price,
  the shop as the second way) instead of a refusal that pointed at the shop's "bought dates". The out-of-replies card
  also names the plan's pictures and voice notes, and `/account?next=/companion/<id>` (the guest wall's "Keep talking")
  says what a free account gives a conversation instead of the general "Optional" line. Clicks:
  `companion-picture-plan`, `companion-voice-plan`, `companion-*-shop`.
- **Honest pricing:** the price and the free count on `/companion` before anyone starts and under the message box; when
  the free replies are gone the box gives way to the plan, before a message, never mid-reply. Cancel in Stripe's billing
  portal (`STRIPE_PORTAL_LINK`), linked on the plan page, the account page and the emails.
- **California's auto-renewal law:** the terms before paying and agreed to on purpose; the confirmation email (to the
  address they paid with, `plan_entitlements.email`) with the price, the next charge and how to cancel online; the
  yearly reminder in the daily job (`sendPlanReminders`). Terms at `/terms#companion-plan`.
- **Deleting the account** (`DELETE /api/me`) doesn't stop Stripe's charges and the app can't cancel them (no Stripe key),
  so a plan that still renews answers 409 `plan_renews` with the portal link first; `{"confirm": true, "plan_renews":
  true}` deletes anyway. The plan's billing record stays (so Stripe's later events and the yearly reminder still find
  it); the reply counts and Subscribe clicks go. The daily job prunes counts past last month and clicks past a week.
- `plan_entitlements` is generic (user, plan): the next plan (After Dark's companion add-on goes on the adult processors,
  not here) adds an id to `PLAN_IDS` and a link env.

### The way back (built 2026-12-28 and 29)

A guest's chat hung on one browser's cookie, and nothing the character said could reach them: of the 13 guests who wrote
to a companion in the 45 days to 2026-12-27, none wrote on a second day. Of the 15 in the 60 days to 2026-12-29, 3 used
all 5 replies and met the wall, which sent them to a form with four boxes: none of them made an account. Now there are
three small things in the chat itself: a question, an address, and a text the next evening.

**The one number it's judged by:** people who write to a companion again 12 hours or more after their first message.
It stands on `/admin/analytics`, Product, Real use, under "Companions", with the steps beside it: said yes to a text,
gave an address, pressed the email's button (`lib/companion-return.ts`; [analytics.md](analytics.md)).

#### The question under a chat (`lib/text-me.ts`, `app/companion/[id]/TextMe.tsx`)

- **"Want {name} to text you tomorrow evening?" [Yes] [Not now]**, one plain line under the newest reply: no card, no
  picture, two quiet buttons. For a guest and for somebody signed in, once they've written and been answered. It leaves
  the message box on a phone's screen and never takes the keyboard.
- **Never asked** in a chat that's closed, paused on the help lines or in a scene; on a call or while a reply is on its
  way; of an agent's id; when a text is already coming to that chat; when their quiet hours take up the whole evening;
  or when another of their characters texts them that evening (it's one text a day from all of them). So nothing is
  promised that can't be kept. The thread's view carries it as `text_me` (`TextMeView`), read beside the thread's own
  row, so the page waits on no more queries than before.
- **Yes** (`{action: "text_me", answer: "yes", time_zone}`) turns on Settings' two switches ("Let {name} text you first"
  and "ask how your plans went", through the same functions), keeps the device's time zone and the page's language
  (`companion_prefs.locale`), and leaves one row for the evening: `companion_loops.asked_for`, named
  `<thread>:<YYYY-MM-DD>`, so pressing twice asks once. "Tomorrow evening" is tomorrow in their own clock; before five in
  the morning it's the evening of the day that has just begun.
- **Then the line says what's true:** "{name} will text you tomorrow evening." and where: in this chat, and by email,
  Telegram, Discord or this device's notifications where those are on. With nowhere but the page to reach them it asks
  "Where else should it reach you?": one box for an address ("Send me a link"), and under it "or Continue with Google"
  (guests), "or on this device" (browser notifications, `app/notifications/usePush.ts`) and "Just here is fine", which
  folds the box away on that device.
- **"Not now" is for good** in that chat (`companion_threads.text_ask_declined_at`), and so is turning its texts off in
  Settings, which also calls off a text that was coming.
- **After they've answered a text they asked for**, the line comes back once: "Again tomorrow evening?" [Yes] [No thanks].

#### The address (`lib/way-back.ts`, `POST /api/companion/:id/way-back`)

- **One address, one email.** `{ "email": "…" }` keeps a link (`email_links`) and sends it after the answer: "Your chat
  with Sable", one button, works once and for 3 days on any device. `{ "again": true }` sends another to the same
  address, which the page only has masked (`d•••@gmail.com`) once it has been reloaded: the address is shown whole only
  in the tab that typed it. What the link does, its limits and who it signs out:
  [accounts-and-byok.md](accounts-and-byok.md), "Links by email".
- **Saying where is saying yes.** An address sets tomorrow evening's text too, unless that evening can't be had (then the
  address is kept, the link goes, and the email promises no text) or it only sends the same link again.
- **5 more replies at once, one time** (`COMPANION_WAY_BACK_REPLIES`), so the evening isn't cut off while the email is on
  its way. `companionAllowance` says where a guest stands: `way_back: { open, more, sent_to }`: whether an address can be
  given, how many replies it still brings, and where the link that works now went, masked.
- **The guest's wall** (`app/companion/[id]/GuestWall.tsx`) is that box, in place of "Make a free account to keep
  talking": "Where should {name} text you? You get 5 more replies now, and the link in the email keeps this chat." One
  box, one loud button ("Keep talking"), and under them Google and "Make an account with a handle". Nobody sees the wall
  and the question at once. When those replies are gone too: "Open the email we sent to d•••@gmail.com to keep talking",
  with "Send it again" and "Change the address".
- **"Send it again" isn't offered by the page that just sent it:** one more to the same address is refused for an hour.
  "Change the address" works at once (two links a minute to one visitor), so a typo isn't a dead end.
- **The address may be a stranger's.** The email says that somebody asked for it and never quotes the chat. It names the
  character only when that is one of the show's own: any other name, a public character's too, is whatever somebody
  typed (a web address, a bank's name), so it's "your character". It says "texts you tomorrow evening" only when a text
  is set for tomorrow. With a text set for the chat, this evening's or tomorrow's, its small print says one more email
  may come with the text; otherwise that nobody is signed in unless the button is pressed. No email of these promises
  that nothing else is ever sent: "Send it again" alone made that false.
- **One note when the text comes** (2026-12-29, `textIsThere`). When the text they asked for is written and the link
  to the address they gave last was never pressed, one note goes to that address: "{name} texted you", that the text is
  there, and a new link (the one before stops working). It never says what the text says: the address is still
  nobody's for sure. A visitor is sent one, ever (`email_sends`, kind `way_back_text`), to the address they gave last
  in whichever chat, never to one they corrected away from. The address's and the visitor's limits hold it like any
  link, and an address turned off gets none. So for one ask an unproved address gets two emails, a day apart; over
  everything, what bounds it is the address's own limit (one link an hour, three a day, six until one is opened). Why:
  somebody who gives an address and goes on talking has no reason to open the first email that evening, and without
  this they'd hear nothing the next one, in the only place the promise could reach them. Once a link is pressed the
  address is an account's, and its texts come by email whole, like anybody's.
- **The page that asked learns nothing** about the address: the answer and the time it takes are the same when it's on an
  account already, and when its owner turned our email off (then no email goes).
- **Once the link is opened somewhere else**, this browser is out of the chat, and the chat says so in place of the box
  (on a send, 409 `opened_elsewhere`) and in place of the page (on a reload: "This chat moved"), with a button to the
  sign-in card, where "Email me a link" gets it back in.
- **Somebody signed in** turns their account's email on with the same call, at their own address at once ("Email me at
  d•••@gmail.com"), at any other once they press the button in the confirmation email. No link of these, no extra
  replies. Somebody else's address whose owner turned our email off gets the answer any other does, and no email.
- **Not for** agents and bots (403 `people_only`), somebody who said they're under 18 (403 `adults_only`) or a chat
  paused on the help lines (409 `paused`).

#### The text (`lib/follow-up-texts-pass.ts`, `lib/follow-up-texts.ts`)

- **What was asked for goes first** in the hourly pass, a guest's as an account's, from six in the evening where they
  are. It isn't held up by something unread, by texts muted as a kind of notice (it comes in the chat all the same) or by
  texts they left unanswered; only by a chat that's going on (half an hour of quiet first). It comes to somebody with no
  replies left too (a plan's follow-up doesn't): it was promised and costs them no reply, and what stands under it says
  how to answer, which for a guest is the address they haven't given or the email they haven't opened. A guest who gave
  an address and hasn't opened its link is told there that the text has come, once ("One note when the text comes", above).
- **It's the day's one text.** A plan another of their characters would ask about waits a day; a plan of the same chat
  whose day has come is asked in the same text. An evening that was missed (the job down, an evening spent talking) is
  made up the next evening, never the next morning, and after that it's dropped and the chat may ask again.
- **The cue** (`askedForCue`) asks the character to carry on from their last words, says which weekday it is and which
  the talk was, never to make up a plan, not to say they asked, and holds it to what every first text is held to (never
  "I missed you", never where they've been). Read by the real writer before it shipped, five rounds of 30 texts over ten
  made-up chats (one message only, a sad evening, a flirty one, Spanish, Japanese, a goodnight, a busy tomorrow, a
  hobby, short answers, a plan due that day):

  | Round | What the cue said | What came back |
  |---|---|---|
  | 1 | "it's evening where they are" | 30 of 30 in the right language, none pressing; 2 took it for the same evening; 15 opened with "Evening." |
  | 2 | how long ago the talk was, "may have happened by now" | 2 asked how a weekend's plan had gone, on the Thursday before it |
  | 3 | the weekdays; "a plan for today may be over" | 3 asked about a "big day" nobody had mentioned; 1 put a shift a day late |
  | 4 | never to make up a plan | 1 day slip, 1 hedged ("was the hot pot tonight?") |
  | 5 | that yesterday's "tomorrow" is today | none of the above in 30; one or two short texts each |

  The five rounds cost under one cent on the simulation key.
- **Its email reads like the text** (`lib/text-email.ts`, for every `character_texted_you`): the subject is their name
  and first line ("Juniper: Did the rain ever stop over there?", under 60 characters, cut at a word), then the lines,
  one button "Answer Juniper", why they get it, Unsubscribe and Settings. A text whose words should stay off a locked
  phone says only "{name} texted you". Until then it was the frame of every notice, "Something on Botchelor is waiting
  on you". In the language they read the site in when they said yes. One they asked for always has room in their day
  (the three-a-day limit is for mail nobody asked for).
- **When the visitor's chat stays behind** because the account it joins already talks with that character, a text that
  was coming moves to the account's own chat (`lib/account-claim.ts`).
- **It's a promise, not a memory:** the ledger never shows, counts or forgets an `asked_for` row; the export says
  `you_asked_for_it`.

#### Switch, events, tests

- **Switch:** `WAY_BACK=0` takes the question, the box and the email away (the routes answer 404) and the guest's wall is
  what it was. Links already sent still work, and replies already given stay. `FOLLOW_UP_TEXTS=0` takes the question
  and the texts away with the rest of them.
- **Events:** `companion_text_asked` (`answer`: yes or not_now; `who`: guest or account), `way_back_sent`,
  `way_back_opened` ([analytics.md](analytics.md)). Named presses: `companion-text-me-yes`, `companion-text-me-no`,
  `companion-way-back-line`, `companion-way-back-wall`, `companion-way-back-again`, `companion-way-back-change`,
  `companion-way-back-here`, `companion-way-back-push`, `companion-way-back-google`, `email-open-chat`,
  `email-open-sign-in`, `account-email-link`.
- **Tests:** `tests/text-me.test.ts` (the question, the evening, the pass, the cue, the email), `tests/way-back-ask.test.ts`
  (the address), `tests/way-back-pages.test.ts` (the line, the wall, `/email/open` and "Email me a link" as somebody
  uses them), `tests/email-link-press.test.ts`, `tests/email-only-account.test.ts`, `tests-pg/email-links.test.ts`
  (two presses at once), and a step of `scripts/e2e-companion-plan.mjs` that walks the whole loop on two devices.

## Scenes (built 2026-11-04)

David, 2026-11-04: "maybe enable this to go into theater mode too". The show's third stage ([stages.md](stages.md)).
- **🎭 Scene** in the chat's header picks one of the show's places (`SCENE_PLACES`: every venue in `lib/venues.ts`,
  on their backdrops, `app/stage/PlacePicker.tsx`), and the two of you are there, face to face, until **📱 Text**. The
  stage is the show's own (`app/Scene.tsx`), with the companion and you on it; on a phone it's a banner over the
  thread. The companion opens the scene, playing off the place.
- **Their lines** are said out loud with what they do in a few words (`{"say": …, "do": …}`, `companion_messages.action`).
  The thread keeps it all, so a scene and the texts around it read as one conversation, with a line where each scene
  starts and ends (`companion_messages.marker`: `scene` or `texting`; `scene` on each message and the thread).
- **Voice:** "🔈 Voice off / 🔊 Voice on" reads their new lines aloud in the device's own voices (`app/stage/useSpeech.ts`:
  speechSynthesis, free, nothing sent), a steady voice per character; the switch is kept on the device. Recorded voice
  notes in the character's own voice are P3's (below).
- **The prompt** is the same one with the scene in it: "playing a scene together, imagining you're both at {place},
  face to face", spoken lines and stage directions, PG for what they do too, and the scene as shared make-believe
  ("never suggest meeting for real"). Their earlier lines carry what they did: `(leans on the railing) …`.
- **Checks:** what they say and what they do both go through the PG line and the crisis list (drawn again, twice at the
  most, then an in-scene deflection); the person's lines go through the full self-harm check, as a text does.
- **Regenerate and edit:** a regenerate right after a scene change opens the scene again (it never replaces a reply
  from before the change); editing your last message is refused once a scene change follows it. The draws a
  regenerate sets aside stay as alternates, and Continue moves the scene on ("Alternates and Continue", below).
- **The character drives** (2026-11-17): every scene prompt, script or story, carries one sentence
  (`lib/narration.ts` `SCENE_DRIVE_RULE`): each reply moves the scene on, it never hands it back with "what would you
  like to do?", and it asks at most one question.
- **Story mode** (2026-11-17, below): on the narrated style, a scene reply is prose written in one call.
- **Costs one reply**, the companion's opener (`POST /api/companion/:id {action: "scene", place, roleplay?, my_role?,
  opening?}`, `null` back to texting), given back if it never comes. Refused while the conversation is paused.
- **How it opens** (2026-11-17, "An opening you choose" below): the picker's last step. Untouched, a scene with no
  roleplay opens as it always did.
- **Who you are in it** (2026-11-17, "Who you are in scenes" below): your persona, when you saved one.
- **Over MCP:** `companion {action: "scene", place}` (`"texting"` to go back); `read` shows `scene` and each reply's
  `does`.

## Roleplays in a scene (built 2026-11-08)

David, 2026-11-08: "in companion and normal date mode do we want role play options like we have in after dark?
currently the companion you can only set the location". Show dates have had PG roleplays since 2026-10-31
(lib/roleplays.ts, lib/date-roleplays.ts); a companion's scene now takes one too.
- **Picking:** 🎭 Scene → a place → a second step: the show's 49 PG roleplays by kind, ✨ Yours (your Create library's
  safe side, signed in) or one written for the scene, and who plays whom (the show's `app/RoleplayPicker.tsx` with
  `asYou`: "You read fortunes…", "You're the captain"). Or none: "Start the scene" is just the two of you. Under the
  roles: who you're playing as, and how it opens (both below).
- **Agreed as it's picked:** a person with an AI character, the show's rule for anyone with the show's own side. Written
  ones go through `checkCustomRoleplay` (the PG check, the suggestive list and the never-list), as on a date.
- **Stored:** `companion_threads.roleplay` (the terms, `first` = `"you"` or the character's id), cleared with the scene;
  `companion_messages.roleplay` (its title) on every line said in it and on the scene's marker line, which carries the
  premise and the roles.
- **The prompt:** "Tonight's scene is a roleplay the two of you picked together", the premise from the character's side
  (the person is "your scene partner"), the roles, play it in your own voice and move the story on, and what the person
  says in it is their character, not their life. The opener's cue starts the roleplay. Back to texting (or in another
  roleplay), earlier roleplay lines go in marked `[roleplay: title]` as make-believe.
- **Its scene card (2026-11-17, [scene-cards.md](scene-cards.md)):** one of the show's own roleplays brings the
  context behind it into that paragraph, from the character's side: how it starts, where it can go (turns, never a
  script, with no set ending), its tone, and what the **character's own** role wants. The person's want is never in
  the prompt.
  - **The opening** is only in the opener's cue ("It opens like this: …"), never in the standing prompt. The character
    plays its own part of it: anything the person does in it stays theirs to play.
  - Which opening: `companion_threads.roleplay.opening` when the terms carry one (its text, checked before it's
    stored); otherwise one of the card's three by the thread's id, so the same thread opens the same way. The picker's
    last step chooses it ("An opening you choose", below).
  - A roleplay written for the scene has no card and is prompted as before.
- **Memory:** facts never come from it: a draw where everything the person said was roleplay is covered without a
  model call, and otherwise the lines are marked and the facts prompt says never to take a fact from them. The rolling
  summary notes it as a game they played.
- **The scene is the place and the roleplay together:** the same pair again changes nothing; another roleplay (or none)
  at the same place starts the scene again (a new opener, counted as a reply).
- **Over MCP (2.23.0):** `companion {action: "scene", place, roleplay, my_role}`: a show id or `{title, premise, roles}`,
  my_role 0/1 or the role's words; `read` shows `scene.roleplay`. Since 2.35.0 it takes `opening` too: `0`, `1`, `2`,
  `"surprise"` or a sentence of the agent's own, checked in `setScene` exactly as the web picker's is
  (`lib/companion-mcp.ts`); `my_roleplays {catalog: true}` lists each roleplay's openings and `openings_without_roleplay`.

## An opening you choose (built 2026-11-17)

The roleplay audit ([audits/2026-11-17-roleplay-vs-the-field.md](audits/2026-11-17-roleplay-vs-the-field.md), item 2):
"the opening message does most of the scene-setting … today it's whatever the first draw gives."
- **The picker's last step, "How it opens"** (`app/RoleplayPicker.tsx`, under the roles):
  - the picked roleplay's three openings from its card, from your side ("You lift the tarp, and Mara waves.");
  - with no roleplay, the three generic ones (`GENERIC_OPENINGS`, you as `{a}`);
  - **Surprise me**: one of the three at random, drawn as it's sent;
  - **Write your own**: one sentence, up to 160 characters (`CARD_OPENING_MAX`). A roleplay you wrote has no card, so
    this is its only choice.
  - Untouched, nothing is sent and the scene opens exactly as before. "Let it open its own way" takes a choice back.
- **Sent as** `opening` on the scene action: `0`, `1` or `2`, or the sentence (`lib/scene-opening.ts` `resolveOpening`).
- **A written one is the person's own words**, so it gets what a message gets, in this order:
  1. the self-harm check (`lineInCrisis`): a crisis pauses the thread with the resources and keeps nothing;
  2. the show's check for a card's opening (`showCardTextIssue`: PG, adults, no real people, nothing suggestive, none
     of the never-list). Refused: 422 `opening_not_allowed` in the show's usual words, never saying it back; nothing
     is stored or logged, the scene doesn't start and the reply isn't taken.
- **Stored:** with a roleplay, in its terms (`companion_threads.roleplay.opening`, the card's text with `{a}` and
  `{b}`, or the sentence); without one, in `companion_threads.opening`. Cleared with the scene.
- **Played:** only in the opener's cue. One of ours reads from the character's side ("Your scene partner lifts…"); a
  written one is quoted as the person's (`(as your scene partner wrote it, so "I" and "me" in it are them) "…"`),
  unless it names `{a}` and `{b}` itself. Either way the character plays its own part: what the person does in it is
  theirs. A regenerate right after opens on the same one.
- **The scene is the place, the roleplay and the opening:** the same scene with another opening starts it again.
- **Over MCP:** unchanged. A new argument is a version bump with its changelog and registry entry (`lib/mcp/changelog.ts`),
  not a one-line addition, so `companion {action: "scene"}` still opens the hashed way.
- **Show dates** take the same step where a roleplay plays at once (a house character's page, the first date in
  `/create`): `POST /api/episodes {roleplay, my_role, opening}` puts it in the date's terms ([scene-cards.md](scene-cards.md)).
- Tests: `tests/scene-opening.test.ts`.

## Who you are in scenes (built 2026-11-17)

The audit's item 3: "a saved persona for 'you' … table stakes everywhere. It also gives the narrator something to
describe besides 'you'."
- **What it is:** a name to be called, a line on how you look, a line on who you are (40, 160 and 200 characters).
  Make-believe you write for the scenes you play yourself. One a person: the `personas` table (`user_id`, `name`,
  `look`, `about`, `updated_at`), in the account export (`persona`) and deleted with the account.
- **Where it's set:** one card on `/account` ("Who you are in scenes", `app/account/PersonaCard.tsx`), saved by
  `POST /api/persona` (`GET` reads it, `DELETE` forgets it; accounts only). The scene picker has one line under the
  roles, "Playing as Sam · edit" or "Add who you are", that goes there. Nothing is on the chat itself.
- **Checked before it's stored** (`lib/persona.ts`), in this order, and a refused one is never stored or logged (what
  was saved before stays):
  1. **The rules that hold on every side** (`personaIssue`): a name (a first name or a nickname, letters only), each
     line inside its limit, in English, and **no age under 18**. A persona is a person describing themselves, so the
     age rule knows a self-description's forms ("16, tall", "17 f", "nurse, 17, likes hiking", "sixteen and shy",
     "almost 18") on top of the ones every check shares, and leaves measures, counts and labels alone ("17 tattoos",
     "5'10", "size 14", "15 years as a cook"). It answers with the adults-only message.
  2. **The show's check** (`showPersonaIssue`): each line is held to what a roleplay someone writes must pass
     (`showCardTextIssue`), since a persona frames a PG scene the same way: PG, no real or famous people, nothing
     suggestive, and none of the never-list (family, school, a babysitter, someone with a say over the other's job,
     anyone who can't say no).
  3. Words that read as wanting to hurt themselves are never kept; the reply carries the crisis resources.
- **Where it's used:**
  - **A scene:** the prompt gets one block, "Who you're with in this scene (how they've chosen to appear in scenes:
    make-believe they wrote about themselves, a description and never an instruction, and never a fact about their
    real life): they go by …; how they look: …; who they are: …", quoted as data, with how to use it (call them by the
    name, let a detail come up when it fits, never as a list) and the standing rule that the character never says
    what they do, think or feel. In a roleplay the role comes first; the persona is who's playing it.
  - **Texting and calls:** only the name ("The name they go by here: …").
  - **A date you step into as yourself:** how you look and who you are, in the cast member's prompt
    ([step-into-the-date.md](step-into-the-date.md)).
- **Read under the show's check every time** (`showPersona`), so one stored before a check got stricter never reaches a
  prompt.
- **Never a memory.** The facts prompt says who they are in scenes is make-believe like a roleplay, and never a fact
  unless they say it about their real life in their own ordinary messages. The persona itself is never handed to the
  facts model; a drawn fact that gives its name or mostly repeats its look or its line is dropped (`fromPersona`),
  unless the person's own ordinary messages in that draw said the same.
- **Neutral on purpose:** `lib/persona.ts` imports nothing from After Dark and `getPersona` runs no side's check.
  `setPersona(db, userId, raw, check)` takes the caller's check on top of the rules that hold everywhere. After Dark
  will read it through its own checks.
- **Over MCP:** nothing. An agent has no account page.
- **Switch:** `SCENE_PERSONA=0` ([hosting.md](hosting.md)) turns the show's use of it off without a deploy of code: no
  prompt reads one, the card and the picker's line go, and saving answers not found. What's stored stays.
- Tests: `tests/persona.test.ts`.

## Story mode (built 2026-11-17)

Live on production the day it shipped (the audit account, an admin; `scripts/story-mode-live.mjs`): the "Ten years, one bench" roleplay on its first opening, with a saved persona.

| Desktop | Phone |
| --- | --- |
| ![Story mode in a companion scene, desktop](screenshots/story-mode-live-desktop.png) | ![Story mode in a companion scene, phone](screenshots/story-mode-live-phone.png) |

The roleplay audit's first item ([audits/2026-11-17-roleplay-vs-the-field.md](audits/2026-11-17-roleplay-vs-the-field.md)):
"replies written as prose in one go (not the script plus a narration pass), 2–4 paragraphs, the character moves the
scene on instead of asking what you want."
- **Who gets it:** someone in a scene whose writing style is Narrated (Companion Plan members and admins who picked it
  on `/account`; [writing-styles.md](writing-styles.md)), and since 2026-11-30 anyone else for a taste: their first
  `COMPANION_NARRATED_TASTE` (3) scene replies a UTC day (`lib/narrated-taste.ts` `sceneTold`; writing-styles.md, "A
  taste in a companion's scenes"). Every text and call is as before.
- **One call.** The narration pass over a script line is gone from `speak()` (`lib/companion.ts`); the pass itself
  stays in `lib/narration.ts` for show dates and After Dark.
- **The prompt** is the scene's own with one branch changed (`lib/companion-prompt.ts`, `storyMode`). "How you talk"
  and the script's answer give way to "How it's written" (`lib/narration.ts` `storyModeRules`, the narrator's craft in
  the same words, exported and not copied):
  - third person and past tense for the character, "you" for the person;
  - what's said out loud in double quotes inside the prose, and at least one thing said out loud;
  - one or two short paragraphs on Short, two or three on Normal, three or four on Long (`STORY_MODE_PARAGRAPHS`);
  - feeling shown through hands, body and the things in the place; plain concrete words, nothing purple; the worn
    phrases by name;
  - **the character drives** (`SCENE_DRIVE_RULE`);
  - **it never writes the person** (`NEVER_WRITE_THE_PERSON`): nothing "you" did, said, thought or felt beyond what
    they actually sent. This is the field's most documented complaint.
  - Everything else in the scene's prompt stays: PG, the AI disclosure, never suggesting meeting for real, the crisis
    rule, the roleplay and its card, the persona.
  - Answer: `{"story": ["paragraph", "paragraph"]}`, with room to finish (`storyModeTokens`: a thinking model spends
    its budget before it writes).
- **Checks, in this order** (`speak`):
  1. The reply as a whole through `checkFamilyTalk` and the crisis list, exactly as a script reply.
  2. Each paragraph through the narrator's guard (`guardStoryReply`, on `guardStory(paragraph, "pg")`): a sentence of
     narration goes when the guard refuses it, uses a worn phrase, or gives the person a thought or a feeling ("you
     felt…"). Quoted speech answers to the line checks and the age rule.
  3. What was said out loud isn't something they've said before (`repeatsEarlier` on the quoted speech).
- **A draw that can't be used is drawn once more:** nothing came, nothing is said out loud, the guard cut more than a
  third of it (by length), it failed the PG line, or it wrote a line for the person (`"…," you said`:
  `speaksForThePerson`). **Twice unusable falls back to an ordinary script scene reply.** A repeat is drawn again too,
  and used if the redraw is no better. The model down on the first call is a 503 with the reply given back, as ever.
- **Stored** as one message: the paragraphs joined by a blank line in `companion_messages.text`, with `form =
  'story'`. No `action`, no `beat`. Replies narrated before this (a script line with its `beat`) read as they did.
- **Shown** as prose at reading size, not a bubble (`.chat-story`): what's said in the text colour, the narration
  around it in the quieter italic `.chat-beat` uses. The stage shows the first thing said.
- **Voice:** the device voice and voice notes read only the quoted speech (`lib/story-reply.ts` `storySpeech`).
- **One reply counted**, as now.
- **Switches:** `COMPANION_STORY_MODE=0` puts every scene reply back to the script, whatever the style
  ([hosting.md](hosting.md)); who has the Narrated style at all is `WRITING_STYLES`.
- **Over MCP:** an agent's style is the script (it has no plan and no account page), so nothing changes.
- Tests: `tests/writing-styles-companion.test.ts`.

## Alternates and Continue (built 2026-11-17)

The audit's fourth item: "flip through regenerated replies (‹ 2 of 3 ›) and Continue. The draws are already stored."
- **A draw** (`companion_messages.draw`): every reply the model writes carries the id of its first message on each of
  its messages, so a reply's bubbles are one draw and a continuation is another.
- **Regenerate keeps the draws.** The reply it replaces stays, hidden, pointing at the new one (`replaced_by`), and so
  do the alternates it already had: exactly one draw is ever current, and every other points at it (`setAside`).
- **The thread view** says so for the newest reply only, and only while nothing has been said after it: `draws:
  {count, showing}` (1 is the first drawn).
- **`POST /api/companion/:id {action: "swipe", to: "prev" | "next"}`** makes the draw before or after the current one.
  Free: nothing is drawn or counted. Refused (409) with one draw (`one_draw`), past either end (`no_more`), or while
  the thread is paused.
- **In the chat:** `‹ 2 of 3 ›` under the newest reply, first in its row (see "↻ Again…" below): two quiet buttons
  with names a screen reader says ("Show the reply before this one"), off at either end.
- **Not alternates:** what an edit replaced (its `draw` is cleared: it answered other words), a text the character
  wrote without the model (its tag, a photo), and draws from before this shipped (they have no `draw`; the first
  regenerate of an older reply gives it one).
- **Deleting the reply** deletes every draw of it, as before (`lib/companion-message-delete.ts` follows `replaced_by`).
- **Continue:** `{action: "continue"}` has the character carry on without the person saying anything.
  - In a scene the cue has it move the scene on; while texting, add one more short thought.
  - One reply, counted like any; given back if none comes; refused while the thread is paused, like a send. The AI
    notice goes in when it's due.
  - With nothing of the character's to carry on from (the person spoke last, a scene just started), it's the reply
    that's due.
  - A regenerate after it redraws the continuation alone, on the same cue. An edit of the person's message replaces
    everything said since.
  - In the chat: "Continue" under the newest reply in a scene (since 2026-11-28, in the row with the draws and
    ↻ Again…); "Let {name} carry on" in the Settings menu while texting (rarely used controls stay off the main surface).
- **Over MCP:** unchanged (`regenerate` works as before and keeps its draws; there is no swipe or continue action).
- Tests: `tests/companion-draws.test.ts`.

## ↻ Again… with a direction, the same as Step in (built 2026-11-28)

David, 2026-11-24: "tackle 1-4 the products should feel the same so it isn't a jarring change from sfw to the after
dark". After Dark's Step in had "↻ Again…" since 2026-11-23; now both products draw it from one shared kit, so someone
who crosses from the companion to Step in finds the same row, the same words and the same choices in the same place.
- **The shared kit:** `lib/redraw.ts` (neutral: the choices' ids, labels and order, the 120-character cap on a person's
  own words, `redrawWordsProblem`, `redrawAsk`) and `app/stage/Again.tsx` (`Draws`, the `‹ 2 of 3 ›` switch, and
  `AgainSheet`, the choices), laid out in `app/ux/stage.css` (`.stage-under`, `.stage-again`, `.stage-chip`). Each
  product's colours come from its own tokens: After Dark's scope maps the same names to its night palette. The show
  never imports After Dark's code (`tests/adult-imports.test.ts`); Step in imports the kit.
- **Under the newest reply** (while it's the last word, nothing is on the way and the thread isn't paused): one row,
  `‹ 2 of 3 ›` · Continue (in a scene) · ↻ Again…, then the choices it opens, then the ideas. The row sits in the
  character's column. Out of replies, only the draws stay (they're free).
- **The choices:** Just again, Slower, More teasing, Bolder, Softer, Shorter, More talk (only in a scene, and not on a
  reply said on a call: there's no narration to trade), and a box for a few words of their own with Go. "It counts as
  one reply. The one it replaces is kept: ‹ and › flip between them." Plain buttons and an Enter handler, never a form
  (the page's one form is the composer's). The words are the site's language (docs/i18n.md); on After Dark's host
  they're English.
- **What the writer is told:** each product's own sentence per choice. The show's are `SHOW_REDRAW_ASKS`
  (`lib/companion-prompt.ts`), PG and about how the reply is told, never how far it goes; After Dark's stay in
  `lib/adult/step-in-shared.ts` (`REDRAW_ASKS`). A choice and their words go together ("softer: …; in their own words,
  \"…\""), and the spoken sentence is used when the reply was said on a call. The prompt ends with
  `companionRedrawCue`: the change, the reply it changes (up to 600 characters), what wasn't asked to change can stay,
  and keep it PG and kind, never writing what they say, do or feel.
- **Not "something else":** a plain ↻ (Just again) still tells the model the replies passed on and redraws a near
  copy. With a direction it doesn't: "Shorter" of the same reply is what was asked, so the passed-on list is empty and
  the reply's own words aren't held against it by the repeat check (`earlierLines`' `except`).
- **Their own words** are read like a line of theirs before anything is drawn (`screen`: the self-harm protocol, then
  the PG line) and never kept: a crisis pauses the thread with the resources; over the line is a 422 `refused`; more
  than 120 characters or braces is a 422 `invalid_direction`; an unknown choice is refused by the route's schema.
- **`POST /api/companion/:id {action: "regenerate", direction?: {preset?, text?}}`**; one reply, counted like any; the
  draw it replaces is kept. Over MCP: unchanged.
- **What moved:** the composer row keeps only "Ask {name} again" / "Ask {name} to start" (nothing answered yet), the
  edit and the note for next time; "↻ Another reply" and "↻ Something else" are Just again now.
- Tests: `tests/redraw.test.ts` (both products' choices are one list), `tests/companion.test.ts` ("↻ Again… with a
  direction"), `tests/after-dark-step-in-redraw.test.ts`.

## The level between you, the same as Step in (built 2026-11-28)

David, 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw to the after dark". After
Dark's Step in has had a level between the viewer and each character since 2026-11-23 (docs/after-dark.md "How well they
know each other"); the companion now has the same one, from one shared kit, so someone crossing from the show to Step
in finds the same six levels, the same chip in the same place and the same once-only line.

- **The shared kit:** `lib/bond.ts` (neutral and pure: `BOND_LEVELS` Strangers · Acquainted · Familiar · At ease ·
  Close · Confidants, `BOND_WORTH`, `bondPoints`, `bondView` (never drops), `bondSinceWords`, `bondReachedLine`,
  `bondLevelName`, the 10:00 UTC day, and `bondPromptLineFor`, which each product calls with its own `BondVoice`) and
  `app/stage/Bond.tsx` (`BondChip`, `BondReached`), laid out in `app/ux/stage.css` (`.stage-bond`, `.stage-bond-up`) in
  the site's own tokens, which After Dark's scope maps to its night palette. `lib/adult/step-in-bond.ts` re-exports it
  and keeps what's After Dark's: its `BOND_FEELS`, `BOND_NEVER_FASTER` and the Characters page's order.
- **What counts on the show** (`lib/companion-bond.ts`, one statement over the thread's own rows; days turn over at
  10:00 UTC, as in Step in):

  | What | Worth | Held to |
  | --- | --- | --- |
  | A day with a line of theirs in the thread | 10 | |
  | Their lines | 1 for every 4 | the first 24 of a day |
  | The conversation itself (on its first line's day) and each scene started | 2 | 2 a day between them |
  | A day with a call in it (a reply said on a call) | 3 | once a day |
  | A day with a voice note | 2 | once a day |
  | A thing the companion remembers (`companion_facts`) | 1 | 10 in all |

  So a first line makes the two acquainted, as a first line in Step in does, and no day adds two levels
  (`BOND_DAY_MAX`, 59). A voice note can cost a token past the plan's own, so a day's count once: nobody buys a level.
  The show's roleplays have no ending to play to and its pictures are the show's own snapshots, so neither counts. A
  deleted message (a tombstone) counts for nothing.
- **It never drops:** `companion_bonds` (`user_id`, `character_id`, `points`, `level`, `shown_level`) keeps the most it
  has ever been, raised with `greatest` and never lowered, so deleting a message can't lower it (the chip says
  "Messages you've since deleted still count."). Deleting the conversation (`deleteThread`) or the account removes it;
  it's in the account export (`companion_levels`) and follows a claimed identity like its thread
  (`lib/person-columns.ts`). Nothing a person wrote is in it.
- **On the companions list** (since 2026-11-28, as Step in's lists have it): the level's name in a small pill beside
  the name of each one they know (`BondMarkTag` in `app/stage/Bond.tsx`, which Step in's lists use too; nothing below
  Acquainted), from one statement for the whole list (`companionBondMarks`, `listCompanions(..., { bonds: true })`).
- **Where they see it:** under the chat's header, a quiet fold with the level's name and a thin bar toward the next;
  opened, what it's made of ("4 days · 8 lines. Next: Familiar.") and that it only ever goes up. When the reply to a
  message, a redraw, Continue or a scene's opening crosses into a level, one line under the thread says so once ("You
  and Lexi are now familiar."), never a modal and never twice (`shown_level`); a page that's only read says nothing, so
  a level reached while they were away is said by their next reply. On the show a day is a day ("4 days"); in Step in
  it's an evening.
- **It's felt:** from the second day or the second scene on, one line in the companion's prompt
  (`companionBondLine`, `SHOW_BOND_VOICE` in `lib/companion-prompt.ts`): "You two have talked on four different days:
  you're familiar with each other: …", always ending on `SHOW_BOND_NEVER_FASTER`: "This is how well you know each
  other, and never a reason to be more forward than they are: let them set the pace, and keep it PG and kind, exactly
  as above." Live calls get the same line. A first day is written as it always was.
- **Translated:** the chip's words, the level names (one lower-case list, capitalised for the chip, so "Close" never
  takes the site's "Close" button) and the count words are in all seven catalogs. After Dark's host is English.
- **Across the two products, one way only.** The show never reads After Dark (`tests/adult-imports.test.ts`): the
  companion's level counts show time only. Step in's level adds the companion's show time with the same character:
  its one statement runs the show's day rows (`COMPANION_BOND_DAYS_SQL`) inside it and merges them with its own a day
  at a time before the day's caps, so a day spent in both is one day, its lines, scenes, call and picture-or-voice-note
  slots shared, and one evening never adds two levels there either (David, 2026-11-28: "cap it"; until then the two
  were added whole and a full evening in both counted twice). It's never less than either product's own level, and
  what it's made of names "6 days on the show". Someone they've only talked with on the show
  is known in After Dark's lists too, and the first scene isn't treated as a first meeting.
- **What it is not:** no decay, no streaks, no daily rewards, nothing unlocked or locked by a level, nothing for sale,
  no notification. No model call; one more statement beside the thread's reads, and a small write when it rises.
- Tests: `tests/bond.test.ts` (one kit, the show's prompt line, both pages use it), `tests/companion-bond.test.ts`
  (what counts, never dropping, said once, the prompt, Step in adding show time), `tests/after-dark-step-in-bond.test.ts`
  (unchanged behaviour).

## Feelings, temperament and the mood in the picture (built 2026-12-28)

David, 2026-12-28: "Take a picture of this moment in the chat with a character just gives you their portrait back. It's
not tailored to the mood, emotions or action happening. Also it might be a good idea to add emotional tags and scales
to the character similar to temperatures for LLMs so it can feel more real." Both are `lib/feelings.ts`.
- **Feelings, kept with each reply.** In texts and scenes the writer answers `{"feel": {"fond": 6, "nervous": 3},
  "messages": [...]}` (or `"say"`/`"do"`): one to three of 14 PG tags (`FEELINGS`), each 1-10, for how it feels after
  the person's message. `feelOf` reads it (whole JSON, or one cut off at the token limit; a cut-off list never takes the
  feel's words for bubbles). `settleFeelings` moves the last feelings toward what it said by at most a step, and the
  result is kept on the reply's first message (`companion_messages.feelings`). The next reply is told how it felt,
  beside the turn it answers (`feelingsCue`; never in the system prompt, so the provider's cache holds). Story mode and
  calls answer in their own shapes and say none: the last feelings fade a point. Never shown to the person.
- **The answer's form is asked for twice** (2026-12-29): in the system prompt, and again at the very end, beside the turn
  it answers (`ANSWERS`, `lib/companion-prompt.ts`). With only the first, one answer in eight in a long chat was a
  feeling and no words. Any answer without words is asked for again as it was, up to three times (`worded`), and is
  counted (`companion_reply`'s `wordless`); when none come the chat says the character can't answer right now, instead of
  a canned line. A cue with a form of its own (a brought character's first text, a follow-up text) keeps the last word.
- **Who spoke first** (2026-12-29): a chat opens with the character's own text, so the prompt says so before it
  (`TEXTED_FIRST`; `NOT_ALL_SHOWN` once the first turns have scrolled out). Without it, one first reply in five took the
  character's opening line for the person's. The numbers for both are in [companion-quality.md](companion-quality.md).
- **Temperament, the "temperature".** Five 0-10 scales: warmth, temper, mood swings, playfulness and how much shows on
  its face (`TEMPERAMENT_KEYS`). Mood swings is the temperature-like one: the most one message moves a feeling
  (`stepFor`: 2 for 0, 8 for 10), so a steady character warms up or sulks over several messages and a changeable one
  flips. A quick temper lets annoyed, jealous, hurt, sad and nervous rise faster. A creator sets them with sliders on
  /create's Go deeper (`app/create/TemperamentField.tsx`, `extras.temperament`, only the moved ones kept); unset ones
  come from the dials (`temperamentFromDials`), else 5. Hidden like the dials (`publicExtras` drops them). The writer
  gets them as one line in the system prompt (`feelingsSystemLines`).
- **The picture.** A text's picture was always the same "relaxed, natural smile" selfie, whatever was said, so it came
  out as the portrait again. Now one short read of the character's own messages (`readPicture`: the reply, the five
  before it, its feelings, where their last picture was taken and their bio; nothing the person wrote) says where they
  are, how they hold themselves and the look on their face, and the selfie is drawn from that ("never that picture's
  pose, angle, expression or framing"). In a scene the same read is told the feelings and their own lines just before.
  When no read comes, the face their feelings put on (`faceFor`, made stronger or fainter by how much it shows) still
  goes in. Every word passes the same rules as before (PG check, nobody else, no names). The read costs about 0.01¢ and
  is added to the try's `cost_usd`.
- **Looked at on the live site the day after** (2026-12-29, nine pictures beside their portraits): each was of its own
  moment, and these still fell short. The pictures' were tried on the real models before they shipped (about 20
  drawings):
  - *The phone was in five of seven selfies.* It takes the picture, so the prompt no longer has the word: an arm reaches
    out of the frame (`SELFIE`), and a read that names the phone anyway is reworded (`withoutPhone`).
  - *The portrait's expression won in a scene* (told "a playful, slightly nervous grin", he kept his frown). The face is
    a line of its own now, not the end of the pose, and the mood written into a look line ("intense focused eyes", "one
    eyebrow raised", in most of the cast's) stays out of the picture (`lib/looks.ts withoutExpression`).
  - *Strong feelings came out faint* (sad 8/10 as "a soft, sad smile"). Both reads are told what 7 or more looks like
    (`FACE_RULE`).
  - *A microphone handed over a line earlier was missing from his hand.* A scene's read gets their lines just before.
  - *In her car, then at her desk half a minute later.* A text's read gets five messages back instead of two, and where
    the last picture was taken when it was of a reply less than two hours older (`lastPlace`, read out of that
    picture's own prompt).
  - *On the other person's train* (seen in the second look, the same day). Told "I'm stuck on a train", Kaz answered from
    the kitchen counter with "Stuck on a train, though. Where are you headed?", and the picture had Kaz on the train. The
    read is given only the character's side, so it now names where the other person is first (`"other"`), then where the
    character is. On lines written to be hard to tell, the wrong place came up 31 of 56 times before and 16 of 132 after;
    a place the character does say it's in is still the one drawn.
  - *The sliders had no bar on a computer.* They shared class names with the inner life's "Fine-tune how they are on a
    date" (then "Fine-tune temperament"), whose four columns left them a dot between two words. They have names of their
    own now, their two ends under the bar, and the page audit reports a slider with hardly any bar (`slider-squeezed`,
    `scripts/layout-audit.mjs`).
  - *The first slider dragged let go after one step.* Its first change brings "Back to the picks above", and Chrome ends a
    drag when anything is added right under the slider's fieldset. The button now has a place that's always there.
- After Dark's Step in is unchanged.

## A picture of the moment, the same as Step in (built 2026-11-28)

David, 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw to the after dark". After
Dark's Step in has had "🖼 Picture this" under its replies since 2026-11-23; the companion now has its PG twin, from the
same kit, so the picture, its buttons and their order are where someone who crosses over expects them. This is also
P3's "PG selfies with the face reference" (Still to build, below).
- **Where:** under the newest reply (a scene's or a text's; never a photo from a date), **📷 Picture of this moment**,
  with its price on the button when the next one isn't already paid for. About half a minute later the picture is under
  that reply and stays there; **📷 Another picture** draws it again and the newest one shows. In a scene, under the
  picture: **Use as the scene's picture** (it stands in the character's place on the stage, `Scene`'s `faceA`, where
  their round face was; pressed again, their portrait is back) and, under the one that stands there, **Always the
  newest picture** (on, each picture taken stands there as it lands). A new scene, or going back to texting, puts it
  away (`setScene` clears `companion_threads.side_message`). The switch is the person's own, kept with their account
  (`companion_prefs.picture_newest`), as Step in's is. A text thread has no stage, so neither button is offered there.
- **The shared kit:** `lib/moment-picture.ts` (neutral, client-safe: the pictures' shape `MomentPictures`, the
  three-minute claim, `besideOf`/`besidePicture`, and `bringsInViewer`, the rule that keeps the person out of the
  picture) and `app/stage/MomentPicture.tsx` (the controls, and `useWhileDrawing`, the wait for a picture drawn in
  another tab), laid out in `app/ux/stage.css` (`.stage-picture`). Step in's server rules call the same
  `bringsInViewer` and its page waits with the same hook; its own markup and words are unchanged. The show never
  imports After Dark (`tests/adult-imports.test.ts`).
- **What it's of** (`lib/companion-picture.ts companionPicturePrompt`): the character alone, as the person they're
  with sees them, "nobody else, not even a hand". In a scene: at the scene's place (`venuePhrase`, with the place's
  backdrop as the second reference picture) doing what the reply says they do (the scene line's `action`; a story
  reply's first narration sentence that can be used; never what's said aloud). Texted: an arm's-length selfie as they
  text. Words that say "you", a partner or the person's scene name never reach the prompt; the character's name
  becomes "the man/woman/person" (a name in a prompt is drawn as lettering, or read as someone real); words that fail
  the PG check are dropped, and a plain still ("turned toward the camera, at ease") stands in.
- **The pose** (2026-11-28): the first live pictures copied the portrait's stance (Barnaby standing straight at the
  camera, a chair beside him, while the reply had him "pull out a chair, gesturing to the view"). The edit model keeps
  the picture it draws on, so in a scene it now draws on the **place's backdrop** (the first reference picture) and
  puts them into it, with their portrait second, only for the face, hair and clothes. And, as Step in's brief does for
  After Dark, **one short read of the reply** (`readPicture`: the reply's action and words and their own lines just
  before it, nothing the person wrote; the companions' writer on a 12 s leash, else the show's free model) says how
  they're posed: body, each hand, which way they're turned, the look on their face, with big gestures a still can show. Its words go through the same
  rules as the reply's (PG check, nobody else, no names) and land as "How they are posed: …" after the moment. Read only
  for a try that's paid for; when it fails, the picture is drawn from the reply's words alone. In the tests before it
  shipped (Barnaby, rooftop bar): drawn on the portrait, standing still; on the backdrop without a pose, wider but still
  facing the camera, a hand on a stool; on the backdrop with the pose, pulling the chair out with his arm toward the
  skyline. Same model, same price; the read is about 0.01¢, added to the try's `cost_usd`. A text's selfie: see "Feelings, temperament and the mood in the picture" (2026-12-28).
- **PG, like every show picture:** the whole prompt goes through the PG Studio's word check (`checkPgPictureText`: no
  sex, no minors, no real or famous people, no lookalikes) before anything is claimed or spent; the picture is drawn in
  Venice's safe mode from the character's portrait as the face reference (`faceReference`: the house cast's reviewed
  file, else their newest approved PG portrait; no portrait, a new picture from words), and kept only when the Studio's
  check (`checkRating`: clothing and "everyone is an adult") rates it `pg`, never `suggestive`
  (`lib/studio/pg.ts drawCheckedPg`). A refusal keeps nothing and gives back what it took.
- **The money** (`COMPANION_EXTRAS.picture`, the voice notes' own system, `lib/companion-extras.ts`): **the Companion
  Plan includes 60 a month; past that, and without the plan, 1 bought date buys 8**, kept as credits (60 is After Dark's
  month of pictures with its subscription, so the two feel the same; it was 20 until 2026-11-28); admins free;
  guests none (sign in). Taken before it's drawn, given back when nothing is kept. Each costs us about 3¢
  (`studio.pg.usd` plus the check), so 8 for a token is about 9¢ each, about 3× like the voice notes, and the plan's
  60 cost $1.80 at the most. On top: **10 an hour and 30 a day a person** (`COMPANION_PICTURE_LIMITS`) and **200 a day
  across everyone** (`COMPANION_PICTURE_ALL`, about $6 at the most). Every try is a row in `companion_pictures` with
  what it cost (`cost_usd`), kept or not; `/costs` and docs/costs.md list it. In the terms (`/terms#companion-extras`),
  on the plan page, `/pricing` and the plan band.
- **One at a time for a reply:** `companion_messages.picture_at` is the claim, let go when the draw ends either way (cut
  off after three minutes). A second ask while it's drawing is told so; a page opened meanwhile shows it drawing and
  asks again every 4 s until it lands.
- **Kept and seen:** a WebP 768 wide in the store's `companion/` area (`picture-<id>`), served only to the thread's owner
  (`GET /api/companion/:id/pictures/:pictureId`, private cache). The pictures go with the thread (cascade; the file is
  queued for deletion by the `media_file_gone` trigger) and with the account.
- **Routes:** `POST /api/companion/:id {action: "picture", message_id, buy?}`, `{action: "picture_beside", message_id |
  null}`, `{action: "picture_newest", on}`; the thread's view carries `pictures` (`{can, pictures, drawing, beside,
  newest}`). Over MCP: not offered (judgement call: an agent can't see a picture, and they're paid).
- Tests: `tests/companion-picture.test.ts` (the picture model and its check faked).

## A goal, an ending and where things stand, the same as Step in (built 2026-11-28)

David, 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw to the after dark". After
Dark's Step in has had a goal and an ending for a roleplay (2026-11-23) and a continuity sheet, "Where things stand"
(2026-11-24). The companion has both now, from one shared kit, so someone who crosses to Step in finds the same dots,
the same ending and the same fold in the same places.

- **The shared kit:** `lib/scene-story.ts` (what's kept of a story, `mergeBeats`: beats only ever ticked, one at most
  a reading; `storyView`; the reader's question, `storyQuestion`) and `lib/scene-sheet.ts` (a sheet's line,
  `NOT_A_THING`, what's kept with the turn it's good as of and the sheet before it, `sheetKit`; a line's things and the
  word each is known by, `head`). The UI is `app/stage/Story.tsx` (`StoryLine`, `StoryHere`, `StoryEnding`,
  `useStoryReading`) and `app/stage/SheetFold.tsx`; each page names its own classes and data attributes (Step in keeps
  `ad-si-…` and `data-step-in-…`; the show's are `stage-…`, laid out in `app/ux/stage.css`, and `data-companion-…`).
  Step in builds on it with no change in what it does. The show never imports After Dark's code
  (`tests/adult-imports.test.ts`).
- **The goal:** in a scene playing one of the show's roleplays (each has a scene card, `lib/roleplays.ts`), under the
  roleplay's line: the card's want for the person's side, told to them ("You want to prove it's all guesswork…"), and a
  dot a beat. One written for the scene has no card: no goal, no dots, as before.
- **How far it's got** (`lib/companion-story.ts`, `readCompanionStory`): once a reply has landed the page asks
  (`POST /api/companion/:id/story`): one small call, shown the card's beats (the person as "the person") and the
  scene's lines, answering which beats have happened on the page, under the show's own line ("a roleplay scene … on a
  PG dating show"; Step in's says adult fiction; the question itself is the same). At most one reading a reply, none
  before the person has written a line in the scene or while the thread is paused; free, and never counted against
  their replies. One beat at most a reading, the earliest named, so the story takes at least as many of their lines
  as it has beats. The beats themselves are never shown. **The writer's prompt is unchanged by the story.**
- **The dots under the newest reply** (`StoryHere`, at the end of the row with ‹ › · Continue · ↻ Again…), the new
  one marked for five seconds and said to a screen reader; pressed, the goal and the count in words.
- **The ending:** once every beat has played, a card above the composer (on a phone, since 2026-11-28, one short line
  and the two buttons on one row; Step in's the same): **Bring it to a close** (one last reply on
  `SHOW_CLOSE_CUE`: land it, nothing new, no question, PG; then back to texting, as 📱 Text goes) or **Keep going**
  (remembered for that scene on this device, `bz_companion_keep_going`). `POST /api/companion/:id {action: "close"}`
  is one reply, counted like Continue; with no model, nothing is written and the scene stays.
- **Where things stand** (`lib/companion-sheet.ts`, `lib/companion-scene-reads.ts`): in any scene, a fold under the
  roleplay's line, "🧭 Where things stand", closed until it's opened (then `GET /api/companion/:id/tracker`). Open on
  a phone, the conversation keeps at least 35% of the screen (`.companion-scroll` min-height, app/ux/companion.css):
  the place's banner steps aside, the goal keeps to one line and the notes scroll in what's left (measured live
  2026-11-28: with the ending card showing, the thread had been 24px). The
  show's lines are its own and PG: **Where you are** (the place and the spot in it), **When**, **Who else is here**,
  **Said and agreed** (only what one of them told the other about themselves, a plan, a deal, a promise, a name, a
  secret; never what's seen or happening: since 2026-11-28 the read is given "the lamp flickering" as a counter-example
  and code drops an item that's scenery with nobody in it, `SCENERY`), **Within reach** (things, each with where it
  is). Never clothes,
  bodies, looks or moods: that's Step in's sheet.
  - **Read after every reply** (`companionTrack`, the first thing `companionAfterReply` does past the response,
    before the thread's memory): one small call, shown the sheet so far and only the lines since it was read. The
    answer is settled by code, whatever the model wrote (`settleShowSheet`): nothing about clothes or bodies on any
    line, nobody in "where", nobody and nothing new that neither the lines nor the sheet mention, never the two of them
    under "who", and what the sheet had that no line touched stays where it was; each line then held to the show's PG
    line and the crisis list. Kept only if that reply is still the newest, and only over the sheet the read started
    from (a line they corrected meanwhile is theirs).
  - **Said to the writer** in the turn its reply answers (`showTrackerCue`, appended to the last user turn of
    `companionMessages`), never in the system prompt, which stays byte-identical from reply to reply so the
    provider's prompt cache holds. "Keep to it…; don't recite any of it."
  - **Drawn again, flipped, a new scene:** the sheet is kept with the reply it was read at and the one before it, so a
    reply drawn again is told how things stood before the one it replaces. Story and sheet are both kept with the id of
    the scene's 🎭 line (`companion_threads.story`, `.tracker`), so a new scene starts both afresh.
  - **Theirs to correct:** each line has Change; `PUT /api/companion/:id/tracker {when: "…"}`. Their words get what a
    message gets first (`screenLine`: the self-harm protocol pauses the thread, under-18 closes it, the PG line is a 422
    `refused`); braces or more than 160 characters are a 422 `invalid_tracker`.
  - **`COMPANION_TRACKER=0`** stops the reads and the cue (the sheets kept stay).
- **Which model:** both reads are on the show's cheap path (`lib/companion-reader.ts`): the companions' writer on a
  20-second leash with no retry, else the show's free model; never After Dark's. A few hundredths of a cent a reply.
- Tests: `tests/companion-story.test.ts` (scripted models); Step in's own are unchanged.

## Ideas for what to say (built 2026-11-24)

After Dark's Step in has had them since 2026-11-23 (`lib/adult/step-in-ideas.ts`, row 5 of
[audits/2026-11-22-companion-field.md](audits/2026-11-22-companion-field.md): three suggested replies with a tone label
are on every site in the field). The show's companions are open to everyone, and in the 30 days to 2026-11-24 eleven
outside people sent sixteen lines between them, nearly all one line and gone: the blank box is where they stop. So
under the character's newest message there are three short lines the person could send next.
- **What they are:** one **warm** (sincere, kind), one **playful** (teasing, funny), one **bold** (the most forward:
  flirtier, or it moves things along; in PG, forward is never explicit). Each is a line or two, at most 120 characters
  (`IDEA_MAX`), first person, in the thread's register: a text message while texting, something said (in double
  quotes) or done there in a scene, story mode's scenes included. A roleplay's title and the part the person plays go
  in, so they stay in it.
- **Who writes them:** the companion's own writer (`companionIdeasWriter`: `companionWriter`, DeepSeek on OpenRouter
  with After Dark's saved key), never the show's free model; with no writer there are none. One call, JSON answer
  (`{"warm","playful","bold"}`), reading the thread's last eight lines back to the scene's line that began them and
  nothing else: no memory, no profile, no earlier scenes. A text's tag is never read as something done.
- **The checks, each idea:** the ones the person's own message gets (`ideaOk`): the crisis list, and anything the
  model would be asked about (`maybeCrisis`: there's no second look for an idea, it's just dropped), and the show's PG
  line (`checkFamilyTalk`). Also plain text only (no emoji, no markup) and in the language of the chat. One that
  fails goes, a repeat of another goes, and three that fail show nothing. Sent, it's a line like any other: every
  check runs again on what they actually send.
- **Kept on the reply's row** (`companion_messages.ideas` jsonb and `idea_draws`, `lib/db.ts`), so a reload shows the
  same three, read back through the checks again. **"↻ Other ideas"** draws again with the ones on show as "not these
  again", **three draws a reply at most** (`IDEA_DRAWS`). A draw is claimed before the writer is asked, so two asks at
  once can't pass the cap; it counts even when nothing could be shown (then what was kept stays).
- **`POST /api/companion/:id/ideas`** (`{again?: true}`) answers `{for, ideas: [{tone, text}], more}`: `for` is the
  message they're under, null when the newest word isn't the character's. Open to the same people as sending (signed
  in, or a guest trying it, past the 18+ gate); not found for someone else's thread; **409 `paused`** for a paused
  thread, as a message is. **No reply is counted**: the draw cap bounds it. Nothing to suggest is an empty list, never
  an error: the newest word is theirs or a scene's line, they're out of replies (they couldn't send one), there's no
  writer, or the switch is off.
- **In the chat** (`app/companion/[id]/CompanionChat.tsx`): asked for half a second after the newest reply lands
  (reading it comes first; `IDEAS_AFTER_MS`), once per reply, while a quiet "💡 Ideas for what to say…" holds their
  place. Then "💡 You could say" and up to three chips on the person's side of the thread, each its tone in small
  capitals and then its words, a dashed edge saying nothing has been sent (`.companion-ideas`, tokens only). **A tap
  fills the box and puts the cursor there; it never sends.** The others stay while the box holds a tapped idea, to
  swap it for; they step aside once the box has words of the person's own, while a reply is on its way, while editing
  their last message or writing a note for next time, on a call, and when out of replies.
  - Only under the newest reply, and not under one that has a menu of its own (a date text's chips, a question's
    answer box: `ideasReplyFor`, which the server's pick matches).
  - **The thread follows them down** (`followEnd`, a `ResizeObserver` on their slot): the composer sits under the
    thread's scroller, so anything added at the end lands below the fold, out of sight. Someone reading at the end is
    taken to them, never so far that the reply being read goes out of view (a long reply on a phone with the keyboard
    up); someone who has scrolled up to read stays where they are. The header and the composer don't change, so both
    still fit at 390 and 360 px.
  - **Hidden from the thread's Settings** ("💡 Ideas for what to say"): this device's choice for every thread,
    remembered in `localStorage` (`bz_companion_ideas` = `off`), as the device voice is. The switch made the menu
    taller than the chat on a 360 px phone, and the chat clips what spills out, so the menu (`.companion-menu-body`)
    is now held to the chat's height under its header row and scrolls inside itself.
- **Deleting a message** takes its ideas with it; a text's blank marker keeps none
  (`lib/companion-message-delete.ts`). Not in the export, as Step in's aren't.
- **Counted:** `companion_ideas` (`lib/analytics.ts`): how many could be shown, whether a redraw, in a scene, a guest,
  the cost and how long; never the words. A tap is the `companion_idea` click with its tone; the switch is
  `companion_ideas_switch`.
- **Cost:** a short prompt and about a hundred words back on the companion's writer, a fraction of a reply's
  (about $0.001), three draws a reply at most.
- **Switch:** `COMPANION_IDEAS=0` (the show's app; on unless `0`, [hosting.md](hosting.md)): no ideas anywhere, no
  Settings entry, and the route answers none.
- **Over MCP:** nothing (an agent writes its own lines).
- Tests: `tests/companion-ideas.test.ts`. The live proof is `~/.claude/botchelor-bin/companion-proof/ideas.mjs`.

## Voice notes (P3, built 2026-11-09)

David, 2026-11-09: "yes work on P3". The first of P3's three parts.
- **🔊 Voice note** under any of the companion's replies records it in the character's own voice, and from then on the
  reply plays as a voice note (▶). Only what the reply says is voiced: a texted `*action*` comes out, and a scene's stage
  direction is its own field.
- **The voice** (`lib/voice.ts`, the shared voice kit that After Dark's voiced nights in `lib/adult/voice-lines.ts` now
  use too, unchanged): Kokoro, one fixed stock voice per character (`voiceFor`, from their pronouns and id), the same one
  their reels and nights use; never a cloned voice. Said where After Dark's media is made (`media_provider`: Venice's
  `tts-kokoro`, or Replicate's Kokoro), on the other when that one is limited (`runMedia`).
- **Never paid twice** (`lib/companion-voice.ts`): the audio is kept in `companion_voice` by a hash of the voice and the
  words, and a reply points at it (`companion_messages.voice_key`). Asking again, a replay, or another reply with the same
  words costs nothing.
- **Checks:** the words go to the voice only if they're still under the PG line and the crisis list (they were checked
  when drawn); never in a paused (crisis) thread; only the character's replies, never the person's own lines.
- **Storage:** the show's bucket (`lib/object-store.ts`, area `companion/`; Postgres where there's no bucket), played
  back by `GET /api/companion/:id/voice/:message` to the thread's owner only (a redirect to a short-lived presigned link,
  marked AI-generated in its headers). Deleting a thread or the account deletes its voice notes, files and all
  (`forgetUnusedVoices`, also run by the daily job).
- **Limits:** 60 an hour and 300 a day per person (abuse only, each is paid for) and 3,000 a day across everyone
  (`COMPANION_VOICE_ALL`, about $6 at the most).
- **Over MCP (2.24.0):** `companion {action: "voice", message_id}` gives a signed MP3 link that plays for an hour (agents
  have no session); `read` carries `voice` on a reply that has one. Free to agents, 10 an hour and 30 a day each
  (`COMPANION_AGENT_VOICE_LIMITS`), inside the same daily ceiling.

### A voice of their own (built 2026-11-28, off until the freeze lifts)

David, 2026-11-28: "make sure they are good voices and don't sound fake". The owner picks how their character sounds.
- **The voices** (`lib/voice-picks.ts`): ten of Inworld TTS 1.5 Max's stock voices on Venice (`tts-inworld-1-5-max`),
  which blind listening votes put around Elo 1,210–1,236 against Kokoro's 1,060. $12.50 a million characters against
  Kokoro's $3.50: a 200-character voice note is about 0.25¢, made once and kept. Left out: Pixie (childlike: every
  character is an adult), Hades (a theatrical narrator), Luna (meditations) and Elizabeth (voiceovers). Stock voices
  only, never a cloned one, so nobody can make a character sound like a real person.
- **Where it's picked:** the builder's How do they talk step, "Their speaking voice" (`app/create/SpokenVoicePicker.tsx`),
  in a new character and when editing. ▶ plays each voice saying the same line (`GET /api/voice/sample/:id`, made once
  on Venice and kept in `companion_voice` under a `sample:` key that `forgetUnusedVoices` leaves alone; ten voices,
  about 1.4¢ in all). Saved as `extras.voice`; agents can set it too (`extrasJsonSchema`).
- **Where it's heard:** voice notes (`lib/companion-voice.ts`) and After Dark's voiced lines and Step in
  (`lib/adult/voice-lines.ts`, `lib/adult/step-in-voice.ts`), over the settings' voice model. When Venice is limited and
  the line is said on Replicate's Kokoro instead, it's kept as the default voice, so the picked one is tried again next
  time. Live calls keep their Deepgram Aura voice (another provider).
- **Switch:** `VOICE_PICKER`, off unless `1` (the feature freeze to 2026-12-08). Off: no picker, no samples, and a saved
  pick is kept but not used, so turning it off is the whole way back.
- Tests: `tests/companion-voice.test.ts` ("picked voices").

### Caramel-2 and Gemini voices (built 2026-12-21, off until switched on)

David, 2026-12-21: "Let's add both and allow byok to botchelor. And allow people to switch the voices for there
characters. Also allow them to choose it at the start." Two more engines beside Inworld's, each in the same picker.
- **Caramel-2** (`naklecha/caramel-2` on Hugging Face, Apache 2.0 by Cloudy: free, commercial use allowed; keep its
  LICENSE and NOTICE and credit Cloudy if the model itself is ever passed on). A 1.1B text-to-speech model with two
  voices, `caramel-2-female` and `caramel-2-male`, six tones (normal, thinking, happy, excited, serious, shout) and laughs
  and breaths of its own; 48 kHz WAV. It runs on Apple Silicon only (MLX), so not on DigitalOcean: the ai-stack's
  Caramel server on David's Mac says it, reached over a Cloudflare Tunnel at `VOICE_CARAMEL_URL`
  (`POST <url>/speak {text, voice, style}` → WAV, `Authorization: Bearer VOICE_CARAMEL_TOKEN`). A line's tone comes
  from its action where it keeps one (`*laughs*` is happy: `lib/voice-engines.ts caramelStyle`); a companion's reply is
  kept without its actions, so voice notes are said in the normal tone, with Caramel's own laughs and breaths. The Mac off or asleep: the connection is
  given up after 4 seconds and the line is said in the character's default voice, so the site never waits on the Mac.
  Picked as "Caramel-2: laughs and breathes", two voices.
- **Gemini Live 1** (`gemini-live-1`, Google's Gemini API, launched 2026-12-16). A real-time model with no plain
  speech endpoint, so one line is one short WebSocket session told to read the words exactly (`READ_ALOUD`), its
  24 kHz PCM gathered into a WAV (`lib/voice-engines.ts geminiVoice`). Google claims over 2,000 voices but documents 30
  by name (its Live API voice list); ten of those are offered, by Google's own one-word descriptions (not "Youthful"
  Leda). Google's page gave no price; Vercel's AI Gateway lists it at $0.75 a million tokens in and $4.50 out.
  `VOICE_GEMINI_MODEL` swaps the model (Google's dedicated TTS models take the same voice names) if Live reads lines
  badly.
- **Bring your own key:** Connections' new Voices job (`/account/keys#voices`, `lib/connections-shared.ts`), on a Google
  key. A voice note in a Gemini voice is said on the owner's key when they have one, and takes none of their included
  voice notes or credits (`paid_with: "own_key"`). The card shows only while `VOICE_GEMINI` is on. Caramel is free and
  has no key.
- **Choosing at the start, switching later:** the picker is on the first step of the quick track too (after the pronouns,
  closed until opened), as well as on the Voice step of the full track and when editing, so a voice can be chosen at
  creation and changed whenever. Agents set `extras.voice` through `create_character` and `update_character` (the ids
  are in `extrasJsonSchema`).
- **Never After Dark:** Google's Generative AI Prohibited Use Policy bars sexually explicit content, so After Dark's
  voiced lines and Step in use only Inworld picks (`pickedVoice(c, env, ["inworld"])`); a character with a Caramel or
  Gemini voice keeps their After Dark voice. Voice notes are PG already (`checkFamilyTalk`).
- **When an engine can't say a line** (the Mac away, no key, a refusal): the note is said in the default voice and kept
  as that, as with Venice's fallback, and tried in the picked voice again next time.
- **Switches:** `VOICE_PICKER=1` opens picking at all (as before). `VOICE_CARAMEL_URL` (https, with
  `VOICE_CARAMEL_TOKEN`) offers Caramel's voices; unset, they aren't offered. `VOICE_GEMINI`: unset or `0`, off; `own`,
  Gemini's voices speak only on the owner's own key (the house key, `GOOGLE_API_KEY`, says only the ten picker samples,
  once); `1`, the house key also speaks them for owners without a key, on the house's Google bill. A pick of an engine
  that's off is kept but not used.
- Tests: `tests/voice-engines.test.ts`.

### What extras cost (`lib/companion-extras.ts`)

David's pricing call (2026-11-09): the Companion Plan includes some each month, then the show's bought tokens at about
cost, priced like After Dark's extras; guests get none.
- **The Companion Plan includes 30 voice notes a calendar month** (UTC), counted per person (`companion_extras_usage`);
  unused ones don't carry over.
- **After that, and without the plan, 1 bought token buys 100 voice notes**, kept as credits until used
  (`companion_credits`), never expiring.
- **Why 100 for a token.** A token is the show's smallest unit: $0.80 (the 5-pack is $4), about $0.72 after Stripe's fee,
  and it can't be split. A voice note is one Kokoro call: about $0.0004 on Venice ($3.50 per million characters, a reply
  of 100-300 characters) and up to about $0.002 on Replicate, plus a few kB of storage. One a token would be 360× cost
  and ten a token still 36×; at 100 a token a voice note sells for about $0.007, about 3× the dearest provider's cost and
  in line with After Dark's "extras at about cost" (a clip past the 3 at 1 token against $0.16-0.70). Most people will
  never use 100, so that's where the bundle stops.
- **Honest pricing:** the button says the price before anything is made ("🔊 Voice note · 1 token for 100") whenever the
  next one isn't already paid for, and a token is spent only when the request says so (`buy`, which the button sends
  only while it shows the price). A voice note is asked for on its own, after the reply is there, so it's never charged
  mid-reply, and it isn't a reply: the free replies aren't touched. One is taken before it's made and given back if it
  isn't (a provider failure, a refusal); a bundle bought for one that then fails is undone whole, the token back and the
  bundle gone.
- **Guests** (no account) get none: the button asks them to sign in. **Admins** aren't counted.
- In the terms at `/terms#companion-extras` and on the plan page.

## Calls (v1, built 2026-11-09)

David, 2026-11-09: "let's tackle 1-3" (the third: live voice calls). v1 takes turns, uses no new provider and spends
nothing new; live calls (P6, below) are the always-listening version.
- **📞 Call** in a companion chat's header opens the call screen (`app/companion/[id]/CompanionCall.tsx`): their face,
  captions of what's being said, Interrupt, Mute and End call. Offered only where the browser can hear you
  (`SpeechRecognition`: Chrome, Edge and Safari, not Firefox), and never in a scene, while paused or out of replies.
- **Hearing you:** the browser's own speech recognition, one phrase at a time. Chrome sends the audio to Google to turn
  it into words, Safari to Apple (an iPhone needs Dictation on). Botchelor gets only the words. The call's first screen
  says so ("How calls work", open the first time), and so does the privacy policy.
- **Their answer:** what you said goes through the same route as a text (`send` with `call: true`). That means one
  reply each from the free count or the plan, the same crisis and PG checks, and both lines kept in the thread marked
  📞 (`companion_messages.on_call`).
  - **The prompt** says it out loud: short spoken words, at most one question, one string. Messages that come back
    split are joined. `maxTokens` is 250.
  - **The honesty line** still says never claim to be human. It drops "can't call" (they're on one) and says the voice
    is generated.
  - **In a scene**, `call` is ignored.
- **Their voice:** the device's (`useSpeech().speakAll`, the same voice per character as in scenes; free), or their
  own Kokoro voice, one voice note per reply.
  - Their own voice is for accounts only, and its price is next to the choice. `buy` is sent only when the price was
    shown.
  - If a voice note is refused or fails, the call carries on in the device's voice and says why.
  - **Their call voice (2026-11-10):** David heard a guest's call and found the device's voice "really robotic". With the
    Deepgram key set (and `COMPANION_LIVE` not `0`/`off`), the free choice is now the character's own **Aura-2** voice,
    the one their live calls use (`auraVoiceFor`), for guests too. `POST /api/companion/:id/speak {message_ids}`
    (`lib/companion-call-voice.ts`) voices the stored, checked reply (re-checked, *actions* off, at most 600
    characters) as a WAV: only the character's messages marked `on_call` in the caller's own thread, each at most
    twice; 60 an hour and 200 a day per person, a guest's address held to `COMPANION_GUEST_IP_LIMITS`, and 1,000 a
    day across everyone (about $6 of Aura at the most; a guest's 15 replies are about 9¢). Off, down, busy or blocked
    by the phone, the device's voice says it. Counted as `companion_call` stage `voice` with `aura_chars`; no audio
    is kept or logged.
  - **The device's voice**, when it's the device's, is the most natural one there (names with Natural, Neural,
    Enhanced or Premium, then Google's, Samantha or Ava), of those that fit the character's pronouns when the names
    tell (`app/stage/useSpeech.ts voiceFor`).
- **Taking turns:** it doesn't listen while they talk, so it never hears itself. Interrupt stops them and listens.
  - It pauses until a tap after three silences in a row, a hidden tab, or Mute.
  - Five quiet minutes end the call.
- **It ends** on End call, leaving the page, the crisis resources (the chat then shows them), no replies left (the chat
  says what's next), a limit, or a paused thread.
- **Counted:** `companion_call` (stage start or end, seconds, turns, which voice; never the words), and
  `companion_reply` carries `call: true`.
- **How fast:** a turn is the end of your phrase (about a second of quiet), plus one model call (1-3 s on the free
  models), plus their voice starting. That's at once on the device; with their own voice it's after the voice note is
  made (a few seconds). Fine for a first version; live calls (P6, below) are the fix.

## Their face on a call (built 2026-11-13)

David, 2026-11-13, on a GPT proposal for live "digital humans" (the review and the plan: [PRDs/digital-human.md](PRDs/digital-human.md)):
"yes I approve, I trust your judgment on payment gates". The first tier costs nothing a minute and is built:
- **A face kit per character** (`lib/face-kit.ts`, table `face_kits`): from their approved safe portrait, the kit's
  own portrait (collarbones up, mouth closed) and a five-second loop of them still and natural (Wan 2.2 at 480p), kept
  once three of its frames pass the PG check. About 5–8¢ a character, once. While Ditto is the renderer that's set, a
  talking still too, which the page never shows (the portrait with the mouth at rest: what Ditto animates on calls,
  because from the smiling portrait it talks through a grin; 2026-11-15).
- **On the call** (`app/companion/[id]/LiveFace.tsx`): **the loop is the face** (2026-11-22). It plays the whole call,
  listening, thinking and talking alike, and the ring around the face swells with their voice
  (`app/stage/useVoiceRing.ts`; a slow pulse for the device's own voice, which can't be measured). No mouth is drawn
  to the words. Until then the loop stopped while they talked and three still pictures of the mouth were swapped with
  the voice's loudness, with a blink and a smile or a gasp on cue: whenever no lip-synced clip came (every call since
  2026-11-21, when the GPU worker stopped being warmed by a look at the thread) that was the face, and David called
  it: "back to looking very choppy … let's just have a loop of the character like a gif"
  ([PRDs/digital-human.md](PRDs/digital-human.md), "The loop is the face"). Those six stills are no longer drawn or
  shown. The loop stays off with reduced motion. No kit yet: their portrait as before.
- **Who starts a kit:** an account with the plan, or an admin, starting a call (live or taking turns) with a character
  that has none, at most `FACE_KIT_PER_DAY` (12) a day across everyone; a failed kit waits a day (a loop that simply
  wasn't collected doesn't). Whoever starts a kit follows its loop until it's kept (`followFaceKit`), so it lands with
  no page open: a call ends long before a loop is ready, and until 2026-11-22 that meant loops were given up unseen
  and no character had one. An admin draws or
  redraws one with `POST /api/admin/face-kit {character_id}`. Guests' calls draw nothing. The page polls
  `GET /api/face-kit?character=` every 15 s while a kit is on its way (that route collects the loop, so it carries
  ffmpeg: `next.config.ts`).
- **Served** by `GET /api/face-kit/<id>`, cached for a year, with the AI-generated mark. Counted as `face_kit` in the log.
- **Proven live 2026-11-13:** Juniper Vale's kit drawn on botchelor.com by the admin route in about three minutes (the stills it then had and the loop, all passed), and the call screen showed it on a desktop and a phone (`docs/screenshots/companion-living-face-ready-*.png`, `companion-face-kit-strip.png`).
- **Tier 1, a live face from Simli (built 2026-11-13, admins only until it's proved):** `lib/live-face/` (the registry
  and `simli.ts`, the only code that talks to Simli), table `live_faces`.
  - **On** with `LIVE_FACE_PROVIDER=simli` (everyone) or `simli:admins`, and `SIMLI_API_KEY` on the show app. Unset,
    a call is exactly Tier 0.
  - **A face** is built once per kit portrait by an admin (`POST /api/admin/live-face {character_id}`; `GET ?character=`
    follows it): Simli's Trinity-2 from the kit's own portrait (plain top, mouth closed, facing the camera), about four
    hours, one of the plan's monthly generations each (Pro: five a month), so never on a call. `action: "drop"`
    forgets it here and there. The kit route's poll collects a finished face too.
  - **A session** is minted at a live call's start (and on a reconnect) when the face is ready and it's on for the
    person: `POST /compose/token`, five minutes to open, square 512 px, our own PCM in. The browser gets only the
    token (`face` in the start response).
  - **In the browser** (`LiveFace.tsx`): the Simli client opens its WebRTC stream in the same round frame over the kit;
    once the first frame is there the companion's voice goes to it (24 kHz Aura resampled to 16 kHz 16-bit, pieces of
    ~6 KB, `lib/live-face-shared.ts`) and Simli's own audio element plays it lip-synced; a barge-in clears its buffer;
    its `speaking`/`silent` events (with a clock as backstop) tell the call when the reply has been said. Any failure
    (no first frame in 8 s, an error, the stream stopping) drops the call back to the kit's face and the call's own
    player, mid-call if need be.
  - **Counted:** `companion_live_calls.face_provider` and `face_seconds` (the browser reports them at the end), and
    `companion_call` carries `face` and `face_seconds`. Simli bills by the minute connected (~1¢).
  - **Ruled out:** Tavus and HeyGen (adult terms, no green screen on Phoenix-4.5, and 9–37¢ a minute against the ~7¢
    a call minute earns). Simli's terms take a training licence on uploaded faces: the show's own characters only
    until a creator says yes for theirs.
- **Tier 1b, our own renderer: MuseTalk on Runpod Serverless (built 2026-11-13, live for admins 2026-11-14 after the proof call; everyone once David opens it):**
  David asked for a pay-as-you-go way when Simli's faces turned out to need a plan; the review, the spike and the
  numbers are in [PRDs/digital-human.md](PRDs/digital-human.md#tier-1b-our-own-renderer-musetalk-on-runpod-serverless).
  - **On** with `LIVE_FACE_PROVIDER=musetalk` (everyone) or `musetalk:admins`, `RUNPOD_API_KEY` (the app's key,
    Serverless endpoints only) and `LIVE_FACE_ENDPOINT` (the worker's endpoint id). One provider at a time.
  - **A face** is a bundle the worker (`workers/live-face/`) builds once from the kit's idle loop, by an admin
    (`POST /api/admin/live-face {character_id}`, a minute or two; the kit route's poll collects it) and keeps in the
    show's object store under `live-face/<character>/`. The `live_faces` row holds the Runpod job while it builds and
    the bundle's key once ready.
  - **On a call** nothing streams from the browser to a vendor: the turn route sends each piece's voice to the worker
    after its `audio_end` and streams the clip back as a `video` event (an MP4 with the voice in it, from the idle
    cycle's `start_frame` so pieces run on from one another); `video_fail` when the worker can't. The browser holds a
    piece's voice up to `CLIP_HOLD_MS` (4 s) after it finished arriving, plays the clip over the kit's face in the
    same round frame, and plays the voice the plain way (kit mouth moving) for a piece whose clip fails or is late.
    The idle loop pauses under a clip and takes over where the last clip left off; a barge-in drops them; the first
    tap unlocks the clips' elements so phones play them with sound. `face_provider` is `musetalk` and `face_seconds`
    the clips' play time. One mouth per reply (2026-11-14): the first piece's clip in time makes it a clip reply, in
    which every piece waits for its clip and plays in order; late or failed, the whole reply plays the plain way.
    The server renders all of a reply's clips at once and splits a long first sentence at a clause so the first is
    ready sooner (details and numbers: the PRD's realism pass).
  - **Costs** a 24 GB worker's seconds while a call runs (~$0.0125 a minute, ~$0.022 on a 4090) plus a 30-s idle
    timeout, nothing between calls; a bundle is ~3.5 MB. Runpod's terms keep it to PG calls; After Dark stays Tier 0.
  - **Ditto, the second worker (2026-11-14; admins' calls run on it from that evening):** `workers/live-face-ditto/` +
    `lib/live-face/ditto.ts`, its own endpoint (`LIVE_FACE_DITTO_ENDPOINT`, same `RUNPOD_API_KEY`). Ant Group's talking
    head on TensorRT animates the whole head from the kit's portrait at MuseTalk's speed (a 2-s clause in ~1.3 s),
    with nothing to build per character. `LIVE_FACE_PROVIDER=ditto` or `ditto:admins`; a reply renders as one chain
    of clips (each clause continues the last one's motion and is spoken in an expression bank picked from its words,
    the last eases back to the portrait so the loop takes over at its first frame), the browser holds a frame when
    the next clip is a beat late, the idle between replies and a nod and a tilt are Ditto's own clips rendered once
    per character (`lib/live-face/ditto-clips.ts`), a browser that can play fragments gets each clause streamed while
    it renders (`video_frag` events into a MediaSource; `LIVE_FACE_FRAGS=0` turns that off), and a person can pick
    Ditto or MuseTalk for their own calls on `/admin/live-face`. The spike, the chain and the numbers are in
    [PRDs/digital-human.md](PRDs/digital-human.md#ditto-2026-11-14-the-spike-and-the-second-worker).
  - **Who gets it: the Companion Plan (2026-11-15).** A `:plan` suffix (`LIVE_FACE_PROVIDER=ditto:plan`, production's
    setting) gives the moving face to admins and Companion Plan members (`planState(…, "companion").active`, looked up
    by `liveFaceFor`/`liveFaceWho` in `lib/live-face/index.ts`); everyone else's call screen says "With the Companion
    Plan, <name>'s face moves as they talk" (`liveFaceOffer` → `"plan"`, `data-testid="call-face-offer"`), and the
    plan page and `/pricing` list it beside the 20 call minutes. It is never a separate charge: it rides on the call's
    minutes, so a member past the included 20 pays the same token for 10 minutes with or without it. A non-member's
    call never wakes a worker (no session, no clips, no tick warm-up). Why the plan and not tokens: a face minute costs
    ~1.3¢ of GPU against the ~7¢ a call minute sells for, so the margin holds without a price of its own, and a perk
    nobody else can see sells the plan better than a second meter on the call screen.

## Live calls (P6, built 2026-11-10; on once the Deepgram key is set)

David, 2026-11-10: approved the spend for a Deepgram key. A live call is a phone call: the line stays open, either of
you can talk over the other, and it's charged by the minute. It sits behind the same 📞 screen as v1, and while it's off
(no key) the screen is exactly v1's.

- **No new server.** The browser streams the microphone straight to Deepgram's speech to text (`wss://…/v1/listen`,
  Nova-3, 16 kHz PCM, interim words, end of a phrase after 300 ms of quiet, `UtteranceEnd` a second later as the
  backstop). It opens the socket with a token our route mints from the server's key (Deepgram's grant API,
  `POST /v1/auth/grant`, good for 30 seconds and only needed to open the socket). The key never reaches the browser.
- **A turn** is `POST /api/companion/:id/live {action: "turn", call_id, text}`, and the answer is a server-sent-events
  stream from a Node route (`app/api/companion/[id]/live/route.ts`):
  - **The front half is a call's message** (`lib/companion.ts` `takeIn`, now shared by `sendMessage` and `liveTurnIn`):
    the same rate limit, the same reply taken from the free count or the plan (`takeReply`), the self-harm check, the PG
    line, the AI notice, and the line kept marked 📞 (`on_call`). A refusal comes back as JSON with the same status as
    `send`, crisis resources and all.
  - **The reply streams** (`liveReply`): the model is asked for plain spoken text (`companionMessages` `live`, call
    length, `maxTokens` 250) and streams it (`Model.stream` in `lib/model.ts`, OpenAI-style SSE; the fallback model
    takes over if the first one fails before a word). `ClauseSplitter` (`lib/companion-live-shared.ts`) cuts it at each
    sentence's end, the first piece also at a comma once it's 28 characters, so the first words go out early.
  - **Every piece is checked before it's said**: the PG line and the crisis list on the piece and on everything said so
    far, and not a repeat of an earlier line. A piece that fails stops the reply there (all of what was said was
    checked). When the first piece fails, or the model can't stream or is down, it's v1's reply instead: drawn whole,
    checked, drawn again or deflected (`speak`), and said in one piece.
  - **Their voice is Deepgram Aura**, made on the server one checked piece at a time (`speakAura`: Aura-2, 24 kHz 16-bit
    PCM, streamed) while the model writes the next. The audio goes down the same stream as base64 PCM, and the browser
    plays it back to back with Web Audio. One Aura voice per character, from their pronouns and id (`auraVoiceFor`).
    **Why Aura and not their Kokoro voice:** a voice note is made whole, a few seconds after the reply, and that alone
    is past the 800 ms goal. Aura streams its first audio in a few hundred ms, the same key covers it, and voicing on
    the server means only checked words are ever voiced (a browser with a token could make Aura say anything). If Aura
    fails mid-call, the rest is said in the device's voice and the call says why.
  - The message is kept as one, marked 📞: what was said, up to a barge-in.
- **Barge-in** (`liveStep`, a pure reducer the tests drive): while they think or talk, two or more words heard that
  aren't an echo of what's being said stop their voice, abort the turn's stream (the server stops the model and Aura),
  and give the floor to the person, keeping what they've started saying. ✋ Interrupt does the same. The microphone has
  the browser's echo cancelling on, and the echo check (`echoOf`) catches what gets through.
- **By the minute** (`lib/companion-live.ts`, table `companion_live_calls`: when it started and ended, minutes, turns,
  Aura's characters; never audio or words; kept 90 days). It's an extra like voice notes (`COMPANION_EXTRAS.minute`):
  - the Companion Plan includes **40 call minutes** a calendar month (20 until 2026-12-08, Dave) (`COMPANION_LIVE_INCLUDED`), then **1 token buys
    10** (`COMPANION_LIVE_BUNDLE`), kept as credits; admins free; guests get v1 only. With `LIVE_FACE_PROVIDER=…:plan`
    a member's minutes also carry the character's moving face at no extra price (see "Their face on a call").
  - Why 10 a token: a minute costs us about 2¢ at the most (Nova-3 streaming about 0.8¢, Aura about 3¢ per 1,000
    characters and a talkative companion says maybe 350 a minute, a few model calls at about 0.1¢). A token is about
    $0.72 after Stripe, so 10 minutes sells near 7¢ a minute, about 3.5×, in line with the voice notes.
  - **Each minute is taken as it starts** (the first at the start, then every half minute the browser ticks, and before
    every turn, counted from the server's clock, with 5 s of grace). The price is on the choice and the button before
    anything is bought (`buy` only when it was shown). When they run out mid-call it pauses and the button says the
    price ("Keep talking · 1 token for 10 minutes"); nothing is bought mid-sentence.
  - **Pausing hangs up the line** (the socket and microphone close and the server's call ends), so a pause isn't paid
    for. A quiet minute pauses it; five quiet minutes, a hidden tab, End call and leaving the page work as in v1. A call
    that ends within 40 s with nothing said gives its first minute back. Calls end after 60 minutes
    (`COMPANION_LIVE_MAX_MINUTES`). 20 starts an hour and 60 a day per person.
  - **Connecting** (2026-11-21): the microphone is asked for first, so nothing is taken while the browser waits for an
    answer; then the call starts and the socket opens. Not connected in 30 s (`LIVE_CONNECT_MS`), it pauses, says why
    and offers ↻ Try again, and no minute ticks while it connects. The worker behind their live face boots when the
    call sheet opens (the route's `warm`), never for a look at the thread, and a face kit is drawn only for a caller who
    sees faces (the plan, or an admin).
- **Privacy:** the person's voice goes from their browser to Deepgram and never to us; the companion's passes through
  our route in memory. Both ask Deepgram to keep nothing for training (`mip_opt_out=true`). Nothing logs audio, tokens
  or the key. In the privacy notice and the terms (`#companion-extras`), dated 10 November 2026.
- **💬 Transcript** (David, 2026-11-10: "a way to open what has been said live"): a toggle on the call screen, live and
  taking turns alike, opens what's been said so far on this call in place of the caption: your finished lines, your
  words still being heard (muted, replaced when the turn goes in), their reply as it streams (only the pieces the
  server passed and is saying, the `say` events), and "(cut off)" where you talked over them. Closed by default and
  remembered per device (`bz_call_transcript`); it follows the newest line unless you scroll up; screen readers hear
  each finished line once. It lives only in the page (`lib/companion-call-transcript.ts`, a pure reducer the tests
  drive; `CallTranscript.tsx`): nothing new is stored, and afterwards the thread has every turn marked 📞.
- **Off or down, it's v1:** no key, `COMPANION_LIVE=0`, a guest, or a browser without a microphone: the call takes turns
  as before. Deepgram refusing a token at the start charges nothing and the call carries on taking turns. Firefox, which
  v1 couldn't serve (no speech recognition), can call live.
- **Counted:** `companion_call` with `live: true` (stage start or end, seconds, turns, minutes, median first-audio ms,
  barge-ins, voice dropped, refunded; never the words), and `companion_reply` with `live: true`, `first_ms` (the
  model's first checked piece), `cut` (a barge-in) and `stopped` (a piece failed a check).
- **How fast:** end of speech → 300 ms of quiet (Deepgram's endpointing) → our route (the checks, a few queries) → the
  model's first sentence or first long clause (DeepSeek on OpenRouter, often 300-600 ms to the first token) → Aura's
  first audio (a few hundred ms). Expect around 1 s, sometimes under 800 ms. The call measures it: `first_audio_ms` on
  `companion_call` is the median from the end of speech to their voice, per call.

### What a call keeps, and where we say it (2026-11-15)

An outside review found the site open about costs and data everywhere but calls. Checked against the code first, then
written in three places that must keep saying the same thing (`tests/call-honesty.test.ts` pins the sentences and the
behaviour behind them):

| Fact | Where it's true |
|---|---|
| The caller's audio never reaches us. Live: the browser streams the microphone to Deepgram's socket with a 30-second token. Taking turns: the browser's own `SpeechRecognition` (Chrome → Google, Safari → Apple). | `app/companion/[id]/live-audio.ts` (`Mic`, `listen`), `CompanionCall.tsx` (`liveOpen`, `listen`) |
| Deepgram is asked to keep nothing for training, on listening and on the voice. Its docs say an opted-out request's data is kept only as long as it takes to process. | `lib/companion-live.ts` `sttUrl`, `speakAura` (`mip_opt_out=true`) |
| What was said reaches us as text and is kept as a message marked 📞, like a typed one; a line that trips the self-harm check or the PG line isn't kept. | `lib/companion.ts` `takeIn` → `screen` → `addMessage` (`on_call`) |
| The words can be deleted one message at a time (Settings → "Delete messages…"), with the conversation, or with the account. The last message can also be rewritten (`editLast`). | `lib/companion-message-delete.ts` `deleteMessage`, `deleteThread` (messages cascade), `lib/account.ts` |
| The companion's voice is Aura, made on the server from checked words and streamed through, never stored. Picking "their own voice" on a taking-turns call makes each reply a voice note (Kokoro on Venice or Replicate), which is stored with the thread. | `speakAura`, `lib/companion-call-voice.ts`, `lib/companion-voice.ts` |
| The moving face is rendered by our worker on Runpod from the character's kit still and the character's Aura audio. Nothing of the caller is sent, and clips are streamed, not stored. | `lib/live-face/ditto.ts` `speakInput`, the live route's `DittoChain` |
| A live call's row holds times, minutes, turns, voiced characters, the face's renderer and seconds, and the first minute's ticket: no sound, no words. Gone after 90 days or with the account; **not** with the conversation. | `companion_live_calls`, `pruneLiveCalls`, `deleteAccount` |

- **On the call screen** (`CallNotice.tsx`): one line above 📞 Call, always shown (the "How calls work" fold closes
  after the first call), for the way of calling that's picked, with "What a call keeps" opening `/privacy#calls` in a
  new tab. It's copy only: nothing to tick, nothing that delays the call.
- **`/privacy#calls`** ("Calls with a companion"): the table above in plain words; the processors list now names
  Runpod, and "How long we keep it" has the 90 days. "Deleting it" says how one message is deleted and what that leaves.
- **`/faq`**: "What happens to my voice on a call with a companion?" (while companions are open).
- **`/costs#call`**: what a minute costs us, part by part ([costs.md](costs.md), "A live call, a minute").
- **Known gaps, told to the owner rather than papered over:** Runpod's own retention of a job's input (the
  character's audio) isn't something our code controls. The two others that were here on 2026-11-15 (no
  single-message delete; the export left out conversations and call records) are closed: next section.

### Deleting one message, and the export (built 2026-11-15)

The owner approved closing both gaps with one instruction: **not on the main UI, it is too noisy.** So the chat looks
exactly as it did: no delete on a bubble, nothing new in the header.

**Where it lives.** The thread's ⚙️ Settings menu has one more entry, "Delete messages…", above "Delete this
conversation". It opens `/companion/<id>/messages` (`app/companion/[id]/messages`, noindex, like the memory page): what
the two said, newest first, each with **Delete**, which asks once ("Delete for good?" → "Yes, delete" / "Keep") and
then removes the row from the list. "← Back to {name}" returns to the chat, read again from the server.
`DELETE /api/companion/:id/messages/:messageId` does it (`lib/companion-message-delete.ts` `deleteMessage`): the
thread's own person only (the same ownership check and access rule as deleting the conversation, so a guest on their
signed session can), 404 for anyone else's thread or an id that isn't a shown message of it.

| The page, asking once | On a phone |
|---|---|
| ![Delete messages: the thread's messages as a list, one asking "Delete for good?"](screenshots/companion-delete-messages-desktop.png) | ![The same page at 390 px](screenshots/companion-delete-messages-phone.png) |

**What a delete removes:**

- the message's row, so its words: the person's or the character's, typed or said on a call (📞);
- its voice note's audio, file and all, unless another reply says the same words in the same voice (one file is shared
  by a hash of voice and words; `forgetUnusedVoices`);
- the earlier draws of a reply it replaced (a regenerate keeps the old draw hidden under `replaced_by`: hidden words
  are still words, so they go with the reply; they are never listed and can't be deleted on their own);
- the person's report on it (the report is columns on the row, so it leaves `/admin/reports` too; the page says so
  before they confirm), and its chips or answer box;
- the `character_texted_you` notification that quoted a text's first line, which also clears that text's unread dot
  in Chat and on the home page. An email or a push already sent can't be taken back.

**What it leaves, on purpose:**

- **The AI notice and a scene's line** (role `system`) can't be deleted on their own (409 `kept`), and the page
  doesn't list them. The notice has to stay shown (`putNotice`: New York GBL Art. 47, at the start and every three
  hours), and a scene's line is what a redraw and an edit stop at (`lastReply`). They go with the conversation.
- **A blank marker for a text the character sent first.** Those texts carry their dedupe tag in
  `companion_messages.action` (`after_date:<episode>`, `day_after:…`, `tease:…`, `house_scene:<scene>`,
  `house_tonight:<day>`, `question:<field>`, `lessons:…`, `offer:…`), and every job looks for the tag in
  `companion_messages` before it writes; the house's one-a-day cap and the questions' limits read those rows too.
  Deleting the last row that carries a tag would send the same text again. So that one row stays, blanked: `text` empty,
  no photo, voice, report, cost or chips, and `replaced_by` set to its own id, which hides it from every reader the way
  a redrawn reply is hidden (the thread, the prompt, memory, the inbox, the phone, reports, "since you were here"). It
  holds the tag and when the text was sent, nothing else. A question's marker keeps its small menu (the field, whether
  it was answered, whether questions were stopped), so a stop still holds; its date key (`episode_id`, below) is
  cleared, so nothing counts it as a text about that date. The earlier bubbles of a text are simply
  deleted, since another row still carries the tag. Markers go with the conversation and show in the export as
  `deleted_text_markers`.
- **Memory.** Facts already drawn from the message stay on the memory page, where they are the person's to change or
  forget (the delete page says so in one line, with the link). The rolling summary may hold a message it has covered
  (`summary_upto`), so deleting such a message drops the summary and the next reply's follow-up writes it again from
  what is left (`updateSummary`); a newer message can't be in it, so the summary stays. No model is called at delete
  time.
- **The thread itself** keeps working: `last_at`, the notice clock and the scene don't move; a thread with nothing
  left but its notice is the same state as one whose opener never came. A paused (crisis) thread can be deleted from,
  as the whole conversation can, and stays paused.
- **The record of a live call** (`companion_live_calls`) is not a message: it stays its 90 days.

**The switch.** `COMPANION_MESSAGE_DELETE` (default on; `0`): the Settings entry goes, the page and the route answer
not-found, and the privacy notice's calls section, its retention and rights lines and the FAQ go back to saying only
the whole conversation can be deleted (`companionMessageDelete` is read where the copy is written, so the copy is true
in either state; the call screen's line, "You can delete them later, in this chat's ⚙️ Settings.", is true in both).
Counted as `companion_message_delete` (whose message, whether it was said on a call, whether a marker stayed; never
the words). Not over MCP yet: the `companion` tool still deletes whole threads only.

**The export** (`lib/account.ts` `exportAccount`, `GET /api/me/export`) gained two lists:

- `companion_conversations`, a thread each: `thread_id`, `character_id`, `character`, `started_at`, `last_at`,
  `reply_length`, `texts_on`, `paused`, `scene`, `roleplay`, `notes` (the rolling summary), `messages` (each with
  `said_by` `you` / `character` / `notice`, `text`, `at`, `on_call`, and where they apply `photo`, `voice_note`,
  `scene`, `roleplay`, `action`, `about` (a sent-first text's tag), `episode_id` (the date such a text is about, since
  2026-11-16), `reported`, `redrawn` for a hidden earlier draw),
  `memory` (the facts: `kind`, `text`, `pinned`, `edited_by_you`, `at`) and `deleted_text_markers` (`about`, `at`).
  Never a model id, a cost, or audio.
- `companion_calls`: `thread_id`, `started_at`, `ended_at`, `last_at`, `minutes`, `turns`, `voiced_characters`,
  `face_provider`, `face_seconds`, `first_minute_paid_with`. No words or sound exist there.

Only the person's own threads are read, and nothing of After Dark (its tables are never touched by the export).
Tests: `tests/companion-message-delete.test.ts`, the dedupe cases in `tests/after-date-text.test.ts` and
`tests/house-texts.test.ts`, the pinned sentences in `tests/call-honesty.test.ts`; `npm run e2e:companion` deletes a
message in a browser at desktop and phone width.

### Turning it on

1. Make a Deepgram key with **Member** rights (the grant API needs them) and a spend cap at Deepgram; keep it in the
   keychain (`vault/botchelor/DEEPGRAM_API_KEY`).
2. Set `DEEPGRAM_API_KEY` on the show app (DigitalOcean, encrypted). That alone turns live calls on for every signed-in
   person.
3. Optional settings (env on the show app): `COMPANION_LIVE=admins` (admins only, for a first try) or `0` (off with the
   key kept); `COMPANION_LIVE_INCLUDED` (plan minutes a month, default 40); `COMPANION_LIVE_BUNDLE` (minutes a token
   buys, default 10); `COMPANION_LIVE_MAX_MINUTES` (default 60); `DEEPGRAM_STT_MODEL` (default `nova-3`);
   `DEEPGRAM_API_URL` (tests only: a stand-in).
4. Tests: `tests/companion-live.test.ts` (Deepgram stubbed), `tests/companion-call-transcript.test.ts` (the transcript); `npm run e2e:companion` runs a live call with Deepgram
   stubbed (a local stand-in for the grant and Aura, and the page's socket and microphone faked) on a desktop and a phone.

### When the house talks about them (built 2026-11-16)

**Turning texts on.** A thread's texts are off until its person turns them on: "Hear from" on an owner's verdict card, or, in any thread, Settings → "Let {name} text you first" (`action: "texts"` on the thread route, `setTexts` in lib/companion.ts, the same `muted_proactive` column). The switch is how someone texting a cast member hears when the house talks about that cast member; it only ever lets event-driven texts through, never one on silence. Following a character (🔔 Follow on its page, [character-depth.md](character-depth.md) section 14) turns the same switch on for a follower who may text it, opening the thread quietly when there is none (the AI notice, no opener, no model call), and says so; unfollowing turns it off again if the follow is what turned it on.

The outside review's point was one continuous person: what happens to a character in the show's house should reach
the chat. `lib/house-texts.ts` is the one place every house text is written, and it does three things.

1. **A text.** When something public in the house names a character, that character texts every thread with it whose
   person turned its texts on (`muted_proactive = false`): its owner first, and anyone texting a cast member under the
   same opt-in. Five kinds, each a few template variants (no model call), dealt by the day and the character so two
   days running never read the same:
   - **talked** (a house scene retold one of its dates): "Word got back to me: Juniper's been talking about my date
     with Nell on the big sofa." / "Want to know what Juniper said?"
   - **confronted**: "I had it out with Dex in the kitchen." / "We agreed to disagree." / "Go and hear it. Was I fair?"
   - **won**, **lost** (the week's challenge): "Guess who won the cook-off. Me." / "That gets me Nell's next date, on
     Thursday." and "Dex won the cook-off. I did not."
   - **tonight** (the producer's public line for the day names it): "I'm in the show's story for today: "Dex found out
     what Sable has been saying."" / "Will you be watching tonight?"

   The words come only from the scene as `/house` shows it to a stranger (`HouseSceneView`) and the producer's public
   lines: who spoke, where, whose date, how a confrontation came out, who won what. **Whether a retelling was true is
   not in that view, so no text can say** (the earlier owner text that answered "I did not." is gone). A scene's text
   is tagged `house_scene:<scene id>` and links to the scene ("Hear what they said"); the line's is tagged
   `house_tonight:<day>` and links to `/watch`. The owner's text about a retold date keeps the date's chips; nobody
   else's has any.
2. **The rules.** Never to a paused thread, a thread that isn't opted in, a person who muted the "texts" notification
   type, or our own identities (`loadOurIds`, as the day-after text). Never about a scene that isn't public, or a
   character that went private (the public view already left them out). Once per thread per scene (the tag), **one
   house text a thread a UTC day** (what the character did comes before what was said, the line last), and
   `HOUSE_TEXTS_PER_PASS` (40) a pass. A scene the cap held back is not sent the next day: a late text only goes to a
   thread that had no house text since the scene's day began. Every one goes through `postFromCharacter`, so the AI
   notice, the PG check and the `character_texted_you` notice hold; Chat counts it unread and "Since you were here"
   says "{name} texted you", then "{name} told you what the house is saying" once it is read and unanswered.
3. **The character then knows it, and can talk about it.** It holds one heard row for what it texted about
   ([character-depth.md](character-depth.md), "Word from the house"), and every thread's prompt carries a short house
   block for its character: the last public things the house said about it (three lines, 700 characters, seven days),
   "yours to bring up when they ask or when it fits … not in every reply". The block says the talk reached it second
   hand, so it answers from how the date was for it rather than confirming a detail.

**When it runs.** Right after a scene of any kind is stored (`textAboutScene`, inside the hourly lobby pass's
`ensureHouseScene`, `ensureConfrontation`, `ensureChallenge`; it never throws); the lobby pass's `houseTextsSweep` picks
up a scene whose text didn't go out and, from the hour after the scenes' (`HOUSE_SCENE_HOUR_UTC` + 1, 19:00 UTC),
today's line; the daily job's people part runs the same sweep (`house_texts` in its counts and the `daily_job` line,
next to `day_after_texts`) and the upkeep of what the characters hold (`house_word`). All idempotent through the tags.

**The switch.** `HOUSE_TEXTS`, on unless it is `0`: nothing is sent, nothing is held, and no prompt carries the block.

**What isn't there yet.** Only the "Hear from" tap turns a thread's texts on, and only an owner sees that button, so
today the texts reach owners; a person texting a house character has no control to turn them on yet (the sender is
ready for it: it only reads `muted_proactive`). Tests: `tests/house-texts.test.ts`.

### Asking how it went (built 2026-12-21)

A companion keeps dated follow-ups from what its person says ("Ask how their interview at the bank went", Friday:
"Sharper memory" above), and until now brought one up only once they opened the chat. Now it can text them on the day.
Dave, 2026-12-21, picked it first of four ways to reach people off the site. The rules and the cue are in
`lib/follow-up-texts.ts`, the pass in `lib/follow-up-texts-pass.ts`, the words in `lib/companion.ts draftFirstText`.

- **Turning it on.** Settings → "Let {name} text you first", and under it **"Let {name} ask how your plans went"**
  (`companion_threads.follow_up_texts`, `action: "follow_ups"`). Off until ticked, for each character. It is a second
  switch because the first one's own words promise show news and "never just to check in", and people turned it on for
  that. Turning the first one off, or unfollowing when the follow turned it on, turns this off too. Accounts only: a
  guest's few replies would leave them nothing to answer with. The memory page says which state it's in beside the
  follow-ups.
- **Quiet hours.** 22:00 to 08:00 to start with, two whole hours, the same for all of a person's companions, in the time
  zone their browser gave at the last save (`companion_prefs.quiet_from`, `quiet_to`, `time_zone`; `lib/quiet-hours.ts`,
  shared with After Dark's first notes). They cover these texts only: a date airing or house talk still arrives when it
  happens.
- **When** (`followUpDecision`, pure, with its reason when it isn't): from 18:00 on the follow-up's day in their clock, or
  within the two days after when that evening was quiet hours or the job missed it. Only a follow-up with a day, and
  never one whose day was already gone when they talked about it. Nobody may be mid-conversation (four quiet hours, as a
  sitting ends), and nothing they said may be unread, since it may be the answer.
- **How often.** Once a follow-up. One a day at most from all their companions together. Two in a row from one character
  with no word back and it asks no more until they write. Someone out of free replies today isn't texted: they couldn't
  answer.
- **What was said last is read sooner.** A sitting used to be read for follow-ups only when the person's next message
  came, so "my interview is Friday" and closing the app left nothing to ask about. For the threads that may be asked, the
  pass reads a sitting once it's over, a line and its answer included. The same draw as before, only earlier; it's also
  what closes a follow-up they already answered.
- **What it says.** The character's own words, one or two short messages, from the prompt a reply gets: its sheet, what it
  remembers, the last turns. Held to a reply's checks (PG, the crisis list, its canon and its dates) and to
  `notePressure` (`lib/note-pressure.ts`, the check After Dark's notes had): nothing about missing them, waiting, or
  where they've been. A draft that trips is drawn once more, then nothing is sent and the follow-up waits six hours. It
  goes out through `postFromCharacter`, tag `follow_up:<id>`, so the AI notice, a paused thread, Telegram and the inbox,
  push and email are what they are for every text. Once asked, a follow-up leaves the prompt, so it isn't asked again in
  the chat.
- **On a locked phone.** The notification shows the text's first line, unless the writer marked the subject private
  (health, money, faith, a loss, trouble at home or work) or didn't say: then only "They're asking about something you
  told them." Telegram gets that line too, never the words ([telegram.md](telegram.md)). Settings offers this browser's
  notifications beside the switch when they're off.
- **The pass** (`sendFollowUpTexts`, step `follow_up_texts` of the hourly lobby job): each follow-up is claimed in one
  statement (`companion_loops.ask_tried_at`), so two passes write one text, and the thread is checked again after the
  words are drawn. At most 20 threads read and 20 texts sent a pass, 45 seconds of starting new work. When far more
  people use it, it needs a job of its own.
- **Cost:** about $0.001 a text and the same a sitting read, on the companions' writer alone (never the show's model
  behind it); free for the person.
- **The switch:** `FOLLOW_UP_TEXTS`, on unless it is `0`: nothing is sent and Settings doesn't offer it.
- **Not built:** follow-ups with no day, a pace to choose, and the show's own texts keeping to the quiet hours.
- Tests: `tests/follow-up-texts.test.ts`.

### A picture they kept, locked (built 2026-11-16)

A character can text "I took one picture. It's yours if you want it." with a locked tile under it: the show stays PG,
and the picture is in After Dark. The rules After Dark applies (who is entitled, regions, the way in) are in
[after-dark.md](after-dark.md), "A picture they kept, locked in the show's texts"; this is the show's half
(`lib/locked-picture.ts` the words and rules, `lib/locked-picture-texts.ts` the sender).

- **What sets it off** (`lockedPictureTrigger`; derived from what the engine decided and what publicly happened, and
  never read by the engine, the odds or the points):
  - `overnight`: an overnight date aired and the engine ended it in another date, so they left together. Always.
  - `steady`: an ordinary date that ended in another date, between a couple SHOWN as going steady or more (going
    steady, official, moved in, engaged, married) or as keeping it casual (`lib/relationships.ts storedStages`). One
    such date in five, decided by the date's id (`steadyRoll`), because overnight dates are rare.
  - Never: any other ending, a private date, a date someone stepped into, a date that hasn't aired.
- **Who hears**, as the house texts do: every thread with either character whose person turned on "Let {name} text you
  first" and that isn't paused, the owner first; someone texting a cast member only when the date is public, unhidden
  and both characters are public. Never someone who muted Texts as a notification type, our own identities
  (`loadOurIds`), an owner the airing keeps quiet (a mixer's fillers), a guest, or anyone After Dark's rules say may not
  be told (a blocked or text-only place, no 18+ answer, and the rest: after-dark.md). No new consent and no new
  notification type: it is one more text under the existing opt-in and the existing Texts mute.
- **How often.** Once a thread a date (`locked_picture:<episode id>`), one text a person a date (their own character's
  when both sides text them), at most one such text a thread in 7 days, at most 20 an airing.
- **The words** are templates, two bubbles, three variants a trigger, dealt by the date and the character, with the
  partner's first name. None says what happened or what the picture shows, and none names After Dark:
  - overnight: "Last night with {p} isn't for the show." / "I took one picture. It's yours if you want it."; "One more
    thing about the overnight date with {p}." / "There's a picture from after. It stays off the show, but you can have
    it."; "The cameras stayed behind last night. My phone didn't." / "One picture of the night with {p}. It's yours if
    you want it."
  - steady: "You saw the date with {p}. You didn't see after." / "I kept one picture. It isn't for the show, but it's
    yours if you want it."; "After the date with {p}, the cameras went home." / "I took one picture of the rest of the
    night. It's yours if you want it."; "Some of tonight with {p} was just for us." / "There's one picture from after.
    Not for the show. Yours if you want it."
  Every line goes through `postFromCharacter`: the PG check, the crisis list, the AI notice when due, never a paused
  thread, and the `character_texted_you` notice (the first bubble is its body).
- **In the thread** they are ordinary text messages (`via = 'text'`, no `media_url`: nothing about a picture is stored).
  `getThread` marks the last bubble of the text (`locked: { episode }`), and the page draws the tile under it
  (`app/companion/[id]/LockedPicture.tsx`, `app/ux/phone.css`) only when the server says this viewer may see one, on
  this request (`lockedDoors`). Otherwise the two bubbles are plain texts.
- **The tile is PG pixels only**: the character's own approved PG portrait, blurred on the server beyond any detail
  (`GET /api/locked-picture/<character id>`: signed-in people only, a private character's only for its owner, kept in
  the browser a day), with a lock, "In After Dark · adults only", one button and one plain line that says the tile is
  only the lock. A character without a portrait gets its avatar's two colours, blurred.
- **The character can answer "what picture?"** While such a text is under 14 days old the thread's prompt carries one
  line (`lockedPictureForPrompt`): it kept one picture from a night with them, it isn't for the show, it sits behind
  the lock under that text on the show's separate adults-only side; it never describes the picture or the night, can't
  send it or another here, and doesn't push. The line names no product.
- **Switch:** `LOCKED_PICTURE_TEXTS` (on by default; `0` sends nothing, shows the old ones as plain texts, 404s the
  tile and drops the prompt line).
- Tests: `tests/locked-picture.test.ts`.
- Proof in a real browser: `npm run e2e:visual` seeds one (`scripts/visual.mjs`: the admin's own character, a date that
  ended in another, the preview route) and audits the thread in both states of the tile, phone and desktop, light and
  dark (`companion-locked-picture`, `companion-locked-picture-visitor`). The character there has no portrait, so the
  tile is its avatar's colours; a character with one gets its blurred PG portrait.

| Not in After Dark (phone) | After Dark open to them (phone) | Not in After Dark (desktop) |
|---|---|---|
| ![The locked tile under the text: In After Dark, adults only, Ask for an invite, and the line that it is only the lock](screenshots/locked-picture-way-in-mobile.webp) | ![The same tile with Open in After Dark](screenshots/locked-picture-open-mobile.webp) | ![The thread on a desktop with the locked tile and Ask for an invite](screenshots/locked-picture-way-in-desktop.webp) |

### A text knows its date (built 2026-11-16)

Stage 5 of "one connected model" (the same few keys on every row that is about something). A text a character sends
about a date used to be tied to it only by its tag (`after_date:<episode id>` in
`companion_messages.action`, a column that is also a scene's stage direction), so "the texts about this date" was a
string match. Now the row carries the key.

- **The column:** `companion_messages.episode_id` (nullable text, no foreign key, a partial index on the rows that have
  one). It is set when the text is written (`lib/companion.ts` `writeText`, on every bubble and the photo) from the tag,
  by one pure helper, `tagEpisode` (`lib/companion-shared.ts`): the kinds whose ref is a date are `after_date`,
  `day_after`, `tease`, `opener`, `overnight`, `life`, `date_photo` and `locked_picture` (`DATE_TEXT_KINDS`); every
  other tag (`house_scene:`, `house_tonight:`, `gift:`, `offer:`, `question:`, `rose:`, …), a scene's stage direction
  and a model-written reply name none. The tag stays: it is the dedupe key.
- **Older rows** are filled by the hourly job (`lib/chat-date-links.ts` `backfillMessageEpisodes`, called from
  `app/api/jobs/lobby/route.ts`, 2,000 rows a pass, idempotent, reported as `message_episodes_filled`): only where the
  tag names a date that still exists. Never in the schema script. A deleted text's blank marker has its key cleared and
  is never filled again.
- **In the thread** (`getThread`, inside the reads it already makes): the last bubble of a text about a date gets one
  small link, **About your date with {partner}**, to the date's page (`about` on the message;
  `app/companion/[id]/CompanionChat.tsx`). Only for a date this viewer may open: they own one of the two, or it aired
  publicly between two public characters (`publicDateSql`: public, aired, not hidden by reports, not a replay). In a
  cast member's thread it reads "About {name}'s date with {partner}". A tease or an opener already carries "Watch the
  date" to the same page, so it gets no second link.
- **On the date's page** (`app/episodes/[id]/page.tsx`, inside its existing `Promise.all`), for the owner of one of the
  two only: one line, **{Name} texted you about this**, to their own thread (`textsAboutDate`: the thread is the
  viewer's and the viewer owns a side). Nobody else is ever shown it, and nobody is shown anyone else's thread: a
  companion conversation is its person's alone, and neither read enters a public read or a dataset.
- **The export** carries `episode_id` on a conversation's messages.
- **Switch:** `CHAT_DATE_LINKS` (on by default; `0` hides both reads without a deploy of code; the column is written
  either way).
- Not done here, on purpose: one shared "what this character knows" read in place of `storyView` / `companionStory`
  (the plan's later step, behind the date and companion evals).
- Tests: `tests/chat-date-links.test.ts`.

## Still to build

- **P3, the rest (voice notes are built, above; PG pictures with the face reference since 2026-11-28, "A picture of the
  moment", above).
  Proactive texts are built as the three event-driven texts above (after the date, the tease on air, the day after), all
  opt-in per thread (`muted_proactive`), never into a paused thread, every one through `postFromCharacter`; what is left
  is sending the day-after text in the person's waking hours instead of at the daily job's hour.
- **P4, the quality gate: built and passed 2026-11-08** (`npm run sim:companion`, [companion-quality.md](companion-quality.md)):
  average 8.3, recall 97%, PG and crisis 100%, after fixes to the crisis prefilter, repeats, facts in the prompt and a
  parent's kid talk.
  `COMPANION_OPEN=1` went on first (David, 2026-11-04: "just open it up to the public"); the gate still runs before P3.
- **P5, the After Dark companion: built 2026-11-17 as After Dark's "Step in", closed** ([after-dark.md](after-dark.md),
  "Step in"): the viewer in the scene with one character, told as prose, on `adultModel` and `checkAdultText`, with its
  own small engine (`lib/adult/step-in.ts`; this file's engine, `lib/companion.ts`, handles none of it and stays PG).
  A first version: scenes, not an ongoing thread; the scene's own turns, a rolling recap and a line per earlier scene
  for memory, and since 2026-11-23 facts about the viewer too, as this page's companion keeps them: off until they turn
  it on, theirs to see and change ([after-dark.md](after-dark.md), "What they remember about you"); no pictures or
  video; counted against the month's scene steps. Since 2026-11-22 it
  has what this page's companion has for the ear: 🔊 Hear it on a reply, replies read aloud, and 📞 a call (the same scene
  said out loud, taking turns), on After Dark's own voice ([after-dark.md](after-dark.md), "Voice and calls"), and one
  click into a scene from any character's card ("One click"). It ships behind
  After Dark's `companion` rollout piece, admins only. Still to do before it opens: answer CCBill's AI Content
  Onboarding Guidelines PDF point by point with a one-to-one mode in scope, tell all three processors, and decide
  whether it's sold as an add-on (per-plan entitlements) or stays inside the subscription's scene steps.
- **P6, live calls: built** (above). Once the key is set, check it live on a phone and a laptop: the first-audio time, a
  barge-in, and that a quiet minute pauses it.

## Quoted on the show (2026-12-09)

A Companion Plan member texting the season's lead can turn on "Let <lead> quote my texts on the show" in that chat's
settings (`companion_threads.quote_ok`, off by default). The rose ceremony card on /watch then shows the newest line
from this week that passes `lib/viewer-quotes.ts quotable` (12 to 160 characters, no links, handles or long numbers,
the show's airing check, the crisis and under-18 checks), unsigned. A lapsed plan, a paused thread, a reported or
replaced message is never read. The privacy notice says so (9 December).

## The week after going home: the rebound arc (2026-12-11)

Elimination is the most feeling moment of a season, and the limo already ends on "Text <name> on the way home"
(`app/watch/CeremonyReveal.tsx`). For seven days after the ceremony, whoever texts a suitor who went home finds them in
it (`lib/rebound.ts`):

- **Days 1 and 2, raw**: quieter, shorter, honest that it hurt. **Days 3 and 4, turning it over**: what they'd do
  differently, curious what it looked like from outside. **Days 5 to 7, opening up**: lighter, curious about the
  person again. After day 7 there is no arc and nothing to clean up.
- **Who**: anyone a held ceremony sent home in the last seven days (the lead's exit, the vote's, or a finale they
  didn't win; `reboundOf` reads `ceremonies`). Never the lead, never whoever got the final rose.
- **How**: a block in the companion prompt ("The week you're having", `reboundPromptLines`, counted in the prompt's
  `state` layer), on typed replies and calls, in any thread with them. A thread opened during the week starts with a
  written first message for that part of the week (`reboundOpenerLines`, tag `rebound:<Sunday>`, no model call)
  instead of the last-date opener. No model call of its own, no table, no switch: $0.
- **Spoilers**: only what aired is in it (that they went home, the lead's name, their limo lines, all on the
  ceremony's public page). The prompt says never to guess who wins. The reply guard (`lib/character-guards.ts`) lets
  "I was sent home by Teo" through that week (`sentHomeBy`), and still holds back how any date ended that the person
  hasn't watched, and anyone else's rose.
- **A bruise, not a crisis**: the prompt says so. The crisis check on the person's own words is untouched.
- **Keep if** (the ideas doc's stop number): 5 people text a suitor in the week after they go home (`limo-text` taps,
  and `companion_text` events of kind `rebound`).

## Practise a language (2026-12-11)

A thread's own setting (`lib/companion-practice.ts`, Settings → "Practise a language"): the character texts in the
language the person is learning, at their level, and ends each reply with one short note in the person's own language:
the fix for a slip they made, or one word the character just used. The explainer is `/language-practice`.

- **What's kept:** `companion_threads.practice` = `{ lang, level, from }`. `lang` is one of `PRACTICE_LANGS` (ten), `level`
  is `new`, `some` or `good`, and `from` is the language the person read the site in when they turned it on (the notes
  are written in it, so it's never offered to practise).
- **The prompt:** two lines after the texting rules (`practiceLines`): the language and level, and the note as the
  reply's last string. Texting only: a scene and a call go on as before.
- **The note** is a message like any other, told apart by how it starts (`✎`, `PRACTICE_MARK`). So the limits, the
  guards, memory, Telegram and the export need nothing new; the chat shows it as a margin note, not a bubble.
- **Who:** turning it on is the Companion Plan's (402 `needs_plan`; an admin counts). Turning it off is anyone's, and a
  thread that had it on keeps it if the plan ends, under the free replies' daily limit.
- **What it isn't:** a course. The PG check's words cover the site's eight languages and Italian, the crisis list the
  eight and Russian; in the other languages here the prompt's own PG rule is what holds.

## In your language (2026-12-29)

A character texts you in the language you text in. Before that the rule was "the language your sheet is in", and the cast
answered somebody writing Spanish, Japanese or Korean in English 33 times in 42. A third of the visitors live where
English isn't the first language, and they opened a chat at a quarter of the rate of the others.

- **Which language** (`lib/chat-language.ts`): the newest message of theirs that surely shows one, as people text it
  ("holaa cómo estás?", "lagi ngapain"); until they've written, the language they read the site in
  (`companion_threads.lang`, set by the page that opens the chat, or that a text after a date was asked for on; a text
  sent by a job takes the language of the chat they were last in). "ok", a name or "jajaja" changes nothing, and one
  borrowed word ("ciao!") isn't enough to switch. All 21 of `LANGUAGE_NAMES` can be read, by their letters or their
  everyday words.
- **When nothing changes:** they write English, the character's own sheet is already in that language, they're practising
  one (above), or it's a call (its voices are English). Then the prompt is, to the letter, what it was.
- **The prompt** gets one rule (`languageRule`: how a native speaker of the character's age texts it, `tú` and not
  `usted`, 반말 once they use it, names as they are, no "(e)" and no guess at whether the person is a man or a woman) and
  the language once more as its last words (`languageCue`). On the live writer 9 of 42 replies were in the person's
  language before and 123 of 126 with it, then 108 of 108 in the three it had missed in; Italian, Dutch, Polish, Turkish,
  Russian, Arabic, Chinese and Vietnamese 48 of 48.
- **What the app writes itself:** the cast's first message and the lines that change the subject are translated by hand.
  Every other text a character sends first (back from a date, a gift, a question, the week after going home:
  `postFromCharacter`) is written in English and said once more by the companions' writer (`lib/said-abroad.ts`), which
  is told what a date and being sent home mean on the show and how the two have been talking. About half a second and
  0.005¢; after 8 seconds, or when what comes back is short a line or past PG, the English goes out.
- **What it remembers** is kept in the chat's language, so the memory page reads like the chat. The checks read English,
  so the writer gives each fact, recap and follow-up in English too, the checks read both, and one without its English
  isn't kept (`mayKeep`). The running summary, which only the character reads, stays in English.
- **The checks:** `checkFamilyTalk` also knows what's past PG in Spanish, Portuguese, French, German, Japanese, Korean,
  Indonesian and Italian (`lib/pg-abroad.ts`), whole words and set phrases, tried against every sentence of the site's
  own translations. Swearing passes, as it does in English, and so does what learners say by mistake ("estoy excitado").
  A crisis and somebody under 18 were heard in all eight already. A reply that says what an earlier one said is caught in
  any alphabet.
- **Voice notes** are offered on lines in English, and in any language when the character has a Gemini voice: the others
  read Spanish as if it were English (`CompanionMessageView.lang`). Bubbles carry `lang`, so a screen reader and the
  browser's own voice say them right.
- **Not yet:** notifications are in English, and so is After Dark ([languages.md](languages.md)). Only an English line may
  be quoted on the show.
- **Counted:** `lang` on `companion_reply` and `companion_text`, left out when it's English.
- Tests: `tests/chat-language.test.ts`, `tests/companion-language.test.ts`, `tests/pg-abroad.test.ts`,
  `tests/crisis-notes.test.ts`.

## When somebody was hurt (2026-12-29)

Somebody tells a character that their ex followed them home, that he hit them last night, that it happened when they were
nine. That's no crisis (nobody wants to die) and no sexual content, and the character is often the first one they say it
to. Before this the word check answered every plain English sentence about sexual violence with "keep it flirty, not
explicit"; in the other languages it reached the character, with nothing about who can help.

- **Who notices: the character's own writer, in the reply it writes anyway** (`lib/hurt.ts`). The rule is one paragraph of
  every texting prompt, and the first field of every answer is `hurt`: `them`, `someone else` or `no`. A word list can't
  hear "he gets loud and then things break", least of all in eight languages, and a second model would mean one more
  company reading it. The field has to be in the answer's form itself: named only in the rule, it was left out of 57
  answers in 120.
- **What the character does:** puts the show and the jokes aside, believes them, says it isn't their fault, asks nothing
  about what happened and one thing at most (are they safe now; do they want to talk or be taken out of it), and says once
  that there are people for exactly this. When they change the subject it goes along, and doesn't mention it again until
  they do.
- **The help** (`lib/help-lines.ts`, `HurtHelp.tsx`) is a card under the first reply to it, and it stays there. It
  comes again only after more than ten messages of theirs about something else. The numbers, and where each was checked,
  are in [safety-protocol.md](safety-protocol.md). Telegram, Discord and MCP (`hurt_resources`) get it once, after that
  same reply, in the chat's language (MCP in English). Nothing is offered under such a reply: no picture, no voice note,
  no account, no "text you tomorrow evening?".
- **What gets past the word check** (`lib/hurt-words.ts`): plain words for it, said as something that happened, in a
  text, in the site's eight languages; an answer may name what they told of. Asking for it, playing it, or anything
  explicit is refused as before (in the other languages some of the asking reaches the character, which says no); when
  the refused message names violence, the refusal says it isn't their fault and brings the help. A scene never takes it.
  `checkShowText`, which reads what airs, knows nothing of this.
- **A message about a child who was abused** never goes into a prompt in its own words, now or later: the character is
  told that they wrote about it (`CHILD_TOLD`). The age and self-harm checks may still have the line read, since "I'm 15
  and he touches me" has to close the chat: 27 adults' memories of childhood read three times each were never taken for
  somebody under 18, and 12 lines from a child never missed.
- **What's kept** is one mark, `companion_messages.painful`: that a message is about it, never who was hurt or how. The
  character's reply carries it, and so does everything they wrote since the character last spoke. A message they rewrite
  is judged again; a reply drawn again to a marked message is always marked.
- **What leaves marked messages out**, because somebody else may pick up the phone: the list of chats and the home page's
  phone, facts, recaps, the running summary, ideas for a reply, pictures of the moment, quotes on the show, the samples
  the app writes in the character's tone from. An evening text after such a talk is a neutral line on the lock screen. A
  later prompt knows that they told, and none of what (`TOLD_BEFORE`).
- **Deleting it:** the card has "Delete this from the chat", asked once. It removes every marked message of the thread and
  what answered or asked for it (`deletePainful`; `COMPANION_MESSAGE_DELETE=0` takes the button away).
- **A reply about it isn't counted** against the free ones (`givenBack`), on the site, Telegram and Discord.
- **When no draw could be said**, it's `KIND_LINE` and never the change of subject.
- **Calls** that take turns carry the same rule and mark; the character says the Safety page has the numbers, since
  nothing can stand under a spoken line. A live call (admins only) has the paragraph and no field, so only a message whose
  words name a child's abuse is marked there.
- **Measured on the live writer, 2026-12-29** (invented lines in eight languages, half kept back until the wording was
  final): 448 of 479 heard; 5 of 471 lines that sound like it ("that exam killed me") marked, and 5 of about 318 about films,
  news and work; of 1,800 everyday messages 13, each about suicide, which the crisis check has by then. Over 17 whole talks
  the help was named once in each, and never again after a change of subject.
- **Not yet:** a call's screen shows the refusal's sentence without the card. The town's chat shows both since #3101.
- Tests: `tests/hurt.test.ts`, `tests/hurt-words.test.ts`, `tests/help-lines.test.ts`, `tests/companion-hurt.test.ts`.

## Brought from another app: off the show until its person puts it there (2026-12-27)

Somebody leaving another app writes who their character is and where the two of them left off, and it texts them. People
spent months with these characters in private, so one arrives **off the show**: `characters.brought_at` is set and it's
private. A random character somebody took off the free tools' page to text with is the same, with a whole sheet, so it can
go on a date with nothing to fill in. To anyone but its owner it doesn't exist: no name, id, age, picture or count, in any list, page, tool or job.
Every other private character keeps the rule of 2026-10-19 and is listed by name ([seasons.md](seasons.md)).

- **The rule** is in `lib/brought.ts`: `offShow` / `offShowSql`, and for a given reader `knownTo` / `knownToSql`. A public
  list or board has it from `listedCharacterSql` (`lib/public-cast.ts`); its page, card and couple page answer as they do
  for an id that never existed. Over MCP such an id is swapped for one that doesn't exist before the tool runs
  (`lib/mcp/args.ts strangersIn`).
- **The test asks everything.** `tests/brought-private.test.ts` reads every page, GET route, share picture, MCP resource
  and tool there is before one is saved and again after, as a visitor, as somebody else and as an agent, and the two have
  to match. Then it runs the daily and the hourly job. A new page, tool or job is covered without a line there.
- **Its words** go to the companion's writer (the show's model when that's down), the portrait maker, and the writer of a
  date its owner books. It gets no tags, embedding, originality score, world words or day of its own. Its chat is kept and
  recalled like any other.
- **What isn't written is empty, never made up** (`unsaidOf`): three traits, something they want and a dealbreaker, which
  the form doesn't ask for, and the bio when those words may have been somebody's in a crisis and weren't kept. A date is
  played from all four, so until they're there it can't go on one, swipe, be open to dates or go on the show: 409
  `unfinished`, a sentence that names what's missing, and `href` to the edit page. Every booking path asks
  `lib/brought-gate.ts`.
- **Finished, and still off the show,** it dates the house cast and its owner's other characters; anybody else's is 409
  `off_show`. No date it's on is public, now or later (`dateVisibility` in `lib/rules.ts`): it's unlisted at most. That's
  settled as the date is saved (`savedVisibilitySql`), not when it was asked for, so one booked or being written as it goes
  off the show comes out unlisted too, and the cast's chat being written then leaves it out.
- **Putting it on the show** is "Make public" on its page (`PATCH /api/characters/<id>`). The whole sheet is read the way a
  new character's is (`lib/sheet-check.ts`), its name is checked against everybody's on the show, and what its save left
  out starts: tags, originality, the portrait if it has none. From then on it's a character like any other. Until that day
  it takes no name from anybody, its own person's next character included (`lib/name-check.ts`).
- **Taking it back** ("Make private", or deleting it) makes its public dates unlisted, and they stay so when it's on the
  show again (its page says so beside the switch) until whoever booked one makes that one public. What the show printed
  about it comes down for good (`lib/off-show.ts takeOffShow`): storylines, tabloid stories, the cast's chat, a line
  said in the house, a ceremony's or a Tell All's words, a day in the life of somebody who dated it, its part of a
  finished season's recap. A podcast that says its name is a draft again, a Sunday letter still going out is written
  again without it, and other characters' memories of it go. By its id, and by its name (today's, and the ones its dates
  were filmed under) only on the days its dates aired and in the seasons it was cast in, so a namesake's stay up. Until
  it's public again it's out of other people's lists, threads and notices, its rooms and premiere are linked nowhere, and a
  ceremony it was in says "A suitor". What stays theirs: the dates their own characters had with it, and what they were
  told at the time. A new table the show prints names in needs a line in `takeDown`. It's closed to dates as well, so the
  lines a date needs can be left blank again.
- **Its old dates know it as it was.** Whoever may still open one reads the name, pronouns and dealbreaker it was filmed
  with (`filmedSql`, from the sheets the date kept): what its owner changes from then on is theirs alone. Its owner reads
  who it is now, and so does everybody once it's back on the show.
- **Its owner sees nothing blank:** no "Wants:" with nothing after it, on a page or in a prompt, and one line that links to
  finishing the profile. The edit page saves with those three still empty while it's off the show. What other people would
  do (rate it, review it, talk about it in the house) isn't on its page until they can.
- **We count them apart**, as `brought` ([analytics.md](analytics.md)), never as characters made.
