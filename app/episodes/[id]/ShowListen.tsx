"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { useNarrator } from "@/app/stage/useNarrator";
import { useSpeech, type Speaker, type SpeechPart } from "@/app/stage/useSpeech";
import type { Turn } from "@/lib/conversation";
import type { CharacterRef } from "@/lib/game";
import { shortName } from "@/lib/names";
import { turnParts } from "@/lib/narrator";

/** A character as the device's voices know them: their id, pronouns, and the kind of voice their looks say (lib/voice-side.ts). */
const speakerOf = (c: Pick<CharacterRef, "id" | "pronouns" | "sounds">): Speaker => ({ id: c.id, pronouns: c.pronouns ?? null, sounds: c.sounds ?? null });

/** Lines that come on together and are all read (more is a jump, not read). */
const QUEUE_MAX = 3;

/**
 * 🔈 Listen in a show date's theater (2026-12-01, with the narrator: lib/narrator.ts): each line, as it comes on stage,
 * read aloud in the device's own voices (app/stage/useSpeech.ts: free, the words sent nowhere), each of the two in a
 * voice of their own. 📖 beside it is the narrator: on, a narrated date's prose (the Sunday premiere's, lib/marquee-
 * narration.ts) or a script line's action is read in a storyteller's voice around the words. While a line is read the
 * theater holds the next (useReplay's `hold`, through `onHold`); pausing stops the voice, and playing again reads the
 * line on stage from its start. A jump (⏭) isn't read out. Off until it's pressed, every time the theater opens.
 */
export default function ShowListen({
  transcript,
  shown,
  playing,
  characters,
  onHold,
}: {
  transcript: readonly Turn[];
  /** How many lines the stage has shown so far. */
  shown: number;
  playing: boolean;
  characters: [CharacterRef, CharacterRef];
  onHold: (hold: boolean) => void;
}) {
  const t = useT();
  // Its callbacks are stable from render to render; the object around them isn't.
  const { supported, speakParts, stop, unlock } = useSpeech();
  const narrator = useNarrator("show");
  const [on, setOn] = useState(false);
  const onRef = useRef(on);
  onRef.current = on;
  // The line being read now (-1: none): a read that's been stopped or overtaken never lets go of a later one's hold.
  const saying = useRef(-1);
  const cast = useMemo(() => characters.map(speakerOf) as [Speaker, Speaker], [characters]);
  const names = useMemo(() => ({ a: shortName(characters[0].name), b: shortName(characters[1].name) }), [characters]);

  const quiet = useCallback(() => {
    saying.current = -1;
    stop();
    onHold(false);
  }, [stop, onHold]);

  /** Reads lines from..i (usually one; two or three that came on together are read in turn), holding the theater. */
  const say = useCallback(
    async (i: number, from = i) => {
      const parts: SpeechPart[] = transcript
        .slice(Math.max(0, from), i + 1)
        .flatMap((turn) => turnParts(turn, names[turn.side], narrator.on).map((p) => ({ text: p.text, who: p.who === "narrator" ? null : cast[p.who === "a" ? 0 : 1] })));
      if (!parts.length) return;
      saying.current = i;
      onHold(true);
      await speakParts(parts, cast);
      if (saying.current !== i) return;
      saying.current = -1;
      onHold(false);
    },
    [transcript, names, narrator.on, cast, speakParts, onHold],
  );

  // Each new line on stage, read as it comes (a few that came on together, all of them, in turn); back to the top, or a
  // jump (⏭), quiet.
  const before = useRef(shown);
  useEffect(() => {
    const was = before.current;
    before.current = shown;
    if (!on) return;
    if (shown > was && shown - was <= QUEUE_MAX) void say(shown - 1, was);
    else if (shown !== was) quiet();
  }, [shown, on, say, quiet]);

  // Paused with the theater; playing again reads the line on stage from its start.
  const wasPlaying = useRef(playing);
  useEffect(() => {
    const was = wasPlaying.current;
    wasPlaying.current = playing;
    if (!onRef.current || was === playing) return;
    // The theater stops by itself as its last line comes on, before that line is read: that's no pause, and quieting
    // then cut the last line off every time (2026-12-10, found by scripts/e2e.mjs's Listen step).
    if (!playing && shown >= transcript.length) return;
    if (!playing) quiet();
    else if (shown > 0) void say(shown - 1);
  }, [playing, shown, transcript.length, say, quiet]);

  // Leaving the theater: quiet, and nothing held.
  useEffect(() => () => stop(), [stop]);

  if (!supported) return null;
  function toggle() {
    if (on) {
      setOn(false);
      quiet();
      return;
    }
    setOn(true);
    onRef.current = true;
    // From the tap, so a browser that speaks only after one (Safari) can: the line on stage now, or a silent unlock.
    if (shown > 0 && playing) void say(shown - 1);
    else unlock();
  }
  return (
    <>
      <button
        type="button"
        className={`theater-icon${on ? " on" : ""}`}
        onClick={toggle}
        aria-pressed={on}
        aria-label={on ? t("Stop listening") : t("Listen")}
        title={on ? t("Listening: each line read aloud in your device's own voices (tap to stop)") : t("Listen: each line read aloud in your device's own voices")}
        data-track="theater-listen"
      >
        {on ? "🔊" : "🔈"}
      </button>
      {on && (
        <button
          type="button"
          className={`theater-icon${narrator.on ? " on" : ""}`}
          onClick={narrator.toggle}
          aria-pressed={narrator.on}
          aria-label={narrator.on ? t("Narrator on") : t("Narrator off")}
          title={t("A storyteller's voice reads the story between their lines")}
          data-narrator
        >
          📖
        </button>
      )}
    </>
  );
}
