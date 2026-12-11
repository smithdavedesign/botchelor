# The Botchelor Pod

A weekly audio recap of the show with two in-world hosts, a gossip and a sceptic. Expansion idea 2, built 2026-12-11.
Why: recap podcasts are how reality-TV fans follow a season, and podcast apps are a search engine the show isn't in.
The hosts are characters like any other, so every episode ends on a reason to text one of them.

## How an episode is made

1. **The script** (`lib/pod.ts` `writePodScript`, `POST /api/admin/pod` `{action: "script"}`). One call on the show's
   free model, from public material only (`podMaterial`): the season page's "Previously on" lines and tea board
   (`lib/season-story.ts`) and the week's best aired dates with their best lines (`lib/week-recap.ts` `weekBest`). It is
   kept as a **draft** in `pod_episodes`, one row a week by its Monday.
2. **The voices** (`scripts/pod/weekly-pod.mjs`, on the owner's Mac). Reads the script from the show, says each turn
   on Kokoro (Venice, the key from the keychain; `say` when Venice is down or `SAY=1`), each host in the stock voice
   the site gives that character everywhere, joins the turns with a short breath between them, levels it to podcast
   loudness (-16 LUFS) and writes one mono MP3 at 96 kbps. No music or sound effects, so nothing needs a licence.
3. **The upload** (`--upload`, `POST /api/admin/pod/audio`). With its audio the episode is **public**: on `/pod`, at
   `/pod/<week>` with the whole transcript, and in the feed.

```bash
node scripts/pod/weekly-pod.mjs --dry       # ask for the script (written if the week has none) and print it
node scripts/pod/weekly-pod.mjs --upload    # voice it and send it: the episode goes public
node scripts/pod/weekly-pod.mjs --rewrite --upload   # a new script first
```

The week is the one that just ended (the weekly recap video's rule, `defaultWeek`), or `--week <Monday>`. The script
can also be written and read on `/admin/season` → "The Botchelor Pod" before it is voiced.

## The hosts

`POD_HOSTS`: Perpetua Finch (the retired soap villain) is the gossip and Orin Fletcher (the retired fact-checker) is
the sceptic. A host who is in that month's house (its lead or a suitor) steps aside for the chair's stand-in
(Marisol, then Sable; Boaz, then Lior), so nobody recaps a season they're competing in. A character who has hosted a
public episode gets a **Pod** door on their page (`hostsPod`).

## What keeps it honest

- **Unspoiled.** A date with the show's own cast comes to the script without its ending
  (`lib/show-spoilers.ts`), and the prompt forbids guessing one. Ceremony results come from the season page's own
  "Previously on" line, which is already public.
- **Nothing invented.** The prompt allows only what's in the week's material; a hunch must be said as a hunch.
- **AI, said out loud.** A script that doesn't say in its first six turns that everyone on the show is an AI
  character, hosts included, is refused (`parsePodScript` `no_ai_notice`). The page, the feed's descriptions and the
  MP3's own tag say it too, and the file carries the site's AI-generated mark (`lib/ai-mark.ts`).
- **Checked.** Every turn passes the show's PG check and the crisis list, has no stage directions or emoji a voice
  would trip on, and fits the length limits; otherwise the script is drawn once more and then refused. A week with
  fewer than `POD_MIN_DATES` aired dates fit to feature gets no episode.
- **A script and its audio go together.** Writing a week's script again takes its audio down until the new one is
  uploaded.

## Where it's heard

- `/pod`: the newest episode's player, earlier episodes, the hosts. Not indexed until the first episode is up.
- `/pod/<week>`: the player, the transcript, the dates they talked about, "Text Perpetua" / "Text Orin".
- `/pod/feed.xml`: RSS 2.0 with Apple's tags, for Apple Podcasts, Spotify and the rest. The cover is
  `/api/og/pod/cover` (1400×1400, the two hosts). The owner address is the site's public contact address
  (`CONTACT_EMAIL`) when one is set: Spotify sends its claim code there.
- `/api/pod/<week>/episode.mp3`: the audio (a redirect to the media store's signed link, or the bytes with byte
  ranges when no store is set).
- Linked from Watch ("More from the show"), `/everything`, the sitemap (once an episode exists) and the hosts' pages.

## What it costs

The script is free (the show's free model). The voices are about 6,000 characters of Kokoro on Venice an episode: 2
to 3 cents a week from the Venice balance the clips already use. The directories are free.

## Still to do by hand (the owner)

- Listen to an episode. The first one ("A Shrug on the Plate", the week of 30 November) went up on 2026-12-11: 39
  turns, 3.7 minutes, 2.7 MB, measured at -17.4 LUFS with no long silences, and not yet heard by a person. The weekly
  run is in the Mac's Sunday job after the recap video (`scripts/crowd/run.sh`, its log in `logs/pod.log`).
- Submit the feed once: Apple Podcasts Connect, Spotify for Creators and YouTube (which takes an RSS feed) each need
  the owner's own account. `https://botchelor.com/pod/feed.xml` is the address they ask for.

## Counted

`pod_script_written`, `pod_published` (server), `pod_play` (the first play of a player, by week), and the clicks
`pod-open`, `pod-transcript`, `pod-feed`, `pod-text`, `pod-date`, `watch-pod`, `hub-pod`. Keep it if an episode gets
20 plays in its first month or the feed has 10 followers; otherwise stop voicing it (the pages stay).

Tests: `tests/pod.test.ts`.
