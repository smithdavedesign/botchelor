"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { fetchVoicePiece, playOn, type VoicePiece } from "./voice-client";

/**
 * 🔊 under a reply (docs/after-dark.md "Step in": voice): what the character says in it, out loud, in their own voice.
 * With the narrator off, only the lines inside the reply's quotes are said (lib/adult/step-in-shared.ts spokenPieces);
 * on (lib/narrator.ts), the whole reply is read, its narration in the narrator's voice and its quotes in theirs
 * (readPieces): `pieces` is how many there are either way, and `narrator` says which.
 * Every piece is asked for at once (each is made once and kept, so hearing it again is instant and free) and they play
 * in order; pressing again stops it. `auto`: it plays as it appears (the scene's "read aloud" switch), once.
 */
/**
 * Replies read aloud as they arrive go one after another, never over each other: two that land together (a reply and
 * the next, or a reply in two parts) used to start at once on their own players, and one drowned the other out
 * (David, 2026-12-10: "sometimes lines are just never said out loud").
 */
let arrivals: Promise<void> = Promise.resolve();

export default function HearIt({
  sceneId,
  messageId,
  pieces,
  name,
  auto = false,
  narrator = false,
}: {
  sceneId: string;
  messageId: string;
  pieces: number;
  name: string;
  auto?: boolean;
  narrator?: boolean;
}) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  // Each press is a run; a later press, a stop or the reply going away makes an earlier run stale.
  const run = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);

  function stop() {
    run.current += 1;
    audio.current?.pause();
    setState("idle");
  }

  async function play() {
    const mine = ++run.current;
    setError(null);
    setState("loading");
    const el = (audio.current ??= new Audio());
    const jobs: Promise<VoicePiece>[] = Array.from({ length: pieces }, (_, i) => fetchVoicePiece(sceneId, messageId, i, undefined, narrator));
    // Whatever was fetched and not played is let go of, however this ends.
    const letGo = (from: number) => jobs.slice(from).forEach((j) => void j.then((v) => v.ok && URL.revokeObjectURL(v.url)));
    for (let i = 0; i < jobs.length; i++) {
      const v = await jobs[i];
      if (run.current !== mine) return letGo(i);
      if (!v.ok) {
        setError(v.message);
        letGo(i + 1);
        break;
      }
      setState("playing");
      const played = await playOn(el, v.url);
      URL.revokeObjectURL(v.url);
      if (run.current !== mine) return letGo(i + 1);
      if (!played) {
        // The browser wouldn't play it (no tap yet, or a file it couldn't read): say so once, quietly.
        setError("Your browser didn't play it. Press 🔊 to try again.");
        letGo(i + 1);
        break;
      }
    }
    if (run.current === mine) setState("idle");
  }

  // Read aloud as it arrives, once, after any reply that arrived before it; and nothing keeps playing once the reply is
  // gone from the page (a reply gone before its turn is skipped).
  const readOnArrival = useEffectEvent(() => {
    if (!auto) return;
    const queued = run.current;
    arrivals = arrivals.then(() => (run.current === queued ? play() : undefined)).catch(() => undefined);
  });
  useEffect(() => {
    readOnArrival();
    return () => {
      run.current += 1;
      audio.current?.pause();
    };
  }, []);

  return (
    <span className="ad-si-hear" data-step-in-hear={messageId}>
      <button type="button" className="button-ghost small" onClick={() => (state === "idle" ? void play() : stop())} aria-pressed={state !== "idle"} aria-label={state === "idle" ? `Hear ${name} say it` : "Stop"} title={state === "idle" ? `Hear ${name} say it` : "Stop"}>
        {state === "idle" ? "🔊 Hear it" : state === "loading" ? "🔊 Getting their voice…" : "⏹ Stop"}
      </button>
      {error && (
        <span className="error small" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
