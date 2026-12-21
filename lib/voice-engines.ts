/**
 * The two voice engines added beside Venice's (2026-12-21, David: "Let's add both and allow byok to botchelor"), each
 * saying one line in a picked voice (lib/voice-picks.ts) and handing back a WAV. lib/voice.ts sayPicked picks between
 * them; neither is used for After Dark (Gemini's terms bar sexual content, and Caramel is said on the Mac).
 *
 *  - **Caramel-2** (naklecha/caramel-2, Apache 2.0 by Cloudy: free, commercial use allowed). It runs on Apple Silicon
 *    only (MLX), so the show can't run it on DigitalOcean: it's said by a small server on David's Mac (the ai-stack's
 *    caramel server), reached at VOICE_CARAMEL_URL with VOICE_CARAMEL_TOKEN. Mac off or asleep: the call fails fast and
 *    the line is said in the character's default voice instead, so the site never waits on the Mac
 *    (docs/runbooks/mac-down.md). The contract: POST `<url>/speak` `{ text, voice, style }` → `audio/wav`.
 *  - **Gemini Live 1** (`gemini-live-1`, Google's Gemini API). A real-time model: there's no request-and-answer speech
 *    endpoint, so one line is a short WebSocket session (BidiGenerateContent, the key in a header) told to read the words exactly, its 24 kHz
 *    PCM gathered into a WAV. On the owner's own Google key (Connections' Voices job) or the house key.
 *
 * Neither ever clones a voice: stock voices only.
 */
import { z } from "zod";
import { assertGenerating } from "./compute";
import { wavOf } from "./date-film-wav";
import { soft } from "./soft";

/** The most a line's audio may be (the same as Venice's, lib/voice.ts MAX_AUDIO_BYTES). */
const MAX_BYTES = 20 * 1024 * 1024;

/** A line not back by then is left to the default voice: the theater has moved on (lib/voice.ts VOICE_TIMEOUT_MS). */
const TIMEOUT_MS = 25_000;

/** Caramel answers in a few seconds when warm; one that doesn't answer at all (the Mac asleep) is given up on sooner. */
const CARAMEL_CONNECT_MS = 4_000;

export const GEMINI_LIVE_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

/** Gemini Live 1's id in the Gemini API (Google's launch post, 2026-12-16). VOICE_GEMINI_MODEL overrides it. */
export const GEMINI_VOICE_MODEL = "gemini-live-1";

/** What the model is told: say the words, nothing else. A dialogue model otherwise answers them. */
export const READ_ALOUD =
  "You are a voice actor reading one line of a script. Say the user's text aloud exactly as written, word for word, in a natural voice that suits it. Do not answer it, add to it, translate it or comment on it.";

type Env = Record<string, string | undefined>;

type Fetch = typeof fetch;

/** What's used of a WebSocket: binaryType "arraybuffer" makes every frame a string or an ArrayBuffer. */
type Socket = Pick<WebSocket, "send" | "close"> & {
  binaryType: string;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: string | ArrayBuffer }) => void) | null;
  onerror: (() => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
};

type SocketCtor = new (url: string, init: { headers: Record<string, string> }) => Socket;

let testFetch: Fetch | null = null;
let testSocket: SocketCtor | null = null;

/** Tests stub Caramel's server and Gemini's socket. */
export function setVoiceEnginesForTests(stubs: { fetch?: Fetch | null; socket?: SocketCtor | null }): void {
  if ("fetch" in stubs) testFetch = stubs.fetch ?? null;

  if ("socket" in stubs) testSocket = stubs.socket ?? null;
}

export type EngineAudio = { bytes: Buffer; mime: "audio/wav" };

/* ------------------------------------------------------------- Caramel-2 ------------------------------------------------------------- */

/** Where Caramel is said, or null while it's off (VOICE_CARAMEL_URL unset). https only, its own address. */
export function caramelConfig(env: Env = process.env): { url: string; token: string | null } | null {
  const url = env.VOICE_CARAMEL_URL?.trim().replace(/\/+$/, "");

  if (!url || !/^https:\/\/[^/\s]+/.test(url)) return null;

  return { url, token: env.VOICE_CARAMEL_TOKEN?.trim() || null };
}

/** Caramel's tones (its model card): one per line, from what the line's action shows. */
export const CARAMEL_STYLES = ["normal", "thinking", "happy", "excited", "serious", "shout"] as const;

export type CaramelStyle = (typeof CARAMEL_STYLES)[number];

const CARAMEL_TONES: readonly (readonly [RegExp, CaramelStyle])[] = [
  [/\b(?:shout|yell|scream|bellow|roar)(?:s|ing|ed)?\b/i, "shout"],
  [/\b(?:squeal|bounc|gush|cheer)(?:s|es|ing|ed|e)?\b|\bexcited/i, "excited"],
  [/\b(?:laugh|giggl|grin|beam|smil|chuckl)(?:s|es|ing|ed|e)?\b/i, "happy"],
  [/\b(?:ponder|hesitat|muse|frown)(?:s|es|ing|ed|e)?\b|\bthinks?\b|\bthinking\b/i, "thinking"],
  [/\b(?:serious|stern|solemn|grave)(?:ly)?\b/i, "serious"],
];

/** The tone a line is said in, from its *actions* ("*laughs*" → happy); "normal" without one. */
export function caramelStyle(text: string): CaramelStyle {
  const action = (text.match(/\*[^*]+\*/g) ?? []).join(" ");

  return CARAMEL_TONES.find(([re]) => re.test(action))?.[1] ?? "normal";
}

/** One line in a Caramel voice ("caramel-2-female"), on the Mac's server. Throws when it's off, away or wrong. */
export async function caramelVoice(words: string, voice: string, style: CaramelStyle = "normal", env: Env = process.env): Promise<EngineAudio> {
  const cfg = caramelConfig(env);

  if (!cfg) throw new Error("Caramel isn't set up (VOICE_CARAMEL_URL)");
  assertGenerating(env); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  // The Mac asleep never answers: give up on the connection early, the whole line at the usual limit.
  const connect = new AbortController();
  const early = setTimeout(() => connect.abort(), CARAMEL_CONNECT_MS);

  const headers = new Headers({ "content-type": "application/json" });

  if (cfg.token) headers.set("authorization", `Bearer ${cfg.token}`);

  const res = await (testFetch ?? fetch)(`${cfg.url}/speak`, {
    method: "POST",
    headers,
    body: JSON.stringify({ text: words, voice, style }),
    signal: AbortSignal.any([connect.signal, AbortSignal.timeout(TIMEOUT_MS)]),
  }).finally(() => clearTimeout(early));

  if (!res.ok) throw new Error(`Caramel ${res.status}: ${(await res.text().catch(soft("voice: caramel's error body", ""))).slice(0, 120)}`);
  const bytes = Buffer.from(await res.arrayBuffer());

  if (bytes.length < 44 || bytes.length > MAX_BYTES || bytes.toString("latin1", 0, 4) !== "RIFF") throw new Error("Caramel returned no usable audio");

  return { bytes, mime: "audio/wav" };
}

/* ------------------------------------------------------------ Gemini Live ------------------------------------------------------------ */

/** The model Gemini voices are said with. */
export const geminiVoiceModel = (env: Env = process.env): string => env.VOICE_GEMINI_MODEL?.trim() || GEMINI_VOICE_MODEL;

/** A server message's text, whether it came as text or as bytes (Gemini sends its JSON in binary frames). */
const frameText = (data: string | ArrayBuffer): string => (data instanceof ArrayBuffer ? Buffer.from(data).toString("utf8") : data);

/** The parts of a Live API server message used here (ai.google.dev/api/live); anything else in it is ignored. */
const LiveMessage = z.object({
  setupComplete: z.unknown().optional(),
  serverContent: z
    .object({
      modelTurn: z.object({ parts: z.array(z.object({ inlineData: z.object({ mimeType: z.string().optional(), data: z.string().optional() }).optional() })).optional() }).optional(),
      turnComplete: z.boolean().optional(),
      interrupted: z.boolean().optional(),
    })
    .optional(),
  error: z.object({ message: z.string().optional() }).optional(),
});

/** One server message, or null for a frame that isn't one. */
function liveMessage(data: string | ArrayBuffer): z.infer<typeof LiveMessage> | null {
  try {
    const parsed = LiveMessage.safeParse(JSON.parse(frameText(data)));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The sample rate in a mime type like "audio/pcm;rate=24000" (Gemini's output is 24 kHz unless it says otherwise). */
export const pcmRate = (mime: string | undefined): number => Number(/rate=(\d+)/.exec(mime ?? "")?.[1]) || 24_000;

/**
 * One line in a Gemini voice ("Kore"), on `apiKey` (the owner's own, or the house's). The key goes in a header
 * (x-goog-api-key, as lib/connections.ts checkKey sends it), never the address, and is never logged or thrown. `model`:
 * the owner's Voices job's model, else VOICE_GEMINI_MODEL, else Gemini Live 1.
 */
export function geminiVoice(apiKey: string, words: string, voiceName: string, env: Env = process.env, model: string = geminiVoiceModel(env)): Promise<EngineAudio> {
  assertGenerating(env); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  // SAFETY: Node's WebSocket (undici) takes `{ headers }` as its second argument (checked on Node 22 and 24) and has
  // every member Socket names; the DOM typing only knows the browser's protocols argument.
  const Ctor: SocketCtor = testSocket ?? (WebSocket as unknown as SocketCtor);

  return new Promise<EngineAudio>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let rate = 24_000;
    let size = 0;
    let done = false;
    const ws = new Ctor(GEMINI_LIVE_URL, { headers: { "x-goog-api-key": apiKey } });
    ws.binaryType = "arraybuffer";

    const finish = (err: Error | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);

      try {
        ws.close();
      } catch {
        // already closed
      }

      if (err) return reject(err);

      if (!size) return reject(new Error("Gemini returned no audio"));
      resolve({ bytes: wavOf(Buffer.concat(chunks), rate), mime: "audio/wav" });
    };

    const timer = setTimeout(() => finish(new Error("Gemini voice timed out")), TIMEOUT_MS);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          setup: {
            model: `models/${model}`,
            generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
            systemInstruction: { parts: [{ text: READ_ALOUD }] },
          },
        }),
      );
    ws.onmessage = (ev) => {
      const msg = liveMessage(ev.data);

      if (!msg) return;

      if (msg.error) return finish(new Error(`Gemini: ${(msg.error.message ?? "error").slice(0, 120)}`));

      if (msg.setupComplete !== undefined) {
        ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: words }] }], turnComplete: true } }));

        return;
      }

      for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
        const audio = part.inlineData;

        if (!audio?.data || !audio.mimeType?.startsWith("audio/pcm")) continue;
        rate = pcmRate(audio.mimeType);
        const pcm = Buffer.from(audio.data, "base64");
        size += pcm.length;

        if (size > MAX_BYTES) return finish(new Error("Gemini's audio was too long"));
        chunks.push(pcm);
      }

      if (msg.serverContent?.turnComplete || msg.serverContent?.interrupted) finish(null);
    };

    ws.onerror = () => finish(new Error("Gemini voice: the connection failed"));
    // Google closes with a reason when the key or the model is refused (1007/1008): say it, never the address.
    ws.onclose = (ev) => finish(size ? null : new Error(`Gemini voice: closed${ev?.code ? ` ${ev.code}` : ""}${ev?.reason ? ` (${String(ev.reason).slice(0, 120)})` : ""}`));
  });
}
