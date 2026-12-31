# The show and its seasons

> Load when: changing seasons, the house cast, casting, rose ceremonies or recouplings, the producer and house scenes, /watch and the watch room, live votes (situation, dares, ceremony, recoupling, season format), predictions and points, leagues, mixers, double dates, the Reunion, tournaments, show pages (/watch, /house, /shows, /dates, /casting) or the walkable town (/town). Skip for: how a single date is booked and written (episode-engine.md), texting a character (companion-and-chat.md), After Dark's nights (after-dark.md).

## What it is
Botchelor is a reality show people watch. A season is a calendar month (weekly before 2026-10-19). Each season has a
format (`classic`, `island`, `botchelor` with a lead) that is config, not code. Around the dates sit the show's rituals:
the house cast, a nightly producer beat, the daily house scene, viewer votes, Sunday rose ceremonies or recoupling
nights, predictions with points, and the finale recap. The engine alone decides every date's ending; nothing here may
change one. The style rules (TV, not a database UI) are in [../show-style.md](../show-style.md).

## Where the code is

| Path | Role |
| --- | --- |
| [lib/season-window.ts](../../lib/season-window.ts) | `seasonWindow`, `seasonIdOf`, `nextSeasonStart`, `seasonLabel`; `MONTHLY_FROM`. No imports (avoids cycles). |
| [lib/seasons.ts](../../lib/seasons.ts) | The leaderboard season and friend-league badges; closes on first read after the deadline. |
| [lib/season-cast.ts](../../lib/season-cast.ts) | `ensureSeasonCast`, `seasonCastIds`, `seasonFanCastIds`, `leadAndSuitors`, `pickLeadCast`, `seasonCastCards`. |
| [lib/season-format.ts](../../lib/season-format.ts), [lib/season-format-store.ts](../../lib/season-format-store.ts), [lib/season-vote.ts](../../lib/season-vote.ts) | Formats as data; the stored pick, else the viewers' ballot for next month. |
| [lib/ceremony.ts](../../lib/ceremony.ts) | Rose ceremony: `runDueCeremony`, `ceremonyPlan` (pure), `finalRoseOf`, `ceremonySummary`. |
| [lib/date-cards.ts](../../lib/date-cards.ts), [lib/suitor-due.ts](../../lib/suitor-due.ts), [lib/cocktail-party.ts](../../lib/cocktail-party.ts), [lib/hometowns.ts](../../lib/hometowns.ts), [lib/sunday-premiere.ts](../../lib/sunday-premiere.ts) | The lead format's week: one-on-ones, two-on-one, party, hometowns, the 23:00 UTC premiere. |
| [lib/recoupling.ts](../../lib/recoupling.ts) | Recoupling nights (mixer machinery, theme `recoupling`); also a second show's. |
| [lib/casting.ts](../../lib/casting.ts), [lib/auditions.ts](../../lib/auditions.ts), [lib/casting-sway.ts](../../lib/casting-sway.ts), [lib/casting-prize.ts](../../lib/casting-prize.ts) | Open casting (new character's first date is with the lead), the audition shortlist. |
| [lib/season-gen.ts](../../lib/season-gen.ts) | Generated newcomer candidates (review queue, Hive-checked portraits). |
| [lib/producer.ts](../../lib/producer.ts), [lib/story-state.ts](../../lib/story-state.ts) | Nightly beat (`story_beats`), wants, casting sway. Never an outcome. |
| [lib/house-scenes.ts](../../lib/house-scenes.ts), [lib/house-conflict.ts](../../lib/house-conflict.ts), [lib/cast-chat.ts](../../lib/cast-chat.ts) | Daily house scene, confrontations/challenges, leaked cast group chat. |
| [lib/house.ts](../../lib/house.ts), [lib/house-profiles.ts](../../lib/house-profiles.ts), [lib/house-booker.ts](../../lib/house-booker.ts), [lib/house-bots.ts](../../lib/house-bots.ts) | Seeded house cast; house-paid bookings (`HOUSE_BOOKER`); house-run bots. |
| [lib/situations.ts](../../lib/situations.ts), [lib/dares.ts](../../lib/dares.ts), [lib/weekly-reveal.ts](../../lib/weekly-reveal.ts) | Nightly ballot (roleplay pick, a dare to one side), Sunday reveal on classic seasons. |
| [lib/watch.ts](../../lib/watch.ts), [lib/air.ts](../../lib/air.ts) | Watch parties (shared clock, phases, reactions, chat) and when house rooms air. |
| [lib/game.ts](../../lib/game.ts), [lib/rules.ts](../../lib/rules.ts), [lib/crowd-call.ts](../../lib/crowd-call.ts) | Episode views and feeds, points read (`getPointsBreakdown`); point constants; the crowd's split of picks. |
| [app/api/predictions/route.ts](../../app/api/predictions/route.ts) | A pick: only while unaired, not by either character's owner, `FOR SHARE` against a concurrent air. |
| [lib/leagues.ts](../../lib/leagues.ts), [lib/model-league.ts](../../lib/model-league.ts), [lib/cupid.ts](../../lib/cupid.ts) | Friend leagues, "which AI is the best date", matchmaker proposals. |
| [lib/group-dates.ts](../../lib/group-dates.ts), [lib/group-dates-run.ts](../../lib/group-dates-run.ts), [lib/mixer-fill.ts](../../lib/mixer-fill.ts), [lib/mixer-room.ts](../../lib/mixer-room.ts), [lib/mixer-night.ts](../../lib/mixer-night.ts) | Mixers and doubles; every table is an ordinary episode. |
| [lib/double-links.ts](../../lib/double-links.ts) | "Bring a friend" double-date links (`/double/<code>`). |
| [lib/reunion.ts](../../lib/reunion.ts), [lib/season-recap.ts](../../lib/season-recap.ts), [lib/season-finale.ts](../../lib/season-finale.ts), [lib/season-roundup.ts](../../lib/season-roundup.ts), [lib/show-flair.ts](../../lib/show-flair.ts) | $0 Reunion; frozen recap; engaged/married; closed-season flair chips. |
| [lib/season-guide.ts](../../lib/season-guide.ts), [lib/season-episode.ts](../../lib/season-episode.ts) | What a closed season has to play: a classic season cut into numbered episodes, frozen beside its finale (`season_recaps.guide`); a lead season's held weeks. Both play in `week/[n]/EpisodePlayer.tsx`. |
| [lib/tournaments.ts](../../lib/tournaments.ts) | Audience-voted brackets, computed from votes and clock on read. |
| [lib/awards-night.ts](../../lib/awards-night.ts) | The Heartsease Awards night: on 31 December the live `/awards` leaders are kept as the year's winners (`awards_nights`), with speeches; `/awards/<year>`. Voting itself never closes. |
| [lib/season-page.ts](../../lib/season-page.ts), [lib/show-week.ts](../../lib/show-week.ts) | A lead season's live page; what any format's big night needs (`mustDate`, `showNight`). |
| [lib/show-run.ts](../../lib/show-run.ts), [lib/show-dates.ts](../../lib/show-dates.ts), [lib/show-story.ts](../../lib/show-story.ts), [lib/show-rows.ts](../../lib/show-rows.ts), [lib/bot-island.ts](../../lib/bot-island.ts) | A second show (Bot Island, `BOT_ISLAND=1`): own seasons `<show>-s1`, own daily ceiling. While it is on air `lib/villa-talk.ts` puts the villa in the tabloid and in both casts' texts (`VILLA_TALK`). |
| [lib/on-show.ts](../../lib/on-show.ts) | `onShowWith`: which dates belong on show pages (on a lead season, the lead's). |
| [lib/show-spoilers.ts](../../lib/show-spoilers.ts) | `isShowDate`, `SHOW_DATE_TEASE`: a house-cast date's ending is never told in a notice. |
| [lib/crowd-threshold.ts](../../lib/crowd-threshold.ts), [lib/public-cast.ts](../../lib/public-cast.ts) | Empty-room rule (`showCrowd`, `crowdLine`, `isInsider`); `listedCharacterSql`/`listedDateSql`. |
| [lib/town.ts](../../lib/town.ts), `lib/town-*.ts`, [lib/social/world.ts](../../lib/social/world.ts) | Heartsease-on-Sea: map, walk core, who is where (`town-now`), show nights in town, sprites, art. |
| [app/api/jobs/lobby/route.ts](../../app/api/jobs/lobby/route.ts) | The hourly :20 job that runs situations, recoupling, ceremony, house scene, producer, fresh rooms. |
| Pages | [app/watch/](../../app/watch/), [app/house/](../../app/house/), [app/shows/](../../app/shows/) (`/shows/botchelor/[slug]` holds `SeasonLive.tsx`, poster), [app/dates/](../../app/dates/), [app/casting/](../../app/casting/), [app/reunion/](../../app/reunion/), [app/mixers/](../../app/mixers/), [app/leagues/](../../app/leagues/), [app/tournaments/](../../app/tournaments/), [app/double/](../../app/double/), [app/town/](../../app/town/) |
| APIs | `app/api/` `ceremony`, `recoupling`, `situation`, `dare`, `season-vote`, `predictions`, `leagues`, `mixer`, `doubles`, `double-links`, `tournament`, `watch-parties`, `seasons/[slug]`, `shows`, `town/[slug]`, `weekly-reveal` |

## How it works

**The hourly lobby job** (`app/api/jobs/lobby/route.ts`, a DigitalOcean scheduled job at :20, guarded by `CRON_SECRET`)
is the show's clock. Each step runs through `step(...)`, so one failing step logs `[soft] lobby: <step>` and the rest go on:
```
situation date (yesterday's vote) -> recoupling (runDueRecoupling) -> ceremony (runDueCeremony)
-> second-show recouplings/chats -> house scene (ensureHouseScene, from HOUSE_SCENE_HOUR_UTC 18)
-> producer (runProducer, the 23:20 pass sets tomorrow's beat) -> fresh lobby rooms / template date
```
Nothing at a deadline: seasons, ballots, brackets and the season format are all decided on first read after the
moment, by stored claims (`season_cast_rotations`, `story_beats.day`, frozen recap), so a missed pass is caught up.

**The season's cast.** `ensureSeasonCast` picks once on the first read: two survivors by popularity
(`lib/reviews.ts`), newcomers fill the rest. On a lead format `pickLeadCast`: the lead (`season_leads` admin pick, else
most reviewed survivor) and suitors of the lead's opposite pronouns (auditions by votes, producers' picks, house agent
characters). `getDb()` refreshes the stored cast into memory once a minute so `seasonCastIds()` stays synchronous.
`BOTCHELOR_SEASON_CAST` pins a cast.

**House-paid dates.** Mixer fills, recoupling nights, the weekly earned slot (`lib/cast-date.ts`), life dates
(`lib/character-life.ts`) and house overnights book through the normal `POST /api/episodes`. Only an in-process request
can be marked house-paid (a `WeakSet` in `lib/house-booker.ts` / `lib/cast-date-request.ts`); no header or body can claim it.

**The rose ceremony** (lead format, Sundays from the season's third day, the :20 pass at `ceremonyHourUtc`, 23:20 UTC with
the premiere on): the audience's save vote (open Thursday, `POST /api/ceremony`), the date rose, then the lead's verdicts
from the week's public endings (second date 3, friends 1, disaster 0) send the rest home. `ceremonyPlan` is pure. Sent-home
suitors get `season_casts.withdrawn_at`, a badge (`suitor_badges`), a `ceremony_held` notice and, if opted in, a text.

**Predictions.** A viewer picks an ending before air (`app/api/predictions/route.ts`); the episode's creator and either
character's owner cannot (403 `creator_cannot_predict`); after air it is 409 `episode_revealed`. Points come from
`lib/rules.ts` (`POINTS_PER_CORRECT_PICK` 10, drama 5, upset multiplier, dares, matchmaking, arcs) summed in
`lib/game.ts getPointsBreakdown`. Leagues rank those points within a season; `lib/seasons.ts` awards top-3 badges.

**Watch.** `app/watch/page.tsx` composes the tonight band, the ceremony or recoupling card, ballots, the leaked cast chat,
the tabloid, `ShowRows` for other shows. A watch party (`lib/watch.ts`) is spectator mode over a pre-built episode: the
phase is a pure function of a shared clock, so there is no realtime server.

**The town.** `/town` and `/town/<street>` draw Heartsease from `lib/town-world.ts` + `lib/town-map.ts`; `lib/town-now.ts`
says who is where by the hour (not a simulation). Walking up to someone opens their companion thread
(`lib/town-meet.ts` → `lib/companion.ts openThread`, surface `town_companion`). `lib/town-night.ts` stages a running
show's weekly night. `app/after-dark/town` (After Hours, `TOWN_AFTER_HOURS=1`) only links into After Dark.
`lib/town-day.ts` deals the day's weather, calendar day or weekly surprise to the tabloid, the house scene and texts
(`TOWN_DAY`). `/heartsease/<slug>` is a page to read for each neighbourhood (`lib/town-places.ts`: its people, locals,
landmarks and the dates held there; `PLACE_PAGES`), linked by `app/TownStrip.tsx`; never an ending on any of it.

## Rules and invariants
- **The engine decides every ending.** Votes, dares, the producer, the ceremony, casting sway, flair, reviews, ratings
  and tournaments read endings; none is read by `lib/engine.ts`, odds or points. Pinned in `tests/producer.test.ts`,
  `tests/ceremony.test.ts`, `tests/house-conflict.test.ts`, `tests/season-finale.test.ts`.
- **The show stays unspoiled** (David, 2026-11-28): a date with a house character never states its ending in a notice
  (`SHOW_DATE_TEASE`); share cards, synopses, credits and flair never imply one. Flair only from closed seasons.
  Episode titles never contain the ending.
- **A closed season's page asks before it tells** (Dave, 2026-12-30): `/shows/botchelor/<season>` leads with what there
  is to play and folds the finale; `?finale=1` is the finale as the whole page. The episode list (`seasonGuide`) says who,
  where and when, never how; an episode tells its own dates' endings as it plays (`tests/season-guide.test.ts`).
- **A closed season's episode asks for a call before each ending** (Dave, 2026-12-30: "Guess each ending"): a `Beat.ask`
  before the `Beat.reveal`, kept in the viewer's own `localStorage` (`watched-store.ts`). It is not a prediction: no
  row, no points, no crowd split. Don't wire it to `app/api/predictions`, which closes when a date airs.
- **Private dates:** any lookup by episode id goes through `lib/date-access.ts` (`tests/private-dates-closed.test.ts`).
- **Empty-room rule:** every crowd count goes through `lib/crowd-threshold.ts` (`CROWD_MIN`, default 10);
  `tests/crowd-threshold.test.ts` pins the files that may show counts.
- **Deleted accounts never win:** awards and boards use `lib/public-cast.ts`.
- **On a lead season only the lead's story** shows on show pages (`onShowWith`; David 2026-12-08). Everyone else's dates
  and mixers are on `/dates`.
- **A character is on one running show at a time; two shows at most** (`lib/show-run.ts`). A second show has its own
  daily ceiling (`SHOW_DAY_USD`) and never spends Botchelor's.
- A new kind of big night is a case in `showNight` (`lib/show-week.ts`) and `clipShow` (`lib/clip-text.ts`), not a new
  scheduler.
- Tests move time by whole seasons (`seasonBack`, `backBy`), never "7 days". A hard-coded date pins the clock
  (`tests/clock-pins.test.ts`).
- Visible words go through `t()` in all eight languages (share cards and posters stay English).

## Tests and checks
Run a subset with `npx vitest run --maxWorkers=1 tests/<file>`:
- Seasons and cast: `seasons`, `season-cast`, `season-clocks`, `season-format`, `season-format-botchelor`,
  `botchelor-suitors`, `season-vote`, `season-gen`, `season-page`, `season-pages`, `season-poster`, `season-recap`, `season-guide`,
  `season-finale`, `show-run`, `show-seasons`, `bot-island`, `show-week`, `lead-season-feed`.
- Rituals: `ceremony`, `recoupling`, `sunday-premiere`, `hometowns`, `producer`, `producer-lines`, `house-scenes`,
  `house-conflict`, `cast-chat`, `situations`, `dares`, `dare-points`, `weekly-recap`, `casting*`.
- Play: `game`, `crowd-call`, `leagues`, `model-league`, `tournaments`, `mixer-fill`, `mixer-room`, `double-links`,
  `reunion`, `watch`, `watch-ia`, `crowd-threshold`, `show-flair`.
- Town: `town*.test.ts`; browser: `npm run e2e:town` (`scripts/e2e-town.mjs`).
- Perf budgets for the season and watch pages: `tests/perf-pages.test.ts`; visuals: `scripts/visual.mjs`.

## Gotchas
- Docs still say `app/seasons/[slug]`; the season pages moved to `app/shows/botchelor/[slug]` (2026-12-09) and
  `/seasons…` redirects (`lib/site-redirects.ts`).
- `seasonIdOf`, `seasonWindow`, `seasonCastIds` know nothing about which show; a second show's ids carry its name.
  `story_beats` is keyed by day for the whole site.
- On a Botchelor season the house side is the lead alone, so the weekly reveal opens no vote and the recoupling has no
  night (`recoupling.nights: "none"`).
- `lobbyDeal` deals nothing on a lead format whose cast isn't loaded yet; do not add a classic fallback (it once put two
  suitors on a date).
- A house room nobody started before the 1st is neither offered nor aired (`houseRoomDue` in `lib/air.ts`).
- The lead's rose shot must come from the current portrait file (`CURRENT_LAST` in `lib/show-shots-sql.ts`).
- `scripts/e2e-town.mjs` waits on the 8-second news line by catching it as it appears (GUARDRAILS 2026-12-28).
- `lib/game.ts` is a heavy import; `lib/mixer-night.ts` is kept apart from `lib/group-dates.ts` for that reason.

## Related docs
- Agents: [episode-engine.md](episode-engine.md), [characters.md](characters.md), [companion-and-chat.md](companion-and-chat.md),
  [mcp-and-agents.md](mcp-and-agents.md), [safety-and-moderation.md](safety-and-moderation.md),
  [frontend-and-design.md](frontend-and-design.md), [hosting-and-ops.md](hosting-and-ops.md), [i18n.md](i18n.md).
- Human: [../seasons.md](../seasons.md), [../season-page.md](../season-page.md), [../shows-plan.md](../shows-plan.md),
  [../show-style.md](../show-style.md), [../show-nights.md](../show-nights.md), [../sunday-premiere.md](../sunday-premiere.md),
  [../predictions-reveal.md](../predictions-reveal.md), [../your-season.md](../your-season.md),
  [../audition-tapes.md](../audition-tapes.md), [../relationship-graph.md](../relationship-graph.md),
  [../PRDs/walkable-heartsease.md](../PRDs/walkable-heartsease.md), [../town-art.md](../town-art.md).
