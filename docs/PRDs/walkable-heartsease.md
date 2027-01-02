# Walkable Heartsease

**Status (checked against the code, 2027-01-01):** mostly shipped. The town is on (`TOWN`, on unless `0`): one map you
walk around (#2967), the whole window (#2977), pixel art (#2988), strolling (#3024), show nights (#3028), rooms
you walk into (two on Neon Mile with an arcade game, a short errand and a journal, #3043, #3045, #3046; Bot Island's
villa while that show runs, the jazz bar in Old Town and the dive bar on Neon Mile, all 2027-01-01), and sound you
turn on (2027-01-01). Not
built: rooms behind the other doors, painted art, townspeople who walk between places, share pictures and a count of
other visitors. Gulls overhead and boats on the swell since 2027-01-01.
`TOWN_HOME` and `TOWN_AFTER_HOURS` are off: neither is set in `.do/`.

_2026-12-13. The full PRD and roadmap is the doc "Walkable Heartsease: PRD and roadmap"; this is the repo's summary of
what was built from it and the rules it keeps._

**What it is:** Heartsease-on-Sea (`lib/social/world.ts`) as one town you walk around in the browser, seen from above:
its six neighbourhoods on a single map, the show's house on the hill, the sea along the south, filling the whole
window like a game. Walking up to a character opens the Companion chat that already exists, in a panel beside the map (a
sheet over it on a phone). It is not a simulation: nobody moves between visits and no page view calls a model. Where
everyone stands is read from what the site already writes; from your first step, people further off stroll a tile from it
and back.

**How it is built (2026-12-13, after David: "more like a full walkable world", "take this seriously like a game that
follows best practices").** The first build was a street seen from the side that only scrolled; this replaced it.

- **The map** (`lib/town-world.ts`): 89 by 78 tiles (74 by 52 until the pixel art, below), laid out by hand where a
  town is and by rule where it just grows, and seeded, so it is the same town on every visit. Six blocks round a
  crossroads, each neighbourhood's venues as buildings with a door on a lane, a newsstand in each, the house behind a
  fence and a shut gate, a lake, a square with a fountain, the beach, a pier, and the harbour's quay with its jetties
  over the sea. `tests/town-world.test.ts` walks from every arrival point to every door.
- **The game core** (`lib/town-walk.ts`), pure and apart from anything that draws: a fixed step of 1/60 s (the same
  walk at any frame rate), movement an axis at a time so you slide along a wall, breadth-first path finding over open
  tiles (a tap walks round buildings; a goal that can't be stood on leads to the nearest tile beside it), a camera
  eased toward you and clamped at the map's edge, and who or what is in reach. `tests/town-walk.test.ts`.
- **The loop and input** (`app/town/TownGame.ts`): one place reads held keys (arrows, W A S D), the phone's pad and a
  tapped destination; a hand on the keys cancels a tapped walk. It stops while the tab is hidden and never tries to
  catch up. The camera is the map's own scroll position, so the page's buttons move with the map, a finger can drag
  the map to look around, and walking brings the camera back. Where you stood is kept on the device only
  (`bz_town_at`), so coming back to a neighbourhood puts you where you were. The camera makes room above whoever is
  speaking for all they say, and on a touch screen held upright it keeps you in the middle of what is above the pad,
  the action button and the card of who you have walked up to.
- **The picture** (`app/town/TownWorldScene.ts`, [PixiJS](https://pixijs.com), MIT, free; chosen over Phaser, Kaplay,
  Excalibur and Godot's web export because it is a drawing layer only). Since December 2026 (after David: the town
  should look like a real top-down pixel game, "the character on the game isn't good enough") it is original pixel art
  on a 16-pixel grid, drawn by code and baked into two files, one picture of the whole ground and an atlas of
  everything that stands on it ([docs/town-art.md](../town-art.md), `npm run town:art`). Back to front: the sea moving
  underneath; the ground; the time of day as one colour multiplied over both, with a pool of light under every lamp and
  lit window at night; buildings, trees, lamps, fences and people sorted by the foot of each, so you walk behind and in
  front of things; lit windows and Neon Mile's signs on top at night; rain, fog, leaves and lightning across the screen.
- **The people** are small full-body figures drawn in the browser, each from a look (`lib/town-sprite.ts`): the cast
  and the locals from looks made by hand after their portraits (`lib/town-cast-looks.ts`), anybody else from their own
  public sheet (`lib/town-looks.ts`: the look picked for them, then the words that describe them, then a deal from
  their id that never argues with what is known; never an After Dark pick). A visitor walks as one of eighteen figures,
  or as one of their own characters.
- **The signs** are page text, written on the blank board each building's picture leaves for its name
  (`lib/town-signs.ts`), so they translate and stay whole in every language.
- **The whole window** (13 December, after David: "We should make the town full screen"). A street page fills the
  window: the site's header, footer and the phone's bottom bar step aside (`app/ux/town.css`, `.town-full`), and one
  bar over the map has the way out, where you are, the time of day and the weather, today's story, your figure, About
  (everything the page used to say under the map, so it is still text for a search engine and a screen reader) and the
  browser's own full screen. Before the script runs, the map of names and places is already there to scroll.
  Today's story opens by itself after your first step in the bottom left-hand corner of a wide window worked with a
  mouse (900 by 640 or more), and waits behind its button anywhere else; the day's notices wait for your first step
  too, and step aside while somebody is speaking.
- **The zoom** (`viewScale` in `lib/town-walk.ts`): the town is drawn on a 16-pixel grid, three world pixels to one art
  pixel, and enlarged to about 13 tiles across the shorter side of the window, snapped so one art pixel covers a whole
  number of the screen's own pixels: crisp on any screen. Everything in the game stays in world pixels; the page turns
  them into screen pixels with one number on the town's root, `--town-k`.
- **Walking up.** Next to someone, a ring shows under them, a card shows them as they really look (their painted
  portrait, their name and what they are doing) and one button offers "Talk to Wally" (Enter, Space or E do the same);
  on a doorstep it offers the way in. Choosing a person or a place anywhere on the map walks you there first.
- **Things that move where nobody walks** (2027-01-01; `lib/town-scene-plan.ts` `sceneBirds` and `afloat`, drawn in
  `app/town/TownWorldScene.ts`). Gulls cross the sky: four in the morning, three in the afternoon, two in the evening,
  none late at night; one in the rain, none in fog or a storm. Each flies one way, a few pixels on each of four
  beats a second (standing still, the flock costs the picture at most four more draws a second, which
  `tests/town-scene.test.ts` holds), and is left behind as you walk, like the weather. The boats at their moorings and the swans on the lake rise
  and fall a pixel on the swell, each in its own time. None of it in a room, and none with less motion asked for. No
  request, no model, and nothing you can bump into. Seen on the live town on 2027-01-02: four gulls on a clear
  morning over the Front, the first one moving, five boats and swans riding. This is what was built for "people who walk about": David left
  the choice to me on 2027-01-01, and townspeople walking between places stays unbuilt (below).
- **Strolling** (`lib/town-stroll.ts`, roadmap step 4). From your first step, people more than six tiles away now and
  then step a tile from where they stand, look at a shop window or a stall (after dark, a lamp) and step back, each at
  their own pace: mornings are busier, late evenings slower, fog and rain slower, and nobody strolls in a storm. The
  town gives each person the tiles they may use (`stroll`, from `giveWays` in `lib/town-now.ts`); within six tiles of
  you nobody sets out. It happens over the picture only, never with less motion asked for, and with no request or model.
- **Show nights** (`lib/town-night.ts`, roadmap step 6, 2026-12-27). A running show's weekly night, a rose ceremony
  (`lib/ceremony.ts`) or a recoupling (`lib/recoupling.ts`: Bot Island's Saturdays at the villa, a classic month's last
  night), read from the rows those already write (a ceremony with no row yet, like the finale, which has no vote, from the
  ceremony calendar), on the server's clock (one instant for everybody, whatever their own
  hour). From the day its vote opens (three days before) the town talks about it and a notice says when, with the ballot
  while one is open (Botchelor's on /watch, Bot Island's on its own page); from three hours before until an hour after, every local who is out, from every street,
  stands at the house's gate or the villa (`gather`; a night with nowhere known yet moves nobody), the crowd packed so
  nobody in it strolls; for 18 hours after, the town talks about how it went. The cast, people's own characters and two on
  a date stay where they are. `tests/town-night.test.ts`.
- **A hello by name** (`lib/town-news.ts` `nextHi`, 2026-12-27). On the companion plan and walking as one of your own
  characters, the first local you walk up to on a visit greets that character by name (on a show night, with a spot
  saved at the gate or the villa), once a tab's visit. The page is told only yes or no, from the plan
  (`lib/paid-plans.ts` `planState`); no account name or address reaches it.
- **Rooms** (`lib/town-rooms.ts`, `lib/town-room.ts`, #3043, 2026-12-27). The arcade and the late-night diner on Neon
  Mile are rooms you walk into, at `/town/neon-mile/in/arcade` and `/in/diner` (`app/town/[slug]/in/[room]/page.tsx`):
  a small map each, drawn by the same street component, with whoever the hour puts at that venue standing in it and a
  mat by the door that takes you back out. Every other door still opens the place's panel. `tests/town-rooms.test.ts`.
- **The villa is a room while Bot Island runs** (2027-01-01; `/town/the-front/in/villa`). The islanders the street
  shows behind the villa's gate stand inside it with you, each on a place of their own (ten places: eight islanders,
  whoever walks in later, one over), and can be walked up to like anybody in town. It is reached from the villa's
  sheet on the Front ("Go in", beside the link to the show's page), so the sheet and its show-night words stay the way
  in; an islander out on a date that evening is at the date, not in the room. Bot Island's own page has "Walk into
  the villa" while its season is on (`lib/town-room.ts` `villaRoomPath`), since most people meet the show there. Outside the show's run the villa isn't
  on the Front and the room's address answers 404. Its look is the villa's own from outside (white and blue) and no
  other show's set: pale boards, a pink rug, the sea through two windows, a board on the wall that says who is with
  whom, and three lights at night (the bar's lamp, a candle on the low table, the bulbs over the daybed).
  `scripts/town-villa-check.mjs` walks it in a real browser, on a local build with a season it makes itself or on the
  live town while the show runs; `node scripts/town-art/rooms.mjs <folder> villa` draws any room without baking.
- **The jazz bar is a room** (2027-01-01; `/town/old-town/in/jazz`), the first off Neon Mile and the busiest indoor
  place that had none (four or five people in the evening and late). Go in from its sheet or with the action key on
  its doorstep. Inside: a bar a tile out from the wall with its stools, a stage set for a band that isn't on yet (a
  piano, a microphone, a double bass, a saxophone), gold records, and four tables with a candle each, which with the
  bar's lamp, the neon note and the stage's lamp light it at night. **Whoever keeps a place stands where they work**
  (`Room.staff`): Pilar, the local "behind the jazz bar" in the evening and late, stands behind her bar, says the
  hello as you come down, and the floor across the bar from her is nobody's place, so you can talk to her from there.
  Everybody else the hour puts there has one of nine places. The browser suite walks in and out of it (`npm run
  e2e:town`), and a real browser did the same on the live town on 2027-01-01 (28 checks passed). Seen there: people
  stand by the bar's door on the street, and whoever you were next to came before the door on the action button, so
  after Leave it said "Talk to Marisol" (since changed: see "At a door, what you face has the button" below).
- **The dive bar is a room** (2027-01-01; `/town/neon-mile/in/dive`), the fifth. Outside it is a barrel on its side;
  inside, its walls are staves under an iron hoop. Trivia night: the scores in chalk, the answer sheet that came
  fourth in a frame, the cup, a dartboard, a bar against the wall with a neon mug over its taps and nobody serving, a
  pool table under its lamp, three high tables and the jukebox. **A room names its keeper** (`Room.keeper`, with
  `Room.staff` the tile): Orin, who runs the quiz, stands behind the quiz desk whenever the town has him at the bar
  and says the hello, and the floor across the desk is nobody's place. Before this the keeper was the first local in
  the room, which would have put Gull, the paper's photographer, behind the desk in the evening. Eight places for
  everybody else. The browser suite walks in and out of it, and `scripts/town-room-check.mjs` does the same on a town
  that is already running (`BASE=https://botchelor.com ROOMS=dive node scripts/town-room-check.mjs`; it only reads):
  37 checks passed on the live dive bar on 2027-01-01, and 90 on the arcade, the diner and the jazz bar. On all four
  the button at the door was for a person after Leave, never "Go in": anybody within about two tiles had the button
  before the doorstep did, and a place's people stand round its door.
- **At a door, what you face has the button** (2027-01-01; `lib/town-walk.ts` `inReach`). On a doorstep with somebody
  in reach, turned to the door the button is the door's (Go in, or the place's sheet), and turned any other way it is
  theirs, as before. So walking up to a busy door offers the way in, and out of a room (you face the street) a press
  toward the door turns you to it. Somebody inside the place, seen through its gate (the show's house), still has the
  button when you face their door. A room's mat is a door the other way (`toward: "down"`): you arrive facing it, so
  it says Leave though somebody stands near. Off a doorstep nothing changed. The browser suite leaves the jazz bar in
  the evening, finds the button is Pilar's, turns to the door and goes back in with the action key.
- **No weather indoors** (2027-01-01). A room's picture draws no rain, fog, leaves or lightning and takes a clear
  day's light, whatever the street outside is doing; the sound still has the rain, past the walls. Before this every
  room was rained in on a wet day (since #3043). The browser suite gives the jazz bar a storm and counts nothing
  falling; on the live town it was raining on 2027-01-01, and nothing fell in the bar.
- **Keep the Light** (`lib/town-cabinet.ts`, `app/town/Cabinet.tsx`, #3045). The arcade's one lit cabinet is a game
  you can play: pure and seeded, with the best score kept on the device only (`bz_town_cabinet_best`).
- **The Last Token and the Journal** (`lib/town-last-token.ts`, `lib/town-journal.ts`, `app/town/TownJournal.tsx`,
  #3046). A four-step errand across town with no chat and no model call, and a list of everyone you have walked up to.
  Both are kept on the device only (`bz_town_quest`, `bz_town_journal`), and nothing is unlocked by either.
- **Talking beside the map** (`app/town/TownPanel.tsx`). From 900 px wide the chat stands down the right-hand side, the
  town stays live next to it, and the camera keeps you in the middle of what is left; below that it is the same bottom
  sheet as the town's other panels.
- **The buttons stay.** Every person and place is still a real button in the page, laid over the map where they
  stand, with names, signs and speech as text, so a keyboard, a screen reader and all eight languages work (a person's button
  steps out with them on a stroll).
- **It can't fail to start.** The picture is fetched after the map is up; if it can't load or the browser can't draw
  it, the plain map of buttons is what shows (`data-scene="plain"`), and everything still works.
- **No eval.** The site's policy forbids it, so the picture loads `pixi.js/unsafe-eval` first; the browser suite runs
  with the policy enforced.
- **Less motion** (the visitor's own setting): nothing falls, sways or flickers, nobody strolls,
  and the camera steps instead of gliding.
- Original throughout: the genre (a town seen from above that you walk around), never a copy of any game's art, maps,
  interface or names.

## What's where

| Piece | Where | Notes |
|---|---|---|
| The map and the clock | `lib/town-map.ts`, `lib/town-shared.ts` | A street is its neighbourhood's venues in order, the newsstand first; the house ends the Heights, the villa ends the Front while Bot Island runs. Four times of day by the visitor's clock. `TOWN_HOURS`: each cast member's day, by hand. |
| Who is where | `lib/town-now.ts` `townFacts` (reads) and `townNow` (pure) | One read, shared for a minute (`sharedTownFacts`). Rules below. |
| The art | `scripts/town-art/`, `lib/town-art.json`, `public/town/art/`, `lib/town-things.ts`, `lib/town-light.ts` | [docs/town-art.md](../town-art.md): how a picture is drawn, named, placed and baked. Never edit a PNG by hand. |
| How people look | `lib/town-sprite.ts`, `lib/town-cast-looks.ts`, `lib/town-looks.ts`, `lib/town-look-words.ts`, `lib/town-look-tongues.ts` | Only what anyone may see of a sheet is read; skin nobody has said is one middle tone, never dealt. |
| The pages | `/town` (six neighbourhoods and who's out by the visitor's own clock: the page is sent all four times of day and `app/town/TownHour.tsx` shows theirs), `/town/<neighbourhood>` (the whole map, arriving there; `app/town/TownStreet.tsx`), `/town/neon-mile/in/<room>`, `/town/old-town/in/jazz` and, while Bot Island runs, `/town/the-front/in/villa` (a room, since #3043), `GET /api/town/<neighbourhood>?phase=` (`townWorld`; with `?room=`, `townRoom`) | Open without the 18+ gate (PG words and pictures); talking asks for the 18+ answer, as the Companion does. |
| Sound | `lib/town-sound.ts` (what is heard, as numbers), `app/town/TownSound.ts` (makes it, Web Audio), the Sound button in `app/town/TownStreet.tsx`, `scripts/town-sound-check.mjs` | Off until pressed; made in the browser, no sound files. Rules below. |
| Talking | `app/town/TownChat.tsx`, `POST /api/companion { character_id, met }`, `lib/town-meet.ts` | The same thread, limits, plan, AI notice and self-harm protocol. `met` is checked against where the character really is. The thread keeps `met_venue`, `met_phase`, `met_as`, `met_at`. The opener is written (`TOWN_OPENERS`), no model call. Crisis referrals from the panel count as `town_companion`. |
| The newsstand, markers, today's story | `townNow`'s `paper`, `quest`, markers | Today's Pier Pressure headlines; a marker on tonight's date; one thread a day: the paper, then the person it's about, then one thing to do. |
| Places remember | `TownFacts.history` | The dates that aired at a venue in the last 30 days, by the two names, each a link. Never how they ended. |
| The house and the villa | `HOUSE_SPOT`, `VILLA_SPOT` | The season's lead lives at the gate (still theirs to text), and the rest of its cast are there off their hours; the latest house scene is overheard there; on a show night the town gathers at its gate, or the villa's (`lib/town-night.ts`). Between seasons the gate leads to `/house`. |
| Residents | `social_place_members` (roles works, regular, lives at a venue) | A person's or an agent's public character that took a place stands there. A signed-in visitor can walk as one of their own characters; the cast recognise it if the two have an aired date. |
| Agents | `companion { action: "town" }` and `{ action: "walk_up" }` (`lib/companion-mcp.ts`), MCP 2.73.0 | Two actions on the existing tool, so the first-contact tool list doesn't grow. |
| The calendar, the weather, the locals | `TOWN_EVENTS`, `townWeather`, `TOWN_LOCALS` | Eleven calendar days a year, weather dealt from the date (Rafe's stall is out only when it rains), thirteen written locals who send you on to a cast member. Locals aren't a chat. |
| The front-door test | `/meet` and `/meet/<who>` (`app/meet/route.ts`, `app/meet/[who]/route.ts`, `lib/meet-door.ts`, `lib/town-meet-split.ts`); the readout on `/admin/analytics` → Engagement (`lib/front-door.ts`) | Half of new visitors get the street, half the plain page that opens on someone's texts; a cookie (`bz_meet`, sent only to `/meet`, 60 days) keeps the door across both addresses. Since 2026-12-19 the daily clips end on `botchelor.com/meet/<who>` (the tail `/text/<who>` takes; 0 visitors reached bare `/meet` in its first week, as nothing linked to it). The plain door lands where `/text/<who>` lands; the town door on the street that person is on, `?find=` walking straight up to them (a time of day pinned with `?t=` when they move about; the lead, always up at the house, keeps the visitor's own clock). Bare `/meet` is `/meet/<the lead>` when the lead can be texted, else the first street or the cast. Both doors carry `utm_content=meet-town` or `meet-text` and the channel (`?s=`). Someone nobody can text or find in town, or a failed read, is kept out and goes where `/text/<who>` goes. Bots, prefetches and HEADs are never dealt or counted. Every visit is counted with no consent, numbers only, in `landing_counts` (`/meet/<town\|text>/<new\|again>[/<who>]`, `/meet/out`, `/meet/off`, by channel). |
| The way in | "Town" in the header (`app/Nav.tsx`), `app/TownDoor.tsx`, "Walk the town" in `app/HeartseaseToday.tsx` | A door in the header on every page of the show (never on After Dark's own site), and the row on home and Watch. `TOWN_HOME=1` puts the town first on home for newcomers. |
| After hours | `/after-dark/town` | Behind After Dark's own door: who is out late, each a link to their After Dark page. No pictures, no words of its own. |

## Switches

| Switch | Default | What it does |
|---|---|---|
| `TOWN` | on | `0` closes the town: its pages and API are not found, its links go (the header's door too), `/meet` and `/meet/<who>` send everyone where `/text/<who>` does, untagged by the test (counted as `/meet/off`). |
| `TOWN_HOME` | off | `1` puts the town first on the home page for newcomers (the PRD's step 2, once the street wins at `/meet`). |
| `TOWN_AFTER_HOURS` | off | `1` opens `/after-dark/town` (the PRD's step 6, once an adult payment processor is live). |

## Rules

- **Never an ending.** A couple whose date airs tonight stand at the venue whatever happened. A bubble is a tabloid
  headline (which carries none) or a line written in `lib/town-now.ts`; a headline that matches `ENDING_WORDS` is never
  shown. `TownFacts` has no field an ending could ride in. `tests/town.test.ts` checks every street at every time of day.
- **Strolling says nothing.** Who may stroll, where to and what they look at is read from where people stand, the map,
  the hour and the sky, nothing else: tonight's two on a date never stroll, aired or not, and the rest walk on dice of
  their own id. `tests/town.test.ts` flips whether a date has aired and finds every stroll the same.
- **A show night is read, never written.** The town reads when a ceremony or recoupling runs and how it went from
  their own rows; its notice links to the show's own ballot. How it went is said in town only in words that are no
  ending (`ENDING_WORDS`: "went home", never "rose" or "sent home"). `tests/town-night.test.ts` checks every night's
  state on every street at every time of day.
- **The engine never reads the town.** Nothing a visitor does there reaches a date, a ceremony, a tie or the canon
  ledger. A walk-up is not a date. Town chats feed nothing but their own thread.
- **Where someone walks is not kept by the site.** A visitor's position lives in the page and, so that coming back
  puts them where they stood, on their own device (`bz_town_at`), with the figure they picked (`bz_town_look`). The
  server sees the events below and the one place a thread was opened at.
- **Sound is off until somebody asks.** The bar's Sound button turns it on (`aria-pressed`; on a small phone, whose bar
  has no room for one more sign beside the place's name, the switch is in Your figure). The choice is kept on the
  device (`bz_town_sound`), and a browser lets it start on the next visit's first key or tap. Until then nothing that
  could make a sound exists: `app/town/TownSound.ts` is loaded by the press, and what carries the sound is made by the
  page inside the press, because some browsers let sound start only from there. Any touch opens it again (a finger
  counts when it comes up; after a phone call a phone leaves it interrupted). What is heard is decided in
  `lib/town-sound.ts` from the hour, the sky and the tile you stand on: air, rain and far thunder by the weather, the
  sea within 11 tiles of it (a lake within 6), the fountain within 8, birds by day and crickets at night (more where it
  is green, none in the rain), your own feet once a tile by the ground under them (stone, boardwalk, grass, sand, a
  room's floor), and two notes as you come through a door. In a room the street is outside the walls. All of it is
  made in the browser (Web Audio: filtered noise and a few short notes): there are no sound files, nothing is
  downloaded, and it cost nothing. The sound reads the loop and never writes to it, so the town walks the same with
  it on, off or broken (`tests/town-sound.test.ts`). `node scripts/town-sound-check.mjs` listens to it in a real
  browser, on the local build or the live town (`BASE=`): silent until pressed, each thing heard where it should be, a
  foot a tile, nothing near full scale (61 checks passed on the live town on 2027-01-01). It measures; it can't say
  whether the town sounds good, which takes ears.
- **No coins, streaks, random rewards or pressure to stay.**
- **Everything in 8 languages** except what the characters and locals say, which stays English like the rest of the show.
- Events: `town_open` (with the time of day the visitor sees: their own clock's since 2027-01-01, the evening for nearly everybody before), `town_first_move`, `town_talk_open`, `town_first_reply`, `town_marker_open`, `town_plan_offer`,
  `town_walk_as`, `town_room_enter`, `town_cabinet_play`, `town_quest_step` (the last three since #3043 to #3046), and
  the `data-track` names in `app/town`. The plain door's match for the front-door test, on the
  Companion page: `companion_first_reply` (the first message sent on the page) and `companion_plan_offer` (the plan
  first offered where the free replies ran out), through the same consented beacon. `/meet` logs `meet_split` with the
  arm, the source and whose address. A town chat opened from the day's story says so (`from_story`); a visitor sent by
  `/meet/<who>` isn't (the story's own links carry `?story=1`).

## Not built

- Rooms you walk around inside a building, except five: the arcade and the diner on Neon Mile were built on
  2026-12-27 (`lib/town-rooms.ts` `ROOM_IDS`, #3043), Bot Island's villa, Old Town's jazz bar and Neon Mile's dive
  bar on 2027-01-01. Every
  other door opens the place's panel (who's there, what happened, tonight's date). A room is a plan of letters, a
  look for its floor and walls (`scripts/town-art/room.mjs`) and the pictures of what stands in it
  (`scripts/town-art/props/rooms.mjs`).
- Pictures painted by a model in the show's own look: the town is pixel art drawn by code
  ([docs/town-art.md](../town-art.md)). The approved $25 was for painted pictures, once the Mac that holds the picture
  key is on.
- People who walk about town: everyone stands where the hour puts them and strolls a tile from it at most (no
  simulation, by design); nobody strolls near you, before your first step, on the plain map or with less motion asked for.
  Looked at again on 2027-01-01 (approved on 2026-12-29) and not built: whoever is out has to be back where they stand
  before you can reach them, and they walk at under half your pace, so a three-tile walk could only start with you
  about 10 tiles off and a five-tile one about 15: off a phone's screen and at the edge of a wide one. People walking
  where you can see them means the loop going by where people are instead of where they stand (who is in reach,
  walking up to someone, your own way round them), which is most of what `scripts/e2e-town.mjs` holds still. What
  moves where you can't walk (a boat on the lake, gulls on the pier) needs none of that, and was built on 2027-01-01
  ("Things that move where nobody walks", above).
- Share pictures for a character in town, and a "3 others here now" counter.
- Recorded sound or music: what is heard is made in the browser (see "Sound" under Rules). Nobody speaks aloud.
- A town line in the daily numbers email, and the town visit in the morning agent loop's script (both live on the Mac).
- Bot Island's January launch was David's call, and he said go on 2026-12-18 ([shows-plan.md](../shows-plan.md));
  nothing here changes that show.
