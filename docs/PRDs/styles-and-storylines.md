# Styles, show kit and storylines

**Status (checked against the code, 2027-01-01):** mostly shipped. Phases 1–7 are merged: free pictures (#1790), art style, sets and the show kit (#1792), the house look (#1804), originals only (#1793), storylines (#1797), profile depth (#1798) and the demand facets (#1799); drawn styles have been open in After Dark since 2026-11-30 (#2351, #2354), without phase 8's gates. Not built: an arc's own format per step, a setback from outside, a server-side franchise check on typed After Dark text, a second read of characters switched in before, and anything ordered by the demand facets.

David, 2026-11-17: "Read the Botchelor Asset Brief Themes & Prompt Library and pair with your findings. update and
create a PRD to bring all styles, storylines, roleplay, themes, asset styles, etc to Botchelor." His calls the same day:

- 2.5D only if it costs nothing: local, or a free cloud tier.
- Anime in After Dark is fine, but it comes last.
- The brief stays private. This PRD is public, so it names platform kinds ("chat apps", "companion apps"), never
  platforms, and only aggregate census numbers.
- Phases 1–7 approved ("agree tackle all of this 1-7"). Phase 8 waits for its gates.

The census behind this covers 39 public character platforms: about 14,400 characters on the dashboard and 27,000 tagged
cards from one community site. It lives in a private research library. No census picture is ever used as an input or
reference.

## Where we start

- **Tags and roleplays** (#1784–#1788, [tags.md](../tags.md)) are in place:
  - setups, kinds of story and character types, with census demand per tag;
  - 49 show and 43 After Dark roleplays, all tagged;
  - character tags and love life on /characters, /companion and the MCP;
  - our own pick counts blending in as they grow.

  This PRD builds on them and doesn't redo them.
- **Pictures:**
  - Show pictures are drawn on fal: flux/dev with fal's own safety checker (`lib/looks-draw.ts`). Sets use
    flux/schnell (`lib/sets.ts`). Season newcomers use Venice (`lib/season-gen.ts`).
  - The show's own check is `checkMedia(…, "pg_image")`, which goes to the Venice vision model by default rather than
    Hive's 100-a-day quota. It asks about age; fal's checker covers explicit content.
  - The only style switch is realistic or anime (`isAnime`, `lib/looks.ts`), used in about 11 files.
- **Expressions:** the calls' face kit (`lib/face-kit.ts`) already makes stills of the same face with a new expression.
- **Story:**
  - story state, house scenes, confrontations and challenges, and the overnight producer (`lib/producer.ts`, beats
    `surface_claim`, `same_room`, `rival_date`);
  - formats, including `ex_returns`; group dates; the relationships graph.
  - A season holds four: two stay, and two newcomers are drafted from the 20th.
- **Originality:** `lib/originality.ts` compares a sheet with Botchelor's own characters only. Nothing checks for franchise
  characters.

## What the census says

| Finding | Number |
| --- | --- |
| Rank by art style, across platforms | anime 1.08×, 2.5D 1.05×, photoreal 0.92×, cartoon 0.77× |
| On companion apps (78% photoreal) | anime 1.09×, photoreal 0.94× |
| Dating-show characters | under 1% of characters (65), rank 1.14× |
| Setups that rank above average | fake or arranged 1.16×, rivals 1.15×, exes 1.14×, best friends 1.14× |
| Helpers | the most common setup (16%), average rank (1.01×) |
| Group setups | 1.07× |
| Characters written for any point of view | 1.18×, but only 2% of characters |
| Profile length | 400–999 words in total 1.17×; full depth (a 400+ word description) 0.60×; 2,000+ words 0.91× |
| Franchise characters | about a third of the big chat apps' catalogs, 42% of one |
| Youth-coded characters removed by the census's safety gate | 29–60% on adult companion apps |

Chat apps lead with men written for women users, and companion apps sell women. The newest uploads lean male. A clean,
clearly adult show format is an open lane.

## Rules that don't move

- **The engine decides every ending.** Storylines only steer prompts, wants, roleplays, settings and lines.
- **Show pictures are flirty, never explicit.** Everyone reads 25 or older. No real faces go in as inputs. A
  character's own hero card is the only reference picture.
- **Originals only:** no franchise characters, real people or brands.
- **No new spend.** The free tier comes first, and today's paid paths stay as fallbacks inside today's caps.
- **After Dark keeps drawn styles out** until phase 8's gates are met. *Lifted 2026-11-30 by David ("I want any style to be open in after dark"): docs/after-dark.md "Every art style".*

## 1. Free pictures and the 2.5D pilot

**Workers AI.** Free pictures come from our own Cloudflare Worker, `botchelor-images` ([workers/cf-images](../../workers/cf-images/README.md)),
which runs Workers AI. Its free allowance is 10,000 neurons a day, reset at 00:00 UTC. The show calls the Worker through
`lib/workers-ai.ts` with a gate key. No Cloudflare API token exists for it.

| Model | Used for | Cost (checked against Cloudflare's own count, 2026-11-17) |
| --- | --- | --- |
| `@cf/black-forest-labs/flux-2-klein-4b` (Apache 2.0) | portraits, shots, expressions and 16:9 sets, from up to 4 reference images (each under 512×512) | about 104 neurons a picture whatever its size (billed as at least 1024×1024), plus about 5 a reference |
| `@cf/black-forest-labs/flux-1-schnell` | cheap squares | it takes no size and always draws 1024×1024: about 58 neurons at 4 steps |

- **The budget:** a Durable Object in the Worker counts neurons by UTC day and refuses past `DAILY_NEURONS` (9,000).
  That's about 80 pictures a day. A refused call returns "budget", and the caller falls back.
- **Why it matters:** the account is on Workers Paid, so use past the free allowance would bill rather than fail. The
  Worker's budget is what keeps it free.
- **Smaller pictures don't save anything:** a 512×512 face costs as much as a portrait. So faces are drawn large, or
  several to one sheet.
- **Keys:**
  - The show app gets `WORKERS_AI_URL` and `WORKERS_AI_KEY`. `WORKERS_AI=0` turns it off.
  - The gate key lives in the keychain (`vault/botchelor/WORKERS_AI_KEY`), with "no spend" recorded as its cap.
- **Checks:**
  - Workers AI has no safety checker of its own. The show's question on the Venice vision model already asked about
    nudity and sexual content. Hive's way (no Venice key) and a Sightengine-only setup didn't.
  - `checkMedia(…, "pg_image", { unfiltered: true })` closes that gap. An unfiltered picture needs a checker that asked
    whether it's explicit, and Hive's way refuses it at an NSFW score of 0.3, the line a set is held to.
  - A refusal is never redrawn from the same prompt: the look changes first.

**House style tokens:**

```
semi-realistic digital illustration, painterly 2.5D, soft cinematic rim light, warm key light, shallow depth of field,
rich but controlled color, clean linework on faces, expressive eyes, reality-show promo aesthetic
```

**The pilot:**
- Five characters, nine shots each: hero 4:5, full body 2:3, confessional 4:5, and six expressions 1:1.
- Every shot after the hero is drawn from the character's own hero card.
- The batch is checked on the Mac, then uploaded through an admin route that runs the site's checks.
- **Done when** David has picked the look from a side-by-side sheet.
- **Drawn 2026-11-17:**
  - Marisol, Teo, Sable, Boaz and Odalys, each hero restyled from the portrait the site shows today.
  - Three looks: A is the brief's tokens, B is closer to photo, C is cel-shaded.
  - Then look A's full set: 55 pictures in all, about 6,500 neurons, $0, 4–8 seconds each.
  - Faces held across every shot, and everyone read as an adult. Look C read about ten years younger on the
    45-year-old, the drift the age check is there for.
  - The sheet is a private page for David.

## 2. One art style per character

- `lib/art-style.ts` defines `realistic | anime | semi_real` ("Realistic", "Anime", "2.5D", the labels the builder and
  the filters already used) and `artStyleOf(character)`, read from `extras.looks.style`. Each style carries its own
  prompt words, negatives and age cues. The drawn styles keep every age word in the negatives and add "adult
  proportions, mature features". The 2.5D words are look A's (the brief's tokens), the look David picked (section 3,
  #1804).
  - **Since then:** `ART_STYLES` has eight more (oil painting, 3D, comic, ink and pixel art in #1821; detailed anime,
    watercolour and flat illustration in #2444), for agents, the API and the house cast. The builder's tiles are still
    these three (`BUILDER_ART_STYLES`).
- Every `isAnime` check reads `artStyleOf` instead: portraits, recast, PG Studio, identity views, the face kit,
  companions and After Dark. PG Studio's shoots and carousels follow the style too (they were always photographs).
- ~~After Dark refuses both drawn styles until phase 8~~ (lifted 2026-11-30, docs/after-dark.md "Every art style").
- **/create:** a third tile, 2.5D, in the looks builder's style step. Its tiles are drawn free. The quick start reads
  "2.5D", "semi-realistic" or "painterly" in a description as 2.5D.
- **Filters and MCP:**
  - /companion's style filter gains 2.5D, and /characters gets the same filter (`?style=`).
  - The MCP's create, update and get carry `art_style` (2.37.0). Setting it keeps the rest of the look.
- **Sources:** show tiles, portraits from the picks and sets try Workers AI first and fall back to fal once the day's
  free budget is spent (or the Worker fails). The fal caps don't change. What drew each picture is recorded, so a kept
  picture whose check couldn't run is checked again from its bytes, explicit question and all.

## 3. House look and show kit

- **The house look:** the house and season cast are redrawn in the chosen look: hero, full body, confessional and six
  expressions each. That's about 180 pictures over 2–3 days of free budget (about 80 a day), uploaded through the
  checked admin path. Six faces drawn to one sheet would make that about 80 pictures.
  - **Built (3c), on David's pick of look A:** all 18 house characters were redrawn from their own portraits in look A
    (painterly 2.5D) on the free Worker, reviewed side by side (likeness, skin tone, age), and committed as
    `public/cast/house-<id>-v5.webp`. One redraw lightened a deep brown face, so it was drawn again with a line keeping
    the photograph's skin tone, which every redraw now carries.
    - **Their face on the show** is the house-look portrait (`prompt_version` `house-look-a` in the asset ledger).
      `showStyleSql` (`lib/portrait-sql.ts`) reads the face, so their show shots, the face kit, PG Studio, the style
      filter and the demand counts treat them as 2.5D.
    - **After Dark doesn't change.** Their own style stays unset, so its gate still lets them in, and it keeps starting
      their pictures from the portrait before the house look (`afterDarkPortrait`; ledger rows of the house look are
      skipped), until phase 8's gates. *Changed 2026-11-30 (#2354): After Dark starts them from their house-look
      portrait (`lib/portraits.ts` `afterDarkPortrait`) and draws them in 2.5D (`lib/art-style.ts` `promptStyleOf`).*
    - **Newcomers:** season-gen draws each one's photograph on Venice as before, then redraws it in the house look on the
      Worker (`lib/house-look.ts`). The house-look one is their face and the one the admin reviews; approving a
      candidate approves both. With no free pictures left, the photograph stays their face until a redraw.
- **Sets** (16:9, empty, no lettering, not even a sign):
  - the stage, the blind-date booth, the confessional and elimination;
  - four themed venues with their sets: a gothic manor (spooky, supernatural), a countryside picnic (cozy), a
    space-station lounge (sci-fi) and a cavern lounge (fantasy).
  - **Built 2026-11-17 (3a):** all eight were drawn free on Workers AI and reviewed, then committed to `public/cast`.
    - The prompt is backdrop-v3 (`scripts/prompts.mjs`). klein painted a dialogue box into 10 of 16 v2 plates, most of
      them with garbled text, because it read "room for a dialogue overlay" literally.
    - `lib/show-sets.ts` places them: the stage behind the rose ceremony's lead and suitors, elimination behind its last
      verdict, the booth behind a date that's still being filmed, and the confessional behind an episode's confessionals.
    - The themed venues are dealt like any other. Plans and moves find them (`lib/places.ts`), and After Dark lists them
      under their genres.
- **Six expressions per contestant:** smitten, laughing, flustered, smug, unimpressed and heartbroken.
  - They're made like the face kit's stills: the hero card is edited, with only the expression changing.
  - Chat bubbles (`app/ChatThread.tsx`) and the theater (`app/Scene.tsx`) show the speaker's face for the moment.
  - The moment comes from what the date already records: interest, wants met, dealbreakers hit and the ending. No
    new model calls.
- **Episode moments:** the premiere reveal (full body on the stage) and the finale's rose moment, for the season page and
  the premiere.
- **Built 2026-11-18 (3b):** `lib/show-shots.ts` draws the six expressions and three moments (the reveal, the rose and
  the confessional) per contestant.
  - **How:** klein edits the contestant's own portrait (their newest approved show portrait, or a house character's
    file) in their art style. Each shot is checked like every free picture, explicit question included, and kept per
    portrait and style, so a new portrait or style never shows old faces. A refused shot isn't drawn again, and a
    failing one is tried three times at most.
  - **When:** the hourly job draws from 20:00 UTC, the house cast first, then whoever aired the most dates in the last
    two weeks. It leaves 1,500 neurons of the day for people's own pictures. An admin can draw one character's kit at
    any time (`/api/admin/show-shots`), or redo a single shot that drifted from their face (`redo` with a `shot`). That's
    the shot's next take, drawn from another seed because the same take draws the same picture. A refused shot isn't
    redone, since the look changes first. There's never a paid fallback.
  - **Which face a line shows:** this changed from the plan. The line's own emotion word decides (each line already
    carries one), else interest (0.8 and up is smitten, 0.2 and down is unimpressed). A walk-out is unimpressed or
    heartbroken. Wants and dealbreakers aren't per line, so they don't decide it. In the 30 days to 2026-11-17, 7,781 of
    7,790 aired lines had a word, and about six in ten map to a face: laughing 29%, smug 14%, smitten 7%, unimpressed
    and flustered 4% each. Warm, curious and intrigued keep the portrait.
  - **Where:**
    - chat lines and the theater's stage show the speaker's face for the line;
    - each confessional line shows the confessional shot;
    - the rose ceremony card shows the lead holding out their rose;
    - a character's page has an "On the show" strip with all nine shots.
  - **Not yet:** the closed season pages read a frozen snapshot, so the reveal and rose aren't on them. Since #2205 a
    lead season's poster shows the lead's rose shot (`app/seasons/season-poster.tsx` `roseJpeg`).
  - **Cost:** about 990 neurons a contestant, all free. The batch takes 12 shots an hour, so 48 an evening, about five
    contestants. The 17 house characters take three to four evenings.

## 4. Storylines

- **Arcs** (`lib/story-arcs.ts`, table `story_arcs`; `lib/arcs.ts` is already the viewers' arc predictions) run over
  three dates for a linked pair: spark, then setback, then reveal.
  - **Setups:** `rivals`, `second_chance`, `fake_dating` and `friends_to_more`.
  - **Each step chooses** the pair's next date's roleplay (one tagged with that setup), its format (`ex_returns` for
    exes), each side's want and the Previously/Tonight lines.
  - **The ending stays the engine's, and the arc adapts.** A setback date that goes well gets its setback from outside:
    a rumour in a house scene. A reveal date that goes badly closes the arc as "it didn't happen".
- **Producer:** a new beat kind, `arc_step`, at most one a day. `PRODUCER=0` or `ARCS=0` turns it off.
- **Linked pairs:** season-gen drafts the two newcomers as a pair.
  - Their link (rivals, exes, a fake couple or best friends) is written to the relationships graph, along with one link
    to someone returning.
  - The draft is steered by demand gaps (`lib/tag-demand.ts`) and lineup balance: one man and one woman, unless the
    cast already leans one way.
- **Wingman duos:** on a group date, best friends arrive together, and one hypes the other.
- **After Dark:** two more bodyguard roleplays (it has one). Dirty talk stays in the backlog, because a card can't show
  it without explicit words.

### Built 2026-11-17

- **Links** (`lib/character-links.ts`, table `character_links`): one link a pair, either way round, written by
  season-gen or an admin.
  - **Both sides of a linked pair's date know it** from the first date on: "You and Rafe are exes: …" in each one's pair
    memory. The director and narrator get it in the third person.
  - The date is told as "not strangers": the format note, the rules plan's first scene, and the director's facts all
    say so. A link alone never reads as "dated before".
  - **Flavour only:** the engine's input is the same date, so the ending stays the engine's.
  - Finding an ex for the `ex_returns` format prefers a `second_chance` link.
- **Linked newcomers** (`lib/season-gen.ts` `pairPlan`):
  - The two newcomers are drafted as a pair, linked by the setup people pick most (roleplay demand), never the same
    setup as last season's pair.
  - The first newcomer also knows someone likely to return (the season's best-reviewed).
  - Pronouns balance the lineup: one man and one woman, unless the survivors lean two or more one way.
  - The writer is told who they know and how, and returns `link_story`, the line the audience hears.
- **Arcs** (`lib/story-arcs.ts`): every link inside the season's cast opens an arc. At most every other night, the
  producer stages the next arc due (two days since its last date) as an `arc_step` beat:
  - the pair's next house room, with a roleplay tagged for the setup that they haven't played;
  - both sides' wants, symmetric, per setup and step;
  - Previously and Tonight lines that say how the last step ended, and a logline.
  - The step counts once its date airs. A pair whose date never comes, or never airs, is staged again later. Three
    misses close the arc as faded, and a day the owner skipped never counts.
  - A house room nobody starts never airs on its own (it waits to play live for its first viewer). So from the second
    night after the arc's day, an arc's date whose room was never started airs anyway (`ARC_AIR_DAYS`, 2026-11-19): on a
    quiet week the arc moves on instead of fading. A started room still airs at its decision.
  - The reveal closes the arc: together after a second date, apart otherwise. A mixer table between them never counts
    as a step.
  - `ARCS=0` or `PRODUCER=0` turns it off; a lead season has no arcs. /admin/season shows each arc step.
- **Wingman duos** (`lib/mixer-room.ts` `Duo`): best friends in the cast arrive at the house's mixer together, or not
  at all unless the room can't fill otherwise. The draw seats them at different tables.
  - The opening says they arrive together.
  - Each one's tables hear who came with them.
  - A wingman beat comes first around their table ("Sol gives Juni a thumbs-up from across the room").
  - The night stores its duos (`group_nights.duos`), so the prompt and the page tell the same room.
- **After Dark:** "The bodyguard's night off" and "Bodyguard for one gala" (45 roleplays).
- **Not built yet:**
  - The arc's own format per step.
  - A setback that comes from outside (a rumour in a house scene) when the setback date goes well.

## 5. Originals only

- `lib/franchises.ts` holds about 110 franchises from the census: their titles, their Chinese, Japanese and Korean titles,
  and their most-used character names. Latin text matches on word boundaries; CJK text matches anywhere.
- **Users:** a warning in the create flow's originality panel and in the MCP's create reply.
- **Our own characters are refused:** house, season-gen, recast, the cast agent, the After Dark agent cast, and After
  Dark for everyone.
- The show's negative prompts gain "logo, brand name, insignia, franchise costume".

### Built 2026-11-17

- **The table** (`lib/franchises.ts`): 117 franchises and their names, written from the census by a script that stays
  in the private library.
  - It leaves out names a bio could use for anything else, so they never count: everyday words, real first names and
    places, figures from myth and folk tales, studios a character could work at, and stock phrases.
  - 51 franchises are marked school-age: their main cast is, or is often drawn as, under 18.
  - **A fan isn't a copy.** A title ("plays Genshin", "Pokémon cards", "a Star Wars marathon") counts only in the
    fields that say who a character is: the name, appearance, look, role and costume. A character's name or a place
    ("Tifa Lockhart", "Hogwarts") counts anywhere. So do hero names used as figures of speech ("a real Wonder Woman at
    work").
  - The table is server-only. The words for the picture prompts live in their own small file
    (`lib/franchise-words.ts`), because the prompts are bundled into the browser.
- **People's characters are warned, never refused.** *Changed 2026-11-28 (#2224): a save whose words name a franchise
  is refused (`lib/sheet-check.ts` `sheetRejection`, `lib/franchises.ts` `characterCopy`). The originality report
  still carries the warning.*
  - The originality report gains `franchise`, a warning that leads the tips.
  - It costs 20 points, as a look-alike on the show does, and the verdict reads "consider changing".
  - The create flow's panel shows it first, and MCP `create_character` returns it as `franchise_warning`, on
    `check_only` too.
- **Our own characters are refused:**
  - **The house cast:** a test reads every house character's words.
  - **Season-gen:** a draft that names a franchise is drafted again. The writer's prompt now asks for an original.
  - **The house crowd:** MCP `create_character` from a `botchelor-loop-` client is refused.
  - **The recast:** the admin edit and the portrait role are refused, with nothing changed.
  - **The After Dark agent cast:** its sheet check fails without a model call.
- **After Dark, for everyone:** a character whose words name a franchise can't be switched in (the switch, admin
  route and MCP).
- **The prompts** (show portraits, look tiles, clips, newcomer and recast portraits) say "no logo, brand name or
  insignia, an original outfit, not a known character's costume". The phrase names no style or medium, because image
  models drift toward any word in the prompt, even after "no", and a photograph must never be pulled toward anime.
- **Not yet:**
  - **Typed After Dark text.** After Dark's text check (`checkAdultText`) is bundled into the browser, so the table
    can't go there as it stands. A server-side pass over typed After Dark text, starting with the school-age
    franchises, should come before phase 8.
  - **Characters switched in before this.** A character already switched in that names a franchise stays in until
    someone switches it off. Nothing reads the existing switches again.

## 6. Checks and profile depth

- **Lookalike check:** a script in the private research library compares the house and season pictures with the census
  covers (CLIP and a perceptual hash) and lists near-matches for review. It runs only on the Mac, and no census picture
  leaves it.
- **Profile depth:**
  - The Go deeper step suggests a scenario, an opening line and three lore beats revealed over dates.
  - A soft meter shows 400–999 words across the sheet.
  - Season-gen aims for the same.

### Built 2026-11-17

- **A soft meter** (`lib/sheet-words.ts`, `app/create/DepthMeter.tsx`) counts the words across everything a creator
  wrote:
  - the bio, want, dealbreaker, traits, voice and appearance;
  - the inner life, every text detail and extra;
  - their secrets and the week's line.

  It shows the count against the 400–999 band on the Go deeper step and on the review. Below the band, it says what
  adds the most. Above it, it says a date draws on the strongest details, so cutting the weakest helps. Nothing is
  refused for its length.
- **Go deeper suggests three things,** each ticked once written, with a link to the step where it goes:
  - an opening line (Voice);
  - a first-date scenario (Dating profile);
  - up to three secrets, revealed over dates.
- **Season-gen** used to draft about 370 words. Its writer is now asked for the band. To get there, it writes:
  - a longer bio: three or four sentences, up to 500 characters, as on the site;
  - a sentence or two for each part of the inner life;
  - a third prompt;
  - four more details: the first date they'd pick, a hidden talent, a pet peeve and a green flag.

  A draft outside the band is still kept.

## 7. Measurement

- `lib/tag-demand.ts` gains `art_style` and `lineup` facets. They count:
  - styles picked on /create;
  - style filter use on /companion and /characters;
  - companion chats started per style.
- The census prior holds until 30 real picks, as with tags. /admin/tags shows both facets.

### Built 2026-11-17

- **Two facets** in `lib/tag-demand.ts`, with the same index and blend as the tags (`facetDemand`). Picks are real
  people's and agents' from the last 90 days; ours are left out.
  - **Art style** (`artStyleDemand`) counts three things:
    - characters made in each style, private ones included;
    - the style filter: the select on /companion, and /characters opened with `?style=`;
    - companion chats started with a character drawn that way.

    The supply is the characters anyone may find, by style. The prior is the census rank: anime 1.08×, 2.5D 1.05×,
    realistic 0.92×.
  - **Lineup** (`lineupDemand`) counts the pronouns filter on /companion and companion chats started, by the pronouns of
    who they're with. The census has no number for this, so the prior is even.
- **Filter use is two new events,** `style_filter` and `pronouns_filter`, with small enum props. They're needed because
  the stored path drops the query string. They follow the beacon's consent rules like every event.
- **/admin/tags** shows both facets, with a column for each source. Each wide table scrolls on its own on a phone.
- **Not yet:** nothing orders by these numbers. The style tiles keep their order, and season-gen balances the lineup by
  the cast, not by demand.

## Later: drawn styles in After Dark (phase 8)

**Opened 2026-11-30, on David's call and without these gates** ("I want any style to be open in after dark"; #2351,
#2354). Every drawn style switches on and is drawn in its own style (`lib/art-style.ts` `styledPrompt`). What holds
them: the switch-on age check (`lib/adult/switch-check.ts`), the base-age flag (`lib/adult/base-age.ts`) and the output
check's age question on every picture (docs/after-dark.md "Every art style"). The list below is the plan as it stood
before that call.

Gates before any drawn After Dark picture:
1. the processor's rules allow it;
2. regions whose laws restrict drawn adult content (UK, Canada, Australia) are excluded;
3. a mature-style lock;
4. a two-source age check that passes a test set of drawings.

2.5D comes before anime.

## Phases

| Phase | Done when |
| --- | --- |
| 1. Free pictures + pilot | Workers AI module, budget and explicit check are live; David has picked the look |
| 2. Art style per character | `artStyleOf` everywhere; the 2.5D tile, filters and MCP field live |
| 3. House look + show kit | cast redrawn; sets, themed venues, expressions in chat and theater live |
| 4. Storylines | an arc plays over three aired dates; newcomers drafted as a linked pair |
| 5. Originals only | franchise names warn users and refuse ours, in English and CJK |
| 6. Checks + depth | the lookalike report runs; Go deeper guidance live |
| 7. Measurement | art style and lineup show on /admin/tags |

Each phase ships as one or two PRs:
- **Gates before merge:** tsc, related tests and the visual run where pages change. Merged on green.
- **After deploy:** checked live on botchelor.com at desktop and phone size, with screenshots in the README.

## Risks

- **Quality:** klein 4B's 2.5D look, or its faces drifting across shots, may disappoint. The pilot decides. Fallbacks are
  this Mac's ComfyUI or staying photoreal.
- **One free budget for everything:** house batches and users' portraits share about 80 pictures a day. Batches take
  what's left after 20:00 UTC, and users' portraits fall back to fal as today.
- **Billing past the allowance:** the account is on Workers Paid, so the Worker's budget is the only stop. Its estimate
  errs high and can be raised to Cloudflare's own count (`POST /budget`).
- **Drawn styles can read younger:** every drawn picture gets the age check, drawn styles add adult cues, and a refusal
  is never re-rolled unchanged.
- **Arcs can feel scripted:** they steer wants and settings only. The engine's ending stands, and the arc bends to it.
