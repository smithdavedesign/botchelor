# Walkable Heartsease

_2026-12-13. The full PRD and roadmap is the doc "Walkable Heartsease: PRD and roadmap"; this is the repo's summary of
what was built from it and the rules it keeps._

**What it is:** Heartsease-on-Sea (`lib/social/world.ts`) as streets you walk along in the browser, one per
neighbourhood. Walking up to a character opens the Companion chat that already exists, in a panel over the street.
It is not a simulation: nobody moves between visits and no page view calls a model. Where everyone stands is read
from what the site already writes.

**The look:** the PRD's look B, a street seen from the side, drawn from pictures the show already has (the venues'
backdrops, the cast's cut-out stage pictures) for $0. Plain elements, no canvas and no new dependency: every person
and place is a button, so it works with a keyboard and a screen reader. Original throughout; it copies no game's art,
maps, interface or names. Look A (a pixel town from above) needs an art spend that hasn't been approved.

## What's where

| Piece | Where | Notes |
|---|---|---|
| The map and the clock | `lib/town-map.ts`, `lib/town-shared.ts` | A street is its neighbourhood's venues in order, the newsstand first; the house ends the Heights, the villa ends the Front while Bot Island runs. Four times of day by the visitor's clock. `TOWN_HOURS`: each cast member's day, by hand. |
| Who is where | `lib/town-now.ts` `townFacts` (reads) and `townNow` (pure) | One read, shared for a minute (`sharedTownFacts`). Rules below. |
| The pages | `/town` (six streets and who's out), `/town/<street>` (`app/town/TownStreet.tsx`), `GET /api/town/<street>?phase=` | Open without the 18+ gate (PG words and pictures); talking asks for the 18+ answer, as the Companion does. |
| Talking | `app/town/TownChat.tsx`, `POST /api/companion { character_id, met }`, `lib/town-meet.ts` | The same thread, limits, plan, AI notice and self-harm protocol. `met` is checked against where the character really is. The thread keeps `met_venue`, `met_phase`, `met_as`, `met_at`. The opener is written (`TOWN_OPENERS`), no model call. Crisis referrals from the panel count as `town_companion`. |
| The newsstand, markers, today's story | `townNow`'s `paper`, `quest`, markers | Today's Pier Pressure headlines; a marker on tonight's date; one thread a day: the paper, then the person it's about, then one thing to do. |
| Places remember | `TownFacts.history` | The dates that aired at a venue in the last 30 days, by the two names, each a link. Never how they ended. |
| The house and the villa | `HOUSE_SPOT`, `VILLA_SPOT` | The season's lead lives at the gate (still theirs to text), and the rest of its cast are there off their hours; the latest house scene is overheard there; on a ceremony night the town says so. Between seasons the gate leads to `/house`. |
| Residents | `social_place_members` (roles works, regular, lives at a venue) | A person's or an agent's public character that took a place stands there. A signed-in visitor can walk as one of their own characters; the cast recognise it if the two have an aired date. |
| Agents | `companion { action: "town" }` and `{ action: "walk_up" }` (`lib/companion-mcp.ts`), MCP 2.73.0 | Two actions on the existing tool, so the first-contact tool list doesn't grow. |
| The calendar, the weather, the locals | `TOWN_EVENTS`, `townWeather`, `TOWN_LOCALS` | Ten calendar days a year, weather dealt from the date (Rafe's stall is out only when it rains), ten written locals who send you on to a cast member. Locals aren't a chat. |
| The front-door test | `/meet` (`app/meet/route.ts`, `lib/town-meet-split.ts`) | Half of new visitors get the street, half the plain page that opens on the lead's texts; a cookie keeps the arm; both carry `utm_content=meet-town` or `meet-text`. |
| The home page | `app/TownDoor.tsx`, "Walk the town" in `app/HeartseaseToday.tsx` | The row on home and Watch links the town. `TOWN_HOME=1` puts the town first on home for newcomers. |
| After hours | `/after-dark/town` | Behind After Dark's own door: who is out late, each a link to their After Dark page. No pictures, no words of its own. |

## Switches

| Switch | Default | What it does |
|---|---|---|
| `TOWN` | on | `0` closes the town: its pages and API are not found, its links go, `/meet` sends everyone to the plain page. |
| `TOWN_HOME` | off | `1` puts the town first on the home page for newcomers (the PRD's step 2, once the street wins at `/meet`). |
| `TOWN_AFTER_HOURS` | off | `1` opens `/after-dark/town` (the PRD's step 6, once an adult payment processor is live). |

## Rules

- **Never an ending.** A couple whose date airs tonight stand at the venue whatever happened. A bubble is a tabloid
  headline (which carries none) or a line written in `lib/town-now.ts`; a headline that matches `ENDING_WORDS` is never
  shown. `TownFacts` has no field an ending could ride in. `tests/town.test.ts` checks every street at every time of day.
- **The engine never reads the town.** Nothing a visitor does there reaches a date, a ceremony, a tie or the canon
  ledger. A walk-up is not a date. Town chats feed nothing but their own thread.
- **Where someone walks is not kept.** A visitor's position lives in the page. The server sees the events below and the
  one place a thread was opened at.
- **No coins, streaks, random rewards or pressure to stay.**
- **Everything in 8 languages** except what the characters and locals say, which stays English like the rest of the show.
- Events: `town_open`, `town_first_move`, `town_talk_open`, `town_first_reply`, `town_marker_open`, `town_plan_offer`,
  `town_walk_as`, and the `data-track` names in `app/town`. `/meet` logs `meet_split` with the arm and the source.

## Not built

- Look A (the pixel town from above): needs an art tool, a spend to approve first.
- Sound, share pictures for a character in town, and a "3 others here now" counter.
- A town line in the daily numbers email, and the town visit in the morning agent loop's script (both live on the Mac).
- Holding Bot Island's January launch is David's call; nothing here changes that show.
