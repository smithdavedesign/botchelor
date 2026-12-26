/**
 * Voices (shared): a character's lines said out loud in a stock voice of their own, never a cloned one. After Dark's
 * voiced nights (lib/adult/voice-lines.ts) and companions' voice notes (lib/companion-voice.ts) both say lines here.
 *
 *  - One voice per character: Kokoro's, picked once from their pronouns and id (voiceFor), the same in every reel, night
 *    and voice note. On Replicate's Kokoro by its own names (replicateVoice). After Dark's nights can use a better model
 *    on Venice ("model:name", modelVoice); a companion's voice note is always Kokoro.
 *  - Said where After Dark's media is made (`media_provider`: Venice's `tts-kokoro`, or Replicate's Kokoro by its
 *    version), on the other when that one is limited (lib/adult/fallback.ts runMedia).
 *  - Only what a line says is voiced: its *actions* come out (sayable).
 *  - Callers keep what's said by a hash of the voice and the words (voiceKey), so a line is never paid for twice.
 */
import { createHash } from "node:crypto";
import type { Db } from "./db";
import { providerError, runMedia, type Ran } from "./adult/fallback";
import { runModel } from "./adult/replicate";
import { logRequest } from "./adult/request-log";
import { adultKeys, getAdultSettings, type VoiceModel } from "./adult/settings";
import { pickVoice, voicePick, type VoiceEngine } from "./voice-picks";
import { caramelConfig, caramelStyle, caramelVoice, geminiVoice } from "./voice-engines";
import { jobKey, recordUse } from "./connections";
import { logSoft, soft } from "./soft";
import { pickBySide, type VoiceSideOf } from "./voice-side";
import { assertGenerating } from "./compute";

const VENICE = "https://api.venice.ai/api/v1";

/** The most of a line that's said (Kokoro's input). */
export const VOICE_TEXT_MAX = 600;
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
/**
 * A line's voice not back by then is left silent: the theater has moved on (it waits 8 s), and a model starting cold can
 * take minutes (Orpheus took 297 s cold and 4 s warm, 2026-10-29), longer than the route's 60 s.
 */
const VOICE_TIMEOUT_MS = 25_000;

type Fetch = typeof fetch;
let testFetch: Fetch | null = null;
/** Tests stub Venice's speech endpoint. */
export function setVoiceFetchForTests(f: Fetch | null): void {
  testFetch = f;
}
const doFetch: Fetch = (...a) => (testFetch ?? fetch)(...a);

/** Kokoro's stock voices, by how a character is referred to. */
const VOICES = {
  she: ["af_bella", "af_nicole", "af_sarah", "af_heart", "af_nova", "af_jessica", "af_kore", "af_aoede"],
  he: ["am_onyx", "am_michael", "am_adam", "am_eric", "am_liam", "am_fenrir", "am_echo", "am_puck"],
  they: ["af_river", "am_echo", "af_sky", "am_liam"],
} as const;

/**
 * Owners pick their character's voice (lib/voice-picks.ts): off unless VOICE_PICKER=1 while the feature freeze holds
 * (to 2026-12-08). With it off, a pick already saved is kept but not used, so turning it off is the whole way back.
 */
export const voicePickerOn = (env: Record<string, string | undefined> = process.env): boolean => env.VOICE_PICKER?.trim() === "1";

/**
 * Gemini voices (lib/voice-engines.ts geminiVoice), VOICE_GEMINI: off unless set. `own`: only on the owner's own Google
 * key (Connections' Voices job); the house key (GOOGLE_API_KEY) says the picker's samples only. `1`: the house key also
 * says them for owners without a key of their own, on the house's Google bill.
 */
export type GeminiVoiceMode = "off" | "own" | "house";
export function geminiVoiceMode(env: Record<string, string | undefined> = process.env): GeminiVoiceMode {
  const v = env.VOICE_GEMINI?.trim().toLowerCase();
  return v === "own" ? "own" : v === "1" || v === "house" ? "house" : "off";
}

/**
 * The engines an owner can pick a voice from now (lib/voice-picks.ts): none while VOICE_PICKER is off; Inworld (on
 * Venice) with it; Caramel while the Mac's server is set (VOICE_CARAMEL_URL); Gemini while VOICE_GEMINI is on.
 */
export function voiceEngines(env: Record<string, string | undefined> = process.env): VoiceEngine[] {
  if (!voicePickerOn(env)) return [];
  return ["inworld", ...(caramelConfig(env) ? (["caramel"] as const) : []), ...(geminiVoiceMode(env) !== "off" ? (["gemini"] as const) : [])];
}

/**
 * The voice an owner picked for this character, as "engine:Name" ("inworld:Ashley", "caramel:caramel-2-female",
 * "gemini:Kore"), or null for their default one: none picked, or its engine is off. `only`: the engines the caller can
 * say (After Dark: Venice's Inworld only).
 */
export function pickedVoice(c: { extras?: { voice?: string } | null }, env: Record<string, string | undefined> = process.env, only?: readonly VoiceEngine[]): string | null {
  const pick = voicePick(c.extras?.voice);
  if (!pick || !voiceEngines(env).includes(pick.engine) || (only && !only.includes(pick.engine))) return null;
  return pickVoice(pick);
}

/** The engine of a voice as pickedVoice gives it ("gemini:Kore" → gemini); null for one of Venice's models or Kokoro's. */
export function pickedEngine(voice: string | null | undefined): Exclude<VoiceEngine, "inworld"> | null {
  const engine = voice?.split(":")[0];
  return engine === "caramel" || engine === "gemini" ? engine : null;
}

/**
 * A character's voice: picked once from their side (lib/voice-side.ts: pronouns, else their looks) and id, so it's the
 * same in every reel, night and voice note, and a woman with no pronouns given never reads in a man's voice.
 */
export function voiceFor(c: { id: string } & VoiceSideOf): string {
  return pickBySide(VOICES, c);
}

/**
 * Kokoro's voices on Replicate (jaaari/kokoro-82m's list, 2026-10-22): all of ours but af_heart, which it lacks, and the
 * narrator's British one (lib/narrator.ts NARRATOR_VOICE).
 */
const REPLICATE_VOICES = new Set([
  "af_alloy", "af_aoede", "af_bella", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
  "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "bm_george",
]);
/** A character's voice as Replicate's Kokoro has it: af_heart becomes af_alloy, a voice no one else of ours has. */
export function replicateVoice(voice: string): string {
  if (REPLICATE_VOICES.has(voice)) return voice;
  return voice === "af_heart" ? "af_alloy" : voice.startsWith("am_") ? "am_adam" : "af_bella";
}

/** What a line says out loud: every *action* out, the rest tidied. Empty for a line that's only an action. */
export function sayable(text: string): string {
  return text
    .replace(/\*[^*]*\*/g, " ")
    .replace(/\*/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, VOICE_TEXT_MAX);
}

/** A line's audio is found again by this: whose it is (an owner, or a scope like "companion"), the voice, and the words. */
export const voiceKey = (ownerId: string, voice: string, words: string): string => createHash("sha256").update(`${ownerId}\n${voice}\n${words}`).digest("hex");

/** Venice's id for each voice model (lib/adult/settings.ts VOICE_MODELS). */
const VENICE_TTS: Record<VoiceModel, string> = { kokoro: "tts-kokoro", orpheus: "tts-orpheus", chatterbox: "tts-chatterbox-hd", inworld: "tts-inworld-1-5-max" };
/**
 * Each model's own voices, by how a character is referred to (Kokoro's are voiceFor's), from Venice's model list
 * (2026-10-29). One is picked from a character's id, so it's theirs in every line.
 */
const MODEL_VOICES: Record<Exclude<VoiceModel, "kokoro">, { she: readonly string[]; he: readonly string[]; they: readonly string[] }> = {
  orpheus: { she: ["tara", "leah", "jess", "mia", "zoe"], he: ["leo", "dan", "zac"], they: ["tara", "leo"] },
  chatterbox: { she: ["Aurora", "Britney", "Siobhan", "Vicky"], he: ["Blade", "Carl", "Cliff", "Richard", "Rico"], they: ["Aurora", "Rico"] },
  inworld: { she: ["Ashley", "Elizabeth", "Luna", "Olivia", "Pixie", "Priya", "Sarah"], he: ["Alex", "Craig", "Edward", "Hades", "Mark", "Ronald", "Theodore"], they: ["Luna", "Alex"] },
};

/** A character's voice in a model: Kokoro's as always (voiceFor), else one of that model's, "orpheus:tara". */
export function modelVoice(model: VoiceModel, c: { id: string } & VoiceSideOf): string {
  if (model === "kokoro") return voiceFor(c);
  return `${model}:${pickBySide(MODEL_VOICES[model], c)}`;
}

/**
 * The sounds Orpheus makes when its line asks for them, from what the line's action shows: "*laughs*" is heard as a laugh
 * (docs/PRDs/theater-immersion.md #3). At most one, before the words.
 */
const ORPHEUS_SOUNDS: readonly (readonly [RegExp, string])[] = [
  [/\blaugh(?:s|ing|ed)?\b/i, "<laugh>"],
  [/\bchuckl(?:es|ing|ed|e)\b/i, "<chuckle>"],
  [/\bgasp(?:s|ing|ed)?\b/i, "<gasp>"],
  [/\bsigh(?:s|ing|ed)?\b/i, "<sigh>"],
  [/\b(?:groan|moan)(?:s|ing|ed)?\b/i, "<groan>"],
  [/\byawn(?:s|ing|ed)?\b/i, "<yawn>"],
];
export function orpheusWords(text: string, words: string): string {
  const action = (text.match(/\*[^*]+\*/g) ?? []).join(" ");
  const sound = ORPHEUS_SOUNDS.find(([re]) => re.test(action))?.[1];
  return sound ? `${sound} ${words}` : words;
}

export type Audio = { bytes: Buffer; mime: string };

/**
 * One line in a voice, on Venice: Kokoro's stock voice (MP3), or a "model:name" one (WAV, the only format Orpheus,
 * Chatterbox and Inworld give: their 400 said so, 2026-10-29).
 */
export async function veniceVoice(key: string, words: string, voice: string): Promise<Audio> {
  const [model, name] = voice.includes(":") ? (voice.split(":") as [VoiceModel, string]) : (["kokoro", voice] as const);
  const format = model === "kokoro" ? "mp3" : "wav";
  const body = { model: VENICE_TTS[model] ?? "tts-kokoro", input: words, voice: name, response_format: format };
  logRequest(`${VENICE}/audio/speech`, body);
  assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  const res = await doFetch(`${VENICE}/audio/speech`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
  });
  if (!res.ok) throw await providerError(res, (status, text) => `Venice ${status}: ${text.slice(0, 120)}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) throw new Error("Venice returned no usable audio");
  return { bytes, mime: format === "mp3" ? "audio/mpeg" : "audio/wav" };
}

/**
 * Says one line where After Dark's media is made, or on the other provider when that one is limited (runMedia):
 * Replicate's Kokoro in `stock` (its own names), or Venice in `chosen` (Kokoro's `stock` unless a better model's
 * "model:name"). `spoken`: what Venice is handed when it differs from the words (Orpheus's sounds).
 */
export async function sayLine(db: Db, line: { words: string; stock: string; chosen?: string; spoken?: string }): Promise<Ran<Audio>> {
  const [settings, keys] = await Promise.all([getAdultSettings(db), adultKeys(db)]);
  const said = await runMedia(db, "voice", (p) =>
    p === "replicate"
      ? runModel(keys.replicate!, settings.replicate_voice_model, { text: line.words, voice: replicateVoice(line.stock), speed: 1 }, { maxBytes: MAX_AUDIO_BYTES, timeoutMs: 60_000 })
      : veniceVoice(keys.venice!, line.spoken ?? line.words, line.chosen ?? line.stock),
  );
  if (!said.value.mime.startsWith("audio/")) throw new Error("no audio came back");
  return said;
}

/** One line on Venice in exactly this voice, never the fallback's Kokoro (the picker's samples); null without Venice's key. */
export async function sayOnVenice(db: Db, words: string, voice: string): Promise<Audio | null> {
  const venice = (await adultKeys(db).catch(() => ({ venice: null }))).venice;
  return venice ? veniceVoice(venice, words, voice) : null;
}

/** Whether voices can be made at all: the key of the provider After Dark's media is made on. */
export async function voiceReady(db: Db): Promise<boolean> {
  const [settings, keys] = await Promise.all([getAdultSettings(db), adultKeys(db).catch(() => ({ venice: null, replicate: null }))]);
  return Boolean(settings.media_provider === "replicate" ? keys.replicate : keys.venice);
}

/**
 * One line in a Caramel or Gemini voice an owner picked (pickedVoice, pickedEngine), or null when it can't be said there
 * now: Caramel's Mac away, no Gemini key, or the engine failed. The caller then says it in the character's default voice,
 * so a pick never leaves a line silent. `text`: the line as written, whose *action* sets Caramel's tone. `own_key`: said
 * on the owner's own Google key (Connections' Voices job), so it's on their bill, not the show's.
 */
export async function sayPicked(
  db: Db,
  ownerId: string,
  voice: string,
  line: { words: string; text?: string },
  env: Record<string, string | undefined> = process.env,
): Promise<{ audio: Audio; provider: "caramel" | "gemini"; own_key: boolean } | null> {
  const engine = pickedEngine(voice);
  const name = voice.slice(voice.indexOf(":") + 1);
  if (engine === "caramel") {
    try {
      return { audio: await caramelVoice(line.words, name, caramelStyle(line.text ?? line.words), env), provider: "caramel", own_key: false };
    } catch (err) {
      logSoft("voice: caramel", err);
      return null;
    }
  }
  if (engine !== "gemini") return null;
  const own = await jobKey(db, ownerId, "voice", env).catch(soft("voice: own gemini key", null));
  const apiKey = own?.apiKey ?? (geminiVoiceMode(env) === "house" ? env.GOOGLE_API_KEY?.trim() || null : null);
  if (!apiKey) return null;
  try {
    const audio = await geminiVoice(apiKey, line.words, name, env, own?.model);
    if (own) await recordUse(db, ownerId, own.provider).catch(soft("voice: record gemini key use"));
    return { audio, provider: "gemini", own_key: Boolean(own) };
  } catch (err) {
    logSoft("voice: gemini", err);
    return null;
  }
}
