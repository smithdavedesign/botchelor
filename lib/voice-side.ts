/**
 * Which kind of voice a character reads in: a woman's ("she"), a man's ("he"), or either ("they"). The one rule every
 * read-aloud path follows (David, 2026-12-10: "sometimes you get a man's voice for a women ... make sure we follow the
 * same rules across sfw, step in, and companions"):
 *
 *  - the server's voices: Kokoro and the better models on Venice (lib/voice.ts voiceFor, modelVoice: After Dark's nights,
 *    Step in's Hear it, companions' voice notes, reels and date films), Aura on calls (lib/companion-live.ts auraVoiceFor),
 *    and the daily clip (scripts/clips/voice.mjs, from an episode's `sounds`);
 *  - the device's own voices in the browser (app/stage/useSpeech.ts voiceFor: a show date's 🔈 Listen, a companion's
 *    chat and call).
 *
 * Their pronouns first. With none, or they/them, what they look like says it: the looks builder's gender
 * (extras.looks.gender), else the words of their appearance ("a tall woman with…"). Only with none of those is it
 * "they", and each path then picks from both kinds, always the same voice for the same character (by their id).
 *
 * Pure and client-safe: the pages and the server decide it the same way.
 */

export type VoiceSide = "she" | "he" | "they";

/** What a character's voice is decided from; every field may be missing. */
export type VoiceSideOf = {
  pronouns?: string | null;
  /** The looks builder's gender (lib/looks.ts GENDERS), from extras.looks.gender. */
  gender?: string | null;
  /** Free words of how they look (characters.appearance, a house character's `physical`). */
  appearance?: string | null;
  /** Already decided (CharacterRef.sounds, sent to the page): wins over the rest. */
  sounds?: VoiceSide | null;
  /** A whole character's (lib/character.ts): extras.looks.gender, look.appearance and look.physical are read from it. */
  extras?: unknown;
  look?: unknown;
};

/** One string field of a loosely typed object, or null. */
const field = (o: unknown, k: string): string | null => {
  const v = o && typeof o === "object" ? (o as Record<string, unknown>)[k] : null;
  return typeof v === "string" ? v : null;
};

const SHE_WORDS = /\b(?:she|her|hers|herself|woman|women|female|girl|lady|feminine)\b/gi;
const HE_WORDS = /\b(?:he|him|his|himself|man|men|male|guy|gentleman|masculine|beard|bearded|moustache|mustache)\b/gi;

/** Which their pronouns say, when they say one ("she/her", "He/him"); null for they/them or none. */
export function pronounSide(pronouns: string | null | undefined): "she" | "he" | null {
  const p = (pronouns ?? "").trim().toLowerCase();
  if (/^she\b/.test(p)) return "she";
  if (/^he\b/.test(p)) return "he";
  return null;
}

/** Which the words of how someone looks lean to, when they clearly lean one way; null otherwise. */
export function appearanceSide(text: string | null | undefined): "she" | "he" | null {
  if (!text) return null;
  const she = text.match(SHE_WORDS)?.length ?? 0;
  const he = text.match(HE_WORDS)?.length ?? 0;
  return she > he ? "she" : he > she ? "he" : null;
}

/** The kind of voice a character reads in (see the top of this file). */
export function voiceSide(c: VoiceSideOf | null | undefined): VoiceSide {
  if (!c) return "they";
  if (c.sounds === "she" || c.sounds === "he" || c.sounds === "they") return c.sounds;
  const byPronouns = pronounSide(c.pronouns);
  if (byPronouns) return byPronouns;
  const looks = c.extras && typeof c.extras === "object" ? (c.extras as Record<string, unknown>).looks : null;
  const gender = c.gender ?? field(looks, "gender");
  if (gender === "woman") return "she";
  if (gender === "man") return "he";
  return appearanceSide(c.appearance ?? field(c.look, "appearance")) ?? appearanceSide(field(c.look, "physical")) ?? "they";
}

/** A character's id as a number: the same for the same character everywhere (lib/voice.ts has always hashed this way). */
export function voiceHash(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** One voice from a character's lists, by their side and id: always the same one. */
export function pickBySide<T>(lists: { she: readonly T[]; he: readonly T[]; they: readonly T[] }, c: VoiceSideOf & { id: string }): T {
  const list = lists[voiceSide(c)];
  return list[voiceHash(c.id) % list.length];
}

/**
 * A character's `sounds` for the page (CharacterRef.sounds): the kind of voice their looks say when their pronouns
 * don't say it. Left off when the pronouns say it, or nothing does.
 */
export function soundsOf(pronouns: string | null | undefined, gender: string | null | undefined, appearance: string | null | undefined): { sounds?: "she" | "he" } {
  if (pronounSide(pronouns)) return {};
  const side = voiceSide({ gender, appearance });
  return side === "they" ? {} : { sounds: side };
}
