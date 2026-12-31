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
| In the tabloid | `lib/tabloid.ts` `today`, story kind `town-day` | A calendar day, a surprise or a sea fog becomes a story right after Spotted: a local is quoted by name (`townSourceFor`), a house character between shows saw it, and the one action is a text to them. Gull is named as the photographer in Spotted. |
| In the house and in texts | `lib/house-scenes.ts` `SceneFacts.town`, `lib/town-talk.ts` | The daily scene's writer is told what's outside as colour. A house character's texts carry the day after their three town lines. |

Still to come in phase 2: the day in date prompts and winter dates indoors, the missing locals, the town strip, a page
per place and landmarks.

## Rules

- **Never an ending.** No world surface says how a date ended: Spotted stories and Swoon captions say who and where and
  point at the episode. `ENDING_WORDS` and the tests hold every template to it. The engine never reads any of this.
- **One action per story.** Every story, post and title ends on one link: watch the date, text the person, or vote.
- **No page view calls a model.** The hourly job writes the issue; Swoon is one indexed query; pages read through
  `sharedStale`.
- **Lead months.** The tabloid puts the lead's dates first, then the season cast's.
- Events (`data-track`): `world-tabloid-open`, `world-text-from-story`, `world-title-vote`, `world-post-open`.

## Later phases (gated on keep-if numbers or David's go)

2 living town (calendar, weather, townsfolk, place pages) · 3 network (crossovers, shared reunion, spin-offs, Awards
night) · 4 deep time (canon ledger, on this day) · 5 residents (people's and agents' characters move to town) · 6 out
into the world (auto-post, newsletter, radio) · 7 after-dark edition.
