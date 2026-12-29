"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { voiceSide, type VoiceSideOf } from "@/lib/voice-side";

/** Remembered in this browser: whether lines are read aloud. */
const KEY = "bz_read_aloud";

// The device's voices say nothing of who they sound like but their names: the common ones, by platform (Apple's,
// Windows' and Edge's, including Edge's "AvaMultilingual"; Google's; Android's codes). A name can carry both
// ("Google UK English Female"), so a voice is a woman's only when no man's word is in it too, and the other way round.
const NAME_END = "(?=\\b|multilingual)";
const FEMALE = new RegExp(
  `\\b(?:samantha|karen|moira|tessa|fiona|victoria|allison|ava|susan|zira|hazel|aria|jenny|serena|kate|veena|nicky|joanna|salli|kimberly|kendra|ivy|emma|amy|libby|sonia|natasha|michelle|catherine|martha|kathy|flo|sandy|shelley|zoe|noelle|joelle|evelyn|clara|emily|molly|neerja|leah|luna|yan|rosa|asilia|imani|ezinne|heera|female|woman)${NAME_END}|google us english|-x-(?:sfg|tpc|tpf|iob|iog)\\b`,
  "i",
);
const MALE = new RegExp(
  `\\b(?:daniel|alex|fred|tom|rishi|oliver|guy|david|mark|aaron|arthur|gordon|reed|eddy|rocko|ralph|evan|nathan|matthew|joey|justin|kevin|brian|ryan|thomas|william|andrew|christopher|eric|roger|steffan|liam|connor|mitchell|prabhat|wayne|luke|sam|ken|james|abeo|elimu|chilemba|george|lee|ravi|male|man)${NAME_END}|-x-(?:iol|iom|tpd)\\b`,
  "i",
);
// Voices made for fun or for children (Apple's Bad News, Zarvox, Junior; Edge's Ana and Maisie): never a character's.
const NOVELTY = /\b(?:albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|junior|ana|maisie|grandma|grandpa)\b/i;

/** Who's speaking: their id, and what says which kind of voice they read in (lib/voice-side.ts). */
export type Speaker = { id: string } & VoiceSideOf;

/** What a device voice's name says it sounds like: a woman, a man, or nothing either way. */
export function voiceKind(v: Pick<SpeechSynthesisVoice, "name" | "voiceURI">): "she" | "he" | null {
  const name = `${v.name} ${v.voiceURI ?? ""}`;
  const she = FEMALE.test(name);
  const he = MALE.test(name);
  // "Google UK English Female" says both "english" and "female": the gender word decides.
  if (/\bfemale\b/i.test(name)) return "she";
  if (/\bmale\b/i.test(name)) return "he";
  return she && !he ? "she" : he && !she ? "he" : null;
}

/** FNV-1a: the same number for the same character on every device. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// The devices' more natural voices, by name: the neural ones first (Edge's "Natural", Chrome's and Android's "Neural",
// Apple's "Enhanced" and "Premium"), then the better standard ones (Google's, Samantha, Ava). Default voices sound robotic.
const NATURAL = /\b(natural|neural|enhanced|premium)\b/i;
const GOOD = /\b(google|samantha|ava)\b/i;

/** The device's voices for a language ("es": its es-ES and es-MX ones). */
const speaking = (voices: readonly SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice[] => voices.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === lang);

/**
 * A character's voice among the device's ones for a language, always the same one. The kind is the shared rule's
 * (lib/voice-side.ts voiceSide): a woman's voice for a woman, a man's for a man. With no voice the names say is that
 * kind, one the names say nothing of, never one of the other kind while there's another; a fun or child's voice never.
 * Of those, the most natural there is.
 */
export function voiceFor(voices: readonly SpeechSynthesisVoice[], who: Speaker): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const usable = voices.filter((v) => !NOVELTY.test(v.name));
  const all = usable.length ? usable : [...voices];
  const side = voiceSide(who);
  let base = all;
  if (side !== "they") {
    const fits = all.filter((v) => voiceKind(v) === side);
    const unsaid = all.filter((v) => voiceKind(v) === null);
    base = fits.length ? fits : unsaid.length ? unsaid : all;
  }
  const natural = base.filter((v) => NATURAL.test(v.name));
  const good = base.filter((v) => GOOD.test(v.name));
  const pool = natural.length ? natural : good.length ? good : base;
  return pool[hash(who.id) % pool.length];
}

/**
 * The narrator's voice among the device's English ones (lib/narrator.ts): never one a character in `cast` reads in
 * when the device has another, a British one first (no character is picked for being British), a man's name next
 * (a lower, warmer voice), and of those the most natural. With one voice on the device, it's that one: the narrator's
 * lower pitch and slower rate (NARRATOR_PITCH, NARRATOR_RATE) still set it apart.
 */
export function narratorVoice(voices: readonly SpeechSynthesisVoice[], cast: readonly Speaker[] = []): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const taken = new Set(cast.map((c) => voiceFor(voices, c)?.name));
  const usable = voices.filter((v) => !NOVELTY.test(v.name));
  const all = usable.length ? usable : [...voices];
  const free = all.filter((v) => !taken.has(v.name));
  let pool = free.length ? free : all;
  for (const prefer of [(v: SpeechSynthesisVoice) => /en[-_]gb/i.test(v.lang) || /\b(uk|british)\b/i.test(v.name), (v: SpeechSynthesisVoice) => voiceKind(v) === "he", (v: SpeechSynthesisVoice) => NATURAL.test(v.name), (v: SpeechSynthesisVoice) => GOOD.test(v.name)]) {
    const better = pool.filter(prefer);
    if (better.length) pool = better;
  }
  return [...pool].sort((x, y) => x.name.localeCompare(y.name))[0] ?? null;
}

/** The narrator reads lower and a little slower than anyone in the scene (their pitch is 0.9 to 1.1, their rate 0.96 to 1.04). */
const NARRATOR_PITCH = 0.8;
const NARRATOR_RATE = 0.92;

/** One part of what's read, in order: the narrator's (`who` null) or a character's. */
export type SpeechPart = { text: string; who: Speaker | null };

/**
 * Lines read aloud in the browser's own voices (speechSynthesis: free, on the device, the words sent nowhere), each
 * character in a voice of their own. Off until the person turns it on, and remembered in this browser. A server voice
 * (lib/adult/voice-lines.ts today, lib/voice.ts once it's shared) can take its place behind the same say().
 */
export function useSpeech() {
  const [supported, setSupported] = useState(false);
  const [on, setOnState] = useState(false);
  const voices = useRef<SpeechSynthesisVoice[]>([]);
  const held = useRef<SpeechSynthesisUtterance[]>([]);
  // Which read is the latest: a stop, or a newer read, means a waiting one never starts.
  const turn = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    setSupported(true);
    try {
      setOnState(window.localStorage.getItem(KEY) === "1");
    } catch {
      // Storage blocked: off, as by default.
    }
    const load = () => {
      voices.current = synth.getVoices();
    };
    load();
    synth.addEventListener?.("voiceschanged", load);
    return () => {
      synth.removeEventListener?.("voiceschanged", load);
      synth.cancel();
    };
  }, []);

  /** One utterance in this character's voice. */
  const utter = useCallback((text: string, who: Speaker, lang = "en") => {
    const u = new SpeechSynthesisUtterance(text);
    const v = voiceFor(speaking(voices.current, lang), who);
    if (v) u.voice = v;
    u.lang = v?.lang ?? lang;
    // Two characters on the same device voice still sound apart.
    const h = hash(who.id);
    u.pitch = 0.9 + (h % 21) / 100;
    u.rate = 0.96 + ((h >>> 8) % 9) / 100;
    return u;
  }, []);

  /** One utterance in the narrator's voice (never one of `cast`'s when the device has another). */
  const utterNarrator = useCallback((text: string, cast: readonly Speaker[], lang: string) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = narratorVoice(speaking(voices.current, lang), cast);
    if (v) u.voice = v;
    u.lang = v?.lang ?? lang;
    u.pitch = NARRATOR_PITCH;
    u.rate = NARRATOR_RATE;
    return u;
  }, []);

  /**
   * Reads parts in order now, each in its own voice (the narrator's, then a character's, and so on: lib/narrator.ts),
   * and resolves once the last is said, or it's stopped. Sentence by sentence, as speakAll, and with a timer in case
   * the end never comes. `cast`: everyone in the scene, so the narrator never sounds like one of them. `lang`: what
   * it's written in.
   */
  const speakParts = useCallback(
    (parts: readonly SpeechPart[], cast: readonly Speaker[], lang = "en"): Promise<void> => {
      const said = parts.filter((p) => p.text.trim());
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !said.length) return Promise.resolve();
      const synth = window.speechSynthesis;
      // Chrome can drop what's spoken straight after a cancel() of something still going: a moment between them.
      const busy = synth.speaking || synth.pending;
      const mine = ++turn.current;
      synth.cancel();
      const words = said.reduce((n, p) => n + p.text.split(/\s+/).length, 0);
      return new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        // In case the end never comes: about a word and a half a second (the narrator reads slower), and some slack. Too
        // short, and the theater went on while a line was still being read, cutting it off (2026-12-10).
        const timer = setTimeout(finish, (words / 1.5) * 1000 + 5000);
        const all = said.flatMap((p) => (p.text.match(/[^.!?…]+[.!?…]*["'”’)]*\s*/g) ?? [p.text]).map((t) => t.trim()).filter(Boolean).map((t) => (p.who ? utter(t, p.who, lang) : utterNarrator(t, cast, lang))));
        // Kept until they're said: Safari lets go of an utterance nothing holds, and its end never comes.
        held.current = all;
        // Only the last one's end (or error) ends the line: one sentence that errors doesn't cut off the ones after it.
        const last = all[all.length - 1];
        last.onend = finish;
        last.onerror = finish;
        const go = () => (turn.current === mine ? all.forEach((u) => synth.speak(u)) : finish());
        if (busy) setTimeout(go, 80);
        else go();
      });
    },
    [utter, utterNarrator],
  );

  /** Reads one line aloud now (call it from a tap the first time: Safari speaks only after one). */
  const speak = useCallback(
    (text: string, who: Speaker) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      synth.speak(utter(text, who));
    },
    [utter],
  );

  /**
   * Says a whole reply now and resolves once it's said, or stopped (a call waits for it before it listens again).
   * Sentence by sentence, since some browsers cut one long utterance short, and with a timer in case the end never comes.
   */
  const speakAll = useCallback(
    (text: string, who: Speaker): Promise<void> => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return Promise.resolve();
      const synth = window.speechSynthesis;
      const parts = (text.match(/[^.!?…]+[.!?…]*["'”’)]*\s*/g) ?? [text]).map((p) => p.trim()).filter(Boolean);
      synth.cancel();
      return new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        // About two words a second, and some slack.
        const timer = setTimeout(finish, (text.split(/\s+/).length / 2) * 1000 + 4000);
        parts.forEach((p, i) => {
          const u = utter(p, who);
          if (i === parts.length - 1) u.onend = finish;
          u.onerror = finish;
          synth.speak(u);
        });
      });
    },
    [utter],
  );

  /** Call it from a tap: a browser that speaks only after one (Safari) can then speak without one. */
  const unlock = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }, []);

  /** Stops whatever is being said (a speakAll waiting on it resolves). */
  const stop = useCallback(() => {
    turn.current++;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const setOn = useCallback((next: boolean) => {
    setOnState(next);
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      // Not remembered: it still works for this visit.
    }
    if (!next && typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  /** Reads a line aloud while it's on. */
  const say = useCallback(
    (text: string, who: Speaker) => {
      if (on) speak(text, who);
    },
    [on, speak],
  );

  return { supported, on, setOn, say, speak, speakAll, speakParts, unlock, stop };
}
