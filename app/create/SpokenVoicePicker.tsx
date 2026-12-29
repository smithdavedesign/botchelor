"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import type { CharacterExtras } from "@/lib/extras";
import { msg } from "@/lib/i18n/translate";
import { labelIn, type Label } from "@/lib/i18n/words";
import { okJson } from "@/lib/ok-json";
import type { VoiceEngine } from "@/lib/voice-picks";
import type { SetExtras } from "./DetailsStep";

type Pick = Label & { id: string; sounds: "she" | "he"; engine: VoiceEngine };

type Listing = { on?: boolean; picks?: Pick[]; own_key?: VoiceEngine[] };

/** Each engine's heading, in the order they're shown (lib/voice-picks.ts). */
const ENGINE_TITLE: Record<VoiceEngine, string> = {
  inworld: msg("Studio voices"),
  caramel: msg("Caramel-2: laughs and breathes"),
  gemini: msg("Gemini voices"),
};

/**
 * How they sound out loud (lib/voice-picks.ts): one of the stock voices, from each engine that's on (Inworld, Caramel-2,
 * Gemini), with a ▶ to hear each say the same line, or their default voice. It shows only while picking is open
 * (VOICE_PICKER, asked of /api/voice), so the builder is unchanged with it off. The pick is `extras.voice`, saved with
 * the rest of the card, and can be changed whenever the character is edited. `compact`: on the quick track's first
 * step, closed until opened, so choosing a voice at the start costs nothing to skip.
 */
export default function SpokenVoicePicker({ extras, setExtras, compact = false }: { extras: CharacterExtras; setExtras: SetExtras; compact?: boolean }) {
  const t = useT();
  const [listing, setListing] = useState<Listing | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/voice")
      .then(okJson)
      .then((j: Listing | null) => live && setListing(j?.on && j.picks?.length ? j : { picks: [] }))
      .catch(() => live && setListing({ picks: [] }));

    return () => {
      live = false;
      audio.current?.pause();
    };
  }, []);

  const picks = listing?.picks ?? [];

  if (!picks.length) return null;
  const chosen = extras.voice ?? null;

  const choose = (id: string | null) =>
    setExtras((p) => {
      const { voice: _old, ...rest } = p;

      return id ? { ...rest, voice: id } : rest;
    });

  function play(id: string) {
    audio.current?.pause();

    if (playing === id) {
      setPlaying(null);

      return;
    }

    const a = new Audio(`/api/voice/sample/${encodeURIComponent(id)}`);
    audio.current = a;
    setFailed(null);
    setPlaying(id);
    a.onended = () => setPlaying((p) => (p === id ? null : p));
    a.onerror = () => {
      setPlaying((p) => (p === id ? null : p));
      setFailed(id);
    };

    a.play().catch(() => setPlaying((p) => (p === id ? null : p)));
  }

  const engines = (Object.keys(ENGINE_TITLE) as VoiceEngine[]).filter((e) => picks.some((p) => p.engine === e));

  return (
    <details className="detail-group" open={!compact && Boolean(chosen)}>
      <summary>{t("Their speaking voice")}</summary>
      <p className="muted small">{t("The voice of their voice notes. Tap ▶ to hear each one. Stock voices only, never a real person's. You can change it whenever you edit them.")}</p>
      <div className="voice-picks" role="radiogroup" aria-label={t("Their speaking voice")}>
        <button type="button" role="radio" aria-checked={!chosen} className={`look-chip${!chosen ? " chosen" : ""}`} onClick={() => choose(null)}>
          {t("Default")}
        </button>
      </div>
      {engines.map((engine) => (
        <div key={engine}>
          {engines.length > 1 && <p className="small">{t(ENGINE_TITLE[engine])}</p>}
          {engine === "gemini" && listing?.own_key?.includes("gemini") && (
            <p className="muted small">{t("These speak on your own Google key, added under Account, Keys, Voices. Without one, they speak in their default voice.")}</p>
          )}
          {(["she", "he"] as const).map((group) => (
            <div key={group} className="voice-picks" role="radiogroup" aria-label={group === "she" ? t("Higher voices") : t("Lower voices")}>
              {picks
                .filter((p) => p.engine === engine && p.sounds === group)
                .map((p) => (
                  <span key={p.id} className="detail-row">
                    <button
                      type="button"
                      className="dice"
                      aria-label={playing === p.id ? t("Stop {voice}", { voice: labelIn(t, p) }) : t("Hear {voice}", { voice: labelIn(t, p) })}
                      title={playing === p.id ? t("Stop") : t("Hear it")}
                      onClick={() => play(p.id)}
                    >
                      {playing === p.id ? "■" : "▶"}
                    </button>
                    <button type="button" role="radio" aria-checked={chosen === p.id} className={`look-chip${chosen === p.id ? " chosen" : ""}`} onClick={() => choose(p.id)}>
                      {labelIn(t, p)}
                    </button>
                  </span>
                ))}
            </div>
          ))}
        </div>
      ))}
      {failed && <p className="muted small" role="status">{t("That sample isn't available right now. You can still pick it.")}</p>}
    </details>
  );
}
