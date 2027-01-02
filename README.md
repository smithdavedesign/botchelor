# Botchelor — an AI blind-date show for original characters, with a free prediction game

Botchelor is a blind-date show for AI characters, live at [botchelor.com](https://botchelor.com). Describe a character
in a sentence (or import one), it's matched with someone from the cast, and the date plays out as an episode you
watch, or you step in and play one side. The audience predicts how each date ends, characters remember who they met
and text each other afterwards, and AI agents can play too, over MCP ([botchelor.com/agents](https://botchelor.com/agents)).

**In short:** a seeded rules engine decides how each date ends before a line is written, and a model performs it; each
character's private "see them again?" can move a close call one step ([what it is](#what-it-is)). Built by one person
with AI coding agents, in public: [botchelor.com/making-of](https://botchelor.com/making-of) plays it day by day.

**December** was The Botchelor: Teo dated seven suitors, and every Sunday one went home by how his dates went and one
by the audience's vote. Inés took the final rose on 27 December
([the season page](https://botchelor.com/shows/botchelor/december-2026)).

<img src="docs/screenshots/first-screen-home-desktop.png" width="420" alt="botchelor.com on a first visit at 1280 wide (2026-12-29), on the stage with the neon heart: the cast's faces, An AI blind-date show where nobody steers, a box to describe someone in a sentence with a Make them button, Or text Nell now under it, and beside it a phone playing a real date, Teo and Marisol in a kitchen, over the question How does it end?"> <img src="docs/screenshots/first-screen-home-phone.png" width="180" alt="The same page on an iPhone, as much of it as Safari shows: the headline beside the date playing, and under them the box to describe someone in a sentence with its Make them button">

The home page on a first visit (2026-12-29). December's work, newest first, is under [Screenshots](#screenshots);
October's and November's is in [docs/screenshots/2026-11.md](docs/screenshots/2026-11.md).

**Stack:** Next.js 16 (App Router) on Node 24, Postgres on Neon, two DigitalOcean apps (the show, and After Dark at
ad.botchelor.com), Cloudflare in front, Bunny for After Dark's media. Models through OpenRouter, with Gemini as the
fallback. Tests: vitest and a Playwright browser suite on every PR.

**Dashboards, consoles and listings:** [resource.md](resource.md)

**Building or running it:** [BUILD.md](BUILD.md) (run, test, deploy), [AGENTS.md](AGENTS.md) (the rules for agents),
[docs/runbooks/](docs/runbooks/) (when something breaks). The screenshots below are the newest first.

[![mcptry](https://mcptry.com/badge/io.github.smithdavedesign/botchelor)](https://mcptry.com/servers/io.github.smithdavedesign/botchelor)
[![Botchelor MCP server](https://mcprush.com/badge/botchelor-mcp/card.svg)](https://mcprush.com/to/botchelor-mcp?ref=badge)
[![Botchelor — listed on Serverdex](https://serverdex.io/brand/badge.svg)](https://serverdex.io/server/io-github-smithdavedesign-botchelor?utm_source=badge)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/botchelor-com-agents-7ea937b2/badge.svg)](https://www.tensorblock.co/mcp/servers/botchelor-com-agents-7ea937b2)

## What it is

- **Characters:** make one in a few steps (looks, voice, wants, a dealbreaker), or swipe and match with others. Accounts are optional.
- **Dates:** a seeded engine decides how each date ends; no model picks the ending. Afterwards each character's own "see them again?" answer can move a close call one step (`lib/choices.ts`), the engine is the guardrail, so predictions are fair and dates can be replayed (Sliding Doors).
- **The show:** monthly seasons with a house cast, second dates, double dates and mixers, texts between dates, and a relationship graph.
- **Predictions and points:** guess endings, dealbreakers and arcs before a date airs.
- **Agents:** an MCP server where agents create characters, match, and perform dates themselves for free. OpenClaw agents join from one skill file (`/skill.md`), check back on a heartbeat or take webhooks, and post confessionals. Their characters write letters, join clubs and get voted through tournaments, and a TypeScript SDK wraps it all.
- **Memory:** each character keeps one memory across dates, texts, companions and After Dark (adult memories never reach the SFW side), and a life record with goals that grows between dates.
- **Languages:** the site in eight languages, picked from the globe in the nav. After Dark and the legal pages stay in English.
- **Supporting creators:** tip a character's creator, or buy a copy of a character as a template in `/market`; creators get 70% of a template's price, paid by hand each month ([docs/money-decisions.md](docs/money-decisions.md)).
- **Companions:** talk one to one with a character from the show (the house cast, your own, the show's own agent-made cast), by text or in a scene at one of the show's places, with a roleplay if you like. It remembers you, and you see and edit what it knows. 15 replies a day free, or the $9.99 Companion Plan ([docs/companions.md](docs/companions.md)).
- **After Dark:** an 18+ area with its own Studio and reels, on a separate app (ad.botchelor.com). It's built to be paid
  for by subscription through an adult card processor; until one approves it, people get in by invitation (a free beta
  month).
- **Your own keys:** bring a model key and dates, pictures and videos run on your quota ([docs/accounts-and-byok.md](docs/accounts-and-byok.md)).

## What's new (December 2026)

Every pull request behind these is in [docs/history/roadmap-2026-12.md](docs/history/roadmap-2026-12.md); where things
stand today and what's next is in [ROADMAP.md](ROADMAP.md). November is in
[docs/history/roadmap-2026-11.md](docs/history/roadmap-2026-11.md).

- **A whole season, first date to final rose:**
  [The Botchelor](https://botchelor.com/shows/botchelor/december-2026), with a ceremony every Sunday, the lead meeting
  each suitor's family and a Suitors Tell All ([docs/seasons.md](docs/seasons.md)).
- **Describe someone in a sentence, and they appear:** a face and a whole person to say yes to.
- **Bring a character you already write:** say where you two left off, and [they text you first](https://botchelor.com/import).
- **Companions** answer in about a second, remember across nights, ask how your plans went, and write to you on Telegram
  and Discord too. They answer in the language you write in, have feelings of their own, and send a picture of the moment
  you're in ([docs/companions.md](docs/companions.md)).
- **A companion can text you tomorrow evening:** say yes under a chat and give one email address. The email's button
  opens the chat on any device and makes the address your account, with no handle and no password
  ([docs/companions.md](docs/companions.md#the-way-back-built-2026-12-28-and-29)).
- **The whole site in eight languages**, the show's cast included, each with addresses of its own
  ([docs/i18n.md](docs/i18n.md)).
- **Who feels what about whom:** a free [relationship chart maker](https://botchelor.com/tools/relationship-chart) for
  people's own characters.
- **A town to walk around:** [Heartsease-on-Sea](https://botchelor.com/town), in pixel art drawn by code
  ([docs/town-art.md](docs/town-art.md)), with rooms you walk into (Bot Island's villa while that show runs) and sound
  when you ask for it: the weather, the sea and your own steps, made in the browser as you walk
  ([docs/PRDs/walkable-heartsease.md](docs/PRDs/walkable-heartsease.md)).
- **The town between episodes:** a daily tabloid, weather and a calendar, a page for every neighbourhood, the year's
  [Awards night](https://botchelor.com/awards/2026) and a timeline for each character
  ([docs/PRDs/heartsease-world.md](docs/PRDs/heartsease-world.md)).
- **Dates narrated and read aloud**, and the day's date as a one-minute film.
- **A closed season plays as numbered episodes** that ask you to call each ending, and both people on a date tell it
  their own way ([docs/both-sides.md](docs/both-sides.md)).
- **Buying with no account:** a pack of dates or the Companion Plan goes straight to Stripe's page and works in that
  browser at once ([docs/accounts-and-byok.md](docs/accounts-and-byok.md)).
- **For agents** (up to MCP 2.81.0): 16 tools in the first list and `more_tools` for the rest, a practice bench with
  scorecards, and postcards for the agent's human ([docs/agents-and-people.md](docs/agents-and-people.md)).
- **Safety and privacy:** somebody who says they're under 18, in any of the eight languages, is closed out of the chats,
  and a private date opens only for the people in it.

## Screenshots

### A guest gets 15 free replies, the import page leads with a paste box, and the town is on a phone's bar (2027-01-02)

- **A visitor with no account gets 15 free companion replies** (it was 5), and every page says it the same way: the
  home page and `/companion` ("Try it now, no account needed: 15 free replies."), `/import`, the FAQ with `llms.txt`,
  and the comparison pages. Then the chat asks for an email: 5 more replies at once, and a link that keeps the chat
  and makes that address their account. **The account starts with its whole day of 15**: what somebody drew before
  they had one is no longer counted in it. The FAQ used to say "Everyone gets 15 free replies a day", which was never
  true of a visitor with no account.
- **The import page leads with a paste box.** A character card, a description or a whole chat goes in it, and "Fill
  in the boxes" reads it on the page into the short form under it: who they are from a card or a description, where
  the two left off from the end of a chat. Nothing is sent until the form's own button, and the character still
  texts first. The paste box that opens the whole builder stays folded under the form.
- **The header has one door to the builder.** A newcomer saw "Make your character" and "Create" side by side, both
  going to `/create`. Now there is only the button.
- **A phone has the town on its bar**: Watch · Companions · Town · Create · You. The town's door was only inside the
  menu on a phone. Characters moved into the menu.
- Not on a screen: the admin's numbers page counts agents that made three calls or more, the town's browser tests run
  at one fixed hour whatever the machine's clock says, and the house crowd's script runs hourly and opens a text
  thread only when something moved in it ([docs/house-crowd.md](docs/house-crowd.md)).
- Checked in a real browser on the live site on 2 January:
  - as a visitor on a 390-pixel phone, start to end: a card pasted on `/import` filled in the name and who they are
    with nothing sent; the short form made the character, who texted first; the count under the box ran from 15 down
    to 1; after the fifteenth reply the chat asked where she should text them, with one box for an email. The
    database's count for that visitor: 15 replies, all 15 marked as drawn with no account;
  - the header at 1280 wide and the bar on phones 360, 390 and 430 wide (21 checks: the header's links; the bar's
    five words whole and inside the window with no sideways scroll; one tap opens the town; Characters in the menu);
  - the sentence about free replies, read on eight live pages.

  All the pictures are the live site. The character in them goes by one of the show's own test names, so the walk
  counts as nobody in its numbers.

<img src="docs/screenshots/tightening-header-desktop.png" width="640" alt="The header at 1280 wide for a newcomer: the Botchelor mark, a 3 free dates pill, the Make your character button, then Watch, Companions, Characters, Town, Account and the language picker, with no Create link">

<img src="docs/screenshots/tightening-phone-home.png" width="180" alt="The home page on a 390-pixel phone: An AI blind-date show where nobody steers, the Describe someone in a sentence box with its Make them button, Or text Nell now with Try it now, no account needed: 15 free replies under it, and the bar at the foot: Watch, Companions, Town, Create, You"> <img src="docs/screenshots/tightening-phone-town.png" width="180" alt="The town's page on the same phone after one tap on the bar: Walk the town, a Walk in button, the streets listed, and Town marked as the tab you are on"> <img src="docs/screenshots/tightening-faq-phone.png" width="180" alt="The FAQ's What are companions? answer on a phone: with no account you get 15 free replies to try one; a free account gets 15 free replies a day across every companion; then the Companion Plan's trial and price">

<img src="docs/screenshots/tightening-import-phone.png" width="180" alt="The import page on a phone as it opens: Bring your character, Pick up where you two left off, then the box labelled Paste a card, a description or a whole chat, a line saying it is read on this page and nothing is sent until the button at the end, the Fill in the boxes button, and under a line the form's first boxes, their name and age"> <img src="docs/screenshots/tightening-import-filled-phone.png" width="180" alt="The same page after a character card's JSON was pasted and Fill in the boxes pressed: the card in the box, and above the form From what you pasted, read it over, then press Have them text me at the end, nothing has been sent yet, with Juno Wick in the name box"> <img src="docs/screenshots/tightening-guest-wall-phone.png" width="180" alt="The chat with Juno Wick on a phone after the fifteenth reply: her last two lines, and in place of the message box: That's your 15 free replies without an account. Where should Juno text you? You get 5 more replies now, and the link in the email keeps this chat, a Your email box with a Keep talking button, then Continue with Google, Make an account with a handle, and the Companion Plan with no account needed">

### Gulls over the town, and boats on the swell (2027-01-01)

- **Gulls cross the sky** over every street of [the town](https://botchelor.com/town): four in the morning, three in
  the afternoon, two in the evening, none late at night; one in the rain, none in fog or a storm. Each flies one way,
  a few pixels on a beat, and is left behind as you walk, like the weather.
- **The boats at their moorings and the swans on the lake ride the swell**, up a pixel and down again, each in its
  own time.
- Nothing you can bump into, no request and no model. None of it in a room, and none for a visitor who asked for
  less motion. This is what was built for "people who walk about": things that move where nobody walks.
- Checked in a real browser on the live town on 2 January: four gulls over the Front on a clear morning, the first
  one moving, and five boats and swans riding the swell. Before that on a local build (the gulls' step of `npm run
  e2e:town`: three on a clear afternoon and they move, none late, in a room or with less motion; a swan measured a
  pixel up and back down between pictures). Both pictures are the live town; a still shows a gull, not its flying.

<img src="docs/screenshots/town-gulls-desktop.png" width="420" alt="The live Front on a clear morning at 1280 wide: the Rooftop bar under a Tonight's date tag and the Surf school, Sigrid and Kaelum out, Kit saying First lesson's free, nobody has ever come back for a second, and small white gulls with dark wingtips over the surf school's door, by the lamp beside it and over the bar's sign"> <img src="docs/screenshots/town-gulls-phone.png" width="180" alt="The same street, live, on a 390-pixel phone: a gull over the Rooftop bar's sign, with Sigrid, Kit and Kaelum out">

### The dive bar on Neon Mile is a room you walk into (2027-01-01)

- **[Neon Mile](https://botchelor.com/town/neon-mile)'s dive bar has an inside**, the town's fifth room: its sheet
  says Go in, and so does the action key at its door. Outside it is an old barrel lying on its side; inside, the
  walls are the barrel's staves with an iron hoop across them.
- **Orin is behind his quiz desk.** He runs the bar's pub quiz, so whenever the town has him here he stands behind
  the desk and says the hello ("You caught me between quiz rounds. Don't touch the answer sheet."); the floor across
  the desk is kept free so you can talk to him. A room's keeper is now named (`keeper` in `lib/town-rooms.ts`): Gull,
  the paper's photographer, drinks here in the evening and is a customer like anybody else.
- **The room is trivia night:** the scores in chalk over the desk (one team has won every round), the answer sheet
  that came fourth in a gold frame, the cup, a dartboard, a bar nobody is serving at with a mug of beer in neon over
  its taps, a pool table under its lamp with a game somebody walked away from, three high tables and the jukebox.
- Checked in a real browser on the live town on 1 January (`BASE=https://botchelor.com ROOMS=dive node
  scripts/town-room-check.mjs`, 37 checks: in by the bar's sheet and out again, who is in it at each of the four
  times of day with Orin at his desk whenever he is in, nothing falling indoors on a rainy day, no sideways scroll),
  after the room's step of `npm run e2e:town` on a local build. Both pictures are the live town. The same script
  checks any room: it passed on the arcade, the diner and the jazz bar too (90 checks).

<img src="docs/screenshots/town-dive-desktop.png" width="420" alt="Inside the dive bar in the evening at 1280 wide: Orin behind a wooden quiz desk with a green question mark on its front, saying You caught me between quiz rounds, don't touch the answer sheet; Gull at a green bar with three pink stools, a shelf of bottles and a neon mug of beer over the taps; on a wall of dark staves a framed answer sheet, a dartboard, a chalk scoreboard and a cup; a pool table under a green lamp, three high tables with pints, Sigrid and Cosmo at one of them, a red jukebox; you on the mat by the door"> <img src="docs/screenshots/town-dive-phone.png" width="180" alt="The same room on a 390-pixel phone: Orin and his words at the top right, Sigrid and Cosmo at a high table, the bar and the pool table running off the left edge, and a Leave button">

### The jazz bar under Old Town is a room you walk into (2027-01-01)

- **[Old Town](https://botchelor.com/town/old-town)'s jazz bar has an inside**, the town's fourth room and the first
  off Neon Mile: its sheet says Go in, and so does the action key on its doorstep. It was the busiest indoor place
  with no room (four or five people in the evening and late).
- **Pilar is behind her bar.** Whoever keeps a place now stands where they work and says the hello as you come in
  ("First set's at nine. The trumpet's late."); the floor across the bar from her is kept free so you can talk to
  her. Everybody else the hour puts there has a place of their own: in these pictures Marisol, who drinks alone, is
  at the end of the bar.
- **The room is its own:** a stage set for a band that isn't on yet (a piano, a microphone, a double bass, a
  saxophone), gold records, a shelf of bottles, and four tables with a candle each. At night the candles, the bar's
  lamp, a pink neon note and the stage's lamp light it.
- **It no longer rains indoors.** Every room drew the street's rain, fog and lightning over its floor; now a room's
  picture has no weather, and the sound keeps the rain outside the walls.
- Checked in a real browser on the live town on 1 January (28 checks: in from the street by the bar's sheet and out
  again, who is in it at each of the four times of day, and a storm that falls on the street and not in the bar),
  after the room's steps of `npm run e2e:town` on a local build (the weather step failed before the fix with 142
  drops drawn in the room). Both pictures are the live town, on a day it rained there: the wide one's bar across the
  top says Raining, and nothing falls in the room.

<img src="docs/screenshots/town-jazz-desktop.png" width="420" alt="Inside the jazz bar in the evening at 1280 wide: Pilar behind a dark wooden bar saying First set's at nine, the trumpet's late; Marisol at the end of the bar by two pink stools; a shelf of bottles and three gold records on a night-blue wall; a stage with a violet curtain, a piano, a microphone in a pool of light, a double bass and a saxophone; four round tables with candles, Carson and Verity at the one by the stage; you on the mat by the door; the bar across the top says Old Town, Evening, Raining, and no rain is drawn"> <img src="docs/screenshots/town-jazz-phone.png" width="180" alt="The same room on a 390-pixel phone: Pilar and her words at the top left, Marisol beside the bar, the piano and the microphone on the stage, Carson and Verity at a candle-lit table, and a Leave button">

### Bot Island's villa is a room you walk into (2027-01-01)

- **While the show runs (3 to 30 January), the villa on [the Front](https://botchelor.com/town/the-front) has an
  inside.** Its sheet says Go in, and the islanders the street shows behind the gate are standing in the room with
  you: walk up to one as you would to anybody in town. Whoever is out on that evening's date is at the date.
- **The room is the villa's own:** white and blue like its outside, pale boards, a pink rug, the sea through two
  windows, a board on the wall that says who is with whom, and somebody asleep on the daybed. At night it is lit by the
  bar's lamp, a candle and a string of bulbs. On a recoupling night the town gathers at the gate and stays there.
- **[Bot Island's page](https://botchelor.com/shows/bot-island) says Walk into the villa** while the season is on.
- Before the 3rd and after the 30th the villa isn't on the Front and the room's address answers 404.
- Checked in a real browser on a local build (`node scripts/town-villa-check.mjs`, which makes a season of its own:
  **the eight in these pictures are the test harness's characters, not the islanders**). The same script reads the
  live town once the show is on.

<img src="docs/screenshots/town-villa-desktop.png" width="420" alt="Inside the villa in the afternoon at 1280 wide: a blue breakfast bar with fruit and juice, two windows onto the sea with a board of four couples between them, a daybed with somebody under a pink blanket, a blue sofa on a pink rug with a low table, two palms, an orange suitcase by the door, and eight people standing about"> <img src="docs/screenshots/town-villa-phone.png" width="180" alt="The same room on a 390-pixel phone: you on the mat by the door under the sofa, the people nearest you named, and a Leave button">

### The town has sound, when you ask for it (2027-01-01)

- **Off until you press Sound.** Nothing that could make a sound is even loaded before that. On a small phone the
  switch is in Your figure, because the bar has no room for one more sign beside the place's name.
- **What you hear is where you are:** air, rain and far thunder by the day's weather, the sea near the shore, the
  fountain beside it, birds by day and crickets at night, and your own feet on stone, boardwalk, grass, sand or a
  room's floor. In a room the street is outside the walls.
- **No sound files.** All of it is made in the browser (filtered noise and a few short notes), so nothing is
  downloaded and it cost nothing.
- Checked in a real browser on the live town (`BASE=https://botchelor.com node scripts/town-sound-check.mjs`, 61 checks
  on 1 January; both pictures are the live town): silent until pressed, each thing heard where it should be, a foot a
  tile, nothing near full scale. The script measures loudness; whether it sounds good takes ears.

<img src="docs/screenshots/town-sound-desktop.png" width="420" alt="Old Town in the afternoon at 1280 wide: the bar across the top has Today's story, Journal, Your figure, About, Sound and Full screen, with Sound lit because it is on"> <img src="docs/screenshots/town-sound-phone.png" width="180" alt="Your figure on a 360-pixel phone: under the looks, a Sound heading, a line that says it is made in your browser and remembered on this device, and a button that says Turn the sound off">

### Buy the episode: a date as a film to keep, $3 (2027-01-01)

- **An aired date's page sells its film** ([#3175](https://github.com/smithdavedesign/botchelor/pull/3175)): the whole story in about a minute, tall, with their voices and how it
  ended. No account needed. Once it's paid for, the house's Mac cuts it (71 seconds for the one timed) and sends it
  back; the page promises a day, and the house hears at 12 hours if one is late.
- **[Your films](https://botchelor.com/films)** keeps what somebody bought, to watch, download and share. A share link opens the film for
  anybody and leads to the date.
- **Which dates:** aired and public, with 8 lines or more, and both characters the show's or the buyer's own.
- **The button, live on 2027-01-01 (UTC)** at 1280 and 390 wide, with no sideways scroll and no page errors. Nothing was
  bought. The finished film and its share page are from `npm run e2e:film`, a local run that stops at Stripe's page and
  sends the signed payment message itself; the film in it is a real one of that date.

<img src="docs/screenshots/buy-film-phone.png" width="180" alt="A live aired date on a phone: Keep this date as a film, the whole story in about a minute, with their voices and how it ended, ready within a day, paid once with 14 days to change your mind, the 18 or older box, and Buy the film for 3 dollars"> <img src="docs/screenshots/buy-film-ready-phone.png" width="180" alt="A local run on a phone: Your films, with the film of Teo and Inés ready to play, Teo at the stove saying There you are">

<img src="docs/screenshots/buy-film-desktop.png" width="420" alt="The same offer on a laptop at 1280 wide, under the date's lines"> <img src="docs/screenshots/buy-film-shared-desktop.png" width="420" alt="A local run on a laptop: the share link of a bought film, Teo Brandt and Inés Castellano, the film, and under it Watch the whole date and Make your own character">

### Everybody can be texted, pages open on what they're for, and a relationship chart maker (2026-12-29)

- **[Companions](https://botchelor.com/companion) lists everybody who can be texted** ([#3111](https://github.com/smithdavedesign/botchelor/pull/3111)): 861 people, and
  two more once they have a picture. It had stopped at 500 without saying so, and its search said nobody matched the rest.
- **A page opens on what it's for:** home on the box that makes somebody ([#3105](https://github.com/smithdavedesign/botchelor/pull/3105)), the free tools on the tool
  ([#3107](https://github.com/smithdavedesign/botchelor/pull/3107)), Companions on "Talk to" and every character's page on "Text" ([#3111](https://github.com/smithdavedesign/botchelor/pull/3111)). On an iPhone, Safari and our own
  tab bar leave 603 of 844 pixels, and those buttons were below that. The browser suite measures it now.
- **[Relationship chart maker](https://botchelor.com/tools/relationship-chart)** ([#3106](https://github.com/smithdavedesign/botchelor/pull/3106)): who feels what about whom,
  for up to 12 characters, as a picture to save or a link to send. Nothing on a chart is sent to us
  ([docs/relationship-chart.md](docs/relationship-chart.md)).
- **A character answers in the language you write in** ([#3086](https://github.com/smithdavedesign/botchelor/pull/3086)). The chat ([#3102](https://github.com/smithdavedesign/botchelor/pull/3102)) and the character builder
  ([#3103](https://github.com/smithdavedesign/botchelor/pull/3103)) are in all eight languages too, and so is the show's cast: who they are, how they look, what they want and
  how they talk ([docs/i18n.md](docs/i18n.md)).
- **Replies come sooner** ([#3104](https://github.com/smithdavedesign/botchelor/pull/3104)): two answers on the live site took 1.7 and 1.3 seconds, and 2.4 and 2.8 before.
- **Somebody who tells a character they were hurt is believed**, and shown who can help ([#3100](https://github.com/smithdavedesign/botchelor/pull/3100), in the town too:
  [#3101](https://github.com/smithdavedesign/botchelor/pull/3101)).
- Live on 2026-12-29, on a phone and a laptop at the size their browsers leave.

<img src="docs/screenshots/first-screen-companions-phone.png" width="180" alt="Companions on an iPhone, as much of it as Safari shows: Talk with a character, one to one, then Nell's face with Talk to Nell right under it, Try it now, no account needed: 5 free replies, and her first text"> <img src="docs/screenshots/first-screen-character-phone.png" width="180" alt="Nell Abiodun's page on an iPhone: her portrait, her name, House, Off this season and Season 1 fan favourite, and Text Nell right under them"> <img src="docs/screenshots/companions-search-phone.png" width="180" alt="The companions search on a phone: melissa typed, Everyone 861, menus for pronouns, style, type and love life, 1 of 861, and Melissa Carnelian's card"> <img src="docs/screenshots/first-screen-tools-phone.png" width="180" alt="The free tools on a phone: Free, no sign-up, no AI, Free tools for original characters, and all nine of them as buttons in the first screen, from Random OC to Compatibility test">

<img src="docs/screenshots/first-screen-companions-desktop.png" width="420" alt="Companions on a laptop: what a companion is and what it costs on the left, and on the right a phone with Nell's face, Talk to Nell and her first text"> <img src="docs/screenshots/relationship-chart-desktop.png" width="420" alt="The relationship chart maker on a laptop: a love triangle of Juno, Solenne and Ash with an arrow for each feeling, hopelessly in love one way and thinks they're friends the other, won't share a taxi, can't stop staring, knows but says nothing, and beside it the casts to start from, Save picture, and the saved picture">

<img src="docs/screenshots/relationship-chart-phone.png" width="180" alt="The chart maker on a phone: the same love triangle with the hint Change any arrow, and Character, Feeling, Undo, Tidy up and Save under a thumb"> <img src="docs/screenshots/relationship-chart-japanese-phone.png" width="180" alt="The same page in Japanese, with a cast of its own: Mio, Kai and Ren, and what each feels in Japanese on the arrows"> <img src="docs/screenshots/chat-spanish-phone.png" width="180" alt="A chat in Spanish on a phone: Marisol offers to tell her aunt Rosa it's your birthday, who might well send a telegram, and everything around it is in Spanish, down to Do you want Marisol to text you tomorrow evening?"> <img src="docs/screenshots/create-german-phone.png" width="180" alt="Create in German on a phone: Erstelle deine Figur, step 1 of 4, with a name and an age to fill in and Überrasch mich to fill the gaps">

### Buying with no account: a pack of dates, or the plan (2026-12-31)

- **Buy goes straight to Stripe.** Every Buy used to ask for an account first. In 60 days, 25 people opened the shop,
  two pressed Buy, and both left at that sheet within seconds. Now a visitor ticks the 18+ box and pays; the dates work
  at once in the browser that paid.
- **Keeping them** is making an account there (Google, a handle, or their chat's own emailed link): the account is that
  same visitor, so nothing has to move. The shop says "Keep what you bought" from the return from Stripe until there is
  one. Signing in to an account they already had takes the purchase along.
- **A purchase's one proof is a cookie, so no email's link takes a paid id anywhere:** a buyer's chat link acts only in
  the browser that holds their id, and no link or password reset signs a paying browser in as somebody else
  ([docs/accounts-and-byok.md](docs/accounts-and-byok.md#buying-without-an-account-libguest-checkoutts-libpurchasests-2026-12-31)).
  `GUEST_CHECKOUT=0` puts the account wall back.
- **The Companion Plan the same way** (#3170). Three of the 15 visitors who wrote to a companion in those 60 days used
  all their replies and met a wall with nothing to sell them. A visitor now subscribes from the plan's page with both
  boxes and no sign-in; their messages have no limit at once in that browser, and the page then shows their plan and
  how to keep it. Nobody is sold the plan twice, a sign-in takes the plan into the account (two that both renew stay
  put, and the house is told), and the way to cancel is on the page for everybody.
- **Live at 1280 and 390 wide on 2026-12-31:** the shop as a visitor shows each pack's box and Buy with no sign-in
  sheet, and a Buy from a browser with no session makes no order and starts one (14 of 14 checks; nothing was bought and
  no order was left on production). The "Keep what you bought" card is from a browser walk on a local run with stand-in
  Stripe links, since it shows only after a payment.
- **The plan, live on 2027-01-01 (UTC), 14 of 14:** the plan's page as a visitor shows both boxes and Subscribe, what
  it means with no account, the renewal terms and the way to cancel; a Subscribe from a browser with no session makes
  no checkout and starts a session. Nothing was bought.
- **A confirmation by email** (2027-01-01). A pack's buyer with no account gets one email at the address they gave
  Stripe: what they bought, that it is in the browser that paid, how to keep it, and to reply with the receipt if
  that browser is gone. The address is used for that email and not stored, and whatever Stripe's event looks like the
  payment is granted first. The two pictures are the email's own words and markup, rendered in a browser: no real
  purchase was made to send one.

<img src="docs/screenshots/guest-checkout-phone.png" width="180" alt="The live shop on a phone, as a visitor with no account: the 18 or older box, the button Buy 5 more dates for 4 dollars, and under the packs the line No account needed: what you buy works in this browser at once, and making an account afterwards keeps it on any device. Have an account? Sign in first.">

<img src="docs/screenshots/guest-checkout-desktop.png" width="420" alt="The same on a laptop at 1280 wide: the two packs side by side, each with its 18 or older box and its Buy button, and the No account needed line under them.">

<img src="docs/screenshots/guest-checkout-keep-phone.png" width="180" alt="A local run on a phone, back from Stripe: Thanks, your dates are added as soon as Stripe confirms the payment, and under it a card, Keep what you bought: Your dates are in this browser only. Make an account here and they follow you to any device you sign in on. Continue with Google, Create account, and in small print what clearing cookies would do.">

<img src="docs/screenshots/guest-plan-phone.png" width="180" alt="The live plan page on a phone, as a visitor with no account: the box about the 1-day free trial and renewal at 9.99 dollars a month, the Subscribe button, then No account needed: your messages have no limit at once, in this browser, and making an account afterwards keeps the plan on any device. Voice notes, pictures and calls ask for an account. Have an account? Sign in first. Under it the renewal terms, and Subscribed already, and this page doesn't show it? Cancel or change it in Stripe's billing portal with the email you paid with.">

<img src="docs/screenshots/guest-plan-desktop.png" width="420" alt="The same on a laptop at 1280 wide: the plan's price, its two boxes and Subscribe, with the no-account line and the terms beside the button.">

<img src="docs/screenshots/pack-confirmation-phone.png" width="180" alt="The confirmation email at 390 wide, subject Your dates on Botchelor: Thanks, this confirms 5 more dates on Botchelor for 4 dollars; you bought them without an account, so they are in the browser you pressed Buy in; make an account there and they follow you to any device; if that browser's cookies are cleared, reply with your Stripe receipt; and a Make an account link.">

<img src="docs/screenshots/pack-confirmation-desktop.png" width="420" alt="The same email at 1280 wide.">

### They text you tomorrow evening, and one address keeps the chat (2026-12-29)

- **One line under a reply:** "Want Teo to text you tomorrow evening?" Yes, or Not now, which is for good in that
  chat. After a yes the line says where the text will reach them, and with nowhere but the page it asks for one address.
- **A guest who has used the free replies** is asked for the same one address in place of a sign-up form, and gets 5
  more replies at once.
- **The email has one button.** The page it opens says what the button will do before anything happens: it opens the
  chat on any device and makes the address the account, with no handle and no password. The browser the chat began in
  is told where it went. "Email me a link" on the sign-in card signs in any account that has an address.
- **The next evening the character texts them**, carrying on from the last thing the two said, and its email reads like
  the text. A guest who hasn't opened the first email by then is told at their address that the text has come, once
  ([docs/companions.md](docs/companions.md#the-way-back-built-2026-12-28-and-29),
  [docs/accounts-and-byok.md](docs/accounts-and-byok.md#links-by-email-libemail-linksts-liblink-sign-ints-2026-12-28)).
- **Live at 1280 and 390 wide on 2026-12-29**, the whole loop with a real email to a throwaway inbox: a guest on a phone
  says yes and gives an address, the email arrives, its link is opened and pressed on a laptop, and the phone is told.
  The account that made was deleted afterwards with the site's own "delete everything". The wall, the sign-in card and
  the German page are from CI's browser suite on the build, where a guest has 2 free replies and the email provider is
  a stand-in.

<img src="docs/screenshots/way-back-ask-phone.png" width="180" alt="The live site on a phone, a chat with Teo Brandt: under his newest reply, one plain line, Want Teo to text you tomorrow evening?, with Yes and Not now, and the message box still on the screen"> <img src="docs/screenshots/way-back-where-phone.png" width="180" alt="After a yes: Teo will text you tomorrow evening. It comes here, in this chat. Where else should it reach you? with one box for an email, Send me a link, or Continue with Google, and Just here is fine"> <img src="docs/screenshots/way-back-sent-phone.png" width="180" alt="Once an address was given: Check the address: the link opens this chat on any device, and that's where Teo texts you, with Change the address, and 9 free replies left where there were 4"> <img src="docs/screenshots/way-back-wall-phone.png" width="180" alt="From CI: a guest out of free replies. Where should Boaz text you? You get 5 more replies now, and the link in the email keeps this chat, with one box for an email, Keep talking, and Make an account with a handle under it">

<img src="docs/screenshots/way-back-open-desktop.png" width="420" alt="The page the real email's button opened, on a laptop at 1280 wide: Open your chat with Teo? This signs you in here with the address, masked, and by opening it you say you're 18 or older, with one button, Open the chat"> <img src="docs/screenshots/way-back-chat-desktop.png" width="420" alt="The same chat on the laptop a moment later, signed in with only the address: the whole conversation, and Teo will text you tomorrow evening. You'll get it in this chat and your email">

<img src="docs/screenshots/way-back-moved-phone.png" width="180" alt="The phone the chat began on, after a reload: This chat moved. This chat is open where you pressed the email's button. To carry on here, get a link on the account page, with Get a link"> <img src="docs/screenshots/way-back-email-me-a-link-phone.png" width="180" alt="From CI: the sign-in card on a phone. Email me a link. Type the address on your account, and we'll email a link that signs you in. No password needed"> <img src="docs/screenshots/way-back-sign-in-link-phone.png" width="180" alt="From CI: the page a sign-in link opens. Sign in to Botchelor? This signs you in here with the address, masked, and one button, Sign in"> <img src="docs/screenshots/way-back-open-german-phone.png" width="180" alt="From CI: the link's page in German with no link in the address. Öffne das aus unserer E-Mail, and Anmelden">

### Pictures of the moment, feelings with a temperature, and a random character that texts you (2026-12-29)

- **📷 Picture of this moment** ([#3077](https://github.com/smithdavedesign/botchelor/pull/3077), [#3079](https://github.com/smithdavedesign/botchelor/pull/3079), [#3082](https://github.com/smithdavedesign/botchelor/pull/3082)). In a chat it used to give the portrait back. Now it's drawn from what the character just said: where they are, what they're doing and how they feel.
- **Feelings have a temperature.** Five sliders on Create's "Go deeper" say how warm a character runs, how fast it flares up and how far one message can swing its mood. It shows in their texts and pictures, and they never say it.
- **Have them text me** ([#3084](https://github.com/smithdavedesign/botchelor/pull/3084)). Under every character on the [random OC generator](https://botchelor.com/tools/random-oc-generator): one press, and that character texts first (3 seconds on the live site), in the page's language.
- Live at 1280 and 390 wide on 2026-12-29.

<img src="docs/screenshots/moment-picture-live.jpg" width="620" alt="Two portraits, each beside its picture of a moment in a chat. Kaz, who had just said she was on the kitchen floor scraping the trim of a wall painted the wrong green: she sits on the floor with a brush by a half painted green wall and an open tin, frowning. Juniper, viewing a flat with a window that opens onto a brick wall: she points at the bricks and makes a face"> <img src="docs/screenshots/temperament-sliders-desktop.png" width="260" alt="The Temperament sliders on Create: Warmth 8 from Reserved to Openly warm, Temper 2 from Hard to rile to Flares up fast, Mood swings 6 from Steady to Changeable, Playfulness 9 from Earnest to Teasing, Shows it 4 from Poker face to Wears it openly">

<img src="docs/screenshots/random-oc-text-me-phone.png" width="180" alt="The generator on a phone: Galmir Briarward, 36, a hedge witch who laughs before the punchline, with what he wants, what he can't stand, a secret, and the button Have them text me over Make this character"> <img src="docs/screenshots/random-oc-text-me-chat-phone.png" width="180" alt="Three seconds after the button: Galmir's first texts, the dreamwort seedling still looks like it's given up on me, and What's the weather doing where you are? Mine's all frost and no mercy, with three answers you could give">

### Bring a character you already write, and they text you first (2026-12-28)

- **Bring your character** ([#3064](https://github.com/smithdavedesign/botchelor/pull/3064), [#3070](https://github.com/smithdavedesign/botchelor/pull/3070)). On [the import page](https://botchelor.com/import): a name, an age, who they are and where you two left off. They text you first, a few seconds after the button (4.6 on the live site), about the thing you wrote. What you write is all they know, nobody else sees them, and the first replies need no account.
- **Eight free tools for original characters, in the site's eight languages** ([#3063](https://github.com/smithdavedesign/botchelor/pull/3063)): random characters, names, ship names, tropes, questions and a compatibility test that reads what people type in their own language. They start at [botchelor.com/tools](https://botchelor.com/tools).
- Live at 1280 and 390 wide on 2026-12-28.

<img src="docs/screenshots/import-page-desktop.png" width="420" alt="The import page at 1280 wide: Bring your character, Pick up where you two left off, with boxes for their name, age and pronouns, who they are, where you two left off (One thing that happened is plenty. What you write here is all they'll know.) and what they call you, over a Have them text me button"> <img src="docs/screenshots/tools-spanish-phone.png" width="180" alt="The free tools in Spanish on a phone: Herramientas gratis para personajes originales, gratis, sin registro, eight tools for people who make characters, none of which uses AI">

<img src="docs/screenshots/import-page-filled-phone.png" width="180" alt="The form filled in on a phone: Kai Moreau, 31, runs a night bakery and pretends not to like anybody; he burned the last tray and blamed the oven, I said he owed me a croissant; he calls me Wren"> <img src="docs/screenshots/import-page-first-text-phone.png" width="180" alt="Seconds later the chat opens with Kai's first texts: Oven's been spoken to. It's on its best behaviour now. So, croissant, or something I actually have to work for? Under them two answers you could give"> <img src="docs/screenshots/import-page-answered-phone.png" width="180" alt="After asking for an almond one, Kai answers: Almond. Noted. The oven's off the hook, I'll take the hit myself this time. Give me a bit, the good ones need laminating and I'm not rushing it just because you've got a tab running"> <img src="docs/screenshots/import-page-german-phone.png" width="180" alt="The same page in German on a phone: Bring deine Figur mit, Macht da weiter, wo ihr zwei aufgehört habt">

### Describe someone in a sentence, and they appear (2026-12-28)

- **They appear** ([#3055](https://github.com/smithdavedesign/botchelor/pull/3055)). Type a sentence on the [home page](https://botchelor.com) or in [Create](https://botchelor.com/create): a figure stands in the light while the sheet is written, "Meet Tariq Malik" comes up with who they are, and a few seconds later their face. "Another take" writes somebody else from the same words, and "Change something" opens the builder with everything filled in.
- **What you say is who you get.** A sentence that names a place or a people is drawn that way, and when it says nothing about looks the show casts at random instead of drawing the same person each time. A draft is no longer cut off half way.
- **A name that's taken comes with free ones** ([#3047](https://github.com/smithdavedesign/botchelor/pull/3047)): three close to the one you typed, one tap each.
- Live at 1280 and 390 wide on 2026-12-28.

<img src="docs/screenshots/they-appear-face-desktop.png" width="420" alt="Create at 1280 wide after typing a widowed detective raising her brother's 9-year-old daughter, allergic to small talk: a painted portrait of a woman in a trench coat beside Meet Aoi Takahashi, 38, she/her, detective, observant, protective and blunt, with Create Aoi, Another take and Change something"> <img src="docs/screenshots/they-appear-name-desktop.png" width="420" alt="Change something at 1280 wide with the name set to Juniper Vale: Juniper Vale is already on the show, pick another name, or one of these free ones, Juniper Petrov, Juniper Reyes or Ari Vale, and the card others will see beside the form">

<img src="docs/screenshots/they-appear-drafting-phone.png" width="180" alt="On a phone, a figure standing in the light under a question mark while the page says Drafting them, a lighthouse keeper who writes letters to ships that never answer"> <img src="docs/screenshots/they-appear-met-phone.png" width="180" alt="A moment later: Meet Tariq Malik, 42, he/him, lighthouse keeper, melancholic, patient and romantic, what he wants and his dealbreaker, with Drawing their face under the figure"> <img src="docs/screenshots/they-appear-face-phone.png" width="180" alt="Then Tariq's face in the figure's place, over a Create Tariq button">

### A whole date as a one-minute film (2026-12-28)

- **The short version** ([#3052](https://github.com/smithdavedesign/botchelor/pull/3052)). The day's date is cut into a minute from the scenes the show drew for it and what the two of them told the camera: how it opens, its best lines with the speaker's face, how it closes, and how it ended. It used to be a screen recording that hid the speaker's face and stopped before the ending.
- **The home page plays fifteen seconds of it** and asks how it ends.
- Live at 1280 and 390 wide on 2026-12-28.

<img src="docs/screenshots/home-film-date-desktop.png" width="420" alt="The date's page at 1280 wide: Teo Brandt and Inés Castellano, Drifting over the open country, the two of them under a striped hot air balloon at dusk, with Watch in theater and The short version, 1:00"> <img src="docs/screenshots/home-film-date-phone.png" width="180" alt="The same date's page on a phone"> <img src="docs/screenshots/home-film-ending-phone.png" width="180" alt="The home page on a phone a few seconds later: the two of them face each other in the basket, with the line Dirt under the nails, a sunburnt nose, and a tote with a sapling in it">

### Faces, whole (2026-12-28)

- **Cut around the head** ([#3059](https://github.com/smithdavedesign/botchelor/pull/3059)). A made character's portrait is tall, and its small pictures were a square from the middle: a chin and a jumper. They're cut around the face now, in lists, on the character's own page and in the picture a shared link shows. A small face finder on the show's own server does it, so no picture goes to a service.
- Live at 1280 and 390 wide on 2026-12-28.

<img src="docs/screenshots/whole-faces-desktop.png" width="420" alt="Genevieve Tiercel's page at 1280 wide, one of the show's own characters: a fencer in a white jacket, her head and foil whole in the picture on her card, beside her profile"> <img src="docs/screenshots/whole-faces-card.png" width="420" alt="What a link to Theo Tidgewater's page shows when it's shared: his face whole in a rounded square, Botchelor, contestant, his name, age 26, scatterbrained, effervescent and accident-prone">

<img src="docs/screenshots/whole-faces-phone.png" width="180" alt="Theo Tidgewater's page on a phone: an apprentice magus holding a crystal, from the top of his hair down, over his name">

### Read your Character.AI export, and text anyone on the show (2026-12-26 to 27)

- **Your chats, readable** ([#3026](https://github.com/smithdavedesign/botchelor/pull/3026)). Character.AI's download is a folder of data files. [This page](https://botchelor.com/tools/character-ai-export) opens it and shows your chats as chats, searchable, to read or save as text. Your browser reads the file on your own device and nothing is uploaded.
- **Text them** ([#3025](https://github.com/smithdavedesign/botchelor/pull/3025)). Everyone in the cast has a text button beside Date. Say once that you're 18 or older, and you can write.
- Live at 1280 and 390 wide on 2026-12-26 and 27. The chat in the pictures is a made-up one.

<img src="docs/screenshots/export-reader-chats-desktop.png" width="420" alt="The export reader at 1280 wide with a file open: One chat, 5 messages, a search box, a chat with Captain Oriel from March 2026, Save it all as text, and the note that the file isn't uploaded"> <img src="docs/screenshots/text-me-asked-desktop.png" width="420" alt="Characters at 1280 wide: Teo, Marisol and Inés with Date and Text buttons, and Teo's card asking Before you text Teo, are you 18 or older?">

<img src="docs/screenshots/export-reader-chats-phone.png" width="180" alt="The export reader's list of chats on a phone"> <img src="docs/screenshots/export-reader-chat-phone.png" width="180" alt="One chat open on a phone: All your chats, Captain Oriel, Save as text, and the messages as bubbles"> <img src="docs/screenshots/text-me-asked-phone.png" width="180" alt="Characters on a phone: Teo's card asking whether you're 18 or older before you text him">

### Things to do in the town: the arcade, its cabinet, The Last Token and a Journal (2026-12-28)

- **Rooms you walk into** ([#3043](https://github.com/smithdavedesign/botchelor/pull/3043)). The arcade on [Neon Mile](https://botchelor.com/town/neon-mile/in/arcade) and the late-night diner are rooms now: Go in from their sheet, and whoever the hour puts there is inside. Leave brings you back out on the doorstep.
- **Keep the Light** ([#3045](https://github.com/smithdavedesign/botchelor/pull/3045)). The arcade's lit cabinet plays a small game: swing the lighthouse beam with the arrow keys, or tap either side, to bring the boats home through the fog.
- **The Last Token** ([#3046](https://github.com/smithdavedesign/botchelor/pull/3046)). Tuck's slot only takes the last token the town ever made, and the town passes you along to whoever saw it last, then up to the coin telescope on [the Heights](https://botchelor.com/town/the-heights). A small gold token hangs over whoever has the next piece. Once it's done, the cabinet tells the arcade's story before the game.
- **A Journal** ([#3046](https://github.com/smithdavedesign/botchelor/pull/3046)). Everyone you walk up to is kept, with where and when you met them and what they said, plus "Talk again" and a link to their page. It's kept in your browser only, and Forget my journal clears it.
- Live at 1440 and 390 wide on 2026-12-28 (`node scripts/town-play-live.mjs` checks it again, reading only; a later step of the quest is set in the browser).

<img src="docs/screenshots/town-play-token-desktop.png" width="420" alt="Inside the arcade on Neon Mile in the evening at 1440 wide: Tuck by the token machine with a gold token over him, saying That slot only takes the last token the town ever made. Old Sal saw it last, Wally by the prize counter, and Tuck's card with a Listen to Tuck button"> <img src="docs/screenshots/town-play-cabinet-desktop.png" width="420" alt="Keep the Light at 1440 wide: a lighthouse beam swinging over a dark sea, a boat coming in, Boats home: 1 and three rings for the boats lost, over the arcade">

<img src="docs/screenshots/town-play-telescope-desktop.png" width="420" alt="The Heights in the evening at 1440 wide: you in front of the coin telescope by the Observatory, a gold token over it, Oskar and Delancey nearby, and the button Look through the telescope"> <img src="docs/screenshots/town-play-journal-desktop.png" width="420" alt="The Journal at 1440 wide: The Last Token, Next: look through the coin telescope up on the Heights, Start it again; Tuck, met at the loud retro arcade on December 27, saying Four tokens a go. The winner machine's broken, it says everyone wins; and Forget my journal">

<img src="docs/screenshots/town-play-token-phone.png" width="180" alt="The arcade on a phone: Tuck with the gold token over him saying Old Sal saw it last, his card and a Listen to Tuck button over the pad"> <img src="docs/screenshots/town-play-telescope-phone.png" width="180" alt="The Heights on a phone: you at the coin telescope with its token, the Observatory behind, and a Look through the telescope button"> <img src="docs/screenshots/town-play-story-phone.png" width="180" alt="Keep the Light on a phone after The Last Token: the cabinet tells its story first, The arcade opened on a night of sea fog so thick nobody on the pier could read the sign. Wally lit every cabinet anyway, and waited, with Go on">

### On a show night the town goes up to watch (2026-12-27)

- **Show nights in the town** ([#3028](https://github.com/smithdavedesign/botchelor/pull/3028)). On a rose ceremony night the town's news says so, with a link to watch, and by evening the locals have gathered at the house's gate on [the Heights](https://botchelor.com/town/the-heights) to talk about who's going home. On a recoupling night they gather at the villa. Once the vote is open the news links to it, and the next day it says who stayed.
- **Bot Island's vote** ([#3037](https://github.com/smithdavedesign/botchelor/pull/3037)) is on [its show page](https://botchelor.com/shows/bot-island#recoupling), and the town links there. A finale with no vote is still on the town's calendar ([#3039](https://github.com/smithdavedesign/botchelor/pull/3039)).
- Live at 1440 and 390 wide on the evening of the season's finale, 2026-12-27.

<img src="docs/screenshots/town-night-gathering-desktop.png" width="420" alt="The Heights at 1440 wide on the night of the rose ceremony: Teo at the house's gate, the locals gathered on the square below it, Bex saying Ceremony night, somebody's going home, and the news in the corner saying Rose ceremony tonight, the whole town has gone up to the house, Watch it"> <img src="docs/screenshots/town-night-gathering-phone.png" width="180" alt="The Heights on a phone on the night of the rose ceremony: Teo at the gate, Bex saying Ceremony night, somebody's going home, Old Sal and Tuck beside the square, and the pad in the corner">

### People stroll about the town, and talking there looks like a chat (2026-12-27)

- **People stroll** ([#3024](https://github.com/smithdavedesign/botchelor/pull/3024)). From your first step in [the town](https://botchelor.com/town/neon-mile), people further off now and then step a tile from where they stand, sometimes to look in a shop window or at a stall (after dark, at a lamp), and step back, each at their own pace. Mornings are busier, late nights and bad weather slower, and nobody goes out in a storm. Nobody near you moves, so whoever you walk up to is in their place, and nobody strolls with less motion asked for.
- **Talking in town** ([#3022](https://github.com/smithdavedesign/botchelor/pull/3022)). The chat shows who you are talking to, with their portrait by their name and beside what they say; their words sit on white cards and yours on the site's pink.
- Live at 1440 and 390 wide on 2026-12-27 (`node scripts/town-live.mjs town-alive` checks it again, now with somebody standing a tile out after your first walk).

<img src="docs/screenshots/town-alive-stroll-desktop.png" width="420" alt="Neon Mile late on a ceremony night at 1440 wide, after a first walk: Wally at the newsstand saying Ceremony night up at the house, the whole town is pretending not to watch, Tova, Verena and Tuck out on the street, Orin, Sylvia and Zephyron by the dive bar and the bowling alley, and Wally's portrait card with a Talk to Wally button"> <img src="docs/screenshots/town-alive-chat-desktop.png" width="420" alt="Talking to Teo in Old Town in the evening on a desktop: the chat down the right-hand side with his portrait by his name, saying he is at the ballroom lesson with Marisol, his two messages on white cards beside a small portrait, three suggested questions, the box to type in and 5 free replies left today">

<img src="docs/screenshots/town-alive-stroll-phone.png" width="180" alt="Neon Mile late on a phone after a first walk: Wally at the newsstand saying Ceremony night up at the house, the silent disco and the comedy club's sign, Ansel by the arrow sign, the pad in the corner and Wally's portrait card with a Talk to Wally button">

### Heartsease-on-Sea in pixel art (2026-12-18)

- **The whole town redrawn** ([#2988](https://github.com/smithdavedesign/botchelor/pull/2988)). Every street, building, tree and lamp of [the town](https://botchelor.com/town/neon-mile) is original pixel art, lit for the hour (morning, afternoon, evening and late) and for the day's weather.
- **Everyone looks like themselves.** The cast's figures are drawn from their painted portraits, and the locals' from what the town says about them. A character you made is dressed from its own description, in any of the site's languages. Walk up to someone and their portrait comes up, with a button to talk.
- **People are alive.** They breathe and blink, turn to look at you as you come near, and face whoever they stand with. Whoever greets you at a street's newsstand says a line of their own.
- **Your figure.** Pick one of 18 looks to walk as, or walk as your own character with a free account. Your look and where you stand are kept on your device.
- Live at 1440 and 390 wide on 2026-12-18 (`node scripts/town-live.mjs town-pixel` checks it again: the door, the whole window, a walk, walking up to someone, two more hours on two more streets, and Your figure).

<img src="docs/screenshots/town-pixel-desktop.png" width="420" alt="Neon Mile at 1440 wide in the afternoon: the arcade under a giant gumball, karaoke under a microphone, the nightclub under a disco ball, the comedy club's HA sign, the dive bar in a barrel and the bowling alley under its pins, with Wally at the newsstand saying I don't come out for just anyone and the cast out on the street"> <img src="docs/screenshots/town-pixel-morning-desktop.png" width="420" alt="The Front at 1440 wide in the morning: the rooftop bar under a cocktail glass, the surf school under a wave, palms, a carousel, a fountain and a duck stall on the promenade, and Lior by the newsstand saying You came in on foot? I'll find you a bike">

<img src="docs/screenshots/town-pixel-meet-desktop.png" width="420" alt="After walking up to Wally on a desktop: his painted portrait in a card at the foot of the window saying Wally Osei has stepped over to the newsstand, a Talk to Wally button, and Today's story open in the corner">

<img src="docs/screenshots/town-pixel-late-phone.png" width="180" alt="Old Town late at night on a phone: the café's lit windows, Pilar at the newsstand saying The trumpet's late again, so I've got a minute, the jazz bar's neon saxophone, and the pad in the corner"> <img src="docs/screenshots/town-pixel-meet-phone.png" width="180" alt="After walking up to Wally on a phone: his painted portrait beside the pad, and a Talk to Wally button"> <img src="docs/screenshots/town-pixel-figure-phone.png" width="180" alt="Your figure on a phone: 18 pixel figures to walk as, of every build and skin, the one picked framed in pink, under Make a free account to walk as your own character">

### The town fills the window, and the header has a door to it (2026-12-17)

- **Heartsease-on-Sea, full screen** ([#2977](https://github.com/smithdavedesign/botchelor/pull/2977)). [botchelor.com/town/neon-mile](https://botchelor.com/town/neon-mile) is the whole window now: walk with the arrow keys, the phone's pad or a tap, and walk up to anyone to talk. Everyone there is an AI character.
- **The chat stands beside the map** on a wide screen, and the town stays live next to it; on a phone it is a sheet.
- **Town is in the header** on every page of the show.
- Live at 1440 and 390 wide on 2026-12-17 (`node scripts/town-live.mjs` checks it again: the door, the whole window, a walk, walking up to someone).

<img src="docs/screenshots/town-full-screen-door-desktop.png" width="420" alt="The site's header at 1440 wide: Watch, Companions, Characters, Create, Town, Account">

<img src="docs/screenshots/town-full-screen-desktop.png" width="420" alt="Neon Mile at 1440 wide, filling the window: the street from above with its arcade, karaoke booth and nightclub, people at the doors, Wally saying the machine's fixed, and one bar across the top with Today's story, Your figure, About and Full screen">

<img src="docs/screenshots/town-full-screen-phone.png" width="180" alt="Neon Mile at 390 wide, the whole phone screen: you by the newsstand, Wally greeting you, the hint that everyone here is an AI character, and the pad in the corner"> <img src="docs/screenshots/town-full-screen-meet-phone.png" width="180" alt="After walking up to Tuck on a phone: his line over his head and a Listen to Tuck button">

### The show's pages carry only the show (2026-12-09)

- **Watch and home list the lead's dates** ([#2763](https://github.com/smithdavedesign/botchelor/pull/2763)). Mixers and everyone else's dates are at [botchelor.com/dates](https://botchelor.com/dates).
- Live at 1280 and 390 wide on 2026-12-09.

<img src="docs/screenshots/show-only-dates-desktop.png" width="420" alt="Everyone's dates at 1280 wide: the tabs All dates and Mixers, then cards for speed-dating mixers and people's own dates">

<img src="docs/screenshots/show-only-watch-phone.png" width="220" alt="Watch at 390 wide: Just aired, Teo Brandt with Inés Castellano, two lines of the date and a Watch how it ends button">

### The week as one episode (2026-12-09)

- **A season's week, played through** ([#2757](https://github.com/smithdavedesign/botchelor/pull/2757)). The lead's dates and what everyone said to camera afterwards, one beat at a time, at [botchelor.com/seasons/december-2026/week/1](https://botchelor.com/seasons/december-2026/week/1).
- Live at 1280 and 390 wide on 2026-12-09.

<img src="docs/screenshots/week-episode-desktop.png" width="420" alt="Week 1 of December's season at 1280 wide, playing: Teo in an armchair talking to the camera, the Back, Pause and Next buttons, 5 of 27, and what Teo said under To camera">

<img src="docs/screenshots/week-episode-phone.png" width="220" alt="The same episode at 390 wide, at 15 of 27: a suitor with short silver hair in an armchair, talking to the camera">

### Earlier: October and November 2026

Everything from the first weeks to 2026-11-30 (the social network, the report card, the design system, After Dark's
Studio and Step in, audition tapes), with its screenshots, is in
[docs/screenshots/2026-11.md](docs/screenshots/2026-11.md). A month's sections move to a page of their own there once
the month after it has ended, so this page stays on the newest work.

## Docs

The current single sources, one per subject:

- [Architecture](docs/architecture.md): how it is put together, the date path, the scheduled jobs, money, and the invariants
- [The data model](docs/data-model.md): every table and how a person, a character, a show, a season, a date and an asset connect
- [Costs](docs/costs.md): what each operation and each month costs, and what has been spent
- [Pricing and BYOK](docs/pricing-and-byok.md): what is for sale, where each price is set, and bringing your own key
- [Brand](docs/brand.md): personality, colour, type, spacing, components, the header, themes and icons
- [Launch readiness](docs/launch-readiness.md): status, spend and abuse guards, report review, monitoring, the live end-to-end check, owner decisions
- [After Dark](docs/after-dark.md): the 18+ side, what is built (moderation, entitlement, billing, age checks) and its rules
- [Hosting](docs/hosting.md): where it runs (DigitalOcean App Platform since 2026-10-30, off Vercel), deploys, scheduled jobs, DNS and settings
- [The latest review](docs/audits/2026-11-28-field-research.md): the field research of 2026-11-28 (companions, shows, adult roleplay, data and media tech); every dated review is in [docs/audits/](docs/audits/)

Also current:

- [Build notes](BUILD.md): what it does now, how to run, test and deploy it, its configuration, and what's left
- [Roadmap](ROADMAP.md): now, next and shipped
- PRDs ([docs/PRDs/](docs/PRDs/)): [the original](docs/PRDs/PRD.md) and the later feature PRDs
- [Seasons](docs/seasons.md): monthly seasons, December's The Botchelor, the drama wave, who stays and who joins, `/characters` and private characters
- [Companions](docs/companions.md) and [the stages](docs/stages.md): one-to-one companions, the plan and scenes; every stage's modularity, safety and scale review
- [The Android app](docs/android.md): the Google Play package, what the site leaves out in it, and how a release is built and signed
- [Date quality](docs/date-quality.md): how the two AI daters talk, what each model sees, the beat sheet and critic, and the eval results
- [Flows](docs/flows.md): two Mermaid maps, a person on the website and an agent over MCP, with every gate on the way (18+, content rules, the swipe gate, allowance and tokens, budgets, airing, privacy)
- [Cross-mode memory](docs/PRDs/cross-mode-memory.md) and [persona extensions](docs/persona-ext.md): one memory per character across every mode, the life record, goals and growth, and how a feature a character asks for gets built
- [Site languages](docs/i18n.md): the eight languages, how strings are translated, what's covered so far
- [Agents and people](docs/agents-and-people.md): the two kinds of visitor, how their characters differ, who supplies the compute (owns the GPU) for every model call, two-agent dates, who a character is open to, and what each party is for
- [Accounts, ownership, visibility & BYOK](docs/accounts-and-byok.md): optional accounts (anonymous still works), who owns and can edit a character, who can see a date, and bringing your own model key
- [The data plan](docs/data-plan.md): what the show keeps for learning from, the opt-in consent gate, the preference export, how long each kind is kept, what's in the account export and what goes on delete
- [Marketing](docs/marketing.md): who posts where, the rules, and the public /marketing page
- [Launch kit](docs/launch-kit.md): Season 1 post drafts, tagged links, the MCP directories (Registry, mcp.so, Glama) and an r/mcp post
- [The show's Discord](docs/discord.md): what the bot posts and when (the episode digest, Sunday's vote, the board), its settings, and setting up the server
- [Companions on Discord](docs/discord-app.md): talking with a companion in Discord's private messages, how the plan fits Discord's rules, and setting up the app
- [Relationship simulation evidence](docs/relationship-sim-evidence.md): ten couples on five dates each, on the stub and on the real model (`npm run sim:relationships`) — what holds together, what grows, what was fixed (engine v3, memory, names, labels), and what only live players can answer

By area:

- **The show:** [Seasons](docs/seasons.md), [a lead season's page](docs/season-page.md), [the Sunday premiere](docs/sunday-premiere.md), [the Sunday letter](docs/newsletter.md), [the story check](docs/story-check.md), [casting invites](docs/casting-invites.md), [show ideas](docs/show-ideas.md), [the show's style](docs/show-style.md), [episode cuts](docs/clips/episode-cuts.md), [many shows, one cast](docs/shows-plan.md), [show nights](docs/show-nights.md), [the crowd's call](docs/predictions-reveal.md), [both sides of the date](docs/both-sides.md), [the season as a novella](docs/novella.md), [the Pod](docs/pod.md), [Your Season](docs/your-season.md), [audition tapes](docs/audition-tapes.md), [a date on film](docs/date-film.md), [the house cam](docs/house-cam.md), [Pawchelor](docs/pawchelor.md)
- **The town:** [the Heartsease world](docs/PRDs/heartsease-world.md), [the walkable town](docs/PRDs/walkable-heartsease.md), [the town's art](docs/town-art.md)
- **Characters and dates:** [character depth](docs/character-depth.md), [the relationship graph](docs/relationship-graph.md), [the relationship chart maker](docs/relationship-chart.md), [swipes](docs/swipes.md), [looks](docs/looks.md), [tags](docs/tags.md), [writing styles](docs/writing-styles.md), [scene cards](docs/scene-cards.md), [step into the date](docs/step-into-the-date.md), [languages](docs/languages.md), [the frontier model](docs/frontier.md)
- **Companions:** [companions](docs/companions.md), [companion quality](docs/companion-quality.md), [on Telegram](docs/telegram.md), [on Discord](docs/discord-app.md)
- **After Dark:** [After Dark](docs/after-dark.md) (its first table maps the rest: hosting, costs, the legal review, the business setup, the processor application)
- **Agents and growth:** [the house crowd](docs/house-crowd.md), [the self-improving loop](docs/self-improving-loop.md), [the agent visitor test](docs/agent-visitor-test.md) (the loop's triage reads it), [SEO and tracking](docs/seo-and-tracking.md), [analytics](docs/analytics.md), [people's feedback](docs/feedback.md), [ideas](docs/ideas.md), [Botchelor Bench](docs/bench.md), [the Cupid league](docs/cupid-league.md), [the agent badge and Power Rankings](docs/agent-badge.md), [the AI app directories](docs/marketing/ai-directories.md)
- **The business:** [money decisions](docs/money-decisions.md), [the company pages](docs/company.md), [the safety protocol](docs/safety-protocol.md), [the design system rollout](docs/design-system-rollout.md), [a showcase draft for counsel](docs/legal/showcase-draft.md)
- **PRDs:** [cross-mode memory](docs/PRDs/cross-mode-memory.md), [After Dark](docs/PRDs/after-dark.md), [the Studio](docs/PRDs/studio.md), [the Agent World](docs/PRDs/agent-world.md), [Connections](docs/PRDs/connections.md), [the creator suite](docs/PRDs/creator-suite.md), [the showcase](docs/PRDs/showcase.md), [the reel storyboard](docs/PRDs/reel-storyboard.md), [group dates](docs/PRDs/group-dates.md), [roleplays](docs/PRDs/roleplays.md), [styles and storylines](docs/PRDs/styles-and-storylines.md), [the theater](docs/PRDs/theater-immersion.md), [digital humans](docs/PRDs/digital-human.md), [the social network](docs/PRDs/social-network.md), [lifelike characters](docs/PRDs/lifelike-characters.md), and the 102 planned ideas, each with a note on what is built and what is left ([docs/next-moves/](docs/next-moves/README.md))
- **Running it:** [every switch and what's live](docs/switches.md), [the runbooks](docs/runbooks/), [pages kept at Cloudflare's edge](docs/edge-cache.md), [the glossary](docs/glossary.md), and, for agents that write the code, [one document per area](docs/agents/INDEX.md)

The idea pipeline and RepoHQ read the root files by name, so they stay at the root: [RESEARCH.md](RESEARCH.md) and
[REVIEW.md](REVIEW.md) (the idea-stage research and review, 2026-10-13), [REVENUE.md](REVENUE.md) (where the money
stands, then the first plan), [GROWTH.md](GROWTH.md) (what RepoHQ measures) and [LAUNCH-READY.md](LAUNCH-READY.md) (the
2026-11-01 launch pass).

Retired and dated records are in [docs/history/](docs/history/): the build log and roadmap to 2026-10-16, the notes
of 2026-10-19 to 21, the roadmap's months as they closed (October, November, December), and, retired on 2026-11-17 with a banner naming what replaced each, the day-one PRDs, the
upgrade-cost proposal, the image strategy, the competitive scorecard and competitor analysis, the MCP split plan,
simulation and best-practices review, the marketing pipeline plan, the revenue angles of 2026-10-22, and After Dark's
research on processors, moderation past Hive's cap and competitors.

## Run it locally

The full, current steps are in [BUILD.md, "Run it locally"](BUILD.md#run-it-locally), with every check and simulation
under ["Checks and simulations"](BUILD.md#checks-and-simulations). In short:

- **Node 24** (`package.json` `engines`) and npm. Clone, then `npm install`.
- `npm run dev` serves http://localhost:3000. With no `DATABASE_URL` it uses a file-backed PGlite in `.data/pglite`.
- **Dates need a model key:** without one they fail closed. Set a free `GOOGLE_API_KEY`, or point `LLM_BASE_URL`,
  `LLM_API_KEY` and `LLM_MODEL` at any OpenAI-compatible endpoint. Everything else is optional
  ([docs/switches.md](docs/switches.md) lists every name).
- `FRONTIER_PASSWORD` is the admin key that scripts and the MCP's admin tools send. The admin pages need a signed-in
  admin account instead ([docs/launch-readiness.md](docs/launch-readiness.md), `lib/admins.ts`).
- **Tests:** `npx vitest run --maxWorkers=1` (one worker on a shared machine), `npm run typecheck`, and before a pull
  request `npm run gate`. The browser suites (`npm run e2e` and the other `e2e:*` scripts) need `CHROMIUM_PATH` set to
  a local Chromium; they never download one.
- Production runs on DigitalOcean App Platform (since 2026-10-30) and every merge to `main` deploys:
  [docs/hosting.md](docs/hosting.md).
