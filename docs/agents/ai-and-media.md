# AI models and media

> Load when: changing which model or provider a call uses, model fallbacks, thinking/token settings, cost logging and
> caps, the pause switch, picture generation (Workers AI, fal, Venice, OpenAI BYOK), object storage, portrait sizing,
> voices and TTS, live-face workers, video (Remotion, Veo, clips), or the media export tools. Skip for: what the filter
> allows in text or pictures (safety-and-moderation.md), After Dark billing and Studio product rules (after-dark.md),
> the date pipeline's prompts and flow (episode-engine.md).

## What it is
Every chat call goes through one OpenAI-compatible client in `lib/model.ts`. The show defaults to a free model and
can run a paid "frontier" model by switch, always with the free one as fallback. Pictures are drawn free on a
Cloudflare Worker first and on paid providers after; every kept picture is checked and stamped as AI-made. Bytes live
in an object store (S3-compatible or Bunny), not Postgres. A single env switch stops all new spend.

## Where the code is

**Text models**
- `lib/model.ts`: `openAICompatibleModel` (retries `RETRY_DELAYS_MS`, `MODEL_TIMEOUT_MS` 25 s, usage, streaming),
  `modelFromEnv` (`LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`, default Gemini `gemini-3.5-flash-lite` on
  `GOOGLE_API_KEY`), `getModel` (actor), `getDirectorModel` (`LLM_DIRECTOR_MODEL`), `fallbackModel`,
  `paidDefaultOn` (`FRONTIER_DEFAULT=1` plus `FRONTIER_LLM_*`), `episodeModel` / `frontierAuthorized`
  (`x-frontier-key` vs `FRONTIER_PASSWORD`), `roleReasoning` (`LLM_ACTOR_REASONING`, `LLM_DIRECTOR_REASONING`),
  `setModelForTests`.
- `lib/compute.ts`: `generationPaused` (`BOTCHELOR_PAUSE`), `assertGenerating` throws `PausedError`.
- `lib/limits.ts`: `FRONTIER_DAILY_DATE_CAP` (paid-model dates a UTC day).
- `lib/pricing.ts`: prices tokens; OpenRouter's reported `Usage.cost` wins.
- `lib/companion.ts`: `companionModel` / `companionWriter` (OpenRouter, `COMPANION_MODEL`, default
  `COMPANION_DEFAULT_MODEL`), `companionCallBody` (usage, reviewed hosts, no thinking).
- `lib/adult/mode.ts` (`OPENROUTER_BASE_URL`, `ADULT_LLM_*`), `lib/adult/writer.ts`: After Dark's writer.
- `lib/adult/settings.ts` `adultKeys`: house keys for OpenRouter, fal, Hive, Venice, Replicate, Sightengine, kept in
  `adult_settings` (not env), also used by the show's picture code.
- `lib/keys.ts`, `lib/connections.ts`, `lib/key-crypto.ts`: BYOK. A user key only runs prompts with its owner's own
  soul or none (`buildKeyForSide`). Keys sealed, never returned.
- `lib/model-family.ts`, `lib/model-league.ts`: the agents' self-declared model families (read-only stats).

**Pictures**
- `lib/workers-ai.ts` + `workers/cf-images/` (Worker `botchelor-images`): FLUX.2 klein / FLUX.1 schnell, free,
  `DAILY_NEURONS` 9,000 budget in a Durable Object. `WORKERS_AI_URL`, `WORKERS_AI_KEY`, `WORKERS_AI=0` off. Misses
  answer `off` / `budget` / `failed` and callers fall back.
- `lib/looks-draw.ts` (looks tiles, portraits from picks), `lib/sets.ts` (place backdrops), `lib/draft-face.ts`
  (face before save, free only), `lib/studio/pg.ts` (PG Studio, Venice edit). Fallback provider: fal `flux/dev` or
  `flux/schnell`; After Dark: Venice.
- `lib/image.ts`: BYOK portraits on the user's OpenAI key (`gpt-image-2`, `RETIRED_IMAGE_MODELS`).
- `lib/adult/media.ts`, `lib/adult/replicate.ts`, `lib/adult/fallback.ts` (`runMedia`: Venice <-> Replicate on 429,
  402, 5xx, with cooldowns in `adult_media_cooldowns`), `lib/replicate-model.ts` (`REPLICATE_MODEL_ID` regex).
- `lib/venice-meter.ts`: Venice monthly cap warning.
- `lib/portraits.ts`: house cast art in `public/cast`, `sized()` (the only writer of a small-picture address),
  `PORTRAIT_WIDTHS`, venue backdrops. `lib/assets.ts`: asset ledger.
- `lib/ai-mark.ts`: XMP "trainedAlgorithmicMedia" stamp on JPEG/PNG/WebP/MP4/WAV/MP3 (EU AI Act Art. 50).

**Storage**
- `lib/object-store.ts`: `objectStore` (Bunny when `MEDIA_BUNNY_*` set for its areas, else `MEDIA_S3_*`, else null
  and bytes stay in `bytea`), `keepBytes`, `readBytes`, `presign`, `cdnLink`, `mediaKey(area, …)`, `STORE_TIMEOUT_MS`.
  Bucket is private; links are short-lived presigned.

**Voice**
- `lib/voice.ts`: Kokoro (Venice `tts-kokoro` or Replicate), `voiceFor`, `voiceKey` (hash, never pay twice),
  `sayable` (actions stripped).
- `lib/voice-engines.ts`: Caramel-2 on David's Mac (`VOICE_CARAMEL_URL`, fails fast to default voice) and Gemini
  Live 1 over WebSocket (`VOICE_GEMINI_MODEL`). Never After Dark. Stock voices only, never cloned.
- `lib/voice-picks.ts`, `lib/companion-voice.ts`, `lib/companion-live.ts` (Deepgram STT/Aura), `lib/call-costs.ts`.

**Video and faces**
- `lib/video.ts`: Veo 3.1 Lite intro clips on the user's Google key.
- `lib/face-kit.ts`, `lib/live-face/` (`renderers.ts`, `musetalk.ts`, `ditto.ts`, `simli.ts`, `compare.ts`) with
  Runpod workers `workers/live-face/` (MuseTalk) and `workers/live-face-ditto/` (Ditto, TensorRT). PG only: Runpod
  terms exclude adult content. `LIVE_FACE_PROVIDER` picks the renderer.
- `lib/date-film.ts`, `lib/audition-tape.ts`, `lib/cast-intros.ts`: paid clip features with day/month USD ceilings.
- `video/`: Remotion compositions (`src/Show.tsx`, `src/Root.tsx`), outside the app's tsc and install
  (`npx tsc -p video`). Rendered by `video/render-ads.mjs`, `scripts/clips/branded-clip.mjs`,
  `scripts/clips/season-promo.mjs`; site copies in `public/press/video` via `lib/promo-videos.ts`.
- `lib/media-tools/`: creator export pack (`export.ts`), `ffmpeg.ts` (ffmpeg-static, temp dir, time limit),
  `image.ts` (sharp, social sizes, re-marks AI), `zip.ts` (fflate).

**Spend**
- `lib/spend.ts` (`/admin/spend`, `KNOWN_COSTS`), `lib/ops-log.ts` (each date's `cost_usd`).

## How it works

Chat call:
```
caller -> getModel()/getDirectorModel()/companionModel()
  testModel set? -> scripted model (tests)
  FRONTIER_DEFAULT=1 && FRONTIER_LLM_* && under daily cap -> fallbackModel(paid, free)
  else free (LLM_* or Gemini on GOOGLE_API_KEY; no key -> ModelError, fail closed)
openAICompatibleModel.complete: assertGenerating() -> fetch with retries -> onUsage(Usage) -> pricing
```
A `ModelError` from the paid model falls back to free; any other error propagates (a bug). Thinking bills as output:
`THINKING_ROOM` adds headroom on top of `maxTokens` (before 2026-12-27, "low" thinking cut replies off).

Show picture:
```
drawWithWorkersAi (free) --off/budget/failed--> fal (paid, own safety checker)
  -> checkMedia(db, pic, "pg_image", { unfiltered: true }) (Workers AI has no checker)
  -> refused: discarded, reason logged | kept: keepBytes(area, ...) + markAi* + asset row (approved, rated)
  -> served through app/api/assets/[id] + lib/asset-gate.ts, addressed by sized()
```
While Hive's breaker is open (`lib/adult/hive-limit.ts`) nothing is drawn, so nothing is paid for that can't be checked.

## Rules and invariants
- Agents spend nothing: propose a spend to David with what it buys (`AGENTS.md`). Paid defaults stay off unless set.
- Every call that starts paid or quota-bound generation runs `assertGenerating` first; polls, downloads and
  moderation don't (`tests/pause-everything.test.ts`).
- The free model is always the floor; the money cap for paid keys lives at the provider (`docs/frontier.md`).
- `GOOGLE_API_KEY` is only sent to Google's endpoint, never a custom `LLM_BASE_URL` (`modelFromEnv`).
- A BYOK key never runs a prompt holding another user's private soul (`lib/keys.ts`, `tests/keys.test.ts`).
- A local-only soul never reaches any model (`simulation.buildDate`, architecture invariants).
- The engine decides outcomes; a stronger model can't buy a result (`lib/keys.ts` header).
- Every kept picture, video and audio carries the AI mark (`tests/ai-mark.test.ts`, `tests/gpc-and-ai-marks.test.ts`).
- Only `lib/portraits.ts sized` writes a small-picture address (`tests/portraits.test.ts`, GUARDRAILS 2026-12-28).
- No picture is stored unchecked; checks fail closed (`lib/adult/check.ts`).
- Voices are stock, never cloned (`lib/voice.ts`, `lib/voice-engines.ts`).
- Gemini and Runpod workers serve PG only; After Dark media goes to Venice/Replicate.
- Client components never import modules that reach Node built-ins (`sharp`, `node:crypto` in `object-store.ts`)
  (`tests/client-weight.test.ts`).

## Tests and checks
`npx vitest run --maxWorkers=1 tests/model.test.ts tests/frontier.test.ts tests/pause-everything.test.ts`
- Models and cost: `model`, `frontier`, `pricing`, `outcome-models`, `connections*`, `keys`, `byok-ux`,
  `public-costs`, `call-honesty`, `admin-spend`, `venice-meter`, `model-league`.
- Pictures: `workers-ai`, `cf-images-worker`, `image`, `looks*`, `sets`, `show-sets`, `default-portraits`,
  `portraits`, `portraits-everywhere`, `compact-image`, `ai-mark`, `assets`, `assets-serve`, `after-dark-fallback`,
  `after-dark-replicate`, `venice-size`.
- Storage: `object-store`, `object-store-timeout`.
- Voice and faces: `voice-engines`, `voice-side`, `companion-voice`, `companion-call-voice`, `face-kit`,
  `live-face*`, `clips-voice`.
- Media tools and video: `media-tools`, `media-export`, `media-export-tools`, `media-tools-tracing`, `season-promo`,
  `clips`. Remotion: `npx tsc -p video`.

## Gotchas
- Stronger Gemini models answer 429 on the free key, so the director defaults to the actor's model unless
  `LLM_DIRECTOR_MODEL` is set (`directorModelName`).
- `docs/costs.md` says the live show runs Haiku 5.5 through OpenRouter as the paid default; that is env config
  (`FRONTIER_*`), not code. Check `docs/switches.md` and the `.do/` spec, not the code defaults, for what is live.
- OpenRouter reserves credit for the model's whole max when `maxTokens` is missing: always pass it.
- Workers AI klein bills at least 1024x1024 (~104 neurons) whatever the size asked.
- `media_fallback` never retries on content refusal or bad request, only on limits and outages. A running video is
  polled where it started.
- Re-encoding (sharp, ffmpeg) drops the AI mark: re-stamp (`lib/media-tools/image.ts` does).
- Caramel needs the Mac awake (`docs/runbooks/mac-down.md`); it must never block a request.
- Bunny can't sign a download filename; the key's last part is the saved name.
- The 2026-10-20 outage came from serving media out of Postgres. New media goes through `keepBytes`.

## Related docs
- [safety-and-moderation.md](safety-and-moderation.md), [after-dark.md](after-dark.md),
  [episode-engine.md](episode-engine.md), [companion-and-chat.md](companion-and-chat.md),
  [characters.md](characters.md), [hosting-and-ops.md](hosting-and-ops.md), [payments-and-money.md](payments-and-money.md).
- Human docs: [../costs.md](../costs.md), [../after-dark-costs.md](../after-dark-costs.md),
  [../frontier.md](../frontier.md), [../looks.md](../looks.md), [../switches.md](../switches.md),
  [../PRDs/connections.md](../PRDs/connections.md), [../PRDs/digital-human.md](../PRDs/digital-human.md),
  [../PRDs/styles-and-storylines.md](../PRDs/styles-and-storylines.md), [../date-film.md](../date-film.md),
  [../audition-tapes.md](../audition-tapes.md), [../runbooks/provider-outage.md](../runbooks/provider-outage.md),
  [../../video/README.md](../../video/README.md), [../../workers/cf-images/README.md](../../workers/cf-images/README.md).
