/**
 * The voices an owner can pick for their character (2026-11-28, David: "make sure they are good voices and don't sound
 * fake"), on three engines (2026-12-21, David: "Let's add both and allow byok"):
 *
 *  - `inworld`: Inworld TTS 1.5 Max on Venice, the first picks (below).
 *  - `caramel`: Caramel-2 (naklecha/caramel-2, Apache 2.0, made by Cloudy), free, run on Apple Silicon by MLX, so it's
 *    said on David's Mac (lib/voice-engines.ts caramelVoice, VOICE_CARAMEL_URL). Two voices, with laughs and breaths
 *    of its own and a tone per line.
 *  - `gemini`: Google's Gemini Live 1 (lib/voice-engines.ts geminiVoice, VOICE_GEMINI), on the owner's own Google key
 *    (Connections' Voices job) or the house key. Google lists more than 2,000 voices but documents 30 by name; these ten
 *    are from those 30, by Google's own one-word descriptions (not "Youthful" Leda: every character is an adult). Never
 *    After Dark: Google's terms bar sexual content.
 *
 * Which engines are offered is the server's (lib/voice.ts voiceEngines): a pick of an engine that's off is kept but the
 * character speaks in their default voice, so turning an engine off is the whole way back.
 *
 * Inworld TTS 1.5 Max on Venice: blind-vote naturalness around Elo 1,210–1,236 against Kokoro's 1,060 (the
 * stock voice every character has had, lib/voice.ts voiceFor), at $12.50 a million characters against Kokoro's $3.50,
 * so a voice note of 200 characters is about 0.25¢, made once and kept.
 *
 * Ten of Inworld's fourteen stock voices, by its own descriptions. Left out on purpose: Pixie (childlike; every character
 * is an adult), Hades (a theatrical narrator), Luna (made for meditations) and Elizabeth (made for voiceovers). Stock
 * voices only: never a cloned one, so nobody can make a character sound like a real person.
 *
 * Shared with the browser (the builder's picker), so no server imports here. Whether picking is open is the server's
 * (lib/voice.ts voicePickerOn).
 */

import { clientMsg } from "./i18n/translate";
import type { Label } from "./i18n/words";

/** Where a picked voice is said (see above). */
const VOICE_ENGINES = ["inworld", "caramel", "gemini"] as const;
export type VoiceEngine = (typeof VOICE_ENGINES)[number];

export type VoicePick = Label & {
  id: string;
  engine: VoiceEngine;
  /** The engine's own name for it: Inworld's (Venice's `voice`), Caramel's, or Gemini's `voiceName`. */
  name: string;
  /** Who it suits by default: the builder lists these first for a character with those pronouns. Anyone may pick any. */
  sounds: "she" | "he";
};

export const VOICE_PICKS: readonly VoicePick[] = [
  { id: "ashley", engine: "inworld", name: "Ashley", label: clientMsg("Warm and natural"), sounds: "she" },
  { id: "olivia", engine: "inworld", name: "Olivia", label: clientMsg("Bright and friendly, British"), sounds: "she" },
  { id: "sarah", engine: "inworld", name: "Sarah", label: clientMsg("Quick and curious"), sounds: "she" },
  { id: "priya", engine: "inworld", name: "Priya", label: clientMsg("Calm and even, Indian accent"), sounds: "she" },
  { id: "alex", engine: "inworld", name: "Alex", label: clientMsg("Upbeat and easygoing"), sounds: "he" },
  { id: "edward", engine: "inworld", name: "Edward", label: clientMsg("Confident and direct"), sounds: "he" },
  { id: "mark", engine: "inworld", name: "Mark", label: clientMsg("Lively, talks fast"), sounds: "he" },
  { id: "theodore", engine: "inworld", name: "Theodore", label: clientMsg("Gravelly and unhurried"), sounds: "he" },
  { id: "ronald", engine: "inworld", name: "Ronald", label: clientMsg("Deep and assured, British"), sounds: "he" },
  { id: "craig", engine: "inworld", name: "Craig", label: clientMsg("Polished and older, British"), sounds: "he" },
  // Caramel-2's only two voices (its model card, 2026-12-21). It laughs and breathes where a line calls for it.
  { id: "caramel_female", engine: "caramel", name: "caramel-2-female", label: clientMsg("Expressive, laughs and breathes"), sounds: "she" },
  { id: "caramel_male", engine: "caramel", name: "caramel-2-male", label: clientMsg("Expressive, laughs and breathes"), sounds: "he" },
  // Gemini Live's voices, Google's own word for each (its Live API voice list, 2026-12-21).
  { id: "gemini_kore", engine: "gemini", name: "Kore", label: "Firm", whole: clientMsg("A firm voice"), sounds: "she" },
  { id: "gemini_aoede", engine: "gemini", name: "Aoede", label: "Breezy", whole: clientMsg("A breezy voice"), sounds: "she" },
  { id: "gemini_achernar", engine: "gemini", name: "Achernar", label: "Soft", whole: clientMsg("A soft voice"), sounds: "she" },
  { id: "gemini_sulafat", engine: "gemini", name: "Sulafat", label: "Warm", whole: clientMsg("A warm voice"), sounds: "she" },
  { id: "gemini_despina", engine: "gemini", name: "Despina", label: "Smooth", whole: clientMsg("A smooth voice"), sounds: "she" },
  { id: "gemini_puck", engine: "gemini", name: "Puck", label: "Upbeat", whole: clientMsg("An upbeat voice"), sounds: "he" },
  { id: "gemini_charon", engine: "gemini", name: "Charon", label: "Informative", whole: clientMsg("An informative voice"), sounds: "he" },
  { id: "gemini_fenrir", engine: "gemini", name: "Fenrir", label: "Excitable", whole: clientMsg("An excitable voice"), sounds: "he" },
  { id: "gemini_algenib", engine: "gemini", name: "Algenib", label: "Gravelly", whole: clientMsg("A gravelly voice"), sounds: "he" },
  { id: "gemini_orus", engine: "gemini", name: "Orus", label: "Firm", whole: clientMsg("A firm voice"), sounds: "he" },
];

export const VOICE_PICK_IDS = VOICE_PICKS.map((p) => p.id) as [string, ...string[]];

export const voicePick = (id: string | null | undefined): VoicePick | null => VOICE_PICKS.find((p) => p.id === id) ?? null;

/** The voice as lib/voice.ts says it: "inworld:Ashley", "caramel:caramel-2-female", "gemini:Kore". */
export const pickVoice = (p: VoicePick): string => `${p.engine}:${p.name}`;

/** What every sample says: short, PG, and the same for each voice so they can be compared. */
export const VOICE_SAMPLE_LINE = "Hi. So, this is what I sound like. I'll be honest, I practised this in the mirror. Twice.";
