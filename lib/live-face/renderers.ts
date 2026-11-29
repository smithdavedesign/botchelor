/**
 * The clip renderers: everything that can turn a clause of a character's voice into a short video of their face saying
 * it (docs/PRDs/digital-human.md, "Renderer compare"). One interface, so the admin compare page (lib/live-face/compare.ts)
 * can run the same line through all of them side by side, and a call can pick one:
 *
 *  - `musetalk` (ours, Runpod; lib/live-face/musetalk.ts): live, about half the clause's length to render.
 *  - `ditto` (ours, Runpod; lib/live-face/ditto.ts): live, the same speed, the whole head from the kit's portrait.
 *  - `ditto:loop` (ours): Ditto driving the kit's loop instead (the loop's body and head motion, Ditto's mouth).
 *  - fal.ai hosted models and Replicate's Wan 2.2 S2V: batch, 20 s to a few minutes a clause, the ceiling of what the
 *    mouth can look like today (OmniHuman, InfiniTalk, Sync lipsync-2, LatentSync, Kling lipsync). A still (the kit's
 *    portrait) or the kit's loop plus the audio in, a video out.
 *  - D-ID's Talks API: batch, from the portrait, on the person's own D-ID key.
 *  - Simli is a stream, not clips (lib/live-face/simli.ts); it's listed so the compare page can say so.
 *
 * A renderer never holds a key: the caller passes the one that applies (the person's Connection for that provider, or
 * the house key for an admin's compare). Costs are estimates from each provider's published per-second price, marked
 * as such; the person's own bill is the truth.
 */
import { runModel } from "../adult/replicate";
import { emoFor } from "../live-face-shared";
import { CHAIN_EXP_SCALE, CHAIN_FADE_IN, CHAIN_FADE_OUT, CHAIN_TAIL_SILENCE_MS, dittoConfig, speakDitto } from "./ditto";
import { MUSETALK_STREAM_PX, runpodConfig, speakClip } from "./musetalk";
import { assertGenerating } from "../compute";
import { soft } from "../soft";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
let testFetch: Fetch | null = null;
/** Tests point the hosted renderers at a stand-in. */
export function setRendererFetchForTests(f: Fetch | null): void {
  testFetch = f;
}
const doFetch: Fetch = (...a) => (testFetch ?? fetch)(...a);

export type RendererProvider = "house" | "fal" | "replicate" | "did" | "simli";
export type RendererKind = "live" | "batch" | "stream";

export type RenderInput = {
  characterId: string;
  /** The kit's portrait and loop as URLs a provider can fetch (absolute), and the loop's bytes for ours. */
  portraitUrl: string | null;
  loopUrl: string | null;
  /** The character's approved cast portrait (the full picture, not the kit's face crop), when they have one. */
  castPortraitUrl?: string | null;
  /** The kit's talking still (the mouth at rest, lib/face-kit-shared.ts TALK_STILL), absolute, once it's drawn: what Ditto animates on calls. */
  talkUrl?: string | null;
  /** The clause: Aura's PCM (16-bit mono at `rate`), the same as a WAV, its length, and a URL a provider can fetch it from. */
  audio: { pcm: Buffer; wav: Buffer; rate: number; seconds: number; url: string };
  /** For ours: the character's ready bundle (lib/live-face/index.ts), or null when there is none. */
  bundleKey: string | null;
  /** The line's words (the compare's line), for renderers that pick an expression from them. */
  line?: string;
};
export type RenderContext = { apiKey: string | null; env: Env; signal?: AbortSignal };
export type RenderResult = { mp4: Buffer; ms: number; cost_usd: number | null; frames?: number; note?: string };

export type ClipRenderer = {
  id: string;
  label: string;
  kind: RendererKind;
  provider: RendererProvider;
  /** The provider's model id, as their API names it. */
  model: string;
  /** One line on what it is and what it takes. */
  about: string;
  /** What a clause costs, roughly, from the provider's published price; null when they don't publish one per second. */
  costHint: string | null;
  /** Whether the compare can run it to an MP4 (a stream can't). */
  runs: boolean;
  /** Whether it's set up on this server (ours: the endpoint and the key). A hosted renderer is ready when there is a key. */
  ready?: (env: Env) => boolean;
  speak: (input: RenderInput, ctx: RenderContext) => Promise<RenderResult>;
};

export class RendererError extends Error {}

const MAX_MP4 = 60 * 1024 * 1024;

/* ----------------------------------------------------------- ours ----------------------------------------------------------- */

/** A 4090 worker's second, Runpod's list price for the ADA_24 pool (workers/live-face/README.md). */
const RUNPOD_USD_PER_SECOND = 0.022 / 60;

const musetalk: ClipRenderer = {
  id: "musetalk",
  label: "MuseTalk (ours, Runpod)",
  kind: "live",
  provider: "house",
  model: "TMElyralab/MuseTalk 1.5",
  about: "The show's own renderer: the kit's idle loop with the mouth painted per frame, on a GPU rented by the second. What calls use today.",
  costHint: "about 1.3–2.2¢ a call minute while it renders",
  runs: true,
  ready: (env) => Boolean(runpodConfig(env)),
  async speak(input, ctx) {
    const cfg = runpodConfig(ctx.env);
    if (!cfg) throw new RendererError("RUNPOD_API_KEY and LIVE_FACE_ENDPOINT aren't set");
    if (!input.bundleKey) throw new RendererError("no bundle: build the character's live face first");
    const t0 = Date.now();
    const out = await speakClip(cfg, { bundle_key: input.bundleKey, pcm: input.audio.pcm, rate: input.audio.rate, start_frame: 0 }, { signal: ctx.signal, timeoutMs: 120_000 });
    const ms = Date.now() - t0;
    return { mp4: Buffer.from(out.video_b64, "base64"), ms, cost_usd: round((out.ms?.total ?? ms) / 1000 * RUNPOD_USD_PER_SECOND), frames: out.frames, note: `${MUSETALK_STREAM_PX}px, ${out.frames} frames` };
  },
};

const ditto: ClipRenderer = {
  id: "ditto",
  label: "Ditto (ours, Runpod)",
  kind: "live",
  provider: "house",
  model: "antgroup/ditto-talkinghead (TensorRT)",
  about: "What calls render: the whole head animated (turns, brows, blinks, a mouth with teeth) from the kit's talking still, the portrait with the mouth at rest, with the mouth driven at 130%. Real time on TensorRT on the same rented GPU.",
  costHint: "about 1.3–2.2¢ a call minute while it renders",
  runs: true,
  ready: (env) => Boolean(dittoConfig(env)),
  async speak(input, ctx) {
    const cfg = dittoConfig(ctx.env);
    if (!cfg) throw new RendererError("RUNPOD_API_KEY and LIVE_FACE_DITTO_ENDPOINT aren't set");
    const source = input.talkUrl ?? input.portraitUrl;
    if (!source) throw new RendererError("no portrait: draw the character's face kit first");
    const t0 = Date.now();
    // Rendered as a call renders a one-clause reply: from the still a call talks from, eased in from it, spoken in the
    // expression the line's words pick at the call's mouth, eased back over appended silence (DittoChain's settings).
    const out = await speakDitto(
      cfg,
      { source_url: source, pcm: input.audio.pcm, rate: input.audio.rate, fade_in: CHAIN_FADE_IN, fade_out: CHAIN_FADE_OUT, tail_silence_ms: CHAIN_TAIL_SILENCE_MS, emo: input.line ? emoFor(input.line) : undefined, exp_scale: CHAIN_EXP_SCALE },
      { signal: ctx.signal, timeoutMs: 120_000 },
    );
    const ms = Date.now() - t0;
    return { mp4: Buffer.from(out.video_b64, "base64"), ms, cost_usd: round((out.ms?.total ?? ms) / 1000 * RUNPOD_USD_PER_SECOND), frames: out.frames, note: `${out.width}px, ${out.frames} frames, from the ${input.talkUrl ? "talking still" : "portrait"}, as a call renders it` };
  },
};

/** The same Ditto with a calmer mouth and head (David, 2026-11-14: "the lips are way unnatural on a companion call"). */
const dittoSoft: ClipRenderer = {
  id: "ditto:soft",
  label: "Ditto, calmer mouth (ours, Runpod)",
  kind: "live",
  provider: "house",
  model: "antgroup/ditto-talkinghead (TensorRT), exp 0.7 / pose 0.85",
  about: "Ditto from the same still as calls with its expression driven at 70% and the head at 85%: the mouth opens less, the head turns less. The same cost and speed.",
  costHint: "about 1.3–2.2¢ a call minute while it renders",
  runs: true,
  ready: (env) => Boolean(dittoConfig(env)),
  async speak(input, ctx) {
    const cfg = dittoConfig(ctx.env);
    if (!cfg) throw new RendererError("RUNPOD_API_KEY and LIVE_FACE_DITTO_ENDPOINT aren't set");
    const source = input.talkUrl ?? input.portraitUrl;
    if (!source) throw new RendererError("no portrait: draw the character's face kit first");
    const t0 = Date.now();
    const out = await speakDitto(
      cfg,
      { source_url: source, pcm: input.audio.pcm, rate: input.audio.rate, fade_in: CHAIN_FADE_IN, fade_out: CHAIN_FADE_OUT, tail_silence_ms: CHAIN_TAIL_SILENCE_MS, emo: input.line ? emoFor(input.line) : undefined, exp_scale: 0.7, pose_scale: 0.85 },
      { signal: ctx.signal, timeoutMs: 120_000 },
    );
    const ms = Date.now() - t0;
    return { mp4: Buffer.from(out.video_b64, "base64"), ms, cost_usd: round((out.ms?.total ?? ms) / 1000 * RUNPOD_USD_PER_SECOND), frames: out.frames, note: `${out.width}px, ${out.frames} frames, mouth at 70%, head at 85%` };
  },
};

/** Ditto from the character's approved cast portrait (the whole picture, the framing the OmniHuman intro had) rather than the kit's face crop. */
const dittoCast: ClipRenderer = {
  id: "ditto:cast",
  label: "Ditto from the cast portrait (ours, Runpod)",
  kind: "live",
  provider: "house",
  model: "antgroup/ditto-talkinghead (TensorRT), the cast portrait as the source",
  about: "Ditto driving the character's full approved portrait instead of the kit's 512-px face crop: the face is smaller in the frame, the picture is the one the show uses, the paste-back sits in a real scene.",
  costHint: "about 1.3–2.2¢ a call minute while it renders",
  runs: true,
  ready: (env) => Boolean(dittoConfig(env)),
  async speak(input, ctx) {
    const cfg = dittoConfig(ctx.env);
    if (!cfg) throw new RendererError("RUNPOD_API_KEY and LIVE_FACE_DITTO_ENDPOINT aren't set");
    if (!input.castPortraitUrl) throw new RendererError("no approved cast portrait for this character");
    const t0 = Date.now();
    const out = await speakDitto(
      cfg,
      { source_url: input.castPortraitUrl, pcm: input.audio.pcm, rate: input.audio.rate, fade_in: CHAIN_FADE_IN, fade_out: CHAIN_FADE_OUT, tail_silence_ms: CHAIN_TAIL_SILENCE_MS, emo: input.line ? emoFor(input.line) : undefined },
      { signal: ctx.signal, timeoutMs: 120_000 },
    );
    const ms = Date.now() - t0;
    return { mp4: Buffer.from(out.video_b64, "base64"), ms, cost_usd: round((out.ms?.total ?? ms) / 1000 * RUNPOD_USD_PER_SECOND), frames: out.frames, note: `${out.width}×${out.height}, ${out.frames} frames, from the cast portrait` };
  },
};

const dittoLoop: ClipRenderer = {
  id: "ditto:loop",
  label: "Ditto on the loop (ours, Runpod)",
  kind: "live",
  provider: "house",
  model: "antgroup/ditto-talkinghead (TensorRT), the kit's loop as the source",
  about: "Ditto driving the kit's idle loop instead of the portrait: head, hair and shoulders move with the loop, the mouth and eyes follow the voice. MuseTalk's recipe with Ditto's mouth, in real time.",
  costHint: "about 1.3–2.2¢ a call minute while it renders",
  runs: true,
  ready: (env) => Boolean(dittoConfig(env)),
  async speak(input, ctx) {
    const cfg = dittoConfig(ctx.env);
    if (!cfg) throw new RendererError("RUNPOD_API_KEY and LIVE_FACE_DITTO_ENDPOINT aren't set");
    if (!input.loopUrl) throw new RendererError("no loop: draw the character's face kit first");
    const t0 = Date.now();
    const out = await speakDitto(
      cfg,
      { source_url: input.loopUrl, pcm: input.audio.pcm, rate: input.audio.rate, start_frame: 0, fade_in: CHAIN_FADE_IN, fade_out: CHAIN_FADE_OUT, tail_silence_ms: CHAIN_TAIL_SILENCE_MS, emo: input.line ? emoFor(input.line) : undefined },
      { signal: ctx.signal, timeoutMs: 180_000 },
    );
    const ms = Date.now() - t0;
    return { mp4: Buffer.from(out.video_b64, "base64"), ms, cost_usd: round((out.ms?.total ?? ms) / 1000 * RUNPOD_USD_PER_SECOND), frames: out.frames, note: `${out.width}px, ${out.frames} frames, on the loop (${out.source_frames ?? "?"} frames) from frame 0` };
  },
};

/* ----------------------------------------------------------- fal.ai ----------------------------------------------------------- */

export const FAL_QUEUE = "https://queue.fal.run";
/** How long a fal.ai job may queue and run: the first compare (2026-11-14) lost four of five to a five-minute wait while LatentSync alone took 4.5 min. */
export const FAL_TIMEOUT_MS = 14 * 60_000;

type FalQueued = { request_id: string; status_url?: string; response_url?: string };
type FalStatus = { status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED"; queue_position?: number; logs?: unknown };

/**
 * One fal.ai queue job: submit, poll its status, read its response, download the video it names. fal's own queue API
 * (https://docs.fal.ai/model-endpoints/queue): the key goes as `Authorization: Key …`.
 */
export async function falRun(apiKey: string, model: string, input: Record<string, unknown>, opts: { timeoutMs?: number; signal?: AbortSignal; everyMs?: number } = {}): Promise<{ output: Record<string, unknown>; ms: number }> {
  const headers = { Authorization: `Key ${apiKey}`, "content-type": "application/json" };
  const t0 = Date.now();
  assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  const submitted = await doFetch(`${FAL_QUEUE}/${model}`, { method: "POST", headers, body: JSON.stringify(input), signal: opts.signal });
  if (!submitted.ok) throw new RendererError(`fal.ai ${submitted.status}: ${(await submitted.text().catch(() => "")).slice(0, 200)}`);
  const q = (await submitted.json()) as FalQueued;
  // The status and response URLs come back with the job, and they are NOT the model's path: for a nested model
  // (fal-ai/kling-video/lipsync/audio-to-video, fal-ai/sync-lipsync/v2, fal-ai/bytedance/omnihuman) they sit under
  // the app id (fal-ai/kling-video/requests/…). Building them from the model path answered 404 until the clock ran out
  // while fal kept rendering (the first compare, 2026-11-14).
  const statusUrl = q.status_url ?? `${FAL_QUEUE}/${model}/requests/${q.request_id}/status`;
  const responseUrl = q.response_url ?? statusUrl.replace(/\/status$/, "");
  const cancelUrl = statusUrl.replace(/\/status$/, "/cancel");
  const deadline = t0 + (opts.timeoutMs ?? FAL_TIMEOUT_MS);
  let misses = 0;
  for (;;) {
    if (opts.signal?.aborted) throw new RendererError("stopped");
    const st = await doFetch(statusUrl, { headers, signal: opts.signal });
    if (st.ok) {
      misses = 0;
      const s = (await st.json()) as FalStatus;
      if (s.status === "COMPLETED") break;
    } else if (st.status === 404 || st.status === 405) {
      // A job not yet listed answers 404 for a moment; a URL that never answers is a bug, not a queue.
      if (++misses > 10) throw new RendererError(`fal.ai status ${st.status} at ${statusUrl}`);
    } else {
      throw new RendererError(`fal.ai status ${st.status}`);
    }
    if (Date.now() > deadline) {
      await doFetch(cancelUrl, { method: "PUT", headers }).catch(() => null);
      throw new RendererError(`fal.ai took longer than ${Math.round((opts.timeoutMs ?? FAL_TIMEOUT_MS) / 1000)} s`);
    }
    await new Promise((ok) => setTimeout(ok, opts.everyMs ?? 2000));
  }
  const res = await doFetch(responseUrl, { headers, signal: opts.signal });
  if (!res.ok) throw new RendererError(`fal.ai result ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return { output: (await res.json()) as Record<string, unknown>, ms: Date.now() - t0 };
}

/** A queued fal.ai job, as its submit answers: enough to ask after it later, from another request (lib/audition-tape.ts). */
export type FalJob = { request_id: string; status_url: string; response_url: string };

/** fal's own queue addresses only: a job's stored links are fetched with the house key, so they never leave fal's host. */
const onFalQueue = (url: string): boolean => url.startsWith(`${FAL_QUEUE}/`);

/**
 * Submits a fal.ai queue job and returns at once with where to ask after it (falRun waits for it instead). For work that
 * outlives the request that started it: the links are kept in a row, and any later request can collect the result
 * (falCheck), so a server restart mid-render doesn't lose a clip that was paid for.
 */
export async function falSubmit(apiKey: string, model: string, input: Record<string, unknown>, opts: { signal?: AbortSignal } = {}): Promise<FalJob> {
  assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  const submitted = await doFetch(`${FAL_QUEUE}/${model}`, { method: "POST", headers: { Authorization: `Key ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify(input), signal: opts.signal });
  if (!submitted.ok) throw new RendererError(`fal.ai ${submitted.status}: ${(await submitted.text().catch(soft("fal: submit error body", ""))).slice(0, 300)}`);
  const q = (await submitted.json()) as FalQueued;
  if (!q.request_id) throw new RendererError("fal.ai queued nothing");
  // As in falRun: the links come back with the job and are not always the model's own path.
  const status_url = q.status_url ?? `${FAL_QUEUE}/${model}/requests/${q.request_id}/status`;
  const response_url = q.response_url ?? status_url.replace(/\/status$/, "");
  if (!onFalQueue(status_url) || !onFalQueue(response_url)) throw new RendererError("fal.ai answered with links off its own queue");
  return { request_id: q.request_id, status_url, response_url };
}

/**
 * Where a submitted job is: still going, or done with what it answered. A job that failed at fal is "done" too, and its
 * result is an error status: that throws, with fal's own words.
 */
export async function falCheck(apiKey: string, job: Pick<FalJob, "status_url" | "response_url">, opts: { signal?: AbortSignal } = {}): Promise<{ done: false } | { done: true; output: Record<string, unknown> }> {
  if (!onFalQueue(job.status_url) || !onFalQueue(job.response_url)) throw new RendererError("not a fal.ai queue job");
  const headers = { Authorization: `Key ${apiKey}`, "content-type": "application/json" };
  const st = await doFetch(job.status_url, { headers, signal: opts.signal });
  if (!st.ok) {
    // A job not yet listed answers 404 for a moment (falRun): the caller's own deadline ends one that never appears.
    if (st.status === 404 || st.status === 405) return { done: false };
    throw new RendererError(`fal.ai status ${st.status}`);
  }
  const s = (await st.json()) as FalStatus;
  if (s.status !== "COMPLETED") return { done: false };
  const res = await doFetch(job.response_url, { headers, signal: opts.signal });
  if (!res.ok) throw new RendererError(`fal.ai result ${res.status}: ${(await res.text().catch(soft("fal: result error body", ""))).slice(0, 300)}`);
  return { done: true, output: (await res.json()) as Record<string, unknown> };
}

/** Asks fal to stop a job nobody is waiting for any more. Never throws. */
export async function falCancel(apiKey: string, job: Pick<FalJob, "status_url">): Promise<void> {
  if (!onFalQueue(job.status_url)) return;
  await doFetch(job.status_url.replace(/\/status$/, "/cancel"), { method: "PUT", headers: { Authorization: `Key ${apiKey}` } }).catch(soft("fal: cancel", null));
}

/** The video a fal.ai job answered with (`video.url`, or the first url in `video`/`output`), downloaded. */
export async function falVideo(output: Record<string, unknown>, signal?: AbortSignal): Promise<Buffer> {
  const v = output.video ?? output.output ?? null;
  const url = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { url?: unknown }).url === "string" ? (v as { url: string }).url : null;
  if (!url) throw new RendererError("fal.ai returned no video");
  return download(url, signal);
}

function falRenderer(o: { id: string; label: string; model: string; about: string; costHint: string | null; usdPerSecond: number | null; input: (i: RenderInput) => Record<string, unknown> | null }): ClipRenderer {
  return {
    id: o.id,
    label: o.label,
    kind: "batch",
    provider: "fal",
    model: o.model,
    about: o.about,
    costHint: o.costHint,
    runs: true,
    async speak(input, ctx) {
      if (!ctx.apiKey) throw new RendererError("no fal.ai key");
      const body = o.input(input);
      if (!body) throw new RendererError("this renderer needs the kit's portrait and loop");
      const { output, ms } = await falRun(ctx.apiKey, o.model, body, { signal: ctx.signal });
      const mp4 = await falVideo(output, ctx.signal);
      return { mp4, ms, cost_usd: o.usdPerSecond === null ? null : round(input.audio.seconds * o.usdPerSecond), note: "fal.ai" };
    },
  };
}

const PROMPT = "A person talking to the camera, natural and calm, small head movements, the same framing throughout.";

const falInfinitalk = falRenderer({
  id: "fal:infinitalk",
  label: "InfiniteTalk (fal.ai)",
  model: "fal-ai/infinitalk",
  about: "Audio-driven video from the portrait, whole head and shoulders moving. 480p, frames to fit the clause.",
  costHint: "fal's per-second price for the model; see your fal bill",
  usdPerSecond: null,
  input: (i) => (i.portraitUrl ? { image_url: i.portraitUrl, audio_url: i.audio.url, prompt: PROMPT, resolution: "480p", num_frames: Math.min(721, Math.max(41, Math.round(i.audio.seconds * 25) + 1)), acceleration: "regular" } : null),
});
const falOmnihuman = falRenderer({
  id: "fal:omnihuman",
  label: "OmniHuman (fal.ai)",
  model: "fal-ai/bytedance/omnihuman",
  about: "ByteDance's OmniHuman from the portrait: the strongest whole-face realism published; slow and dear. David's pick on the 2026-11-14 compare.",
  costHint: "14¢ a second of clip on your fal bill (a 6-s clause ≈ 84¢)",
  usdPerSecond: 0.14,
  input: (i) => (i.portraitUrl ? { image_url: i.portraitUrl, audio_url: i.audio.url } : null),
});
const falOmnihuman15 = falRenderer({
  id: "fal:omnihuman-1.5",
  label: "OmniHuman 1.5 (fal.ai)",
  model: "fal-ai/bytedance/omnihuman/v1.5",
  about: "ByteDance's OmniHuman 1.5 from the portrait, the newer model at the same price; a replay renderer, minutes a clause.",
  costHint: "14¢ a second of clip on your fal bill (a 6-s clause ≈ 84¢)",
  usdPerSecond: 0.14,
  input: (i) => (i.portraitUrl ? { image_url: i.portraitUrl, audio_url: i.audio.url } : null),
});
/** EchoMimicV3's frames per generation window: 49–161 (fal's schema), about the clause's length at 25 fps plus one. */
const echomimicFrames = (seconds: number): number => Math.min(161, Math.max(49, Math.round(seconds * 25) + 1));
const falEchomimic = falRenderer({
  id: "fal:echomimic-v3",
  label: "EchoMimicV3 (fal.ai)",
  model: "fal-ai/echomimic-v3",
  about: "Ant Group's EchoMimicV3 (Apache-2.0, a 1.3 B Wan-based animator) from the portrait: whole head and shoulders, 768 px; a replay renderer, minutes a clause.",
  costHint: "about 20¢ a second of clip on your fal bill (a 6-s clause ≈ $1.20)",
  usdPerSecond: 0.2,
  input: (i) => (i.portraitUrl ? { image_url: i.portraitUrl, audio_url: i.audio.url, prompt: PROMPT, num_frames_per_generation: echomimicFrames(i.audio.seconds) } : null),
});
const falSync = falRenderer({
  id: "fal:sync-lipsync-2",
  label: "Sync lipsync-2 (fal.ai)",
  model: "fal-ai/sync-lipsync/v2",
  about: "Sync Labs' lipsync-2 over the kit's own loop: the nearest like-for-like with ours (a mouth onto our video).",
  costHint: "fal's per-second price for the model; see your fal bill",
  usdPerSecond: null,
  input: (i) => (i.loopUrl ? { video_url: i.loopUrl, audio_url: i.audio.url, model: "lipsync-2", sync_mode: "loop" } : null),
});
const falLatentsync = falRenderer({
  id: "fal:latentsync",
  label: "LatentSync (fal.ai)",
  model: "fal-ai/latentsync",
  about: "ByteDance's LatentSync over the kit's loop (diffusion lip-sync, open weights).",
  costHint: "fal's per-second price for the model; see your fal bill",
  usdPerSecond: null,
  input: (i) => (i.loopUrl ? { video_url: i.loopUrl, audio_url: i.audio.url, loop_mode: "loop" } : null),
});
const falKling = falRenderer({
  id: "fal:kling-lipsync",
  label: "Kling lipsync (fal.ai)",
  model: "fal-ai/kling-video/lipsync/audio-to-video",
  about: "Kling's lipsync over the kit's loop.",
  costHint: "fal's per-second price for the model; see your fal bill",
  usdPerSecond: null,
  input: (i) => (i.loopUrl ? { video_url: i.loopUrl, audio_url: i.audio.url } : null),
});

/* ----------------------------------------------------------- Replicate ----------------------------------------------------------- */

/** Replicate's Wan 2.2 S2V, as the After Dark reels price it (lib/adult/reels.ts): about 2¢ a second of output. */
const WAN_S2V_USD_PER_SECOND = 0.02;

const replicateWanS2v: ClipRenderer = {
  id: "replicate:wan-2.2-s2v",
  label: "Wan 2.2 S2V (Replicate)",
  kind: "batch",
  provider: "replicate",
  model: "wan-video/wan-2.2-s2v",
  about: "Speech-to-video from the portrait, the model the reels' talking shots use; a minute or more a clause.",
  costHint: "about 2¢ a second of clip on your Replicate bill",
  runs: true,
  async speak(input, ctx) {
    if (!ctx.apiKey) throw new RendererError("no Replicate key");
    if (!input.portraitUrl) throw new RendererError("this renderer needs the kit's portrait");
    const t0 = Date.now();
    const file = await runModel(ctx.apiKey, this.model, { image: input.portraitUrl, audio: input.audio.url, prompt: PROMPT }, { maxBytes: MAX_MP4, timeoutMs: 600_000, cancelAfter: "10m" });
    return { mp4: file.bytes, ms: Date.now() - t0, cost_usd: round(input.audio.seconds * WAN_S2V_USD_PER_SECOND), note: "Replicate" };
  },
};

/* ----------------------------------------------------------- D-ID ----------------------------------------------------------- */

export const DID_API = "https://api.d-id.com";

/** One D-ID Talk (https://docs.d-id.com/reference/createtalk): the key goes as `Authorization: Basic <key>`. */
export async function didTalk(apiKey: string, sourceUrl: string, audioUrl: string, opts: { timeoutMs?: number; signal?: AbortSignal; everyMs?: number } = {}): Promise<{ resultUrl: string; ms: number }> {
  const headers = { Authorization: `Basic ${apiKey}`, "content-type": "application/json", accept: "application/json" };
  const t0 = Date.now();
  const created = await doFetch(`${DID_API}/talks`, { method: "POST", headers, body: JSON.stringify({ source_url: sourceUrl, script: { type: "audio", audio_url: audioUrl }, config: { stitch: true } }), signal: opts.signal });
  if (!created.ok) throw new RendererError(`D-ID ${created.status}: ${(await created.text().catch(() => "")).slice(0, 200)}`);
  const { id } = (await created.json()) as { id: string };
  const deadline = t0 + (opts.timeoutMs ?? FAL_TIMEOUT_MS);
  for (;;) {
    await new Promise((ok) => setTimeout(ok, opts.everyMs ?? 2000));
    if (opts.signal?.aborted) throw new RendererError("stopped");
    const res = await doFetch(`${DID_API}/talks/${id}`, { headers, signal: opts.signal });
    if (!res.ok) throw new RendererError(`D-ID talk ${res.status}`);
    const t = (await res.json()) as { status: string; result_url?: string; error?: { description?: string } };
    if (t.status === "done" && t.result_url) return { resultUrl: t.result_url, ms: Date.now() - t0 };
    if (t.status === "error" || t.status === "rejected") throw new RendererError(`D-ID: ${t.error?.description ?? t.status}`);
    if (Date.now() > deadline) throw new RendererError("D-ID took too long");
  }
}

const didTalks: ClipRenderer = {
  id: "did:talks",
  label: "D-ID Talks",
  kind: "batch",
  provider: "did",
  model: "talks (stitch)",
  about: "D-ID's talking-head from the portrait, on your own D-ID key; half a minute a clause.",
  costHint: "D-ID credits, about 1 credit per 15 s",
  runs: true,
  async speak(input, ctx) {
    if (!ctx.apiKey) throw new RendererError("no D-ID key");
    if (!input.portraitUrl) throw new RendererError("this renderer needs the kit's portrait");
    const { resultUrl, ms } = await didTalk(ctx.apiKey, input.portraitUrl, input.audio.url, { signal: ctx.signal });
    return { mp4: await download(resultUrl, ctx.signal), ms, cost_usd: null, note: "D-ID" };
  },
};

/* ----------------------------------------------------------- Simli ----------------------------------------------------------- */

const simli: ClipRenderer = {
  id: "simli",
  label: "Simli (stream)",
  kind: "stream",
  provider: "simli",
  model: "Trinity",
  about: "A live WebRTC face (lib/live-face/simli.ts); heard on a call, not rendered to a clip here. Needs a Simli plan or key with faces.",
  costHint: "about 1¢ a minute on a Simli plan",
  runs: false,
  async speak() {
    throw new RendererError("Simli streams; it can't render a clip");
  },
};

/* ----------------------------------------------------------- the registry ----------------------------------------------------------- */

export const RENDERERS: readonly ClipRenderer[] = [musetalk, ditto, dittoSoft, dittoCast, dittoLoop, falSync, falLatentsync, falKling, falInfinitalk, falOmnihuman, falOmnihuman15, falEchomimic, replicateWanS2v, didTalks, simli];

export const rendererById = (id: string): ClipRenderer | null => RENDERERS.find((r) => r.id === id) ?? null;

/** The renderers a compare can run, in the order shown. */
export const runnableRenderers = (): ClipRenderer[] => RENDERERS.filter((r) => r.runs);

async function download(url: string, signal?: AbortSignal): Promise<Buffer> {
  const res = await doFetch(url, { signal });
  if (!res.ok) throw new RendererError(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_MP4) throw new RendererError("the clip is too big");
  if (!buf.length) throw new RendererError("the clip is empty");
  return buf;
}

const round = (usd: number): number => Math.round(usd * 10_000) / 10_000;
