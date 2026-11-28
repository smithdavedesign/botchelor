"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";

/** The bars of the waveform, from the line itself so each note has its own shape (pure, stable on server and client). */
export function waveBars(line: string, count = 28): number[] {
  let h = 2166136261;
  return Array.from({ length: count }, (_, i) => {
    h = Math.imul(h ^ (line.charCodeAt(i % Math.max(1, line.length)) || 7), 16777619) >>> 0;
    // Louder in the middle of a breath, softer at its ends.
    const swell = Math.sin(((i + 0.5) / count) * Math.PI);
    return Math.round(22 + swell * 48 + (h % 30));
  });
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * A voice note as a thread shows one (the plan page's sample, 2026-11-28 showcase pass): play, the waveform filling as
 * it plays, the length, and the words under it. `src` is a real line in the character's own voice (a cast intro's
 * voiced line, lib/cast-intros.ts introAudioUrl). Nothing loads until play.
 */
export default function VoiceNote({ src, line, seconds, name }: { src: string; line: string; seconds: number | null; name: string }) {
  const t = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const bars = waveBars(line);
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const tick = () => setAt(a.duration ? a.currentTime / a.duration : 0);
    const end = () => {
      setPlaying(false);
      setAt(0);
    };
    a.addEventListener("timeupdate", tick);
    a.addEventListener("ended", end);
    a.addEventListener("pause", () => setPlaying(false));
    return () => {
      a.removeEventListener("timeupdate", tick);
      a.removeEventListener("ended", end);
    };
  }, []);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      a.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      );
    } else a.pause();
  };
  return (
    <div className="voice-note">
      <div className="voice-note-bubble">
        <button type="button" className="voice-note-play" onClick={toggle} aria-pressed={playing} aria-label={playing ? t("Pause {name}'s voice note", { name }) : t("Play {name}'s voice note", { name })} data-track="plan-voice-note">
          <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
        </button>
        <span className="voice-note-wave" aria-hidden="true">
          {bars.map((b, i) => (
            <i key={i} className={i / bars.length < at ? "is-played" : ""} style={{ height: `${b}%` }} />
          ))}
        </span>
        {seconds ? <span className="voice-note-len">{mmss(seconds)}</span> : null}
        <audio ref={audio} src={src} preload="none" />
      </div>
      <p className="voice-note-words">“{line}”</p>
    </div>
  );
}
