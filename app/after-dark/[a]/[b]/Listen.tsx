"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "@/app/request";
import { useNarrator } from "@/app/stage/useNarrator";
import type { SceneLine } from "@/lib/adult/scenes";
import type { LineVoice } from "@/lib/adult/voice-lines";
import { logSoft } from "@/lib/soft";

const mediaUrl = (id: string) => `/api/admin/after-dark/media/${id}`;
/** A line that's only an action (no voice) still takes this long, so it's seen. */
const SILENT_MS = 700;
/**
 * The theater waits this long for a line's voice to come, at most; then the next line comes anyway. As long as the
 * server gives a voice (lib/voice.ts VOICE_TIMEOUT_MS, 25 s) and a beat: a narrated line's parts on a better model take
 * seconds each, and 8 s (until 2026-12-10) let Autoplay run past lines before they were heard (David: "not every line
 * when we unmute is said, especially if auto is on").
 */
const WAIT_FOR_VOICE_MS = 30_000;
/** Once a part's length is known, the theater holds that long and this much more in case its end never fires. */
const PART_SLACK_MS = 3000;
/** New lines that arrive together (two at once from a live step) are read in turn; more than this is a jump, not read. */
const QUEUE_MAX = 3;

/**
 * The voices of a night's lines (lib/adult/voice-lines.ts), asked for as they're about to play: the line and the next two
 * in one request, and remembered for the page's life (the server keeps them too, so a replay costs nothing). With the
 * narrator, each line comes back as its parts in order (lib/narrator.ts): asked for apart, since they're other audio.
 */
function useVoices(a: string, b: string, nightId: string | null, narrator: boolean) {
  const cache = useRef(new Map<string, Promise<LineVoice>>());
  useEffect(() => {
    cache.current = new Map();
  }, [a, b, nightId]);
  return useCallback(
    (lines: readonly SceneLine[], i: number): Promise<LineVoice> => {
      const keyOf = (j: number) => `${narrator ? "n" : ""}\n${nightId ?? ""}\n${j}\n${lines[j]?.text ?? ""}`;
      const have = cache.current.get(keyOf(i));
      if (have) return have;
      const batch = [i, i + 1, i + 2].filter((j) => j < lines.length && !cache.current.has(keyOf(j)));
      const asked = requestJson("/api/admin/after-dark/voice", { a, b, night_id: nightId, ...(narrator ? { narrator: true } : {}), lines: batch.map((j) => ({ i: j, text: lines[j].text })) })
        .then((res) => (res.ok ? ((res.data.voices as LineVoice[] | undefined) ?? []) : []))
        .catch((err: unknown) => (logSoft("after dark listen: voices", err), [] as LineVoice[]));
      for (const j of batch) {
        const one = asked.then((vs) => vs.find((v) => v.i === j) ?? { i: j, id: null, reason: "failed" as const });
        cache.current.set(keyOf(j), one);
        // A voice that failed (a timeout, a busy provider) is asked for again the next time, never silent for good.
        void one.then((v) => v.reason === "failed" && cache.current.get(keyOf(j)) === one && cache.current.delete(keyOf(j)));
      }
      return cache.current.get(keyOf(i))!;
    },
    [a, b, nightId, narrator],
  );
}

/** What's played of a line, in order: its parts' audio with the narrator (the narrator's, a character's, …), else its words'. */
const audioOf = (v: LineVoice): string[] => (v.parts ? v.parts.flatMap((p) => (p.id ? [p.id] : [])) : v.id ? [v.id] : []);

/**
 * Plays a line's audio one after another on `el`, while `alive()`; `onPart` hears as each one starts loading, and
 * `onLength` its length once it's known (the theater holds the next line that long). Resolves when the last ends, fails,
 * or it's no longer alive.
 */
async function playInOrder(
  el: HTMLAudioElement,
  ids: readonly string[],
  alive: () => boolean,
  onLength?: (ms: number) => void,
  onPart?: () => void,
  stopper?: { current: (() => void) | null },
): Promise<void> {
  for (const id of ids) {
    if (!alive()) return;
    onPart?.();
    await new Promise<void>((done) => {
      // Stopped from outside (quiet): the part's wait ends now, never left hanging on an end that won't come.
      if (stopper) stopper.current = done;
      el.onloadedmetadata = () => alive() && Number.isFinite(el.duration) && onLength?.(el.duration * 1000);
      el.onended = () => done();
      el.onerror = () => done();
      el.src = mediaUrl(id);
      el.play().then(undefined, (err: unknown) => {
        logSoft("after dark listen: play", err);
        done();
      });
    });
  }
}

/** The Narrator switch beside 🔈 (lib/narrator.ts): on by default, as on every read-aloud (app/stage/useNarrator.ts). */
function NarratorSwitch({ on, onToggle, className }: { on: boolean; onToggle: () => void; className: string }) {
  return (
    <button
      type="button"
      className={`${className}${on ? " on" : ""}`}
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? "Narrator: on" : "Narrator: off"}
      title={on ? "Narrator on: a storyteller's voice reads the story between the lines (tap to turn off)" : "Narrator off: only what they say is read (tap to turn on)"}
      data-narrator
    >
      📖<span className="ad-narrator-word"> Narrator</span>
    </button>
  );
}

/**
 * 🔈 Listen in the theater (David, 2026-10-22: voiced nights): each line, as it comes on stage, said in its character's
 * stock voice. While it's being said the theater holds the next line (useReplay's `hold`, through `onHold`), and it comes
 * a beat after; pausing the theater pauses the voice. A jump (⏭ catch up) isn't read out.
 * 📖 beside it is the narrator (lib/narrator.ts, 2026-12-01): on, a line is read as its parts, the narrator's prose (or
 * a script line's actions) and the character's words in order, and the next line waits for all of them.
 */
export function TheaterListen({
  lines,
  shown,
  playing,
  a,
  b,
  nightId,
  onHold,
  onListening,
}: {
  lines: readonly SceneLine[];
  /** How many lines the stage has shown so far. */
  shown: number;
  playing: boolean;
  a: string;
  b: string;
  /** A saved night's id; null for the running scene. */
  nightId: string | null;
  onHold: (hold: boolean) => void;
  /** Told when listening starts and stops (the place's sound plays under it, PlaceSound.tsx). */
  onListening?: (on: boolean) => void;
}) {
  const narrator = useNarrator("adult");
  const voiceOf = useVoices(a, b, nightId, narrator.on);
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const onRef = useRef(on);
  onRef.current = on;
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const audio = useRef<HTMLAudioElement | null>(null);
  const saying = useRef(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const release = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    onHold(false);
  }, [onHold]);
  const holdFor = useCallback(
    (ms: number) => {
      if (timer.current) clearTimeout(timer.current);
      onHold(true);
      timer.current = setTimeout(release, ms);
    },
    [onHold, release],
  );

  // The lines waiting to be read, in order, and whether the reader is going (one line at a time, never two at once).
  const queue = useRef<number[]>([]);
  const reading = useRef(false);
  const stopPart = useRef<(() => void) | null>(null);

  /** Says line i, its parts in order, holding the theater until the last has played. */
  const sayOne = useCallback(
    async (i: number) => {
      saying.current = i;
      holdFor(WAIT_FOR_VOICE_MS);
      const v = await voiceOf(linesRef.current, i);
      if (saying.current !== i || !onRef.current) return;
      // The next one, ready when it's due.
      if (i + 1 < linesRef.current.length) void voiceOf(linesRef.current, i + 1);
      const ids = audioOf(v);
      const capped = () => {
        setNote(v.message ?? "This month's voiced lines are used up.");
        setOn(false);
        queue.current = [];
        release();
      };
      if (v.reason === "cap" && !ids.length) return capped();
      if (!ids.length) return;
      const alive = () => saying.current === i && onRef.current;
      // Each part holds the next line while it loads and as long as it lasts: the narrator's, then theirs, and so on, with
      // no gap between them for the theater to slip a line through.
      await playInOrder(
        (audio.current ??= new Audio()),
        ids,
        alive,
        (ms) => holdFor(ms + PART_SLACK_MS),
        () => holdFor(WAIT_FOR_VOICE_MS),
        stopPart,
      );
      if (!alive()) return;
      // What there was room for has played; the month's voiced lines are used up now.
      if (v.reason === "cap") capped();
    },
    [voiceOf, holdFor, release],
  );

  /** Reads what's queued, a line at a time, then lets the theater go on. */
  const drain = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    while (onRef.current && queue.current.length) {
      const i = queue.current.shift()!;
      await sayOne(i);
    }
    reading.current = false;
    saying.current = -1;
    release();
  }, [sayOne, release]);

  const quiet = useCallback(() => {
    queue.current = [];
    saying.current = -1;
    audio.current?.pause();
    stopPart.current?.();
    release();
  }, [release]);

  const say = useCallback(
    (i: number) => {
      if (!queue.current.includes(i) && saying.current !== i) queue.current.push(i);
      holdFor(WAIT_FOR_VOICE_MS);
      void drain();
    },
    [drain, holdFor],
  );

  // Each new line on stage, said as it comes on, in turn (two that land together are both read); back to the top, or a
  // jump (⏭ catch up), quiet.
  const before = useRef(shown);
  useEffect(() => {
    const was = before.current;
    before.current = shown;
    if (!on) return;
    if (shown < was || shown - was > QUEUE_MAX) quiet();
    else for (let i = was; i < shown; i++) say(i);
  }, [shown, on, say, quiet]);

  const atEnd = useRef(false);
  atEnd.current = shown >= lines.length;
  // Paused with the theater, and on again with it. Not when the night has played to its end: the theater stops by itself
  // as its last line comes on, before that line is heard, and pausing then cut the last line off (2026-12-10, found by the
  // read-aloud browser test).
  useEffect(() => {
    const el = audio.current;
    if (!el || !on) return;
    if (!playing && !el.paused && !atEnd.current) el.pause();
    else if (playing && el.paused && !el.ended && el.currentTime > 0) void el.play().catch(() => {});
  }, [playing, on]);

  // Leaving the theater: quiet, and nothing held.
  useEffect(
    () => () => {
      audio.current?.pause();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function toggle() {
    if (on) {
      quiet();
      setOn(false);
      onListening?.(false);
      return;
    }
    setNote(null);
    setOn(true);
    onListening?.(true);
    onRef.current = true;
    // The line on stage now, so it's heard at once.
    if (shown > 0) say(shown - 1);
  }

  return (
    <>
      <button
        type="button"
        className={`theater-icon${on ? " on" : ""}`}
        onClick={toggle}
        aria-pressed={on}
        aria-label={on ? "Stop listening" : "Listen: each line in their own voice"}
        title={note ?? (on ? "Listening: each line in their own voice (tap to stop)" : "Listen: each line in their own voice")}
      >
        {note ? "🔇" : on ? "🔊" : "🔈"}
      </button>
      <NarratorSwitch on={narrator.on} onToggle={narrator.toggle} className="theater-icon" />
    </>
  );
}

/**
 * 🔈 Listen on the page: the scene's lines read aloud in their stock voices, from the newest step on, and each new step as
 * it's written. ⏮ reads from the top; with it on, tapping a line reads from there. The line being said is marked.
 */
export default function ListenLines({ lines, a, b, names }: { lines: SceneLine[]; a: string; b: string; names: [string, string] }) {
  const narrator = useNarrator("adult");
  const voiceOf = useVoices(a, b, null, narrator.on);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const onRef = useRef(on);
  onRef.current = on;
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const next = useRef(0);
  const running = useRef(false);
  const wake = useRef<(() => void) | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  /** Stops what's being said now (the loop carries on from `next`, or ends when it's off). */
  const interrupt = useCallback(() => {
    audio.current?.pause();
    wake.current?.();
  }, []);

  // Reads from `next` to the end of what's written, a line at a time.
  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (onRef.current && next.current < linesRef.current.length) {
      const i = next.current;
      setAt(i);
      const v = await voiceOf(linesRef.current, i);
      if (!onRef.current) break;
      if (next.current !== i) continue;
      if (v.reason === "cap") {
        setNote(v.message ?? "This month's voiced lines are used up.");
        setOn(false);
        break;
      }
      // The next one, ready when it's due.
      if (i + 1 < linesRef.current.length) void voiceOf(linesRef.current, i + 1);
      const ids = audioOf(v);
      await new Promise<void>((done) => {
        wake.current = done;
        if (!ids.length) return void setTimeout(done, SILENT_MS);
        // Its parts in order (the narrator's and theirs); an interrupt (wake) moves on at once.
        void playInOrder((audio.current ??= new Audio()), ids, () => onRef.current && next.current === i && wake.current === done).then(done);
      });
      wake.current = null;
      if (next.current === i) next.current = i + 1;
    }
    running.current = false;
    setAt(null);
  }, [voiceOf]);

  // New lines while it's on are read in turn. Lines taken back (a rewind) stop it where they now end; a new chapter, or
  // Start over (a different first line), starts it at the top of what's there.
  const first = useRef(lines[0]?.text ?? null);
  useEffect(() => {
    const top = lines[0]?.text ?? null;
    if (top !== first.current) {
      first.current = top;
      next.current = 0;
      interrupt();
    } else if (next.current > lines.length) {
      next.current = lines.length;
      interrupt();
    }
    if (on) void run();
  }, [lines, on, run, interrupt]);

  // With it on, tapping a line reads from there.
  useEffect(() => {
    const list = bar.current?.nextElementSibling;
    if (!on || !(list instanceof HTMLOListElement)) return;
    const onClick = (e: MouseEvent) => {
      const li = (e.target as HTMLElement).closest("li");
      if (!li || li.parentElement !== list) return;
      next.current = Array.prototype.indexOf.call(list.children, li);
      interrupt();
      void run();
    };
    list.addEventListener("click", onClick);
    return () => list.removeEventListener("click", onClick);
  }, [on, run, interrupt, lines.length]);

  // The line being said, kept in view.
  useEffect(() => {
    if (at === null) return;
    const li = bar.current?.nextElementSibling?.children[at] as HTMLElement | undefined;
    li?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [at]);

  // Gone: quiet.
  useEffect(() => () => audio.current?.pause(), []);

  function start(from: number) {
    setNote(null);
    next.current = Math.max(0, Math.min(from, linesRef.current.length));
    interrupt();
    setOn(true);
    onRef.current = true;
    void run();
  }
  function stop() {
    setOn(false);
    onRef.current = false;
    interrupt();
  }

  if (!lines.length) return <div ref={bar} hidden />;
  const who = at !== null ? names[lines[at]?.who === "b" ? 1 : 0] : null;
  return (
    <div ref={bar} className="ad-listen" role="group" aria-label="Listen to the lines">
      {/* The line being said, marked; with it on, every line can be tapped to read from there. */}
      {on && (
        <style>{`.after-dark-lines > li { cursor: pointer; }${at !== null ? ` .after-dark-lines > li:nth-child(${at + 1}) { box-shadow: inset 3px 0 0 #c9a2ff; background: rgba(201, 162, 255, 0.1); border-radius: 0.5rem; }` : ""}`}</style>
      )}
      <button type="button" className={`ad-chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => (on ? stop() : start(Math.max(0, lines.length - 6)))}>
        {on ? "🔊 Listening" : "🔈 Listen"}
      </button>{" "}
      <button type="button" className="ad-chip" onClick={() => start(0)} title="Read the chapter from its first line">
        ⏮ From the top
      </button>{" "}
      <NarratorSwitch on={narrator.on} onToggle={narrator.toggle} className="ad-chip" />{" "}
      <span className="muted small ad-listen-status" role="status">
        {note ?? (on && who !== null && at !== null ? `${who}, line ${at + 1} of ${lines.length}. Tap a line to read from there.` : on ? "New lines are read as they're written." : "Each line in their own voice.")}
      </span>
    </div>
  );
}
