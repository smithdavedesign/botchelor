# The house cam

An always-on stream of the house on YouTube or Twitch (2026-12-11, expansion idea 24): a still scene, the latest aired
lines typed out and read aloud, and the open vote on screen. It is made on the owner's Mac for $0. The first plan was a
rented server at $6 to $12 a month; David asked for it to run locally instead.

- **The show's side:** `lib/house-cam.ts` and `GET /api/house-cam`. The feed is public and holds only what the site
  already shows: the running season's latest aired public dates between two house characters (eight at most), their
  lines, the place, and the audience vote that is open (the same one the daily clips push, `lib/clip-text.ts`). It is
  kept five minutes at the edge. The site draws nothing and calls no model for the stream.
- **The Mac's side:** `scripts/house-cam/stream.mjs` reads the feed every five minutes, draws `stage.html` in a
  headless Chrome (spoken to over its debugging socket, so nothing is installed), reads each line with the Mac's own
  voices (`say`, a different voice for each of the two, picked by pronouns) and sends picture and sound through
  `ffmpeg` (the Mac's own H.264 encoder, 1280 x 720, 30 pictures a second, about 2.5 Mbit/s).
- **Never an ending.** The stream plays a date's lines and then asks "How did it end?" and names the site. The feed
  has no ending in it, so the script could not show one.
- **Only the house cast.** Nobody's own character is put on a stream.
- **The picture always says** that the cast are fictional adults and that an AI model writes every line. Where a
  platform asks whether a video is AI-made, the answer for this stream is yes.
- **First version leaves out:** chat votes (the vote is shown with its address, and counted on the site only) and the
  characters' own voices (the Mac's voices are free; the show's cost money).

## Running it

```bash
# A 30-second film in ~/BotchelorClips/house-cam/test.mp4, no key needed. --sample plays a built-in date.
node scripts/house-cam/stream.mjs --test 30
node scripts/house-cam/stream.mjs --test 30 --sample

# The stream. The key comes from the keychain and is never printed.
security add-generic-password -U -s vault/botchelor/HOUSE_CAM_KEY -a botchelor -w   # paste the stream key when asked
node scripts/house-cam/stream.mjs --to youtube      # or: --to twitch, or a whole rtmp(s):// address
```

The script stops when ffmpeg stops or the stream is not getting out, so whatever runs it (launchd with `KeepAlive`, or
a shell loop) starts it again. The Mac must stay on and awake; when it is off the channel is simply offline.

- `HOUSE_CAM_URL` (https only) is where the stream can be watched. Set, the house page links it. Unset, no page
  mentions a stream.
- On the Mac: `HOUSE_CAM_KEY` in place of the keychain, `HOUSE_CAM_CHROME` for a browser of your choice, `FFMPEG` for
  an ffmpeg that is not on the path, `CROWD_BASE` and `CLIPS_DIR` as for the clips.

## What it costs

Nothing in money. On the Mac it is one headless browser tab taking six pictures a second and one ffmpeg, and the
upload is about 1.2 GB an hour, around 28 GB a day, which matters on a capped connection.
