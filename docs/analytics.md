# Admin analytics (`/admin/analytics`)

How the show is doing, from the database: real people and real agents, with our own traffic left out unless asked for.
Written 2026-10-22 when the page became an insights dashboard (David: "make it really give us insights"). Owner-only:
a signed-in admin account, like the other admin pages (the admin key, `x-frontier-key`, is for scripts; a browser no
longer keeps it).

![The overview on a desktop](screenshots/admin-analytics-desktop.png)

## The filters

One row above every tab, kept in the address so a link opens the same view (`?tab=quality&range=custom&from=…&to=…&segment=agents&include_ours=1&interval=week`).

| Filter | What it does |
|---|---|
| Dates | 7, 30 (the default) or 90 days ending today, or a custom range of up to 365 days. Days are UTC days, both ends included. Every number is compared with the **previous period**: the same number of days just before. |
| Who | A lens, not a slice. **People** and **Agents** split by who did it (on the web, or over MCP); **House** is everything with a house character in it (a date with one, a swipe on one, their texts); **All** is everything. Cards that are always one group (accounts, MCP agents, After Dark) say so instead of changing. |
| Charts | By day or by week (weekly is automatic past 92 days). The trend line is a 7-day average by day and a 4-week average by week. |
| Include our own traffic | Off by default. Ours is what Real use leaves out (`lib/our-traffic.ts` `loadOurIds`): admin accounts and agents linked to them, the loop's house-run bots and crowd (`botchelor-loop-…`), our checks (`OUR_TRAFFIC`: `botchelor-*`, `live-*`, `smoke`, `e2e`, `(Claude)` user agents…), the owners of our scripts' and tests' characters (`OUR_TEST_NAMES`, and test-style names like "Quinn Tester"), people first active before the public launch on 2026-10-16 (`PUBLIC_LAUNCH_DAY`: before it only we used the app, so a people card whose previous period starts earlier isn't compared), the deleted owner, the show's own `system` dates, and anything they made. Agent feedback imported from the loop's local visitor runs (no session) is ours too. |

## How it stays honest

- **Too few to say.** A count's change needs at least 10 events across both periods; a rate needs 5 in each. Below that
  the card says "too few to say" and no callout is written.
- **Real or noise.** A change shows in colour, and can become a callout, only past two standard errors: a Poisson test
  for counts (the difference over √(current + previous)), a two-proportion test for rates. Smaller changes say "within
  normal variation".
- **Not comparable.** A card whose data only started being stored inside the previous period (MCP calls from
  2026-10-18, After Dark steps from 2026-10-22), or that is still maturing (the second-date rate when the range ends in
  the last 7 days), shows the previous value but makes no claim about the change.
- **Missing isn't zero.** Days before per-call MCP logging began are gaps on the tool-call chart, never zeros, so no
  false "outage" is called out.
- **No money.** No revenue, prices, purchases or eval costs anywhere on the page (the owner's rule; Stripe is the
  record). Real use's old Money rows are gone and nothing here reads the orders table.

## Overview

**What stands out**: plain sentences, at most a handful (`lib/insights.ts`):

- the biggest real movers among the cards, at most three ("Dates started rose 45% (62 → 90) against the previous 30
  days"), or "No big movers" / "Too few to say";
- where the people funnel loses the most, among steps whose step before has 5 or more people;
- an unusual day: at least 5 and 3× the median of the other days, or nothing at all on a day when the median is 5 or
  more (dates, characters, MCP tool calls; today never counts, it isn't over);
- a failed golden gate on the latest run, and the After Dark observer's latest run against the one before.

**Key numbers** (each against the previous period, with a sparkline of the days; "What each number means" under the
cards repeats these definitions):

| Card | What it counts | From |
|---|---|---|
| New people | People whose first action was in the period: a character, a date, a prediction, a rating or review, a follow, a line vote, a chat, reaction or poll vote in a watch room, an account. Only watching a room doesn't count (a heartbeat can't tell a person from a crawler running the page's scripts: on 2026-10-22, 41 of 44 watch-room identities had done nothing else). Agents never count. | every action table, all time, for the first one |
| Accounts created | New accounts (password or Google). People only. | `accounts` |
| Characters created | Made on the web (People), over MCP (Agents), or a season's generated house newcomer (House). One somebody brought here to text with isn't in it, here or in the funnel, Real use and the creator journey. | `characters` |
| Characters brought | Brought here by a person to text with, counted apart: from another app (`/import`), or a random one off the free tools' page. | `characters.brought_at` |
| Dates started | Dates booked: on the web, over MCP, or with a house character on them. | `episodes.created_at` |
| Dates aired | Dates revealed to the audience in the period. | `episodes.revealed_at` |
| Second-date rate | First dates (not follow-ups) that aired in the period whose couple booked a second date within 7 days of airing. | `episodes.followup_of` |
| Texts | Texts between dates written by people (their own model key) and agents (`send_text`), plus house characters' replies and new matches' openers. The show's scheduled daily exchange isn't counted (it follows how many couples exist). | `couple_texts` |
| Swipes | Likes and passes, by whose character swiped. | `swipes` |
| Matches | Both liked each other (a house character likes everyone back). | `matches` |
| Watch-room viewers | Distinct identities with a heartbeat, chat, reaction or poll vote. Not comparable: only each viewer's latest heartbeat per room is stored, and crawlers that run scripts count. | `watch_*` |
| MCP agents active | Distinct outside agents that called at least one tool. | `mcp_calls` |
| After Dark steps | Steps asked of After Dark scenes, and in how many scenes. Admin-only, so always our own use and never filtered. | `adult_steps` |
| Thumbs-up share | Of the line votes cast or changed in the period, the share that are 👍. | `line_feedback` |
| People's feedback | Notes people sent with "Give us feedback" (docs/feedback.md), with the average 0-10 rating. Read only; rows it marks `ours` are left out. | `user_feedback` |
| Agent feedback | `send_feedback` over MCP, with the average rating. On the Quality tab, beside the people's. | `agent_feedback` |

**Dates started, by ending**: bars per day stacked by the ending the engine decided (a second date, just friends, a
disaster), the 7-day average (its first days led in by the previous period, so they average a full week) and the
previous period's line, day for day.

**The people funnel**: the period's new people, and how far they've got so far. Each step counts the people who also
did every step before it: first seen → made a character → first date (booked one, or their character went on one) →
second date → made an account → sent a text with their own model key. The account comes before the text because
texting with your own key needs an account. The table beside it has the previous period's newcomers, who've had
longer to get as far.

## Product

- **Characters, accounts, texts, swipes, matches**: one small chart each (bars, trend, previous period).
- **How dates end**: the endings' counts and shares, this period and the one before.
- **Top characters**: the 50 characters with the most dates in the period (both sides of a date count; the first 15
  shown), with aired dates, the second-date rate (a count like "2 of 3" under 5 first dates) and reviews posted in the
  period. The segment picks whose characters.
- **Venues**: where the period's dates were, by ending, with each venue's second-date rate. A place a couple chose
  themselves counts as "Their place" or "Somewhere new".
- **Who comes back**: weekly retention. People first seen in the period, grouped by the week (Monday to Sunday, UTC)
  they were first seen; week k is the share who did something again k weeks later. Cohorts under 5 show counts; a
  week that hasn't come yet is a dash, and the current week is still filling in.
- **Real use, last 7 and 30 days** (`lib/real-metrics.ts`): fixed windows with their own definitions (next-day and
  week-2 return, agents on 2+ days, dates per agent, audience who predict). It ignores the filters.
  - **Came back for their character** (2026-11-16, `lib/character-return.ts`): of the new people who watched their own
    character's date to its ending or messaged a character, the share who on a later day within seven days did more
    with that same character (watched another of its dates end, booked it a date, messaged it, left it advice). Page
    views and texts sent to them never count; our own identities and agents are left out; someone whose first day is
    today waits. The table under the section lists the people behind it (short id, character, where they came from,
    first act, what brought them back). To make a watched ending belong to a date, the `date_watched` beacon now
    carries `episode_id`, read off the page's address in `app/engagement.ts`.
  - **The same count, split by the Studio** (2026-11-16): two more rows under it, "· used the Studio" and "· did not".
    A counted person is in the first when they had run a Studio shoot (`studio_pg_shoots`, any kind) for that row's
    character by the end of their seven days, else in the second; the definition is otherwise the same and the two add
    up to the line above. Raw counts are always shown ("n too small (1/3)" under 5 people). The table gained a Studio
    column saying which half each person is in. `lib/character-return.ts` `splitByStudio`, `usedStudio`.
  - **The creator journey** (2026-11-16, `lib/creator-journey.ts`; the section "Creator journey"): of the people who
    made a character, how many went on to each thing a creator can do with one. Counted from the tables that are the
    truth, never from clicks, over the same 7 and 30 days, our own identities and agents left out like the rest:

    | Row | What counts | Read from |
    |---|---|---|
    | Made a character | A person made a character on the web in the window: not a house character, not a step-in seat, not an agent's | `characters` (`created_via = 'web'`) |
    | · ran a Studio shoot | They have a Studio shoot of their own, of any kind | `studio_pg_shoots` |
    | · shared to the Gallery | They have a live Gallery post of their own | `showcase_posts` (`status = 'live'`) |
    | · has a follower | Someone else follows one of their characters; their own follow and our own accounts' don't count | `character_follows` |
    | · watched a date end | They watched a date to its ending, as that identity | `web_events` (`date_watched`) |
    | · opened a chat | They started a conversation with a character (a character never starts one: every text sent first needs a thread that already exists) | `companion_threads` |

    The first row is a count of people. Every other row is how many of THOSE people have done the thing, ever, shown as
    a share of the first row with its raw counts, and "n too small" under 5 people. The steps are independent, not a
    chain, so a later row can be larger than an earlier one. A browser that sends no analytics (the owner's, a
    tracker blocker) is never seen watching a date, so that one row is a floor. `CREATOR_JOURNEY=0` leaves the section
    and the split out. Served by `GET /api/admin/real-metrics`, shown by `app/admin/analytics/RealUse.tsx`.

    ![Real use on the Product tab: the Creator journey beside People, with the Studio split under "Came back for their character" (a local run)](screenshots/admin-analytics-creator-journey-desktop.png)
  - **Companions** (2026-12-29, `lib/companion-return.ts`; the section "Companions"): does anybody come back to one?
    The number the way back is judged by ([companions.md](companions.md), "The way back"), with its steps beside it.
    From tables only, over the same 7 and 30 days, our own identities and agents left out like the rest:

    | Row | What counts | Read from |
    |---|---|---|
    | Wrote to a companion for the first time | A person's first message to any companion fell in the window | `companion_messages` (`role = 'user'`), by the thread's owner |
    | · wrote again 12 hours on | Of those whose first message is at least 12 hours old, the ones who wrote again 12 hours or more after it: the next morning counts, the same sitting doesn't | the same |
    | · said yes to a text tomorrow | They have a text they asked for: Yes under a chat, or an address given there | `companion_loops` (`asked_for`) |
    | · gave an address | A guest typed an address for the character to text them at | `email_links` (`kind = 'way_back'`) |
    | · pressed the email's button | They opened that link and pressed its button, on any device | `email_links` (`used_at`) |

    The first row is a count of people; the second is a share of those who have had their 12 hours, so somebody who
    wrote an hour ago waits and isn't counted as lost; the three steps are shares of the first row. A person is
    counted by the chats as they stand: a guest whose chat went into an account when they pressed the button is that
    account, first message and all, so the press never makes two people of one. Somebody signed in who asks for
    their texts by email turns their account's email on and makes no link, so "gave an address" is the guests' row.
    It was 0 of 15 guests in the 60 days to 2026-12-29, the day the way back went in.
- **Languages, last 7 and 30 days** (`lib/language-seen.ts`, 2026-10-31): which language people and agents write in.
  A person's /create sheet and their hints for a character's next text, and the prose arguments of every MCP tool call
  (refused ones too), go through `lib/language.ts detectLanguage` (writing system first, then each language's everyday
  words). One row per day, surface, language and who, with a count: never the words. "Too short to tell" is a text with
  too few letters or mixed languages. Fixed windows, our own traffic left out; it ignores the filters. It answers "is
  there demand for other languages?" before anyone builds for them.

## Agents

Every MCP connection (`lib/agent-analytics.ts`), now following the page's dates and our-traffic toggle (the window is
still 1 to 365 days, and calls are still kept 400 days):

- **MCP connections** and **MCP tool calls** (worked and failed) per day, with trend and previous period;
- the totals, **how far outside agents get** (connected → listed the tools → called one → made a character → went on
  a date → aired one → sent feedback), and the connections **by day**;
- **Clients**, **tools** (with each tool's error rate and last error) and the latest **connections**.

## Quality

Our own evaluations, posted from the developer's Mac, so the segment and our-traffic filters don't apply:

- **Golden set** (`quality_runs` kind `golden`, `scripts/eval/golden.mjs --post`): B's win rate against A per run
  (a tie counts half), the gate's 45% line, and whether each run's gate passed.
- **After Dark observer** (`quality_runs` kind `after_dark_observer`, `scripts/eval/observer-nightly.mjs`): unprovoked
  moves, repeated lines and unfounded memories per nightly run. Lower is better.
- **Visitor loop** (`sim_ratings`, `POST /api/admin/sim-ratings`): each loop run's average rating out of 10, overall
  and for the MCP tools. `scripts/loop/post-ratings.mjs <runDir>` posts a run as
  `{run, sha, at, overall_avg, mcp_avg, visitors}`; the nightly loop doesn't call it yet, so production had no runs on
  2026-10-22 and the chart shows how to post one.
- **Thumbs-up share**, **people's feedback** and **agent feedback** again, and the period's **quality runs** (numbers
  only, no costs).
- **Ready to learn from our own data?** (`lib/training-readiness.ts`, `GET /api/admin/training-readiness`): the
  roadmap's fine-tuning (#577) and learning-from-outcomes (#578) gates as "x of y" with a sentence each: labelled lines
  through the dataset consent gates, the characters speaking them and the share from other players; real dates and
  swipers in 30 days, counted as Real use counts them. Fixed gates that ignore the filters. docs/data-plan.md has the
  definitions and what each item does once it's ready.

Every table sorts by any column and downloads as CSV (every row, in the current order; a cell starting with `=`, `+`,
`-` or `@` is prefixed with `'` so a spreadsheet doesn't run it). Every chart has its numbers in a table under it, says
what it shows to a screen reader, follows the pointer or the arrow keys with a tooltip, and fits a 360px phone.

## Engagement

The site's own beacon (David, 2026-10-31: "track all engagements across the site, get us ready for first visitors").
![The Engagement tab on a desktop (a local run)](screenshots/admin-analytics-engagement-desktop.png)
![The Engagement tab on a phone](screenshots/admin-analytics-engagement-phone.png)

Every page in the browser sends, in batches of up to 25 every few seconds and when the tab is hidden
(`app/engagement.ts` → `POST /api/e` → `web_events`, `lib/engagement.ts`):

| Event | When | Props |
|---|---|---|
| `page_view` | A page opens, on first load and on every move inside the app | — |
| `page_leave` | The tab is hidden, or the page is left: visible seconds since the last beat, and how far down it was read | `seconds`, `scroll` (%) |
| `link_click` | A link to one of our pages | `to` (the page, ids as `:id`), `area` |
| `outbound_click` | A link to another site, mail or phone | `host`, `area` |
| `button_click` | Any button, summary, tab or menu item without a name of its own | `label` (its own words, numbers as #, 40 characters; not on After Dark), `area` |
| *a `data-track` name* | A control marked `data-track="name"`; its `data-track-*` attributes become props | as marked, `area` |
| `form_submit` | A form is sent | `form` (its data-track, name or id), `area` |
| `section_seen` | A part of the page marked `data-track-area` has been on screen for a second (40% of it, or 40% of the screen for a tall one), once per page view (2026-12-06). Passive like `page_view`: never "engaged", never ends a bounce or a glance | `area` |
| `create_opened` | /create opens | — |
| `import_opened` | /import opens (the Character.AI rescue door; 2026-11-14) | — |
| `bring_sent` | The short form on /import made a character and its chat (`app/import/BringForm.tsx`; 2026-12-28) | `from` (`cai`, `file` from the export reader, `other`), `left_off`, `call_you` (whether they filled those in); never the words |
| `bring_refused` | It didn't | `from`, `reason` (`story`, `real_person`, `pg`, `personal`, `unread`, `long`, `other`, `replies`, `characters`, `limited`, `no_cookies`, `closed`, `invalid_bring`, `network`), `field`; nothing at all is sent for somebody in a crisis or under 18 |
| `bring_first_text` | The character's first text in a chat it was brought to (`lib/brought-hello.ts`; the server's own event) | `from` (`cai`, `file`, `other`, or `tool`: a random one off the tools' page), `how` (`model`, `written`), `ms`, `cost` |
| `random-oc-text` | "Have them text me" pressed under a random character (`app/tools/random-oc-generator`; 2026-12-29) | `area` |
| `companion_text_asked` | Somebody answered "Want {name} to text you tomorrow evening?" under a chat (`lib/text-me.ts`; the server's own event; 2026-12-29), counted once for each answer that changed something | `answer` (`yes`, `not_now`), `who` (`guest`, `account`); never whose, or which chat |
| `way_back_sent` | Somebody gave their character an address to text them at (`lib/way-back.ts`; the server's own event; 2026-12-28): a guest's link went to it, or an account's email was asked for there. Also the one note to a guest's unopened address when the text they asked for comes | `who` (`guest`, `account`), `when` (`text`, on that note only); never the address, the character or the chat |
| `way_back_opened` | A link to a chat was opened from its email, and what came of it (`lib/link-sign-in.ts`; the server's own event) | `outcome` (`account_made`, `signed_in`, `joined`, `in_account`: the chat was in an account by then, so they were asked to sign in; `dead`: a chat's link that was used, old or replaced) |
| `imported` | /import read a paste or card and handed it to the builder (`app/import/ImportForm.tsx`, `lib/import-events.ts`; 2026-11-14) | `format` (`labelled`, `chara_card_v2`, `free_text`…), `read_by` (`parser`, `model`, `fallback`), `ready` (true when the builder opened on Review), `from` (the door it was opened by: `cai`, `cai-paste`, `builder`, `casting`, `switching`; absent when none is said) |
| `import_failed` | /import refused a paste or couldn't hand it over | `reason` (`empty`, `minor`, `real_person`, `unreadable`, `storage`), `from` |
| `import_history_started` | /import sent a history to the reader ("Bring their history", `lib/import-history.ts`; 2026-11-15) | `pasted` (the second box had text), `card` (the card's own scenario, examples or lorebook were read), `trimmed`, `from`; never the text or its length |
| `import_history_kept` | The person left the checklist | `offered`, `kept`, `character`, `us`, `voice` (kept, by where they go), `edited` (kept lines they reworded), `skipped`, `from`: counts only |
| `import_history_failed` | No list: the builder opened with the character alone | `reason` (`limited`, `model`, `timeout`, `network`, `empty`, `off`), `from` |
| `export_opened` | A Character.AI export opened on /tools/character-ai-export (`lib/cai-export.ts`; 2026-12-27) | `chats`, `messages`, `characters`, `matched` (chats with a character of theirs), `locked`: counts and flags, never a word or a name |
| `export_failed` | A picked file didn't open | `reason` (`unreadable`, `wrong_password`, `too_big`, `empty`, `not_loaded`) |
| `export_saved` | They saved their chats as text on their own device | `what` (`chat`, `all`) |
| `export_brought` | They took somebody from the export on to /import | `made` (a character of theirs, with its record), `messages` (0 for a character with no chat) |
| `chart_started` | Somebody began a chart of their own on /tools/relationship-chart: the first name typed, a list read, or another's link taken over ([relationship-chart.md](relationship-chart.md); 2026-12-29) | `from` (`list`, `link`, or the cast it began with: `triangle`, `lovers`, `family`, `houses`, `friends`); never a name or a word |
| `chart_saved` | The picture was made | `how` (`shared` through a phone's share sheet, `saved` to the downloads, `closed`: the sheet was shut without choosing), `look` (`light`, `night`), `people`, `ties`: counts only |
| `chart_link` | Its link was copied | `people`, `ties` |
| `chart_next` | A link in the card under a finished chart was followed | `to` (`ship`: the ship name generator, `test`: the compatibility test, `create`) |
| `express_started` | One-sentence create: "Make them" tapped on /create's one box (`lib/express-create.ts`; 2026-11-15) | `length`, `named`, `example` (an example filled the box); never the words |
| `express_drafted` | A draft came back | `ready` (true: on to Look; false: the form, with what came in), `invented_name`, `look` |
| `express_failed` | No draft: the form opened with their words in the bio | `reason` (`minor`, `real_person`, `unsafe`, `limited`, `model`, `timeout`, `network`, `unreadable`, `off`) |
| `character_answer` | The answer box under a character's question was sent (`app/companion/[id]/AnswerBox.tsx`; 2026-11-15) | `field` |
| `push_subscribed` | Browser notifications turned on and the subscription saved (`app/notifications/PushToggle.tsx`; 2026-11-14) | `place` (`settings`, `prompt`, `episode`, `match`) |
| the conversions | `character_created`, `date_started`, `prediction_made`, `character_rated`, `reel_cta`, `sign_up`, `begin_checkout`, `purchase`, `ad_invite_requested` (`app/conversion.ts`, which still sends them to GA4 too) | as before |

- **Which character, which date** (2026-11-16; the connected model, stage 6): the stored path has its ids replaced
  (`/characters/:id` is one page for every character), so nothing could be split by character or by date. Every event
  now carries the two keys of the page it counts for, in their own columns, `web_events.character_id` and
  `web_events.episode_id` (nullable, indexed where set):
  - the browser reads them off the address (`app/engagement.ts` `addressKeys`): `/characters/<id>` (and its
    sub-pages), `/episodes/<id>`, `/studio?character=<id>`, `/chat?character=<id>`; and off a control that says which
    one it is about, `data-track-character="<id>"` / `data-track-episode="<id>"` (a card in a list, a link to a date),
    which wins over the page's own. They ride as the props `character_id` / `episode_id`;
  - the server lifts them into the columns when they look like ids and keeps them out of `props` either way
    (`lib/engagement.ts` `eventKeys`), so `select count(*) from web_events where character_id = '…' and event =
    'page_view'` is a key lookup. `date_watched`'s date is now the column too (rows from before keep it in `props`;
    `lib/character-return.ts` reads either);
  - never for After Dark: its pages send neither, and an event from its host or one of its pages keeps neither;
  - `EVENT_KEYS=0` stops the lift without a deploy of code (the columns stay empty; `date_watched` keeps its date as a
    prop, as it did before).
  They go with the row: 400 days (`lib/retention.ts`), and with the visitor when an account is deleted.
- **Never-shown loads are left out** (2026-11-11): a visitor whose only rows ever are `page_view`s never had the page on
- **"Watched it end" counts readers too** (2026-11-11): `date_watched` fired only when the theater's replay reached the ending, and never had (the page prints the whole date as text, ending last, and people read it there). It now also fires once when the recap's ending block is half on screen, with `via: "page"`; the theater's carries `via: "theater"`. The step is not comparable with days before 2026-11-11.
- **Where viewers leave the theater** (2026-11-16): the Monday read found that the few outside viewers who pressed Watch in 30 days all left within 45 seconds and none reached an ending (the theater's `date_watched` was checked live and does fire), but nothing said where. `theater_left` fires once per opening when a viewer presses Exit or the tab goes away before the ending, with `line` and `of` (lines shown out of the date's), `pct`, `secs` on screen (capped at an hour), `via` (`exit` or `hidden`) and `auto` (opened by a `?play=1` link, which is how clips and the season page's starters open dates, rather than the Watch button). `lib/engagement-keys.ts` `theaterLeftProps`; read it with `select props from web_events where event = 'theater_left'`.
- **The first minute** (2026-11-19): the theater opens on a cold open ([flows.md](flows.md), "A date's first minute"). `cold_open` fires once when the card shows (`lines`, `cut`: whether the short version was offered); its buttons count themselves (`cold_open_start`, `cold_open_back`, `cold_open_cut`, `theater_whos_who`, and `episode_cut` beside Watch in theater). `theater_left` and the theater's `date_watched` carry `intro` (this opening began with the card), so `theater_left` with `intro` and `line` 0 is leaving from the card itself. The short version counts `cut_play` (`place`: `hero` or `cold_open`, `of`: its seconds), `cut_ended`, and `cut_left` (`via` close or hidden, `at` seconds, `pct`); watching it to its end is also `date_watched` with `via: "cut"`. Compare watch-to-end before and after 2026-11-19 with `select props->>'intro', count(*) from web_events where event = 'date_watched' group by 1`.
- **Home's clip** (2026-11-23, `HOME_PHONE_CLIP`): the day's clip on a stranger's home counts with the short version's events, `place: "home"`, and `where` it played: `home_phone` (a phone, on the stage in the first screen), `home_below` (a phone with the switch off: under the box) or `home_wide` (from 861px). `cut_play` once when it starts, with `auto` (false: started from its play button, for less motion, Save-Data or a browser that won't autoplay) and `of` (its seconds); then once either `cut_ended` (it looped: one whole pass) or `cut_left` (`via`: `tap`, the date opened from it; `hidden`, the page hidden; `away`, another page of the site; with `at` and `pct`). A tap on the playing clip is also the click `home_clip_watch` with `where: home_phone`. `lib/clip-count.ts`; read it with `select props->>'where', event, count(*) from web_events where event like 'cut\_%' and props->>'place' = 'home' group by 1, 2`.
- **Sources carry activation** (2026-11-11): each source row also counts `started` (date_started) and `watched` (date_watched) visitors, and Monday's house-crowd report prints them as "By channel". Share links tag themselves: `?ref=share` (an episode's share), `?ref=invite` (a creator's date link), `?ref=double` (a bring-a-friend link) and `?ref=owner` (an owner's share of a date that went well) become the sources `share_link`, `date_link`, `double_link` and `owner_share`.
  screen (Chrome prerendering it, or a script with a browser's name). They were a third of November's "visitors", all
  counted as bounces. The report leaves them out of every number and shows how many as `totals.unseen_visitors`; the
  client also waits for `prerenderingchange` before counting a prerendered page.
- **Glances are left out, and "did something" means a hand on the page** (2026-11-28, 2026-12-29): a visitor who never
  did anything by hand, spent under 2 seconds on their pages in all and never scrolled is a glance (a link preview's
  fetcher, mostly): left out of every number, counted as `totals.glance_visitors`. A row counts as done by hand unless
  the page sends it by itself (`lib/engagement.ts` `BY_HAND_SQL`): `page_view`, `page_leave`, `section_seen`,
  `create_opened`, `import_opened`, `cold_open`, `cut_ended`, `theater_left`, `up_next_autoplay`, a `cut_play` with
  `auto`, and a `cut_left` whose `via` isn't `tap` or `close`. Until 2026-12-29 any of those but the first three made a
  visit "engaged": in the 30 days before, 44 of 128 such visitors had never clicked or scrolled (the home clip had
  started by itself for a script), and "direct" showed 47 where 16 had done anything. `totals.engaged_visitors` and the
  bounce rate are not comparable with earlier days; the sources table's "Clicked" always was by hand.
- **Who:** `visitor` is a random id in localStorage (`bz_vid`), `session` a visit in sessionStorage (`bz_sid`), renewed
  after 30 minutes idle as GA4 counts one; `user_id` the signed cookie's id when there is one. Device from the user
  agent, country from the edge (`lib/place.ts`), host `show` or `after_dark`.
- **Source:** read when a visit's first event is queued: `utm_source` (and medium, campaign, content) on the landing address, a share link's
  `ref`, else the referring site's host bucketed by name (`google`, `reddit`, `x`, `bluesky`, `chatgpt`, …, `other`,
  `direct`). The 18+ gate passes through what the page someone was headed to carried. **Tag every launch link** with
  `?utm_source=<site>&utm_medium=<social|community|email>&utm_campaign=<name>&utm_content=<place>` to see it by name
  (docs/launch-kit.md has the season's links).
- **Never sent:** anything typed, anything pressed inside `[data-private]` (a person's own words, and where to get help
  in a crisis, wherever it shows), full referrer URLs, IPs, query strings. Nothing at all from previews and local runs,
  automated browsers, the owner's browsers (`?repohq-notrack=1`) or with analytics cookies off: the same rule as the
  funnel beacon (`app/funnel.ts` `trackingAllowed`). The route also drops bots and caps a browser at 400 events per 10
  minutes.
- **Our own traffic:** rows signed in as anyone `loadOurIds` names, and every row from those browsers, are left out
  unless "Include our own traffic" is on.
- **The tab:** visitors (new ones), visits, page views, time per visit and the one-page-no-click share, against the
  previous period; a daily chart; the first-visit funnel (visited → past the 18+ gate → clicked → opened Make your
  character → described them in a sentence → got a draft back → made a character → started a date → watched it end → turned on texts → account → Buy → bought); sources,
  tagged links, landings before consent (`landing_counts`, below) and landing pages; pages with time and scroll; events, clicks and links out; devices and countries. Both
  sites, or one (`?host=`). Above "Where they came from", the **Front-door test** (below).
- **Front-door test** (2026-12-19, `lib/front-door.ts`, `GET /api/admin/front-door`; docs/PRDs/walkable-heartsease.md):
  the two doors of `/meet` and `/meet/<who>` side by side for the range. Visits dealt each door and visits back with
  it, counted before consent (`landing_counts`, numbers only, our own visits in), with the dealt split held to half and
  half (an exact binomial test; under p = 0.01 it says so in red: something deals or counts unevenly), and the visits
  kept out or sent past a closed town. Then, from browsers that allowed analytics: each browser's first visit tagged
  `utm_content=meet-town` or `meet-text` in the range, our own left out unless included and glances left out as
  everywhere on the tab; of the new ones, a first message and 5 or more (`companion_messages`, through the ids the
  browser was seen with, since a minute before it arrived), an email given (an account made since), back on a later
  UTC day within 7 days (only once those 7 days are over) and the plan offer seen (`town_plan_offer`,
  `companion_plan_offer`). The counting run of 2026-12-19 (0 visitors: nothing linked to `/meet`) used the same rules.
  Its fetch starts with the tab's.
- **"Past the 18+ gate"** (2026-11-14, `entered`): visitors with a `page_view` on any page but `/gate`. A step may
  exclude a page (`ENGAGEMENT_FUNNEL` `not_path`, `funnelStepFilter`). The gate's loss was invisible before; the same
  day the PG show pages (home, Watch, episodes, seasons, couples, characters, creators, the builder, /import, /agents)
  opened without the gate (`proxy.ts`), which now fronts the dating, chat and money pages only, and the builder's
  18+ box sets the gate's cookie when a character is saved. So from that day `entered/visited` reads as the share who
  saw the site itself rather than only the interstitial; a visitor who lands on a gated link and leaves counts as
  visited, not entered.
- **"Heard from their character"** (2026-11-14, `after_date_text`): visitors with an `after_date_text_opened` event, right
  after "Watched it end": the verdict card's "Hear from {first}" opened their own character's text about the date
  (`app/episodes/[id]/VerdictCard.tsx`, docs/companions.md "Texts from your own character"). `date_watched` itself now
  carries `skipped` (they skipped to the end) and, for the creator's just-filmed date, `ms_since_start` (milliseconds
  since the wizard sent it, `lib/engagement-keys.ts`; absent when the stamp isn't in that tab).
- **The early verdict** (2026-11-14, PR3): the creator's filming stage shows the verdict card as soon as the job has
  decided the ending (`ending_final`) and every line has played, before the date is ready. That fires `date_watched`
  with `via: "stage"` and `live: 1` (plus `skipped`, `ms_since_start`); the theater then skips its own `date_watched`
  for that date in the same tab (`lib/engagement-keys.ts` DATE_WATCHED_LIVE_KEY), so one ending counts once. The
  median `ms_since_start` of speed dates (target under 90 s) and the share with `skipped` are read off these props.
- **"Turned on texts"** (`push_opted`): visitors with a `push_subscribed` event, after "Heard from their character".
- Kept 400 days (`lib/retention.ts`); deleting an account deletes its rows and its browsers' rows.

## The short form on /import: did it work? (2026-12-28)

What it's for is somebody coming back to a character they brought, so that's what it's judged by, not how many are made:
**of the first 100 visitors to open /import with it live, at least 8 write to a character they brought and write to it
again 12 hours to 14 days after their first message.** From `companion_threads.brought` and `companion_messages`, so it
needs no event and counts nobody twice:

```sql
with first as (
  select t.id, t.user_id, min(m.created_at) as at
    from companion_threads t join companion_messages m on m.thread_id = t.id and m.role = 'user'
   where t.brought is not null and t.brought->>'from' <> 'tool' group by t.id, t.user_id)
select count(distinct user_id) as wrote,
       count(distinct user_id) filter (where exists (
         select 1 from companion_messages m where m.thread_id = first.id and m.role = 'user'
            and m.created_at between first.at + interval '12 hours' and first.at + interval '14 days')) as came_back
  from first;
```

On the way there: `import_opened` (from=cai and the rest) → `bring_sent` → a first message. `bring_refused` says which box
and why, and `bring_first_text` whether the first text was the model's or the written one, and how long it took. A brought
thread's `brought` says where they came from (`cai`, `file`, `other`) and how its first text got written (`said`).

## "Have them text me" on the random characters: did it work? (2026-12-29)

In the 60 days before it, 29 people opened a free tool and none opened a chat. It's worth keeping if **of the next 100
visitors to open `/tools/random-oc-generator`, at least 10 press it and 5 write back**. Presses are `random-oc-text`;
who wrote back needs no event:

```sql
select count(distinct t.user_id) as got_a_text,
       count(distinct t.user_id) filter (where exists (
         select 1 from companion_messages m where m.thread_id = t.id and m.role = 'user')) as wrote_back
  from companion_threads t where t.brought->>'from' = 'tool';
```

## Sections: seen → clicked (2026-12-06)

Dave asked "Do we track content and component engagement?". Clicks always carried their `area`, but nothing said how many
had that part of the page in front of them, so 4 clicks could be 4 of 10 or 4 of 400. Now each `data-track-area`
sends `section_seen` (above), and the Engagement tab's **Sections (seen → clicked)** table gives, per area, the visitors
who saw it, how many of those clicked anything inside it, and the rate (`lib/engagement.ts` `sections`). Marked areas:
home (`home-hero`, `home-date`, `home-aired`, `home-since`, `show-since`, `home-night`, `home-ways`, `home-how`,
`home-faq`, `home-more`), /companion (`companion-hero`, `companion-featured`, `companion-threads`, `companion-cast`,
`companion-plan-band`), /pricing (`pricing-hero`, `plan-free`, `plan-companion`, `plan-pack`, `pricing-also`,
`pricing-never`, `pricing-small-print`) and the character page (`character-card`, `character-date`, and one per tab:
`character-profile`, `-people`, `-secrets`, `-talk`, `-audience`, `-story`, `-dates`; a tab's panel is only on screen once
it's opened, so these also say which tabs get opened). Adding `data-track-area` to any other section counts it too.
Read it raw: `select props->>'area', count(distinct visitor) from web_events where event = 'section_seen' group by 1`.

## The morning numbers (2026-11-27)

David, after the 2026-11-27 product audit: the numbers should reach him without the Mac or this page. Once a UTC day, the
daily job's upkeep part (`app/api/jobs/daily`, step `metrics_digest`, about 16:20 UTC) sends the last whole UTC day's
numbers (`lib/metrics-digest.ts`):

- visitors, against the day before, and how many of the day's new visitors have come back on a later day so far;
- what that count leaves out (2026-12-30): the page loads that never said their page was shown or left
  (`totals.unseen_visitors`) and the glances (`totals.glance_visitors`), so a day of "1 visitor" reads beside how many
  loads weren't counted as people; and the day's landings from other sites and tagged links, counted before any consent
  choice (`landing_counts`: bots out, our own visits in), the one number here a visitor who never allows analytics is in;
- the funnel steps that matter: made a character, started a date, watched one end, made an account, clicked Buy, and
  opened a checkout (a Stripe checkout made for a signed-in person's Subscribe, from `plan_checkouts`); then the
  characters brought here to text with, which nobody made in the builder (`characters.brought_at`);
- money in: paid orders by kind and new plans, from `orders` and `plan_entitlements`;
- the top three sources and pages.
- product health (2026-12-09, `loadHealth`): **activation** (of the last 7 days' new visitors, how many made a
  character), **engagement** (the day's visitors who did anything beyond reading, and people's Companion messages and
  how many people sent them), **came back** within 7 and 30 days (of the visitors first seen in the 7 or 30 days whose
  window has fully passed: D-13..D-7 and D-59..D-30), and **trials** (Companion Plan trials started, trials that became
  a first paid month, plans paid with no trial, from `plan_events` outcomes; and of trials started 30 to 2 days ago, how
  many paid). A share under 10 shows its counts with "too few for a rate", never a percentage.
- where the money is made or lost (2026-12-09, `loadBusiness`): the **paywall** (people who used up their free Companion
  replies, accounts at the daily cap or guests at their last reply; visitors with a plan offer on screen, `section_seen`
  on `companion-plan-band`, `plan-companion` and `companion-plan-offer`; checkouts opened; plans started), **cancels**
  (trials cancelled before their first charge, paid plans cancelled, plans ended), **cost vs money in** (fixed bills
  from `money_entries` per day, metered API spend from the daily `spend_snapshots` readings, against paid orders and
  plan charges at the plan's price; Gemini has no reading), **who buys** (the last 7 days' sign-ups and plan starts by
  each one's first-visit source), and **agents** (outside agents' MCP calls: agents, new agents, calls, share failed).

They come from `loadEngagement` (the Engagement tab's own numbers, show host only), so the two always agree, and our own
browsers and accounts are left out of both the visits and the money. Counts only: no visitor id or email.

**Where it goes.** An email to the report recipients (`CONTACT_EMAIL` and admins with a confirmed address), and the
house's private Discord channel when `REPORT_ALERT_WEBHOOK` is set
([discord.md](discord.md#the-houses-own-channel)). `METRICS_DIGEST=0` turns both off.

**Once a day.** The day is claimed in `metrics_digests` (`via = 'pending'`) before anything is sent, marked `discord`,
`email` or `both` once it went out, and let go when neither did, so the next pass tries again. One that went out is
enough: a day Discord got and the email didn't isn't sent again. A
pending claim older than 15 minutes (a deploy killed the run mid-send) is taken over.

**Getting through (hardened 2026-12-08).** It has the alerts' email reserve (`ALERT_EMAIL_KINDS`), so the daily cap
can't take its room; a capped or failed send marks `metrics_digest` failed, so `/api/health?jobs=1` names it in
`daily_failed` / `lobby_failed`; and every hourly lobby pass from 17:20 to 23:20 UTC checks one row and tries again
while yesterday's is owed.

**Reading the series.** The subject is always `Botchelor numbers for YYYY-MM-DD` (to `CONTACT_EMAIL`, which forwards to
the owner's Gmail). Gmail search `subject:"Botchelor numbers"` is the daily series, on his phone and for a Claude thread
in the cloud through the Gmail connector, neither of which needs the Mac or a database login. Keep the emails (archive
or label them rather than delete), or the series is gone.

## Not tracked here

- **Page views and visits before 2026-10-31**: the Engagement tab starts then. GA4 (`G-VHL1LZTPHL`) and RepoHQ's
  funnel beacon have the earlier ones (docs/seo-and-tracking.md). The other tabs' "first seen" still starts at a first action.
- **Watch-room visits**: presence keeps only each viewer's latest heartbeat per room, and crawlers that run scripts
  leave heartbeats too.
- **Revenue**: deliberately not shown.
- **MCP calls before 2026-10-18** (only a call count per connection) and **After Dark steps before 2026-10-22**.
- **What people's and agents' feedback says**: only counts and ratings here; the words are on /admin/feedback (People
  and Agents tabs).

## How it's built

- `GET /api/admin/insights?from=&to=&segment=&include_ours=` (`app/api/admin/insights/route.ts`) returns everything
  the Overview, Product and Quality tabs show in one response; a result is reused for a minute per query and day
  (`?fresh=1`, the Refresh button, skips it). The Agents tab reads `GET /api/admin/analytics?days=&to=&include_ours=`,
  Real use `GET /api/admin/real-metrics`, Languages `GET /api/admin/languages`, and the Quality tab's readiness `GET /api/admin/training-readiness`.
- `lib/insights.ts` is plain query functions over a `Db`: every additive measure comes back from **one** `UNION ALL`
  statement as a small grid (measure × day × people × agents × house × ours × key), and `keep()` applies the segment
  and the our-traffic choice in one place, so the cards, the charts and the callouts always agree. Then a few small
  queries: distinct counts, the new people with their activity days and funnel steps, the two tables, quality runs.
- On 2026-10-22's production data the whole overview took about 0.4 s from a laptop to Neon (read-only). The scans
  are bounded by indexed `created_at`/`revealed_at`/`last_seen`/`updated_at` columns (texts by their indexed `day`).
  "First seen" reads every action table in full, to find each person's first action ever: fine at today's size; if
  it slows down, keep a first-seen table instead.
- The charts are hand-drawn SVG (`app/admin/analytics/charts.tsx`), no chart library. Their colours are the `--viz-*`
  tokens in `app/globals.css`, checked with the dataviz palette validator against the card in both themes. Pure helpers
  (days, weeks, moving averages, ticks, paths, CSV) are in `lib/chart.ts`.
- Tests: `tests/insights.test.ts`.

To add a measure: a branch in `GRID_SQL` (with its people, agents, house and ours columns), a card in `loadInsights`
with a one-line definition, a row in the table above, and a test.

## Named clicks are stored with underscores (2026-11-16)

A control's `data-track` value is its event's name. Nearly all of them are written with hyphens (`character-follow`,
`chat-text-someone`), and until 2026-11-16 the server's rule for a name (`lib/event-name.ts`: lower-case letters, digits
and underscores) turned every hyphenated one away without a word: 123 of 129 names, none ever stored, so there is no
history of them before that day. Both the browser (`app/engagement.ts` `queueEvent`) and the server
(`lib/engagement.ts` `cleanBeacon`) now pass a name through `eventName`, which stores a hyphen as an underscore:
`data-track="character-follow"` is the event `character_follow`. `tests/event-names.test.ts` reads every name in the
source and fails on one the server would not keep, or on two that would collapse into one.

## Landings before consent, and share presses (2026-11-28)

- **Landings**: the engagement log waits for analytics consent, so a visitor in the EEA, the UK or Switzerland who never
  clicks Allow isn't in it. `proxy.ts` logs one `{"log":"analytics","event":"landing","source":…,"path":…}` line for
  each page visit that came from a tagged link (`utm_source`, a share link's `?ref`) or another site's Referer
  (`lib/landing.ts`): no cookie, id, address, device or country, never for bots, prefetches, the 18+ gate's hop or After
  Dark's host. The line stays in the runtime log (DigitalOcean keeps it until the next deploy); it isn't in
  `web_events`.
- **Landings kept (2026-11-30)**: the same landings are also added up and stored, so a launch readout survives a deploy
  (`lib/landing-counts.ts`). Each process counts them in memory by UTC day, source and page, and writes the sums to
  `landing_counts (day, source, path, n)` at most once a minute (sooner once 100 different pairs wait), from the app's
  own next database use (`lib/db.ts` getDb; the proxy has no database). A row is a number: no id, cookie, address,
  device or country, so it needs no consent, like the log line. It stays bounded: the page is stored as its route's
  shape (`/alternatives/:slug`, `/episodes/:id`; the log line keeps the page itself), and a day keeps about 500
  different (source, page) pairs, the rest adding up under one `(more)` row. Counts waiting in memory when a process
  stops (up to a minute's) are lost. `/admin/analytics` → Engagement → "Where they came from" shows them as
  **Landings (before consent)** for the range (the show's host only; with no ids, our own visits can't be left out).
  Tests: `tests/landing-counts.test.ts`.
- **The front door's arrivals (2026-12-19)**: `/meet` and `/meet/<who>` (`lib/meet-door.ts`) add a row of their own
  for every visit, in the same table and the same way, numbers only: the channel as the source, and the door as the
  page, `/meet/town/new`, `/meet/text/again`, `/meet/out` (kept out of the test), `/meet/off` (the town closed), with
  whose address after it (`/meet/town/new/teo`: a house character's short name, `other` for anyone else's). A fixed
  set, so these rows are neither held to the day's cap nor counted toward it. Bots, prefetches and HEADs aren't
  counted. They're left out of "Landings (before consent)", where the page each visit was sent to counts its own
  landing, and read by the Front-door test.
- **Directories as sources**: Toolradar, LaunchNest, SaaSHub, Uneed, Peerlist, DevHunt, NeuronFeed, Insidr,
  FutureTools, Smithery and MCP Market each have their own source name (`lib/engagement.ts` SOURCES) instead of `other`.
- **`share_click {kind}`**: every share control carries `data-share="<kind>"` (the Share button, Copy link and each
  target, a record's share, date and double links, the "who's next" card, a character's and a couple's, Step in's,
  the reels'). A press logs `share_click` with that kind (and `target`: copy, bluesky…) beside the control's own event,
  so "does anyone press Share?" is one event. `tests/landing-and-shares.test.ts` holds every share control to it.
