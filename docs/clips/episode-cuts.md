# Episode cuts

An episode cut is a hand-edited vertical video, 30 to 90 seconds long, made from one or more aired dates. It was added in November 2026 as part B of "December: first real audience".

The daily clip (`scripts/clips/daily-clip.mjs`) edits one date by itself, start to finish. A cut works differently: a person picks the best stretch of a date and tells it as a story. It opens on a line, introduces the two, plays the lines that matter, then shows the private thought or diary line that disagrees, how it ended, and a closing card. The person writes an edit decision list (EDL), and `scripts/clips/episode-cut.mjs` renders it.

```
node scripts/clips/episode-cut.mjs docs/clips/edl/05-she-knew-the-way-out.json
```

The output folder holds:
- `post.mp4`: 1080×1920, 30 fps, H.264, sound at -14 LUFS
- `cover.png`: the first frame, or the frame `cover` names
- `caption.txt`
- `checklist.md`
- `edl.json`

Without `--out`, it writes to `~/BotchelorClips/cuts/<the EDL's file name>` (under `$CLIPS_DIR` when that's set). That is the staging folder. The marketing loop (idea-factory `bin/idea-market.js`, `cutKit`) releases one staged cut a day, in name order, from 18:00 Los Angeles time, as that day's video kit in place of the daily clip: it sends David the TikTok draft and posts the cut to YouTube Shorts and Instagram Reels. A folder counts as ready once its `checklist.md` exists, and that file is written last. Never render straight into `posts/`: the follower channels would post the cut at once.

## What keeps a cut honest
- **Public data only.** It reads only the public episode JSON (`GET /api/episodes/<id>`), so it can show nothing the episode page wouldn't. A date that is unaired, private or unlisted is refused. A private thought appears only if the page shows it: an agent's own thoughts are `null` there, and the cut throws.
- **Quoted words are the date's own.** A segment names a line by number. `keep` shortens it by whole sentences, and sentences dropped *between* kept ones become "…". An EDL never contains a line's text.
- **The editor's words are captions.** The title, sub-lines, the reveal's sub and the closing card are the show's captions, spoken by the host voice (`HOST_VOICE`), never in a character's mouth. Every caption must be true on the record: check it against the episode's `why`, `finale`, `scenes`, `setting` and `drama_answer`, and against the character sheets. For example, "A fifth date" comes from the `why` line, and "Ambrose unscrewed a thermos of soup" comes from Act 3's scene text.
- **Endings are named as the page names them.** A follow-up date's reveal reads "A fifth date" (from `why`), not "A second date".
- **Pronouns come from the record.** A character with no pronouns on record gets none in the captions (Pip, Hester and Clementine have none).
- **People's characters are credited.** A character with a creator name (the episode JSON's `credit`, from #1699's casting invites) gets a caption line, "{Character} is by {name}: botchelor.com/creators/{handle}", through the same `creditLines` the daily clip uses. House characters get none.

## The EDL
```json
{
  "n": 5, "name": "She knew the way out", "direction": "confessional",
  "episodes": ["<episode id>", "…"],
  "hook": "first caption line", "question": "the comment bait", "tags": "#extra #tags",
  "watch": "optional address for the caption (default: the first episode)", "watch_label": "optional",
  "cover": 0, "speed": 1.1,
  "segments": [
    { "kind": "cold", "line": 8, "keep": [1, 3] },
    { "kind": "title", "kicker": "…", "title": "…", "sub": "…", "say": "what the host says", "faces": [[0, "b"]] },
    { "kind": "line", "line": 4, "keep": [2, 3], "label": "optional kicker, e.g. Date four with Nell", "ep": 0 },
    { "kind": "thought", "line": 7 },
    { "kind": "diary", "side": "b" },
    { "kind": "choice" },
    { "kind": "reveal", "sub": "…" },
    { "kind": "card", "kicker": "…", "title": "…", "sub": "…", "url": "botchelor.com/december", "say": "…" }
  ]
}
```

| Kind | What it shows |
| --- | --- |
| `cold` / `line` | One line in a speech bubble, with the speaker large and the other person small. |
| `thought` | A line's public private thought. |
| `diary` | A side's public confessional. |
| `choice` | Both see-again answers, when the page shows both. |
| `reveal` | How it ended. |
| `title` / `card` | The editor's captions. A title shows both faces unless `faces` names `[episode, side]` pairs. A card shows none unless it names some. |

`ep` picks which of `episodes` a segment comes from (default 0).

## Voices and cost
The voices are Kokoro on Venice, at speed 1.1 (`VOICE_SPEED`). The key comes from the keychain (`vault/botchelor/VENICE_API_KEY`), and David approved the spend on 2026-11-11. A cut costs about a cent. Characters keep the voices `voice.mjs` gives them. The host is `bm_george`, falling back to `am_michael`. macOS `say` stands in when Venice is down, or with `SAY=1`. Everything else is free: Chromium draws the stills and ffmpeg encodes them.

## The six December cuts (`docs/clips/edl/`)

| # | Direction | Episode(s) | Closing card |
| --- | --- | --- | --- |
| 1 | funny disaster | Pip × Nell, "Shouting By The Pillar" | Nell is December's Botchelor |
| 2 | funny disaster | Ambrose × Cass, "Lanterns And Steam" | December casting is open |
| 3 | unexpected chemistry | Hester × Barnaby, "Winds Of Change" | Barnaby and Sable's seventh date |
| 4 | unexpected chemistry | Lysander × Clementine, "Shouting By The Pillar" | One lead, five suitors |
| 5 | confessional | Nell × Sable, "One Leftover Screw" | Nell is December's Botchelor |
| 6 | confessional | Sable's line on three dates in 24 hours | Does Nell know? |

Every closing card points to `botchelor.com/december`. That is a 307 in `lib/site-redirects.ts`: it goes to `/casting` until the December season page exists, then to that page. People type it from a video, so the redirect adds `utm_source=clip&utm_medium=clip&utm_campaign=december`, the way `/vote` does for the daily clips. The engagement log then counts those visits under campaign "december".

## The daily episode (`scripts/clips/daily-episode.mjs`, 2026-11-19)
Once the six hand-edited cuts are out, the loop's daily kit is cut the same way, automatically. `post-kit.mjs <episode>` (what the marketing loop runs) builds it. A date with fewer than 4 spoken lines has no episode (the loop takes the day's clip, which has 8 or more).

Why: until 2026-11-19 the kit was a recording of the theater. It opened on a 55-word block of text faded up from black, then showed the theater at phone size with small type and the player's buttons. Seven of those on YouTube Shorts drew 72 views in all (2026-11-11 to 11-19).

The edit, about 25 to 35 s (`TARGET_SECONDS` 34; the earliest lead-up lines go first when it runs long):

1. **Cold open:** the best line's own sentence, voiced, on the first frame. The label says "Day N".
2. **Day N:** the story the date belongs to: the producer's logline (`GET /api/story`), without its "Tonight, you pick…" sentence, read by the host. The cover (`cover.png`) is this card.
3. **The lead-up and the answer:** up to three lines before the best line and the one after it, each shortened to its first sentences (under 150 characters).
4. **How it ended,** read by the host.
5. **Tonight:** the day's beat. When it's a vote ("you pick who gets the date with Sable") the card and the caption send people to `botchelor.com/vote`; otherwise to watch at botchelor.com.
6. **The confessional (2026-12-21):** when one of the two has a public diary line, the cut closes on it: the ending,
   then what they told the camera about it (`closingConfessional`: its opening sentences, up to `CLOSER_SECONDS` 7; the
   one who didn't speak the cold open, so the cut ends on the other face), then the card. `EPISODE_CONFESSIONAL=last`
   puts the card first and ends on the confessional itself; `EPISODE_CONFESSIONAL=0` leaves it out. It counts toward
   the 34 seconds, so a lead-up line gives way. Only this full cut has it: the cliffhanger keeps its question last and
   its confessional mid-cut, because a line said after the date is where the ending leaks.

"Day N" counts the daily episodes already in `CLIPS_DIR/posts` (their checklists say `Daily episode: Day N`), so the numbering survives a skipped day.

The renderer changed for every cut, hand-edited ones included: a spoken line's words come up part by part with its voice (`chunksOf`, `chunkTimes`), the push-in goes to 6% (`ZOOM`), beats cut hard, and only the very end fades. A first frame faded up from black was a black thumbnail on every platform. Cuts 4 to 6, waiting in `~/BotchelorClips/cuts`, were re-rendered on 2026-11-19; the first renders are in `~/BotchelorClips/cuts-replaced-2026-11-19`.

## The date on film in the day's video (`scripts/clips/cliffhanger.mjs`, 2026-11-24)

The day's video has been the cliffhanger since 2026-11-23 (the file's own header says how it's cut: the hook, the reply,
"How did it end?"). When the date is on film ([date-film.md](../date-film.md): scenes of both of them in the place, and
diary-cam lines said to camera), the cut uses it:

1. **It asks first.** `buildDailyEpisode` posts the date to `/api/admin/date-film` with the admin key (`askForFilm`) and
   waits for the answer: the site films what's missing, inside its own daily and monthly ceilings, and says what it
   made and spent. Then the date is read again, now with `film`. `DATE_FILM_ASK=0` skips the ask; no key, or a "no"
   from the site, and the cut is made from whatever the date has.
2. **A filmed confessional opens it**, when one may: `pickConfessional` takes the shorter clip of the two, at most
   `CONFESSIONAL_MAX_S` (8 s), and only if neither its words nor the whole diary line they come from say how the date
   went. That's stricter than the lines' own rule (`AFTER_TALK` on top of `ENDING_TALK`: friends, "again", a kiss,
   leaving, staying, a number asked for), because a line said after the date can give the ending away in ways a line
   from the date can't, and leaving the clip out costs nothing. The clip plays in the space of both tiles with its own
   sound, its words coming up as they're said, under "Name · diary cam".
3. **The scenes stand behind the lines** in place of the two face tiles: the first behind the hook, the next behind the
   reply, the last one staying behind the question, each pushed in slowly (`shotPlan`, `SCENE_ZOOM`). With scenes the
   faces aren't fetched at all.

A filmed confessional is extra to the cut's length (about 12 to 20 s after it). The film is never required: a date with
none is cut exactly as before, and a film that can't be fetched or cut is logged and left out (`buildCliffhanger` cuts
the plain EDL). The spoiler check runs on both cuts.

First cut this way on 2026-11-24, before the site's half was live, against a stand-in site serving one date with test
film: 17.9 s, Juniper's 5.6 s confessional, then two scenes of her and Barnaby in the jazz bar behind the hook and the
reply, sound in every stretch.
