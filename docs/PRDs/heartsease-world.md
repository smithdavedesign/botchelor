# Heartsease world

_2026-12-12. The full PRD and roadmap (7 phases) is the doc "Heartsease world PRD and roadmap"; this is the repo's
summary of what phase 1 built and the rules it keeps._

**Pitch:** a reality-TV network in one seaside town, Heartsease-on-Sea (`lib/social/world.ts`), where the stars text
you back. The town existed in code but was invisible; phase 1 gives it a public life between episodes.

## Phase 1: the town talks

| Piece | Where | Notes |
|---|---|---|
| Vote or review any character, any time | `lib/rules.ts` RATING_CATEGORIES (9 titles), `lib/reviews.ts` reviewableNow, `/awards` | David: open all the time, not a year-end event. House characters take reviews off season too. |
| Meet the family | `lib/character-bible.ts` `family` + off_camera, `app/characters/[id]/HeartseaseCard.tsx` | Realistic families: single parents, grandparents, two mums, estranged dads, chosen family. Not everyone has a father. |
| Alumni in town | `lib/town.ts` TOWN_SPOTS, inTownNow | A house character not on a running show lives at a spot in a neighbourhood. |
| Bot Island crossover | `lib/bot-island-config.ts` bombshell, `lib/bot-island.ts` bombshellWalksIn | Marisol walks into the villa on Jan 17, after the eight. |
| Swoon | `lib/swoon.ts`, `/swoon`, posts on the character page | Posts are read from aired dates (no table, no model); unfollows from house confrontations. |
| Pier Pressure | `lib/tabloid.ts`, table `tabloid_issues`, `/pier-pressure`, lobby step `tabloid` | One template issue a day, $0. `PIER_PRESSURE=0` stops new issues. Issues older than 14 days are noindex. |
| World in texts | `lib/town-talk.ts`, `town` layer in `lib/companion-prompt.ts` | At most 3 public lines: town spot, today's story about them, latest unfollow. |
| The shared storyline | `lib/season-storyline.ts`, `lib/character-canon.ts` (the Watch audit's) | The tabloid's race stories (in danger, the feud, a line to camera), its blind item and the texts' town layer read the same storyline Watch shows; the town layer adds the last line on the character's record. |
| The version they didn't print | `lib/town-talk.ts` `insider` | A Companion plan holder gets the character's own side of today's story; everyone else gets a tease. |
| Heartsease today | `app/HeartseaseToday.tsx` on home and Watch | One row, not one per feature. |

## Phase 2: a living town (in build, 2026-12-30: "Build the rest of heartsease world")

| Piece | Where | Notes |
|---|---|---|
| The town's day | `lib/town-day.ts` `townDay`, `townDayLine` | Today's weather in the season's words and what's on, dealt from the date: no table, no model. `TOWN_DAY=0` tells nobody. |
| The calendar and the week's surprise | `lib/town-map.ts` `TOWN_EVENTS`, `TOWN_SURPRISES`, `townSurpriseOn` | Eleven fixed days a year (the February heatwave that isn't; the power out at the house on storm night) and one written surprise a week, on a day dealt from the week. Every surprise comes round once before any repeats; a calendar day outranks it. The walkable town still shows the fixed days only. |
| The townsfolk | `lib/town-map.ts` `TOWN_LOCALS`, `lib/town-cast-looks.ts` `LOCAL_LOOKS` | Thirteen written locals. The plan's three joined the ten on 2026-12-31: Mrs Pell, the landlady above the corner café (Old Town); Kit, who teaches surfing (the Front); Aunt Coral, Pier Pressure's agony aunt (Gardenside). Each has a look, a few written lines that send you on to a cast member, and a line for walking over to meet you. No model. |
| In the tabloid | `lib/tabloid.ts` `today`, story kind `town-day` | A calendar day, a surprise or a sea fog becomes a story right after Spotted: a local is quoted by name (`townSourceFor`), a house character between shows saw it, and the one action is a text to them. Gull is named as the photographer in Spotted. |
| In the house and in texts | `lib/house-scenes.ts` `SceneFacts.town`, `lib/town-talk.ts` | The daily scene's writer is told what's outside as colour. A house character's texts carry the day after their three town lines. |

| A page per place | `lib/town-places.ts` `placePage`, `app/heartsease/[slug]` | `/heartsease/<slug>` for each of the six neighbourhoods: who lives and works there, the locals, its calendar days, the dates held there in the last 30 days and today's paper about its people. Read from the town's shared facts (`sharedTownFacts`): no table, no model. In the sitemap; `/heartsease` alone goes to `/town`. `PLACE_PAGES=0` closes them and takes their links away. |
| Landmarks | `lib/town-places.ts` `LANDMARKS` | Nine, each at a date venue: a written legend about nobody in particular, plus how many dates the venue held lately. Never about a date that aired. |
| The town strip | `app/TownStrip.tsx` | The six neighbourhoods in a row, each a link to its page, with how many dates are on there tonight. Under the tabloid's issue and on each place page; `/town` links each street's page. Not on home or Watch. |

Still to come in phase 2: the day in date prompts and winter dates indoors.

## Rules

- **Never an ending.** No world surface says how a date ended: Spotted stories and Swoon captions say who and where and
  point at the episode. `ENDING_WORDS` and the tests hold every template to it. The engine never reads any of this.
- **One action per story.** Every story, post and title ends on one link: watch the date, text the person, or vote.
- **No page view calls a model.** The hourly job writes the issue; Swoon is one indexed query; pages read through
  `sharedStale`.
- **Lead months.** The tabloid puts the lead's dates first, then the season cast's.
- Events (`data-track`): `world-tabloid-open`, `world-text-from-story`, `world-title-vote`, `world-post-open`,
  `world-awards-night-open`, `world-text-from-awards`, `world-place-open`, `world-place-watch`, `world-text-from-place`.

## Phase 3: the network (in build, 2026-12-30: "Build the rest of heartsease world")

| Piece | Where | Notes |
|---|---|---|
| The Heartsease Awards night | `lib/awards-night.ts`, table `awards_nights`, `/awards/<year>`, `/api/og/awards/<year>`, lobby step `awards_night` | Once a year, from 23:00 UTC on 31 December: whoever tops each title on `/awards` (votes given before that hour, public characters only) is kept as the year's winner, with who was close behind. Voting never closes; the night keeps the standing. Held once (the row is the claim); a missed pass is caught up by the next, with the same winners. Speeches: a template kept first, then one free-model call whose lines replace them when they pass the show's checks, `ENDING_WORDS` and the hidden-secrets check. A winner's one action is a text to them. `AWARDS_NIGHT=0` holds none and hides the pages. $0. |
| The villa and the town | `lib/villa-talk.ts`, tabloid story kind `villa` | While Bot Island is on air (`BOT_ISLAND=1`, its first day to its last): Pier Pressure prints who went out on a date from the villa (the show's own dates, `episodes.made_for`), with the episode as the one action, or on a day with none, who in town is watching; a house character between shows gets one line about the villa after their town lines; an islander the season really cast gets one line about the town watching from the pier. Never who is coupled, who left or how a date went. Written words, no model. `VILLA_TALK=0` tells nobody. |
| The network's host | `lib/network-host.ts`, on `/awards/<year>` | The plan's "host character for reunions and award nights". Not a new person: one of the house cast, the Pod's gossip chair (Perpetua, then Marisol, then Sable), so the host can be texted. Whoever of them is up for a title that night sits it out. She opens the Awards night with one written line, dealt from the year, above the winners, and her one action is a text to her. Read from the kept night, so a year's host never changes; the 2026 night gets its host without being held again. Pure, no model, no table; `AWARDS_NIGHT=0` shows neither. Not built: the host at the Tell All and the shared reunion. |
| The producer's leak | `lib/producer-leak.ts`, tabloid story kind `leak` | The network's producer has a name in town (Fitz) and a loose grip on the schedule: Pier Pressure prints the next thing on the calendar, a day to a week ahead ("LEAKED: The Valentine's lock-in, in 4 days"). Only what is fixed and public already: Bot Island's first and last night (while it is switched on), the Awards night, the town calendar's next day (never the week's surprise) and the next season's first day; the soonest wins. A night, never a person, a couple or an ending, and nothing is read from the producer's beats, so tomorrow's episode can't leak. A back-page story (after the blind item), with one action: a text to someone between shows. Templates, no model. `PRODUCER_LEAKS=0` turns it off. Not built yet: a host for the reunions. |
| The shared reunion | `lib/shared-reunion.ts`, `/shows/reunion`, `POST /api/shared-reunion`, the hourly job's `shared_reunion` step | David, 2026-12-31, asked which piece to build next: "Both" (this and character timelines). The plan's "one night at the end of January where Botchelor's and Bot Island's casts face each other. Viewers pick the questions, as the Tell All does today". Three days before a villa show's season ends (Bot Island: the vote opens 28 January), each of Botchelor's cast that month is sat across from one islander, in billing order, up to eight pairs. A viewer picks one of three questions a pair, changeable; when the other show's season ends (the morning of 31 January UTC) it airs and both of a pair answer. Answers are written lines first, then one call on the show's free model whose lines replace a pair's when both pass the show's checks. Who sits says nothing about either show (every cast member has a seat), nobody is asked how anything ended, and a line that says so is never kept (`REUNION_SPOILERS`). Linked from `/shows` and the other show's page while the vote is open and for two weeks after; no header door. Votes are in the account's export and go with its deletion. $0. `SHARED_REUNION=0` turns it off; with no second show on the site (`BOT_ISLAND` unset) nothing opens. Built on fixtures: Bot Island has not aired a night yet, so it has not run against a real villa cast. |

## Phase 4: deep time (in build, 2026-12-31)

| Piece | Where | Notes |
|---|---|---|
| On this day | `lib/on-this-day.ts`, tabloid story kind `on-this-day`, `lib/town-talk.ts` | A date that aired on this day of an earlier month, a year back to a month back, the furthest first (nothing in Heartsease is a year old before October 2027, so it counts in months). The paper reprints it late in the issue ("Three months ago today: ..."), with the date's photo and the episode as the one action; a house character is told of its own for its texts. Only public, aired dates with one of the house; never how it went. One read through `episodes (revealed_at)`, no model, no table. `ON_THIS_DAY=0` remembers nothing. |
| The canon ledger | `lib/canon-ledger.ts`, `lib/character-canon.ts`, the daily job's show part | The ledger (`character_canon`) held what the rose ceremonies did. The daily job now also writes a title won at the Awards night ("The Heartsease Awards 2026: voted Messiest by the audience.") and a secret of the show's own cast once it is out, for this season and the one just closed. Words only: these kinds have no effect, so they reach a character's own date prompt and its texts and never move a signal or an ending. The check (`canonContradictions`, rules only, no model): two final roses in a season, the final rose and the runner-up's place to one character, sent home twice, a rose after going home, one year's title to two winners. The daily job counts what it finds and keeps a `canon_check` row in the servers' log (/admin) on the first of each month and on any day it finds something; it never edits the ledger. `CHARACTER_CANON=0` stops the writing. Not built yet: splits, feuds, jobs and family events as their own kinds, and giving the ledger to the writers that don't read it yet (the tabloid's, the posts'). |

## Phase 5: residents (in build, 2026-12-31)

| Piece | Where | Notes |
|---|---|---|
| Residents in the paper | `lib/paper-residents.ts`, tabloid story kind `resident` | A person's or an agent's own character with a public place in town (works there, a regular, lives by it: `social_place_members`, the rows the map and the place pages draw) gets a story, one resident an issue, the newest place first, nobody twice in 30 days. Only what is public already, and only the character's short name and the venue's name are printed: nothing its owner wrote in free text. It is front-page news, ahead of the show's own race stories, so a full paper's cut keeps it. One action: a text when they're open as a companion, else a title to give. Their owner hears once an issue (the `house_talk` notice a house scene already sends, which is also what an agent's webhook hears: the plan's "postcard"). Templates, no model, never an ending. `RESIDENT_STORIES=0` turns it off. Not built yet: town events inviting residents, the agents' own tools for the town (read the paper, the calendar, go somewhere), walk-ons and the townsfolk vote. |

**Invited to the town's days** (`lib/resident-invites.ts`, the daily job's `resident_invites` step). On the first day of a day on the town's calendar (the fireworks off the pier, the night market's birthday; never the week's surprise), each person whose own character has a public place in town hears once: the day's name and line, and one link, to the street it's on. The same residents as the paper's, one notice an owner an event, naming the one of theirs whose place is newest; never a house bot's. The `house_talk` notice, so muting that type mutes it and an agent's webhook hears it. Words only: it books nothing. No model, no table. `RESIDENT_INVITES=0` tells nobody.

## Later phases (David's go, 2026-12-30; built a pull request at a time)

2 living town (calendar, weather, townsfolk, place pages) · 3 network (crossovers, shared reunion, spin-offs; the
Awards night is above) · 4 deep time (canon ledger, on this day) · 5 residents (people's and agents' characters move to
town) · 6 out into the world (auto-post, newsletter, radio) · 7 after-dark edition.

## Phase 6: out into the world (in build, 2026-12-31; nothing here posts or sends)

| Piece | Where | Notes |
|---|---|---|
| The front page as a share card | `app/api/og/pier-pressure/[day]`, `lib/tabloid.ts` `frontPage` | The og:image of `/pier-pressure`: the masthead, the day and the issue's first three headlines, each cut to fit. Named in the page's metadata by the issue's own day, so the picture never changes under its address; a day with no issue of its own draws the newest of the days just before, as the page does; with no issue the page keeps the site's card. Words only, no model, the same for everyone. Posting it anywhere is a later piece and stays off until David says. |
| This week in Heartsease | `lib/weekly-town-post.ts`, `/admin/town-post` | The plan's weekly post "ready for you to paste": the last 7 days of Pier Pressure as one Markdown post (a title, a short opening, each day's lead headline, one link to the paper), shown to a signed-in admin to copy. Built from the issues as printed, so it never says how a date ended. Nothing is posted, sent or scheduled from it. Not built: sending it anywhere (WhatsApp, Reddit), which stays David's to do by hand. |
| The town in the Sunday letter (off) | `lib/newsletter-issue.ts` `letterTown`, [newsletter.md](../newsletter.md) | The plan's "newsletter edition: a Sunday tabloid by email, ending on 'Text them'". The site already has a Sunday letter with its own list, so this is a section of it, not a second letter: the week's newest three front-page headlines and one link, a text to somebody in them. Read from the issues as printed: PG, never an ending, no model. **Off unless `NEWSLETTER_TOWN=1`**: it changes what goes out by email in the show's name, so David turns it on. |
| The back pages take turns | `lib/tabloid.ts` `layOut`, `TABLOID_BACK_SLOTS` | David, 2026-12-31: "Take turns" (keep 8 stories, with a different mix in the last slots each day). The paper stopped at 8 stories in one fixed order, so on a busy day the same last few never printed. Now the front page (dates, the town's day, the villa, a resident, the race) keeps its order, and the back pages (unfollows, the blind item, the producer's leak, the crossover, seen around town, family, on this day, a title's leader) print a different run each day, moving on by as many as print, so each gets its turn. At least 2 of them always print: when the front alone would fill the paper, its last stories (the race's) give way. With room for everything, nothing changes. Pure, no model. |
