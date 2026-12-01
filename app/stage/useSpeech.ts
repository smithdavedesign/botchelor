"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Remembered in this browser: whether lines are read aloud. */
const KEY = "bz_read_aloud";

// The device's voices say nothing of who they sound like but their names: the common ones, by platform.
const FEMALE = /\b(samantha|karen|moira|tessa|fiona|victoria|allison|ava|susan|zira|aria|jenny|serena|kate|veena|nicky|joanna|salli|kimberly|emma|amy|libby|sonia|natasha|michelle|ana|female)\b/i;
const MALE = /\b(daniel|alex|fred|tom|rishi|oliver|guy|david|mark|aaron|arthur|gordon|reed|eddy|matthew|joey|justin|brian|ryan|thomas|william|andrew|christopher|eric|roger|steffan|male)\b/i;

export type Speaker = { id: string; pronouns?: "she/her" | "he/him" | "they/them" | null };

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

/**
 * A character's voice among the device's English ones, always the same one: one that fits their pronouns when the names
 * tell, and of those the most natural there is; with none that fits (or no pronouns), the most natural of all.
 */
export function voiceFor(voices: readonly SpeechSynthesisVoice[], who: Speaker): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const fits =
    who.pronouns === "she/her" ? voices.filter((v) => FEMALE.test(v.name)) : who.pronouns === "he/him" ? voices.filter((v) => MALE.test(v.name) && !FEMALE.test(v.name)) : [];
  const base = fits.length ? fits : voices;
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
  const free = voices.filter((v) => !taken.has(v.name));
  let pool = free.length ? free : [...voices];
  for (const prefer of [(v: SpeechSynthesisVoice) => /en[-_]gb/i.test(v.lang) || /\b(uk|british)\b/i.test(v.name), (v: SpeechSynthesisVoice) => MALE.test(v.name) && !FEMALE.test(v.name), (v: SpeechSynthesisVoice) => NATURAL.test(v.name), (v: SpeechSynthesisVoice) => GOOD.test(v.name)]) {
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
      voices.current = synth.getVoices().filter((v) => /^en([-_]|$)/i.test(v.lang));
    };
    load();
    synth.addEventListener?.("voiceschanged", load);
    return () => {
      synth.removeEventListener?.("voiceschanged", load);
      synth.cancel();
    };
  }, []);

  /** One utterance in this character's voice. */
  const utter = useCallback((text: string, who: Speaker) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = voiceFor(voices.current, who);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    // Two characters on the same device voice still sound apart.
    const h = hash(who.id);
    u.pitch = 0.9 + (h % 21) / 100;
    u.rate = 0.96 + ((h >>> 8) % 9) / 100;
    return u;
  }, []);

  /** One utterance in the narrator's voice (never one of `cast`'s when the device has another). */
  const utterNarrator = useCallback((text: string, cast: readonly Speaker[]) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = narratorVoice(voices.current, cast);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    u.pitch = NARRATOR_PITCH;
    u.rate = NARRATOR_RATE;
    return u;
  }, []);

  /**
   * Reads parts in order now, each in its own voice (the narrator's, then a character's, and so on: lib/narrator.ts),
   * and resolves once the last is said, or it's stopped. Sentence by sentence, as speakAll, and with a timer in case
   * the end never comes. `cast`: everyone in the scene, so the narrator never sounds like one of them.
   */
  const speakParts = useCallback(
    (parts: readonly SpeechPart[], cast: readonly Speaker[]): Promise<void> => {
      const said = parts.filter((p) => p.text.trim());
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !said.length) return Promise.resolve();
      const synth = window.speechSynthesis;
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
        // About two words a second, and some slack.
        const timer = setTimeout(finish, (words / 2) * 1000 + 4000);
        const all = said.flatMap((p) => (p.text.match(/[^.!?…]+[.!?…]*["'”’)]*\s*/g) ?? [p.text]).map((t) => t.trim()).filter(Boolean).map((t) => (p.who ? utter(t, p.who) : utterNarrator(t, cast))));
        all.forEach((u, i) => {
          if (i === all.length - 1) u.onend = finish;
          u.onerror = finish;
          synth.speak(u);
        });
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
