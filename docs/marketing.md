# Marketing

How Botchelor is marketed, where every post goes, and how the public page at
[botchelor.com/marketing](https://botchelor.com/marketing) is kept up to date. It began (2026-11-15, "full transparency to
a visitor or investor") as the whole record: every post with its score, what each brought to the site, removed posts
included. The 2026-11-22 audit cut it to a short page: three numbers (posts, channels, money spent), the ten newest of
our own posts with their links, the channels by status, and the money. What it left out, and why:

- **Visitor, character and date counts**, small this early, told a newcomer nobody was here. They're in admin analytics
  (Engagement: Sources, Tagged links).
- **Replies in other people's threads, removed posts and the names of the Reddit communities we post in**, next to "an
  automated loop drafts the posts", could read as astroturfing to those communities, which send most of the visitors.
  Reddit is one line per status on the page ("Reddit · 13 communities, each at the pace its own rules allow").

The full log is still sent and stored, so the page can show more of it again. The code that credited visitors to posts
(`publicMarketing` in lib/public-marketing.ts) went with the counts; it's in git history.

## Who posts, and the rules

An automated loop does the posting: the idea-factory marketing loop, `~/idea-factory/bin/idea-market.js`, which runs
every 30 minutes. It drafts posts on a calendar (`ideas/botchelor/marketing.json`), keeps each community's own rules,
posts what is approved, and keeps a log. The founder signs in to accounts and pays for anything paid. A few channels he
posts himself: Hacker News, Product Hunt, and anything that needs his ID.

Every post follows the same rules:

- **It says who built it.** One person built it, with AI tools.
- **It says it's AI.** The characters and the dates are AI-generated fiction.
- **It never asks for votes, and never sends DMs.**
- **Nothing adult goes into general spaces.** After Dark is never marketed in a PG community.
- **Each community's own self-promotion rules come first.** If a community bans it, we don't post there. The page lists
  those channels under "Not posting", with the reason.

## Channels

The live list, with status, how often we post and notes, is on the page (Reddit as one line per status). In short:

| Group | Channels | How often |
|---|---|---|
| Reddit posts | r/mcp, r/modelcontextprotocol, r/MCPservers, r/SideProject, r/indiehackers (once ever), r/AICompanions, r/aichapp, r/JanitorAI_Refuges, r/ChatbotRefugees (Promotion Sunday), r/ClaudeAI (once), r/aigamedev (once) | each sub's own limit |
| Reddit threads | r/CharacterAIrunaways monthly thread, r/AI_Agents weekly project thread | when the thread opens |
| Reddit answers | r/indiehackers, r/mcp, r/SideProject | answers to real questions, no link |
| Short video | YouTube Shorts, Instagram Reels; TikTok paused since 2026-11-23 (automatic uploads stopped reaching anyone; clips go up by hand while we find out why) | one clip of a date a day |
| Social | X, Bluesky, Threads, our own Discord | daily, or weekly for Discord |
| Directories and launches | Chub (character cards), Uneed, DevHunt (the MCP server), Peerlist, Product Hunt (1 Dec 2026), Show HN | once each |

Not used, and why: r/SillyTavernAI (it promotes only open-source apps), r/WebGames (it's for games you play), the MCP
and Claude Discords (no self-promotion), paid-only directories, AlternativeTo (it declines AI companion apps) and
reality-TV subreddits.

## Money

Marketing spend so far is $20: the MCP server's directory listings on mcp.so and Glama, paid once on 21 Oct 2026. No
ads, paid placements or bought followers. Spend is recorded in `marketing.json` under `spend` (the page's "Spent on
marketing" adds up the paid rows), and the founder approves and pays for anything new.

Not bought (as of 2026-11-29), and on the page under "Not posting" as "Paid launch fast lanes": the sooner slots
Uneed, DevHunt and MCP Market sell. We wait in their free queues instead.

- Uneed fast-track, $19.99 (a launch in about two weeks instead of June 2027): not bought; David's call.
- DevHunt basic launch for the MCP server, $19 (a launch in a week we pick): not bought.

The site's running costs are on [/costs](https://botchelor.com/costs) (lib/public-costs.ts, docs/costs.md).

## How the page gets its data

1. **The loop sends its log.** `lib/market-sync.js` (`buildFeed`) builds the log from three places:
   - the calendar's channels;
   - every post the loop made (`marketing-queue.json`);
   - every post logged by hand (`launch-log.json`).

   It also adds `spend`, the `upcoming` launches and the `skipped` channels. Before sending, it reads each recent Reddit
   post's score and reply count, and whether it was removed. The log goes to `POST /api/admin/marketing` every 3 hours,
   from the tick step `sync`. To send it now: `node bin/idea-market.js sync`, or `sync --no-reddit` to skip reading
   Reddit.
2. **The site checks it and stores it.** `app/api/admin/marketing/route.ts` takes the admin password (`x-frontier-key`)
   or an admin account. `lib/public-marketing.ts` `cleanFeed` keeps only the known fields, accepts only https links,
   and removes email addresses. The log is stored as one row in `marketing_feed`.
3. **The page reads that row, and nothing else.** No visit counts (they were most of the page's 2.5 s), so it answers
   quickly. Visitors by source and by tagged link are in admin analytics (lib/engagement.ts), tagged as below.

### What is never shown

Only public text goes out:
- titles, links and scores;
- each channel's `publicNote`;
- `skipped[].why`;
- `spend` and `upcoming`.

The calendar's own `note` and `angle` stay private, because they name accounts, keys and people. `buildFeed` also
drops any text that matches `PRIVATE` (the mailbox user name, keychain paths), and the site removes email addresses
again on arrival.

### How visits are tagged

| Channel | What the site records |
|---|---|
| Reddit, Bluesky, X, Threads, our Discord | `utm_source=<reddit\|bluesky\|x\|threads\|discord>`, `utm_content=<channel id>` |
| Directories (Uneed, DevHunt, Peerlist, Chub) | `utm_source=<site name>` |
| TikTok, YouTube, Instagram, Hacker News, Product Hunt | the referring site (no tag survives in-app browsers) |
| Reddit answers | nothing: they carry no link |
| The daily short's "Meet Teo" link (since 2026-12-19) | `botchelor.com/meet/<name>` deals the front-door test's door and redirects with `utm_source=clip` (or the caption's `?s=<channel>`), `utm_medium=video`, `utm_campaign=season-<start day>`, `utm_content=meet-town` or `meet-text`; every visit is also counted before consent by door and channel (`landing_counts`, docs/analytics.md) |
| `botchelor.com/text/<name>` (older clips and captions, unchanged) | the same tags with `utm_content=<name>` |

### The daily short ends on someone you can text (2026-12-08)

The show is the free way in and the Companion is what people pay for, so every daily short now points at a character
you can text right away:

- **The pick** (`scripts/clips/daily-clip.mjs` `pickClip`): on a month with a lead (December 2026: Teo), the lead's
  dates always come first, from anywhere in the feed's 30, so the short is the season's drama.
- **The close** (since 2026-12-19, the front-door test): the cliffhanger's question card reads
  `Meet Teo: botchelor.com/meet/teo` under "Call it in the comments"; the full cut's last card is "Meet them yourself"
  (the host says "Meet Teo yourself, at botchelor dot com slash meet slash teo") unless tonight is a vote. The caption
  carries `Meet Teo yourself: botchelor.com/meet/teo?s=tiktok`. "Meet", not "Text": half the visitors walk up to him
  in the town instead.
- **Who**: the lead when `GET /api/story` says a stranger may text them (`lead.textable`: `COMPANION_OPEN` and the
  Companion's own rules), else a house character in the date, else nobody and the clip ends as before
  (`scripts/clips/text-link.mjs`).
- **The address** (`app/text/[who]/route.ts`, `lib/clip-text.ts`): a house character by first name, or any public
  character by id, lands on their page, where Text is the first action. Private characters never resolve; a name nobody
  has goes to the cast. A short address, because TikTok and Reels captions aren't links: people type what's on screen.
  `botchelor.com/meet/<name>` (`app/meet/[who]/route.ts`, `lib/meet-door.ts`) takes the same names: a new visitor is
  dealt, half and half and for 60 days, that page or the walkable town on the street where the character is, walking
  straight up to them (docs/PRDs/walkable-heartsease.md). Someone who can't be texted or found in town goes where
  `/text/<name>` goes.
- Nothing about a season's ending is said: the card and the caption name only who to text.
- **Any format** (2026-12-08, Dave: "scalable with a different type of show"): `GET /api/story` `show`
  (`lib/clip-text.ts` `clipShow`) says who the month is about (a lead season's lead; any other format's house cast),
  whether each can be texted, and any audience vote open now. The clips read only that (`fetchShow`), so a new format
  changes what the site answers, not the Mac's scripts. A new format with its own audience vote adds it to `ClipVote`.
- **The vote**: while a vote is open (the lead season's save, "Who should Teo keep Sunday?", Thursday to the ceremony) the caption
  carries `Who should Teo keep Sunday? Vote: botchelor.com/watch?s=tiktok`, and the full cut closes on it (tonight's
  situation vote still comes first).

## Receipts: a date as a picture (2026-12-11)

A link card doesn't travel on TikTok photo posts, Instagram or a group chat, so an aired public date also has a picture:
`GET /api/og/receipt/<episode id>` is a 4:5 PNG (1080×1350) of four of its lines drawn as a phone's text thread, with
"How does it end?" and the site's name under them (`lib/receipt.ts`, `app/api/og/receipt/[id]/route.tsx`).

- **Which lines**: the exchange around the date's best line (the best line third of four), else the liveliest short
  exchange; `?from=<line>` picks the start. Never the date's last two lines, so a receipt can't give the ending away.
- **Who gets one**: anyone, once the date is public and has aired; anything else is a 404. $0: no model call, and the
  edge keeps it an hour.
- **Where it shows**: "📱 Get the receipts" beside Share on the episode page (`share_click` with kind `receipt` in the
  engagement log).
- **For the posting loop**: any episode id `GET /api/story` lists has its receipt at that address, so an image post
  needs no new field. The caption carries the link; the picture carries the hook.
- **Keep if**: one receipt post beats the same day's link post on views within two weeks (the ideas doc's stop number).

## "What's your type?": the quiz (2026-12-11)

`/quiz` (`lib/type-quiz.ts`, `app/quiz`): eight questions about what someone likes in a date, and one of the house cast
comes out as their type. A way into the characters for someone who has watched nothing, short enough to say in a clip
("botchelor.com/quiz"), with a result made to be sent on.

- **How it picks**: each answer leans along eight lines (warm, open, guarded, funny, loud, settled, pushes back,
  sincere); the cast member nearest to the answers wins. Four of the lines are the temperament the house cast already
  has (`lib/house.ts` `signals`); the other four are written in `lib/type-quiz.ts`. No model, no database, no dice: the
  same answers always give the same character. "Who are you into?" narrows the cast to men or women.
- **What it never shows**: a dealbreaker (their public page doesn't either) or the bible's dials.
- **The result** (`/quiz/result?a=13241231`, followed but not indexed): the character, why (the taker's three
  best-fitting answers), a runner-up, then **Text <name>** (their page with `utm_source=quiz`, opening on their text),
  **Watch <name>'s dates**, and **Send your result** (its card is `/api/og/quiz/<character>`: the face and "My type is
  <name>").
- **Where it's linked**: the home page (under the cast, and in More of Botchelor), the Companions page ("Not sure who
  to text?"), /everything and the sitemap.
- **When the house cast changes**: give the new character a line in `EXTRA`; `tests/type-quiz.test.ts` fails until
  everyone in the cast can come out and nobody is more than about a third of all answers.
- **Keep if** (the ideas doc's stop number): 30 finished quizzes (visits to `/quiz/result`) and 5 taps on Text
  (`type-quiz-text`) in its first month.

## Dear Botchelor: the cast's advice column (2026-12-11)

`/dear-botchelor` (`lib/advice.ts`, `app/dear-botchelor`): a viewer sends a real dating dilemma, three of the house
cast answer it from three chairs (the kind one, the blunt one, the funny one), viewers pick the best take, and each
take ends on **Text <name>** (their page with `utm_source=advice`, opening on their text). A reason to come that isn't
an episode, and a page a search for the dilemma itself can land on.

- **Asking** needs no account and keeps only the words: no name, address or person id. People only, three an hour a
  connection, forty a day across everyone. Refused: under 20 or over 400 characters, links, addresses and phone
  numbers, anything the show's PG check refuses, anyone who says they're under 18. Words that read as someone in
  danger are never queued: the form shows the crisis resources instead (`lib/crisis.ts`, surface `advice_question`).
- **Nothing publishes itself.** /admin/season → "Dear Botchelor": **Answer** has three of the cast write their takes
  (one call on the show's free model, under a tenth of a cent; press again for another go with the chairs moved on),
  **Publish** gives it its page, **Edit** trims the question first (a name, a typo), **Decline** drops it, **Take
  down** unpublishes. All three takes must pass the show's checks, and a take that claims a qualification is dropped:
  the cast have opinions, never credentials.
- **A few a week, by hand, on purpose**: Google's August 2026 spam update hit sites that publish AI-written pages at
  scale. Publish the good ones only. Published pages go in the sitemap.
- **Who answers**: one from each chair's pool (`POOLS` in `lib/advice.ts`), by the question's id. A question sent from
  a character's Advice door (`/dear-botchelor?by=<id>`, on the character hub for the cast who answer) seats that
  character in their chair.
- **The crew's opening questions** (`ADVICE_STARTERS`) are written by hand, labelled "Asked by the crew" on the page,
  and keep the column from opening empty. Add or retire them in code.
- **Sharing**: each take has its own link (`?take=<id>`, not indexed) whose preview card is that take
  (`/api/og/advice/<slug>?who=<id>`).
- **Where it's linked**: the home page (under the cast), the Advice door on the answering cast's pages, /everything
  and the sitemap.
- **Keep if** (the ideas doc's stop number): 5 questions sent in during January.

## Wrapped, the small version (2026-12-11)

`/characters/<id>/wrapped` (`lib/wrapped.ts`): a character's year on the show as six cards, and one 4:5 picture to post
(`/api/og/wrapped/<id>?year=2026`). December is the month everyone shares these. Few people have accounts yet, so this
is the character's Wrapped only; a viewer's ("calls you got right, you and Teo: 214 texts") waits for more accounts.

- **What's on it**: aired dates and how many different people, how they ended (the same tallies as the character's
  page), who they saw most (named only from two dates up), one line they said, and a guess at next year. The year gets
  a title by the first rule that fits (`wrappedKind`: one date, mostly disasters, mostly second dates, mostly one
  person, mostly friends, six or more people, else "Hard to pin down").
- **Only the public record**: aired, public, listed dates of that year, never After Dark, never a reported-off date.
  The quoted line is never from a date's last two lines, so no single ending is given away. No model call, no table.
- **When**: the door on a character's page (the hub row, "Wrapped") shows from 1 December to 15 January for any
  public character with an aired date. The page itself answers all year for a year that has dates. Followed, not
  indexed, not in the sitemap.
- **For the posting loop**: the house cast's pictures are at `/api/og/wrapped/house-<name>?year=2026`, ready for an
  image post with the page's link in the caption.
- **Keep if** (the ideas doc's stop number): 5 shares by 20 December (`share-wrapped` and `wrapped-card` in the
  engagement log).

## Adding a channel

1. Check the community's rules on self-promotion, and note the result in the channel's `publicNote` (or add it to
   `skipped` with `why`).
2. Add the channel to `marketing.json`: `kind`, `sub` or the handle, `cooldownDays`, and `from`.
3. If the loop can't post there, log the posts in `launch-log.json` by hand. They appear on the page at the next sync.
