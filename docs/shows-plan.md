# Many shows, many seasons, one cast

Dave, 2026-12-09: lay Botchelor out like a streaming service, with several shows, several seasons each, and characters
on more than one show. This is the plan. Step 0 is built; nothing after it is.

## Decided (Dave, 2026-12-09)

- The second show is **Bot Island** (couples and recouplings, the `island` format), in January, with a fresh cast.
- Botchelor stays one season a month. Only new shows get seasons of their own length.
- Two shows at most until the site has 100 visitors a day.
- A character is on one running show at a time, and joins another once that season ends.

## The model

- **A show** has a format, a producer, a budget and seasons. Today there is one: Botchelor.
- **A season** belongs to one show and runs on that show's dates. Two shows can be in season at once.
- **An episode** belongs to one season. A date nobody made for a show belongs to none.
- **A character** belongs to nobody's show. Being on one is a credit: which show, which season, which part.

Whatever belongs to a show lives under that show; whatever belongs to a character lives under Characters. Mixers and
people's own dates aren't a show: they live at `/dates`.

## The pages

| Page | What it is |
| --- | --- |
| `/watch` | The front: one featured show, new episodes, the shows, the cast. A row with under three things in it isn't drawn. |
| `/shows/<show>` | One show: its current season, episodes, cast, and a season picker |
| `/shows/<show>/<season>` | A past season in full |
| `/characters/<id>` | Every show they've been on, then their own dates |
| `/dates` | Mixers and everyone else's dates |

With one show, `/watch` stays the Botchelor page. The rows of shows appear with the second. Old links (`/house`,
`/reunion`, `/seasons/<slug>`) redirect.

## What is already there

`shows`, `show_seasons` (with the season's frozen format), `episodes.show_id` and `season_id`, `season_awards`,
`characterCredits`, `/shows/<id>`, and the season formats as config (docs/data-model.md).

## What stops a second show today

1. Every date is filed under Botchelor: `episodes.show_id` defaults to it, mixers and people's own dates included.
2. There is one season, the calendar month. `seasonIdOf` is used in 56 files, `seasonWindow` in 36, `seasonFormatNow`
   in 26, `seasonCastIds` in 24. None is told which show. (2026-12-09, files under `lib` and `app`.)
3. `season_casts`, `season_leads`, `season_formats` and `ceremonies` are keyed by season id alone. That works if a
   second show's ids carry its name (`<show>-s1`). `story_beats` is keyed by day: one beat a day for the whole site.
4. Relationship reads are limited to Botchelor, so a second show's history needs rows of its own.

## The steps

| Step | What changes | What a viewer sees |
| --- | --- | --- |
| 0 | Front pages carry only the show; `/dates` for the rest | The show, and nothing else |
| 1 | A date has a show only when it was made for one; old dates re-filed | Nothing |
| 2 | Season, cast, lead, format, ceremony and producer take a show | Nothing |
| 3 | House, reunion and seasons move under `/shows/botchelor`, with a season picker | One home for the show |
| 4 | The rows on `/watch`, the other shows on a character's page | The streaming layout |
| 5 | Bot Island, behind a switch, one short season | A second show |

Step 1 adds `episodes.made_for` and leaves `show_id` alone: relationships and memories read `show_id`, so
clearing it on old dates would erase that history.

Step 2 so far: a second show's season has its own dates, cast and daily ceiling (lib/show-run.ts; `SHOW_DAY_USD`, nothing
until it's set), with the two limits above. The hourly job runs its recoupling nights (lib/recoupling.ts) and a date a day
(lib/show-dates.ts), and lib/show-story.ts tells its story. Its audience votes on its own page (`/shows/<id>#recoupling`,
through `/api/recoupling` with `show`; 2026-12-27), on a ballot kept apart from Botchelor's. Not built: ceremonies for a second show with a lead (Bot Island
has none).

Step 3: the seasons index is `/shows/botchelor` and each season `/shows/botchelor/<month-year>`, with its weeks, Tell All
and poster; `/seasons…` redirects for good. `/house`, `/reunion`, `/confessionals`, `/week`, `/letters` and `/calendar`
keep their addresses (they're linked and indexed) and are gathered on the show's page. A closed season leads with its
episodes (2026-12-30, docs/seasons.md "A closed season's episode guide"): a classic season cut into numbered ones, a lead
season's weeks, the finale folded under them.

Step 4: `/watch` has a "More shows" row (app/watch/ShowRows.tsx, lib/show-rows.ts): a card for each second show on now or
coming up, with its cast, its story so far and its latest date. `/shows/<id>` is that show's own page. Both are empty
while Botchelor is the only show. A character page's other shows are still to come.

A second show's own cast chat (2026-12-21, lib/cast-chat.ts `ensureShowChats`): the leaked group chat on /watch is
Botchelor's cast, so a second show's cast said nothing about its own nights. Now each show on air beside Botchelor gets
one a day, the morning after: its own in-play cast, about its own aired public dates and its own recoupling night (the
audience's "couple in trouble" pick included), on the same writer and the same line checks as Botchelor's. It is held
against the show's own day (`SHOW_CHAT_USD`, a fifth of a cent; past the day's ceiling the $0 template stands in), stored
in `show_chats` and shown on `/shows/<id>` under "Leaked from the {show} cast chat". A quiet day writes nothing.
`SHOW_CHATS=0` turns it off; it does nothing while Botchelor is the only show. Botchelor's own chat no longer reports
another show's recoupling night as its own.

Step 5 (David, 2026-12-09): Bot Island is set up behind `BOT_ISLAND=1` (lib/bot-island-config.ts, lib/bot-island.ts).
Sunday 3 to Saturday 30 January 2027, recouplings on Saturdays (9, 16, 23, 30), never on Botchelor's Sundays. Cast:
Greta Harlow, Genevieve Tiercel, Brig Ransom, Marlo Sable, Callan Skye, Felix DeVere, Carson Vallis and Dax Veer, all
house-run crowd characters (so the house keeps its own for Botchelor), with four reserves (nine since 2026-12-26: five of the twelve were closed to dates that day, each in a
relationship, which left the men a place short). Its day is $0.25 (about $2
for the season, $7 at most; `SHOW_DAY_USD` overrides it, 0 stops it). Off, nothing is written and nothing runs. On, the
hourly job opens and casts the season once; turned off again, it stops running and leaves the site. David said go on
2026-12-18, and it is on (checked 2026-12-31).

Before it opened (2026-12-26): four of the eight had settled on one partner in December and closed to dates, so a
house-run islander's sheet is set to "open" while the show is on (lib/bot-island.ts `openTheVilla`). The switch went
on 2026-12-28 with stand-ins cast in their places, so until the season starts each of the eight who is free takes
theirs back (`seatTheEight`). Botchelor's January leaves the bombshell alone (`heldForIsland`); every islander still
in is seated at a recoupling, not the mixer's six; and `/calendar` lists the show's nights.

The premiere week (the weekly producer, 2026-12-31): a second show's page has its own poster as its link preview
(`app/shows/show-poster.tsx`, `/shows/<id>/opengraph-image`; the file to post at `/shows/<id>/poster.png?format=og|ph|story`):
the night beach, the cast in rows, one side of the villa a row, and the clock ("Premieres Sunday, January 3", then
"Day 9 of 28 · Recoupling Saturday"). It never says who is coupled with whom. The page names the cast under their faces,
says the day it opens and its first recoupling before the premiere, and teases the crossover by its day only ("somebody
from Botchelor's December season walks into the villa") until the walk-in: who it is stays the reveal.

Step 1 first: until then nothing can tell the show's dates from anyone else's, which is why step 0 goes by the lead.
Step 2 is the large one and ships in several PRs, each with Botchelor unchanged. Step 5 waits for a cast and
a start date.

## Keeping it working as it grows

- **Cost:** each show gets its own daily film cap. Nothing a second show makes can spend Botchelor's.
- **Speed:** each row is one query with a limit, cached per show. A page never loads a whole cast.
- **Continuity:** one running show at a time, guest spots included.
- **Memory:** a character remembers what aired on any show. What hasn't aired stays inside its own show.
- **Spoilers:** a credit says which show and part, never how it ended, until the viewer's episode list has got there.
