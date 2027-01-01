# Digital humans: bringing a character's face to life on a call

**Status (checked against the code, 2027-01-01):** mostly shipped. Tier 0 is what a call shows: the kit's portrait and
loop play the whole call (#1529, #2077; `lib/face-kit.ts`, `app/companion/[id]/LiveFace.tsx`), and After Dark's Step in
call shows the same loop (#2079). The lip-sync renderers are in the code behind `LIVE_FACE_PROVIDER`, off unless it is
set: Simli's adapter (built 2026-11-13; its faces need a paid plan, which David hasn't taken), our own renderer,
MuseTalk on Runpod ([Tier 1b](#tier-1b-our-own-renderer-musetalk-on-runpod-serverless); on botchelor.com for admins
from 2026-11-14, #1544, #1566), Ditto with streamed clauses (#1598), and the renderer compare with its key job (#1581).
Not built: a Simli face on a person's own key, a daily cap on face minutes (`LIVE_FACE_MAX_MINUTES_DAY` is read
nowhere), and faces on show dates. The live value of `LIVE_FACE_PROVIDER` was not read: this page records `off` since
2026-11-23, and `.do/show.yaml` lists `musetalk:admins`. The GPT-written proposal this answers is
`Botchelor_Digital_Human_Engine_PRD.docx` beside this file; this page is the review of it and what we're doing
instead, in order of value per dollar.

## What the proposal asked for

A live chest-up face for each character: natural motion, lip sync, two-way voice over WebRTC, "transparent"
presentation with fallbacks, a provider-independent module inside the app, Tavus Phoenix 4.5 benchmarked first,
HeyGen LiveAvatar second, Simli as an extra, in 17–26 engineering days.

## What we already had (checked in the repo, 2026-11-13)

- **Two-way voice is live.** Companion live calls (docs/companions.md, P6): the browser streams the microphone to
  Deepgram Nova-3, the reply streams back in clauses, each PG- and crisis-checked, voiced by Aura-2 as 24 kHz PCM,
  with barge-in and an echo filter, billed by the minute (20 a month with the plan, then 1 token per 10). About a
  second to first audio, about 2¢ a minute. The proposal's "one conversation authority" is this pipeline already.
- **The visitor sees a still round portrait** during the call. That was the whole gap.
- **Faces that move exist on After Dark only** (`lib/adult/presence.ts`): a head-and-shoulders portrait, seven
  expression stills, a 5-second idle loop; `LivingFace.tsx` shows the line's expression. Nothing on the PG side.
- **Lip-synced clips are offline only:** Wan 2.2 S2V on Replicate ($0.02 a second of video, about 65 s to render)
  and Wan 2.6 talking shots. Minutes, not real time.
- **Identity:** portraits are `character_assets` rows (kind `portrait`, approved, `content_rating`), not columns on
  `characters`. Voices are a deterministic pick by pronouns and id (`auraVoiceFor`); nothing is stored.
- **Hosting:** DigitalOcean App Platform, Node servers, SSE only. No WebRTC or WebSocket server. Any live renderer has
  to do its own WebRTC from the browser.
- **The Mac can't render faces:** nothing (LivePortrait, MuseTalk, SadTalker, Kokoro) is installed, and Wan
  image-to-video runs at about 8 minutes per second of video there. The proposal's "FLUX/Qwen/Kokoro locally" don't
  exist locally; they're Replicate and Venice models.
- **Earlier call:** docs/PRDs/theater-immersion.md row 10 parked "a live call" because hosted avatar providers ban
  adult content (Tavus AUP §4.9).

## Verdict

The skeleton is sound (a typed provider adapter, versioned profiles per portrait, server-minted session credentials,
explicit start, per-session metering, fallbacks) and we keep those ideas. The first candidate is wrong, the
transparency plan is a fantasy for every candidate, and the estimate is about three times what's left to build.

| Correction | Why |
|---|---|
| **Tavus can't be first.** | Its acceptable-use policy bans adult content (Botchelor is 18+ even on the PG side); Tavus's docs say background customisation (the green screen) isn't available on Phoenix-4.5 faces; a 30-second minimum per call; $0.26–0.37 a minute, four to five times what a call minute earns. |
| **HeyGen LiveAvatar is a comparison at most.** | Avatar-only mode about $0.09 a minute (over our revenue a minute); no server-side alpha, chroma-key a green stream in a canvas; HeyGen's help centre won't help with photo-avatar backgrounds. |
| **Simli is the fit, not the extra.** | About $0.009–0.01 a minute for rendering; 50 free minutes a month; a face from one photo (preprocess → create → poll); a browser SDK that takes our own PCM16 16 kHz audio (`sendAudioData`, `handleSilence`, `ClearBuffer` on a barge-in). Known weak point: idle and listening motion. To verify in the spike: its terms for an adult-themed platform, background options, minting a session token server-side, concurrency on the cheap plans. |
| **Anam is the backup benchmark.** | One photo, bring your own LLM and voice, 30 free minutes, $12 a month for 50, overage $0.11–0.16 a minute. Only if Simli's identity or idle behaviour fails review. |
| **No live provider ships real alpha.** | Plan on chroma-key in a canvas, or a designed round frame, from day one. The proposal's "native alpha" mode doesn't exist for any candidate. |
| **Pin the voice when a face is made.** | Today it's a hash of pronouns and id; a pronoun edit changes it. The kit should remember its Aura voice (Tier 1). |
| **The identity source is the approved portrait asset.** | Plus After Dark's `adult_presence` portrait where one exists; never new columns on `characters`. |
| **After Dark stays parked.** | Every hosted renderer bans adult output; "fictional adult" doesn't change their terms. After Dark keeps presence and expressions. Only PG companion calls (and later PG show dates) get a live face. |
| **Effort.** | The conversation layer exists, so the proposal's M3 collapses. Tier 0 took a day; the Simli spike and ship is four to six. |

## Cost a call minute (list prices, November 2026; verify on the vendor pages before signing up)

| Layer | $/min | Note |
|---|---|---|
| Deepgram Nova-3 + Aura-2 (today) | ~0.02 | measured, docs/companions.md |
| **Tier 0 living face (ours)** | **0.00** | about 5–8¢ once per character: one Wan 2.2 clip at 480p (~5¢) and, at most, one Qwen edit (~3¢) for the portrait (it was ~29¢ with the six mouth and look stills, retired 2026-11-22: see "The loop is the face") |
| Simli | ~0.01 | 50 free min/month; plans about $10–49/month |
| Anam | 0.11–0.16 | free 30 min; $12/month for 50 |
| HeyGen LiveAvatar (avatar only) | ~0.09 | chroma-key only |
| LemonSlice | 0.16–0.22 | bills idle time |
| Tavus CVI | 0.26–0.37 | AUP bans adult; 30-s minimum |
| D-ID | 0.35–0.50 | |
| **A call minute earns** | **~0.07** | 1 token (~68¢) per 10 minutes after the plan's 20 |

Tier 0 plus Simli is about 3¢ a minute against about 7¢ earned. Everything else loses money a minute at our prices.
The only new spend is a Simli plan (David's, capped, the key under `vault/botchelor/SIMLI_API_KEY`); Tier 0 spends a
few dollars of Replicate credit once per character, a few a day at most.

## Best in class, in order of value per dollar

Kindroid's and Character.AI's sense of presence comes from layering, not from one video stream.

1. **A face that moves with the voice we already stream** (Tier 0, built): the portrait; a breathing, blinking loop
   while they listen; the mouth that fits how loud the voice is right now (closed, parted, open, rounded), read off
   the same audio the call plays; a blink now and then; a smile or a gasp when the line calls for one. Zero a minute,
   works on phones, and the honest fallback for ever.
2. **Real lip-synced video** (Tier 1, Simli) swapped in over the same round frame when the plan allows and the device
   can, so the change is invisible, and Tier 0 the moment it fails.
3. **A scene, not a bust:** the venue behind the face (we have the backdrops), a place sound bed (After Dark has
   them; PG would make its own at about 5¢ a place), captions as the existing transcript.
4. **Consent and controls** already in the call: the microphone only after a tap, Mute, Interrupt, End.

## Tier 0: the face kit (built)

`lib/face-kit.ts`, `lib/face-kit-shared.ts`, `app/companion/[id]/LiveFace.tsx`, table `face_kits`.

### The loop is the face (2026-11-22)

David, 2026-11-22: "the live chat mouth is back to looking very choppy … if we can't get this cleaner and keep the
costs down let's just have a loop of the character like a gif."

- **What he was seeing.** Not the lip-sync renderer: the kit's own mouth. Tier 0 used to stop the loop while they
  talked and swap three still pictures of the mouth (parted, open, rounded) with the voice's loudness. That was built
  as the stand-in for whenever a lip-synced clip didn't come, and since 2026-11-21 it was what every call showed:
  the GPU worker used to be warmed when someone opened a companion's page, and that was moved to the call sheet
  (a look at a thread shouldn't rent a GPU). A cold worker takes 22–32 s to boot, the browser gives a first clip 4 s,
  and calls here run 20–60 s, so no reply ever got its clip. `companion_live_calls` shows it: every call from
  11-21 on has no `face_provider` and 0 `face_seconds`; the calls of 11-14 to 11-16 had Ditto.
- **Why not fix the lip-sync instead.** It only looks right with a worker already hot at the first word. That means
  warming on every page view again (a boot plus the idle timeout, about 4¢ a look, for calls that mostly don't
  happen) or keeping one worker on (about $540 a month on a 24 GB card). Neither is "costs down" before calls earn
  anything. The endpoints themselves are healthy (3 workers ready, 239 jobs done on Ditto's).
- **So the loop is the face.** The kit's living loop (five seconds of them breathing, blinking, glancing at the
  camera, starting and ending at the portrait) plays the whole call: listening, thinking and talking. No picture is
  swapped for a mouth, ever. That they're talking is shown by the ring around the face, which swells with how loud
  their voice is right now (`app/stage/useVoiceRing.ts`, `voiceRing` in `lib/face-kit-shared.ts`; the slow pulse
  stays for a voice that can't be measured, the device's own). Costs nothing a minute, looks the same on the first
  reply as the tenth, and has no provider's terms in it, so After Dark's calls can use the same face. They do since
  #2079 (2026-11-23): Step in's call shows `LiveFace` with the kit's loop
  (`app/after-dark/step-in/[id]/StepInCall.tsx`).
- **A kit is two parts now:** the portrait and the loop, about 5–8¢ (was ~29¢ with the six mouth and look stills).
  Kits drawn before keep those rows (`RETIRED_STILLS`); nothing shows or redraws them.
- **The loop has to actually land (found on the live check, 2026-11-22).** With the face fixed, a call as the audit
  account showed a portrait and the ring but no loop: no character had one. A loop takes a minute or more on Replicate
  and was only collected while a call's page polled for it; calls here last under a minute, so the page had gone, and
  the next poll (the next call, hours later) gave up on it unseen ("gave up waiting"). Now whoever queues a loop
  follows it after their response until it's kept (`followFaceKit`: every 10 s, up to 8 minutes), a loop that's done
  is kept however late it's collected, and a loop nobody collected is drawn again on the next call at once (it isn't
  held against the kit for a day, as a picture that failed its check is). One more thing kept a failed loop from ever
  coming back: a loop queued again kept its row's first creation time, and "too late" was read from that, so a second
  try was given up at its first check, seconds after it was queued. It's read from when the loop was queued now.
- **Lip-sync is switched off, not removed.** Production's `LIVE_FACE_PROVIDER` went from `ditto:plan` to `off` on
  2026-11-23 (the show app's setting): left on, every call by a member or an admin booted a GPU worker that a short
  call never used, and a longer one switched face partway through. Unset (or `off`) is the loop alone. Setting it back
  (`ditto:plan`, `ditto:admins`, `musetalk`…) brings the clips back exactly as before, over the same loop; while
  Ditto is set a kit also draws Ditto's talking still (`kitParts`). Worth turning on again when calls are frequent
  enough that a worker stays warm on its own, or on our own hardware ("With our own hardware", below).

### How a kit is made and shown

- **Made once per approved safe portrait** (the newest `character_assets` portrait rated pg, or a house character's
  reviewed file): the kit's own portrait (collarbones up, mouth closed: their approved portrait as it is when it
  passes the PG check by itself, else edited from it with Replicate's Qwen image edit, the After Dark settings'
  `replicate_keyframe_model`, its safety checker on), kept at 512 px as WebP. The loop is Wan 2.2 image-to-video at
  480p from the portrait (`replicate_video_model`), queued, and kept once three of its frames pass the same check
  (`/api/face-kit` carries ffmpeg for that, next.config.ts).
- **Who starts it, who pays:** nobody per use. A kit is drawn when an account with the plan (or an admin) starts a
  call, live or taking turns, with a character that has none (`ensureFaceKit`): at most `FACE_KIT_PER_DAY` (12) across
  everyone, four an hour, and a failed kit isn't retried on a call for a day. An admin draws or redraws one any time
  with `POST /api/admin/face-kit {character_id}`. A guest's call draws nothing. A new approved portrait means a new
  kit; the old one shows until the new is ready. (David, 2026-11-13: payment gates are my call.)
- **On the call:** `LiveFace` shows the portrait with the loop over it. The loop fades back into the portrait before
  it restarts so the seam never shows; it stays off with reduced motion (then the portrait, and a still ring). No
  kit: their portrait as it is. A kit being drawn arrives part by part: the page polls
  `GET /api/face-kit?character=` every 15 s while the call is on.
- **Served** by `GET /api/face-kit/<id>`: a part never changes once ready, so it's cached for a year, and goes out
  with the AI-generated mark like every drawn picture.
- **Counted:** `face_kit` in the log (stills made, loop queued, failures, the cost estimate, time); never a picture.
- **Tests:** `tests/face-kit.test.ts` (Replicate and the PG check faked; a real clip for the frames),
  `tests/face-kit-shared.test.ts` (what a kit can do, the ring).

## Tier 1: a real-time renderer (next)

What Simli's own pages say (read 2026-11-13; simli.com/pricing, /legal/terms-of-service, docs.simli.com):

- **Plans:** Free $0 (50 min/month, 1 session, template faces only, no custom face); Hobby $10 (1,000 min, 2 sessions,
  **1 custom face a month**); Pro $49 (5,500 min, 10 sessions, **5 custom faces a month**); Scale $249 (27,500 min, 50
  sessions, 25 faces). So the free tier can't try our faces, and a three-character spike needs Pro for one month
  (or Hobby for three months).
- **A custom face** (Trinity-2, `POST /faces/trinity/preprocess` then `/faces/trinity`, poll `generation_status`):
  JPEG/PNG/WebP under 5 MB, at least 512×512, facing the camera, head at least 15% of the height; framed waist-up
  with the torso and hands. **It takes about four hours to build**, builds on one account start at least ten minutes
  apart, and a failed build uses no credit. New accounts get Trinity-2 only.
- **A session:** the server mints a token with `POST /compose/token` (header `x-simli-api-key`; `faceId`,
  `maxSessionLength` 3600 s, `maxIdleTime` 300 s, `handleSilence`, `audioInputFormat` pcm16, a `background_id`,
  streaming size from 512 px); the token lives five minutes and is all the browser gets. `FACE_NOT_ALLOWED` for a face
  another account owns.
- **Terms:** no ban on an 18+ platform and nothing on dating or companion apps. "Don't build tools that may be
  inappropriate for minors: sexually explicit or suggestive content" rules out After Dark, not plainly dressed PG
  faces. Facial recognition is barred (we do none). **Simli takes a perpetual, royalty-free licence to uploaded content
  "for training of AI Models"**: fine for the show's own characters; a creator's own character goes up only with
  their yes (a sentence on the kit's button). Users must be 18+. Cancelling ends access to the faces made.

What's built (same day): `lib/live-face/simli.ts` (faces, status, sessions, nothing else), `lib/live-face/index.ts`
(the registry: `live_faces`, build by an admin, collect on the kit route's poll, a session at a live call's start when
on for the person), `lib/live-face-shared.ts` (our 24 kHz PCM to the renderer's 16 kHz pieces), `LiveFace.tsx` (the
stream over the kit's face, the voice fed to it, Tier 0 back the moment it fails), `companion_live_calls.face_*` for
the spend view, `/api/admin/live-face`. Tests: `tests/live-face.test.ts`, `tests/live-face-shared.test.ts`.

The plan, with those in:

1. **Spend:** Simli **Pro, $49 for one month** (five faces, 5,500 minutes), created by David, capped at the plan
   price; key `vault/botchelor/SIMLI_API_KEY` via `~/ai-stack/bin/secrets add --cap "$49/month"`. Down to Hobby ($10,
   one new face a month, 1,000 minutes) once the cast's faces exist, or off if the spike fails.
2. **Spike (two days, because a face takes four hours):** three characters (photoreal, a different look, anime) as
   Trinity-2 faces from the kit's own portrait (which already fits the specs: facing the camera, head large, 512 px);
   feed recorded Aura audio through `simli-client`; judge identity, idle behaviour, time to first video, the round
   frame over a plain `background_id`; the same three on Anam's free tier for comparison. Results go in this file as
   the decision record.
3. **Adapter:** `lib/live-face/provider.ts` (`capabilities`, `createFace`, `mintSession`, `endSession`,
   `verifyWebhook`), `lib/live-face/simli.ts`, chosen by `LIVE_FACE_PROVIDER` (`off` by default). The server mints the
   five-minute session token at call start (and again on a reconnect); the browser gets only that. The provider's face
   id, its build state and version live on `face_kits` (a face is built once per kit portrait, hours before any call
   can use it; until then the call is Tier 0).
4. **Client:** when a session carries a provider token, `LiveFace` mounts the Simli client over the same round frame,
   resamples Aura's 24 kHz PCM to 16 kHz PCM16 (`toPcm16`), sends each clause, clears the buffer on a barge-in (which
   `liveStep` already signals), and drops back to Tier 0 on any error within 3 s.
5. **Metering and caps:** `companion_live_calls` gains `face_provider`, `face_seconds`, `face_usd_est`; Deepgram and
   Simli join `/admin/spend`'s provider readings; a daily cap `LIVE_FACE_MAX_MINUTES_DAY`; rollout like
   `COMPANION_LIVE` (admins first).
6. **Proof:** Playwright screenshots of a live call with a moving face, desktop and phone, in `docs/screenshots/`.

_Checked 2027-01-01:_ of this plan, the adapter and the client are built (`lib/live-face/simli.ts`, with the registry in
`lib/live-face/index.ts`, not a `provider.ts`; `LiveFace.tsx`), and a call keeps `face_provider` and `face_seconds`
(`companion_live_calls`). Not in the code: `face_usd_est`, the daily cap `LIVE_FACE_MAX_MINUTES_DAY`, and Deepgram or
Simli among the spend readings (`lib/spend.ts`). This page has no record of the Simli plan or the spike; the renderers
that were proved are MuseTalk and Ditto, below.

## Tier 1b: our own renderer (MuseTalk on Runpod Serverless)

David, 2026-11-13, when Simli's faces turned out to need a $49 plan: "is there other solutions that are pay as you go?"
and then "can we try self-hosted MuseTalk on RunPod serverless?". What the market looked like that day (vendor pages,
read 2026-11-13): no hosted live-face vendor sells true pay-as-you-go at the low end; every one is a subscription with
overage on top. Simli Hobby $10/month (one face a month, 1,000 min); bitHuman $20/month plus $1 per 100 credits (2 a
minute self-rendered, $5 a face, no bring-your-own-audio web SDK); Anam ($12 + 16¢/min) and Beyond Presence (€49) ban
"adult entertainment" and promoting "dating services"; HeyGen LiveAvatar $99; D-ID ~35¢/min; LemonSlice from $8 but
14–22¢/min with idle billed. The only metered option is a GPU rented by the second with an open model on it.

**The spike (2026-11-13, pod `bz-musetalk-dev`, RTX 4090 secure at $0.89/h, under $2 in all):** MuseTalk 1.5 (MIT,
weights free for commercial use; `TMElyralab/MuseTalk@0a89dec`) with Juniper's face-kit idle loop as its only
reference and one Aura clause. The lips followed the words, the teeth looked like hers, the pasted mouth region had no
visible edge at 624 px; the loop's own blinks and head motion carried through (the proof page, private:
https://claude.ai/artifact/W3Zcfg52W3RWEN3fiGJ4jj). Numbers from the worker's own self-test on the pod: models load in
9 s; a bundle (landmarks, crops, VAE latents, blend masks for 127 frames) in 37 s; a warm 5.6-s clause in 3.7 s
(audio features 10 ms, render 2.7 s ≈ 52 fps, encode 0.9 s); the first clause on a cold worker paid 4.7 s of Whisper
warm-up, which the worker now does at start. Setting up the environment cost three tries (new setuptools dropped
`pkg_resources`, which `mim` imports; `chumpy` needs pip at build time; MuseTalk's `download_weights.sh` calls
`huggingface-cli` and `gdown --id`, both gone), all folded into the image.

**What's built (same day):**

- `workers/live-face/` (handler.py, Dockerfile, weights.py, README): a dual-mode image (Runpod's golden path 09):
  `pod` runs a self-test, `serverless` serves `prepare` (loop → bundle in the show's object store, asked with `/run`),
  `speak` (one clause's PCM → MP4 with the voice in it, `/runsync`, from `start_frame` so clause after clause continues
  the idle cycle) and `warm`. CUDA 11.8 + torch 2.0.1 + the OpenMMLab stack, weights baked in (~11 GB), built by
  `.github/workflows/live-face-worker.yml` to `ghcr.io/smithdavedesign/botchelor-live-face:<tag>`.
- `lib/live-face/musetalk.ts` (the only code that talks to Runpod: `RUNPOD_API_KEY`, the app's key with Serverless
  endpoints only, and `LIVE_FACE_ENDPOINT`), `lib/live-face/index.ts` now a registry of two (`LIVE_FACE_PROVIDER` =
  `simli[:admins]` | `musetalk[:admins]`; a MuseTalk face is a `live_faces` row whose `provider_face_id` is the
  Runpod job while building and the bundle's key once ready; `liveFaceClips` for a turn), `liveFaceSession` answers
  `{provider: "musetalk", px: 624}` and warms a worker.
- The turn stream: after each piece's `audio_end` the server asks the worker for the clip and sends it as a `video`
  event (`video_fail` when it can't), one after another; `done` waits for them.
- The browser (`LiveFace.tsx`, `CompanionCall.tsx`): with a MuseTalk session each piece's voice is held for its clip
  (`CLIP_HOLD_MS`, 4 s after the voice finished arriving) and the clip plays over the kit's face in the same round
  frame, voice included; a piece whose clip fails or is late plays the plain way with the kit's mouth moving to it;
  the idle loop keeps playing under and between clips. A barge-in drops the clips. The face's element is unlocked by
  the call's first tap so phones let the clips play with sound.
- Runpod: the account holds the two object-store secrets (`MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY`) the
  template references; the endpoint has no network volume and no data-center pin.

**Cost:** a 24 GB worker bills about $0.0125 a minute while it runs (the 4090 tier $0.022), only during a call plus
the idle timeout (30 s); a bundle is 3.5 MB in the bucket; nothing while nobody calls. Against ~7¢ a minute earned.

**Scope:** Runpod's terms of service list "pornography or graphic adult content" as unauthorized, so this serves PG
companion calls only; After Dark keeps Tier 0. Anime faces will likely fail MuseTalk's face detector and stay on
Tier 0 too (the build says so: `no face found`).

**Live proof (2026-11-14 UTC, endpoint `rstlknto5x90ad`, image `dev-4`):** once the package was public the first
worker booted, `warm` passed and every `prepare` failed: the image had numpy 2.2.6, not the pinned 1.23.5, because
mmpose depends on `opencv-python`, whose current wheels need numpy 2, and xtcocotools (mmpose's COCO tools) is
compiled against 1.x ("numpy.dtype size changed"); `warm` never imports mmpose, which is why it passed. Found by
running the same image on a pod with an sshd as its command (the endpoint's worker logs answer 403 to both of our
keys) and fixed with `workers/live-face/constraints.txt` on every pip step plus a build-time import check (#1566).
The same night two Dependabot security bumps (diffusers 0.38, transformers 5.10) had been auto-merged into the
worker's pins and made the image unbuildable; pins restored, `.github/dependabot.yml` leaves that directory alone.
Numbers from the live endpoint: a worker that has the image starts in 22–32 s (a host that doesn't pulls 9.3 GB
first, ~9 min, once); `warm` 44 ms; Juniper's bundle (127 frames) 22.3 s, 3.5 MB; a 5.6-s clause 4.6 s (features
23 ms, bundle load 196 ms, render 3.2 s, encode 1.0 s) with 22 ms of queue when warm; the clip is 624² H.264 at
25 fps with the voice in AAC, 866 KB. On production the admin route built Juniper's face in 31 s, and in the proof
call (Playwright driving Chrome, the microphone and Deepgram's socket faked, everything else real) the first clip
started 0.2 s after the reply's first words on desktop, 4.0 s after the visitor's line; on the phone 4.5 s after the
line, before the transcript line had rendered, and the second clip followed 2 s after the first ended.

**Realism pass (2026-11-14, David: "the mouth is super unnatural in the live call with Juniper. What's going on?"):**
three things, measured on a captured turn (scratchpad `capture-turn.mjs` keeps the clips and voice pieces a real
turn streams):

1. *Two mouths in one reply.* The browser held each piece's voice 4 s for its clip; the clips of a two-piece reply
   came 4.2 s and 5.4 s after their voice ended (the server asked for a clip only once a whole piece's voice was in,
   and rendered the pieces one after another), so pieces fell back to the kit's still-mouth at random, after a
   four-second silence, with the head jumping at every clip edge because the idle loop underneath played on
   regardless. Now the server renders every piece's clip the moment its voice is in, all at once, each starting in
   the idle cycle where the one before ends (the frame count is known from the voice's length: `framesOfPcm`), and a
   long first sentence goes as two pieces split at a clause (`splitFirstPiece`) so the first clip is ready sooner.
   The browser decides once per reply: the first piece's clip within `CLIP_HOLD_MS` (4 s) makes it a clip reply, in
   which every piece waits for its clip (`CLIP_LATE_MS`, 8 s) and plays in order through two video elements that
   hand over frame to frame; late or failed, and the whole reply plays the plain way and its clips are dropped. The
   kit's loop pauses under a clip and takes over where the last clip left off (`loopTimeAtCycleFrame`: the cycle runs
   the loop forward then back, so the handover is at worst a turn, never a jump).
2. *A 16-fps head under a 25-fps mouth.* The kit's loop is a Wan render at 16 fps in a 25-fps file: 38% of its
   frames repeat the one before, so the head stuttered at 16 Hz while MuseTalk drew a new mouth on all 25. The
   worker now re-times such a loop before building the bundle (mpdecimate finds exactly the repeats, 127 → 79;
   minterpolate fills real frames between them, 124 even frames for the same five seconds) and stores the re-timed
   loop, which becomes the kit's loop too (`collectLiveFaces`), so the living face is smooth as well. Kit loop URLs
   now carry `?v=<updated_at>` because the file route caches for a year.
3. *MuseTalk's own mouth.* Small movements, little jaw, a soft pasted region. Its one knob, the mouth-box shift,
   made no visible difference on Juniper at +8, +14 or -6 (openness range 21–28 on the same clause), so it stays 0
   (`LIVE_FACE_BBOX_SHIFT` sets it for new faces). The clip's audio and length are exact (a 2.72-s piece is 2.72 s
   of video with its own waveform), so sync is not the issue; what's left is the renderer's ceiling, and the next
   step past it is a different model (LatentSync or a Wan talking-head pass per clause, both slower) if the first
   two fixes don't carry it.

**Realism pass, measured after it all landed (2026-11-14 06:00–06:40 UTC, #1572 #1574 #1575 #1576 #1577 #1578 #1579;
proof calls on botchelor.com with the stream and the face logged):**

| | before (02:50 UTC) | after |
|---|---|---|
| First clip after the visitor's line | 4.0–4.5 s, or none (both clips of a two-piece reply missed the 4-s hold) | 3.5–5.3 s on six calls, always together with the first words; 1.8–3.2 s after the first piece's voice ended |
| Clip to clip | one after another: 2-s gaps between sentences | handovers frame to frame; 0.3–0.7-s gaps when a 4- or 5-piece reply outran the two warm workers (the endpoint now wakes a worker after a second of queue, up to three, kept a minute) |
| Two mouths in one reply | yes, at random | never: a reply is clips or the plain mouth; with the clips hidden from the page (`DROP_VIDEO=1` in the proof) Dex's reply played plain at 4 s with the kit's five stills cycling and the loop stepped aside |
| Head under the mouth | 16-Hz stutter under a 25-Hz mouth; 1.56× too fast in clips (the kit loops are native 16 fps, 81 frames) | 124 even frames at 25 fps for both the clips and the kit's loop, at the loop's own speed |
| Pieces | the writer's sentences, whole | clauses of about two seconds (`clausesOf`, 44 characters); a very short opener folded into the next piece |

What's left is MuseTalk's own mouth (small, soft) and the model's time to its first words (1.1–1.3 s of the total).

## Renderer compare and BYOK (2026-11-14, David: "build a bunch of top models out and allow the user to BYOK… admin for now, then compare")

One interface, `ClipRenderer` (lib/live-face/renderers.ts): prepare nothing (the kit's portrait and loop are the face), speak a
clause (the Aura audio in; an MP4 out, with the time it took and an estimated cost). Behind it:

| Renderer | Kind | Runs on | What it does |
|---|---|---|---|
| `musetalk` | live | our Runpod worker | what calls use today |
| `fal:sync-lipsync-2`, `fal:latentsync`, `fal:kling-lipsync` | batch | fal.ai | a mouth onto the kit's own loop: the like-for-like comparison with ours |
| `fal:infinitalk`, `fal:omnihuman` | batch | fal.ai | whole head from the portrait: the ceiling |
| `replicate:wan-2.2-s2v` | batch | Replicate | the reels' talking-shot model, from the portrait |
| `did:talks` | batch | D-ID | from the portrait, on a D-ID key |
| `simli` | stream | Simli | listed for completeness; a stream, not a clip |

**The compare** (lib/live-face/compare.ts, `/admin/live-face`): pick a character with a kit and a line; the line is voiced
once in their Aura voice, the WAV kept and served to the providers at `/api/live-face/audio/<uuid>.wav`; every chosen renderer
gets the same kit and audio; the clips land as they finish (the page polls), each with its render time, its estimated cost and
a 1–5 rating that accumulates per renderer across compares. Keys: the admin's own Connection for a provider when they have one,
else the house key (fal and Replicate from the After Dark provider keys; D-ID has no house key).

**BYOK** (lib/connections-shared.ts): a new job, `live_face`, with fal.ai and D-ID as new providers and Replicate joining it;
the renderers are the job's "models". fal's key check is a cancel of a request that doesn't exist (404 with a good key, 401 with
a bad one, nothing spent); D-ID's is its credits endpoint. Nobody but admins sees the compare; the job card shows on
/account/keys like the others.

**A person's renderer for their own calls** (`user_live_face`, `/api/me/live-face`, the "Your calls" box on the compare page):
auto (the server's), MuseTalk clips, or the Simli stream, honoured by `liveFaceSession` and `liveFaceClips` when that
renderer has a ready face for the character and a key. A Simli face on a person's own key is the next step (faces are per
account at Simli). Not built on 2027-01-01: Simli runs on the house's `SIMLI_API_KEY` only (`lib/live-face/index.ts`
`simliKey`).

**Vendors read for an 18+ platform (2026-11-14, scratchpad `vendor-terms.md`):** LemonSlice is the one real-time vendor whose
terms fit (no adult, dating or 18+ clause; avatars "of a person or character"; your own PCM in over WebSocket, video into your
LiveKit/Daily room; $8/month for 41 min then 22¢/min, concurrency 3, idle billed; no alpha). HeyGen LiveAvatar fits technically
(your PCM in, ~9¢/min) but its terms bar third parties from using a customer's key and its moderation policy reserves sole
discretion over anything sexual. D-ID's terms refuse "pornography publishers"; a fallback at best. Hedra's real-time avatar was
shut down in April 2026. Tavus, Anam and Soul Machines are out (consent video of a real person, a dating/adult ban, enterprise).
None gives alpha; the round frame makes that moot.

**First compare, Juniper, "Found a new draft in the lantern room. It hums. I think it's trying to tell me something."
(4.5 s of voice; botchelor.com, 2026-11-14 07:00–07:45 UTC, house keys; three runs because the fal client first cut the
nested models off, #1584 #1585):**

| Renderer | Time to the clip | Cost of the clause | Output | My read of the frames (ratings are David's) |
|---|---|---|---|---|
| MuseTalk (ours) | 2–3 s warm, 33 s with a cold worker | ≈0.15¢ | 624² 25 fps, our loop | the mouth is small and soft; the only one a call can use today |
| Sync lipsync-2 (fal) | 82 s | fal's price | 624² 25 fps, our loop | quiet, closed-ish lips, little more than ours |
| LatentSync (fal) | 4.5 min | fal's price | 624² 25 fps, our loop | a slightly crisper MuseTalk: teeth show more often |
| Kling lipsync (fal) | 2.4 min | fal's price | 624² 30 fps, our loop | the best mouth onto our own loop: round vowels, open shapes, our head motion kept |
| OmniHuman (fal) | 2.0 min | fal's price | 1088² 25 fps, from the portrait | the strongest whole face: expressive, identity held, sharp |
| InfiniteTalk (fal) | 10.7 min | fal's price | 640² 25 fps, from the portrait | lively head and eyes, strong articulation; slow |
| Wan 2.2 S2V (Replicate) | 3.4 min | 9¢ | 512² 16 fps, from the portrait | very expressive, but 16 fps and a different crop |
| **Ditto (ours, 2026-11-14 11:30 UTC, same line)** | **5.9 s warm** (3.4 s of it the render) | ≈0.17¢ | 512² 25 fps, from the portrait | the whole head: turns, blinks, open vowels with teeth; the one that is both live-fast and alive (MuseTalk in the same compare: 33.7 s on a cold worker) |

What it says: for a call, nothing hosted is within an order of magnitude of the two-second budget, and Ditto is (the second
compare, `2d383d5a…`, has the two house renderers side by side for rating); for anything rendered
ahead of time (a date replay in the theater, a showcase reel, a video reply), OmniHuman and Kling-over-our-loop are the two
to put behind the pre-rendered surfaces, Kling when the loop's framing must stay, OmniHuman when the whole face may move.
David's point (2026-11-14): "might be a case for using a more slow model if we are replaying a date, but for live chat
latency matters" is exactly that split, and the `ClipRenderer` interface is what lets a replay call a slow one while calls
keep the fast one. fal's per-clause prices weren't on its OpenAPI; the bill says.

### Ditto (2026-11-14): the spike and the second worker

Ant Group's Ditto (github.com/antgroup/ditto-talkinghead, Apache-2.0; weights digital-avatar/ditto-talkinghead) is the open
equivalent of what the hosted real-time vendors run: a diffusion motion model drives a LivePortrait-style warp of ONE still,
so the whole head moves. Spiked on a rented 4090 (Juniper's portrait, Aura clauses of 2 s and 5.6 s; full report with the
install recipes in `workers/live-face-ditto/SPIKE.md`).

**Verdict: clearly better than MuseTalk, and real time on TensorRT.** From the portrait it turns and tilts the head, moves
the brows, blinks, lets a smile form and fade, and the mouth opens wide on vowels, closes on consonants and shows teeth;
MuseTalk's same clause is a small soft mouth on a fixed head. Identity holds; slight diffusion smoothing; a few frames with
smeared teeth; no edge artefacts at 512 px.

| Path | 2-s clause | 5.6-s clause | GPU memory | Load |
|---|---|---|---|---|
| PyTorch, steady state | 4.1 s (2.1× real time) | 10.9–12.2 s | 4.7 GB | 5.3 s |
| TensorRT, shipped Ampere+ engines, warm | 1.30–1.33 s (0.65×) | 3.56 s (0.63×) | 2.8 GB | 2.7 s, first call +13 s |

TensorRT's output is visually the same as PyTorch's, and 0.65× real time is MuseTalk's own render speed (0.57×): a 2-s
clause ≈ 1.3 s render + our ~1 s of overhead ≈ 2.3 s to the first clip, inside the 4-s hold. Ditto's online (streaming) mode
as shipped is not usable (it wrote 85 of 141 frames and 0 for the short clause; it needs its own flush handling). Gotchas
that cost the spike time: PyPI's `onnxruntime-gpu` is a CUDA-13 build (HuBERT silently ran on CPU: first call 98 s), TensorRT
8.6.1 needs Python ≤ 3.11 and cuDNN 8 beside torch's cuDNN 9, uv's build isolation breaks `tensorrt_libs`. The pod ran
2.4 h at $0.89/h ≈ $2.14 and was deleted the same day.

**Built the same day:** `workers/live-face-ditto/` (CUDA 12.1 + cuDNN 8 base, Python 3.10, torch 2.5.1, TensorRT 8.6.1,
numpy 2.0.1, the twelve engines baked in; jobs `speak` and `warm`, registrations cached per still; pushed as a `ditto-<n>` tag
of the same public GHCR package; endpoint `k6mzbe6h1jgc19`), `lib/live-face/ditto.ts` (`LIVE_FACE_DITTO_ENDPOINT`, same `RUNPOD_API_KEY`) and the
`ditto` renderer on the compare page, so it sits in the same table as the seven above on the same line and face.
Proved on a 4090 pod from the image: engines in 2.7 s, Juniper's 5.6-s clause in 3.16 s (0.55× real time; registration
44 ms, then a 6-ms cache hit), 141 frames at 512². One trap on the way: Ditto's Cython blend step compiles with
`-march=native` on first import, so the binary built on GitHub's runner hit an illegal instruction on Runpod's EPYC hosts
and every worker came up unhealthy; the image now builds it for a portable target (`build-blend.py`).

**Calls on Ditto (built the same evening):** Ditto has no idle cycle to index, so continuity between a reply's clauses is
motion state, not MuseTalk's `start_frame`. The worker now carries it through the job (`state_b64`: the last ten motion
frames, the conditioning frame before them, the 0.4 s of audio under them and the chain's reference frame, about 35 KB), seeds
its own window overlap with it and eases the first five frames from the last rendered one; the first clause of a reply
starts at the still and eases in, the last gets 0.4 s of silence (the lips close on it) and eases pose and expression
back to the still. The server renders a reply as one chain (`lib/live-face/ditto.ts` DittoChain: one clause at a time,
each in about 0.6× its length plus the round trip; a clause whose place isn't known yet waits up to 2.5 s for the next
piece or the reply's end; a failed clause breaks the chain and the next starts afresh), the browser plays the clips as
MuseTalk's, holds a clip's last frame for up to 2.5 s when the next is a beat late instead of dropping to the loop
mid-motion, and restarts the loop at its first frame (the portrait) after a reply (`end_frame` 0), so the only visible
join is between two pictures of the same still. Nothing is built per character: a kit portrait is the face
(`liveFaceClips` → `{ provider: "ditto", source_url }`), `LIVE_FACE_PROVIDER=ditto` or `ditto:admins` (set on production
2026-11-14 17:27 UTC), and a person can pick Ditto for their own calls on the compare page. **Production, the same
evening:** on a warm worker the first clip of a reply 1.6–3.2 s after its clause's voice ended and the next before the
first finished; a cold worker takes 22–32 s to boot, so the first reply of a cold call plays plain at the browser's 4-s
hold and the next gets clips (the endpoint keeps a worker 180 s after its last job; the chain gives a reply up once its
first clause fails, since the rest would render for nothing); the first call for a character renders its idle and
reactions on the same worker, so that one reply's clips ran about a second late, and the second call's session carried
all three (`idle`, `reactions.nod`, `reactions.tilt`, served by `/api/live-face/clip/<id>`). The 512-px portrait is the source (the round frame shows 136 px, so the 624-px loop frame gained nothing). Both
renderers resident on one 24-GB card would fit; they are two images today.

**Idle, reactions and expression (the same night; "The road from here", 1):** the loop between replies is Ditto's too
once the character has it: `lib/live-face/ditto-clips.ts` renders, the first time a Ditto call starts for a character
and in the background, an 8-s idle (silence with a slow sway of the head through Ditto's per-frame pose controls,
fading in from and out to the portrait, so it loops as it is), a nod and a tilt (1.4 s and 1.8 s, from the portrait
back to it), keeps them in `live_face_clips` and the object store (about a cent for the three), and the Ditto session
carries their URLs; the browser loops the idle in place of the kit's Wan loop and plays a nod as the person's sentence
goes in (seven times in ten, never twice within 3.5 s) and a tilt as the reply is thought about (half the rest). Every
join is now still-to-still from one renderer. And each clause is spoken in an expression bank picked from its words
(`emoFor`: a laugh or warmth happy, a gasp surprise, sorrow sad, else neutral), passed to the worker as `emo`; a
writer's own cue on companion lines is the next refinement (not built on 2027-01-01: `lib/live-face-shared.ts` still
reads the line's words only).

**Latency:** a clause's clip arrives roughly two seconds after its voice (render ≈ frames at 50 fps + encode); the
browser holds the voice for it (measured above: the first clip and the first words start together). Simli is nearer one second end to end. If the hold reads as a pause, the next steps
are rendering in shorter pieces, `ultrafast` x264 or a smaller clip, and Runpod's WebSocket load-balancing endpoint
for a continuous stream (golden path 17).

## The road from here (2026-11-14, David: "do 1–5, test along the way"; and what better hardware unlocks)

A deep-research write-up David brought the same day (generative video humans vs neural 3D vs rigged 3D; Tavus Phoenix
4.5, Anam Cara 4.1, HeyGen LiveAvatar; AVTR-1, SoulX-FlashHead, EchoMimicV3-Flash, LiveAvatar, LongCat-Video-Avatar
1.5, StreamAvatar, ICo3D; LAM and NVIDIA Audio2Face-3D; a local Qwen speech stack) agrees with the shape we have (own
the character, memory, voice orchestration and animation state; keep the renderer swappable) and names the gap
(listening behaviour). Its numbers are vendor- or benchmark-reported, not ours. What we take from it, in order:

### Next five

1. **Ditto-rendered idle and listening reactions (the gap).** Between replies Juniper is a Wan loop, not a character
   reacting to you. Render the idle with Ditto too (silence through the chain with a slow pose sway from its per-frame
   pose controls, fading in and out at the still, 6 s, cached per kit portrait in the object store, ~0.13¢ once), so
   idle and talking share one renderer and every join is still-to-still; a small library of reaction clips per
   character (a nod, a tilt, a brow raise, each from the still back to the still) rendered once and played on
   browser events (the person's sentence ended, the reply is being thought about); and the clause's mood steering
   Ditto's expression bank (`emo` 0–7) from the line's text, a writer cue when there is one. Tests: unit for the
   cue→emo mapping and the reaction scheduler; a chain on the endpoint with mixed `emo`; strips of the joins.
2. **A streaming worker: Ditto's online mode over a WebSocket.** The chain still pays a job round trip per clause
   (~0.9 s on top of 0.6× the clause). Ditto's `online_mode` was built for audio in, frames out, continuously; a
   Runpod load-balancing endpoint with a WebSocket server in the worker (golden path 17), the call's server piping
   Aura's PCM in as it arrives and fragmented MP4 back to the browser (MediaSource), one session per call. Removes the
   per-clause wait and the hold; keeps the same `LiveFace` frame. Two to three days; the clip path stays as the
   fallback. *Design (2026-11-14, to build next):*
   - **Worker:** the same image with a second entry point (`MODE_TO_RUN=stream`): an HTTP server on port 8000 for
     Runpod's load balancer (`/ping` health) with a WebSocket route `/session`. A session = one `StreamSDK.setup` with
     `online_mode=True` on the kit portrait (registration cached as today), then `run_chunk` per 6,480-sample HuBERT
     chunk (Ditto's `(3, 5, 2)` window: 3 past, 5 valid, 2 future frames of 40 ms) as PCM arrives; the pipeline's
     threads already run motion → warp → decode → put-back → writer concurrently, so frames come out ~200 ms behind
     the audio plus render time (0.6×). The writer is replaced by an ffmpeg process emitting fragmented MP4
     (`-movflags frag_keyframe+empty_moov+default_base_moof`, one fragment per 5 frames) read back and sent as binary
     WebSocket frames with a running frame index; the audio stays on the server side (the browser already has the
     voice) and is NOT muxed, so the browser aligns by index. Silence is fed when the character isn't talking, so the
     idle is Ditto's live motion rather than a looped clip, and the `ctrl_info` pose controls become a live channel
     (a nod now, a tilt now, a sway while listening). The 2026-11-14 spike's "online mode wrote 85 of 141 frames"
     was the offline flush, not the mode: the session never closes mid-call, and a final zero chunk flushes at the end.
   - **Endpoint:** a LOAD_BALANCER endpoint (`type: "LB"`) on the same pools, `workers.min` 0, scale by requests;
     `wss://<endpoint>.api.runpod.ai/session` with the app's key as a bearer (the key never reaches the browser, so the
     call's server holds the socket). One worker takes several sessions (Ditto is 2.8 GB; the GPU lock serialises
     render steps, so about three concurrent calls per 4090 before frames fall behind).
   - **Server:** `lib/live-face/ditto-stream.ts`: `openStream(cfg, source_url)` → a session object the live route
     feeds (`push(pcm)` per Aura chunk as it arrives, `pose(kind)` for reactions, `close()`); fragments come back as
     `video_frag` SSE events (`{ i: fragment, from_frame, b64 }`) on the same turn stream, the first within ~0.5 s of
     the first audio. The session lives for the call (opened at `start`, kept across turns in a per-call map with the
     SSE stream of the current turn attached), closed at `end` or after 90 s idle.
   - **Browser:** `LiveFace` gains a MediaSource path: one `<video>` fed by a `SourceBuffer` (`video/mp4;
     codecs="avc1.42E01E"`), fragments appended as they come, playback held ~2 fragments behind the append point; the
     voice plays through the existing `PcmPlayer` with a matching 200-ms delay so lips and sound stay together; a stall
     (no fragment for 1.5 s) falls back to the clip path for that reply, then to Tier 0. Safari needs Managed Media
     Source on iOS 17.1+ (feature-detect; else clips).
   - **Proof:** a 2-minute call with mixed clause lengths: frames behind audio ≤ 400 ms steady, no hold, no visible
     join; GPU seconds per call minute (the LB worker bills while the session is open, so an idle call costs: hence the
     90-s idle close and silence-feeding only while the tab is visible).

   **Measured 2026-11-14 (worker op `stream_probe`, image `ditto-8`, a warm 4090, Juniper's 5.64-s clause fed through
   Ditto's online loop at a call's pace): the continuous design above does NOT hold on this GPU.** Ditto's motion
   model predicts 80-frame windows and keeps `80 − overlap_v2` new frames per step, so streaming with small steps runs
   the full diffusion many more times than the chain does (the chain: three steps for 141 frames).

   | Setting | Compute ÷ audio | First frame | Lag behind the audio (p50 / p90 / max) |
   |---|---|---|---|
   | overlap 60, 50 steps, all at once | 1.57× | 1.4 s | 1.7 / 3.0 / 3.1 s |
   | overlap 60, 50 steps, paced | 1.75× | 2.3 s | 3.2 / 3.7 / 3.9 s |
   | overlap 60, 25 steps, paced | 1.37× | 2.0 s | 2.0 / 2.5 / 2.7 s |
   | overlap 70, 25 steps, paced | 1.36× | 1.2 s | 1.7 / 2.0 / 2.1 s |
   | overlap 50, 25 steps, paced | 1.30× | 2.8 s | 2.4 / 2.7 / 2.9 s |
   | overlap 70, 50 steps, paced | 2.07× | 1.8 s | 4.2 / 5.8 / 6.1 s |

   Nothing under 1.3× real time, and the lag grows through the clause; the LMDM's window structure, not the renderer,
   is the floor (the chain renders the same clause at 0.59×). So item 2 becomes **streamed clauses**: the chain exactly
   as it runs today (motion for the whole clause in three steps, state carried clause to clause) with each clause's
   frames sent out while they render, which cuts a clause's time to first frame from "the whole clip" to the motion
   step plus a few frames. Design: the worker's `speak` as a Runpod generator job (`/run` + `/stream/<id>`, the queue
   endpoint we have; no load balancer, no WebSocket): it yields the chain `state_b64` the moment the motion step is done
   (so the next clause's job is queued before this one's frames finish, and the clause-to-clause gap goes), then
   fragmented MP4 pieces with the voice muxed in (ffmpeg on a frame pipe: `frag_keyframe+empty_moov+default_base_moof`,
   200-ms fragments) as the renderer writes frames; the server relays them as `video_frag` SSE events; `LiveFace` plays
   them through a MediaSource buffer (any append boundary is fine; Safari needs Managed Media Source on iOS 17.1+, else
   the clip path). Expected: first frame of a clause ≈ 0.4 s motion + 0.2 s fragment + the round trip, about 0.8–1.0 s
   after its voice is in, against 1.6–3.2 s today; the same GPU cost. A true continuous idle stays a "better hardware"
   item (a 5090 or a model with a smaller window). **Built the same night (image `stream-1`):** worker `speak` with
   `stream: true` (a generator handler; `FragWriter` pipes raw frames into ffmpeg, which muxes the voice and writes
   fragmented MP4 to a pipe read by a thread; the chain loop signals the moment the motion step is done and the state
   goes out first), `lib/live-face/musetalk.ts` `runStream` (`/run` + `/stream/<id>`), `lib/live-face/ditto.ts`
   `speakDittoStream` and the chain's streaming mode (the next clause's job is queued on the state, not the end),
   the route's `video_start` / `video_frag` / `video_end` events when the browser sends `frags: true` on the turn
   (`LIVE_FACE_FRAGS=0` turns it off), and `LiveFace`'s MediaSource path (one MediaSource per reply in sequence mode,
   pieces appended per clause in order, Safari's ManagedMediaSource first, whole clips where neither exists; a plain
   piece takes its turn in the same order; a 4-s stall ends the reply where it is). **Live 2026-11-14 ~19:35 UTC**
   (PR #1598; the Ditto endpoint on image `ditto-11`). Production proof, real admin calls in Chrome on desktop and a
   390-px phone (the microphone and Deepgram's socket faked, the model, the voice and the frames real): a clause's
   `video_start` 0.26 s after its voice ended, its first fragment 1.4 s after, the next clause's job already queued
   on the state before this one's frames began (its start item arrives before them, which the browser orders per
   clause); 135 fragments over nine clauses with no failure; the first picture 0.8 s after the reply's first words
   and 3.7–3.8 s after the visitor's line, against 5.2–6.2 s with whole clips the same afternoon. A run on a worker
   that had just restarted showed the other path: the first clause timed out, the chain gave the reply up and all
   three clauses were failed at once, and the reply played plain over the idle.
3. **AVTR-1: read, don't build.** The most relevant open model in the list (153 M parameters, BOTH sides' audio in so
   the face reacts while listening, 25 fps on a 4060 Ti), but its renderer and streaming backend are non-commercial
   and it depends on InsightFace (also non-commercial). *Checked 2026-11-14 (LICENSE.md, Goodsize Inc., 2026-05-20):*
   the weights' Community License allows commercial use under $10 M revenue, but the renderer and the streamer are
   PolyForm Noncommercial 1.0.0, the streamer carries a patent notice that excludes re-implementing its scheduler and
   dual-stream coordination, and InsightFace's SCRFD/2D106 models are non-commercial; their own words: most commercial
   deployments need all three, by agreement (hello@avaturn.me). Not a dependency. **What the paper gives us** (arXiv
   2609.22913), as rules for our own renderer: two audio channels (the person's and the character's) with a VAD on
   each, never mixed, a gate weighting them; react on 200-ms windows with a 3-s energy history and ~200 ms of
   look-ahead; listening is small pitch/yaw/roll and expression weights with head position fixed, every offset
   hard-clamped, new targets smoothed against the last 3 s; both silent → micro-motion and blinks only; the person
   speaking → reactions within 0–4 s of what they said (their R-DGG analysis). Item 1's nod-on-sentence and
   tilt-on-thinking are the first two of these; the next are a brow or small nod on the person's emphasis and pauses
   while they speak (the browser has their VAD and level already), then the same from the streaming worker (item 2).
   *Built 2026-11-15 (#1617):* a brow raise as the person starts talking and a nod at a pause once they have talked a
   while (`app/companion/[id]/CompanionCall.tsx` `heardWords`; the clip is `brow` in `lib/live-face/ditto-clips.ts`).
   Like the nod and the tilt, they play only while Ditto is the renderer.
4. **LAM spike for the theater stage: cancelled on licence (2026-11-14).** Alibaba's one-shot Gaussian head would
   have given the browser a face to render for free with real transparency and a camera, but the weights in the repo
   are CC BY-NC 4.0 (`LICENSE_WEIGHT`; the HF card contradicts it and a June question about commercial use has no
   answer), the FLAME head model it loads is research-only or, in its Open form, bars pornographic use (we are an 18+
   site even on the PG side), and the WebGL renderer is a 4 MB built bundle with no source. Head only, flat
   background, export needs Blender and the FBX SDK. Revisit only if Alibaba relicenses the weights; a day saved.
5. **Replay renderers on the compare page: EchoMimicV3-Flash and SoulX-FlashHead (done 2026-11-14: one in, one out).**
   The slow lane (replays, reels, video replies), not calls: EchoMimicV3-Flash measured 33.7 GB in an independent run
   (a 48 GB Runpod card), SoulX FlashHead Lite 5.8 GB at a softer quality. Hosted first where a provider has them (a
   `ClipRenderer` each), our own worker only if none does; licences checked before either joins the registry.
   *Checked 2026-11-14:* EchoMimicV3 is
   Apache-2.0 end to end (code, weights under `BadToBest/EchoMimicV3`, the Wan 2.1 Fun base) and fal hosts it as
   `fal-ai/echomimic-v3` at $0.20 per generated second (image + audio + prompt, 49–161 frames a window; probably the
   non-Flash build); it is on the compare page as `fal:echomimic-v3`. Self-hosting the Flash build is 12 GB but slow
   (one independent A40 run: ~2.4 min per output second), so hosted it stays. Replicate has no V3. **SoulX-FlashHead is
   not joining:** its code and the Pro variant are Apache-2.0, but the fast Lite variant ships Lightricks' LTX 0.9
   VAE under a research-only RAIL licence (no commercial use), the clean Pro variant runs 10.8 fps on a 4090 (Ditto's
   own paper table has Ditto at 45) and needs two 5090s for real time, the one independent benchmark (Tight Studio,
   2026-08-23) called it "the least convincing result" (tight crop, softer identity, weaker mouth), it has no listening
   mode and no network API, fal's `fal-ai/flashhead` 404s (delisted mid-2026) and the only live host is WaveSpeed,
   which we don't hold. Nothing it does that Ditto doesn't do better for us.

### The lips (2026-11-15, David: "the lips are way unnatural on a companion call")

**What was wrong.** The kit's portrait has a closed-lip smile, and Ditto keeps the source's expression and adds the
voice's motion on top: the smile holds while the jaw opens, so every word shows teeth through a grin and the lips never
close between words. At Ditto's own amplitude the mouth also barely changes shape. Ditto on the loop (`ditto:loop`)
doesn't fix it: the loop is drawn from the same smiling portrait.

**Measured** on Juniper's own reply (her Aura voice, 9.9 s), one worker, mouth strips at 8 fps:

| Source | Mouth amplitude | What the mouth does |
|---|---|---|
| Kit portrait (closed-lip smile) | 1.0 (what calls did) | a grin with teeth on every word, small shape changes, never closes |
| Kit portrait | 1.3 | clearer shapes, real "oh" rounds, still the grin |
| Kit portrait | 1.6 | mugging: wide toothy grin |
| Cast portrait (mouth at rest) | 1.0 | natural shapes, lips close between words, no grin |
| Cast portrait | 1.3 | the best: articulate, closes on p/b/m, no grin |

**The fix (built).** A kit gets an eighth still, the *talking still* (`TALK_STILL`): its portrait with the mouth at
rest, lips together, not smiling. The page never shows it; Ditto animates it (`lib/live-face/ditto-clips.ts`
`dittoSource`), and the idle and reaction clips are drawn again from it so every join is one face. Calls drive the mouth
at 1.3 (`CHAIN_EXP_SCALE`); the compare's `ditto` row renders exactly that, `ditto:soft` the same still at 0.7. A kit
drawn before gets just the talking still on its next call (about 3¢, counted in the day's 12) and its clips again
(about a cent).

**The outage the same night.** Runpod began placing Ditto workers on "RTX PRO 6000 Blackwell Server Edition MIG
1g.24gb" slices inside the 24 GB pools. The worker's TensorRT 8.6 engines are built for Ampere and Ada and can't load
there (`'NoneType' object has no attribute 'set_input_shape'`), so every Ditto job failed and calls played their plain
voice. Fixed by excluding that type on both endpoints (`gpu.excludedTypes`, sent together with `gpu.pools`); workers
landed on 4090s and the next live turn streamed every clause. Engines rebuilt on TensorRT 10 for Blackwell would let
those cards back in.

**Who gets it (2026-11-15, David: "make sure the pricing is set up for this").** Until then the face was admins only
(`ditto:admins`), so no visitor could have it at any price. It is now a Companion Plan perk: `LIVE_FACE_PROVIDER=
ditto:plan` gives it to admins and plan members, a non-member's call screen offers the plan instead, and the plan page
and `/pricing` list it. No separate charge: it rides on the call's minutes (20 a month in the plan, then 1 token for
10; 40 a month since #2751, `lib/companion-shared.ts` `COMPANION_EXTRAS`). At ~1.3¢ of GPU a face minute plus ~2¢
for the voice, a call minute costs ~3.3¢ against ~7¢ sold, so the face needs no price of its own; a non-member's
call never wakes a worker.

### With our own hardware (when users pick up; David moves the system then)

Everything that renders is portable: the two worker images are plain Docker + CUDA 12 with a Python handler, and the
app only knows a queue URL and a key (`RUNPOD_API_KEY`, `LIVE_FACE_ENDPOINT`, `LIVE_FACE_DITTO_ENDPOINT`). A move is
the same images on a box behind a small job API (Runpod's worker SDK runs locally too) and those three env vars.

| Machine | What it runs live | What stays out |
|---|---|---|
| The Mac (M1 Pro, 16 GB, shared with Ollama and OpenClaw) | nothing live; kit stills and loops keep coming from Replicate | every CUDA model |
| A 5090 box (32 GB GDDR7, 128 GB RAM) | Ditto (2.8 GB) and MuseTalk (~6 GB) resident with no cold start, the idle and reaction libraries, Ditto's continuous online mode (1.3–1.6× real time on a 4090, measured 2026-11-14; a 5090 is roughly 1.6× a 4090, so about even, one call per card), an AVTR-1-class dual-audio model (if ever licensable) or SoulX-FlashHead Lite, Qwen3-TTS voice cloning for consistent character voices, a local 8–14 B LLM | EchoMimicV3-Flash at its measured 34 GB, LongCat (47 GB), LiveAvatar (5× H800) |
| An RTX PRO 6000 Blackwell (96 GB, ~$14k) | all of the above plus EchoMimicV3-Flash and LongCat for replays, batch and live side by side | LiveAvatar-class multi-GPU models |

The crossover is far off in money and near in latency. A Runpod 4090 costs about $0.022 a render minute and a call
minute needs about 0.6 of one (~1.3¢), so a $2,500 5090 box breaks even after roughly 190,000 call minutes, which at
twenty minutes a person a month is about 9,500 user-months, before power. What the box buys sooner is no cold start,
no per-job round trip, renderers resident together, and the freedom to keep an idle library warm. Until then: rent by
the second, scale to zero, and keep the images portable. Not on any list: training our own video model.

## Cast video intros (2026-11-14, OmniHuman where it pays)

David's ratings on the compare: MuseTalk 4 and LatentSync 4 (a mouth onto the kit's loop), Ditto from the still 1 (then
about 3 with the call's fades and expression, as were Ditto on the loop and MuseTalk in the three-way render), and
"OmniHuman was good". OmniHuman on fal is 14¢ a second of output and two minutes a clause, so it is a replay renderer:
his yes was "the cast on the show only, as a demo". `lib/cast-intros.ts`: for everyone on this season's show, a line
from their bio (`introLineFor`, their name and the bio's first sentences, at most 150 characters ≈ 9 s), voiced by Aura
in their call voice, rendered once by `fal:omnihuman` from their approved portrait on the house fal key, kept in
`character_intros` and the object store, shown on their contestant card under the header (`.intro-card`, muted
autoplay with controls, labelled AI-generated), served by `/api/cast-intro/<id>/intro.mp4` (the voiced line at
`audio.wav` for fal). Admin: `POST /api/admin/cast-intros` (one character, or the show's cast that lacks one), `GET`
lists them. About $1.30 a character, once.

## Not doing

Tavus, HeyGen, D-ID or LemonSlice as the first provider (cost and terms above); an After Dark live face (every
provider's terms, Runpod's included); our own GPU fleet (a worker rented by the second is not one); rendering on the
Mac (16 GB, no CUDA); a WebSocket or WebRTC server on DigitalOcean; browser segmentation of a provider's stream in v1.

## Open with David

- PG show dates (two faces on the theater stage) after companions, or companions only for now?
- Should a creator be able to draw their own character's kit from the companion page (free with the plan, as the
  call does, or priced like After Dark's presence)?
