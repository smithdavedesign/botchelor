"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { TAPE_LENGTHS, tapeDownloadUrl, tapePrice, type TapeSeconds, type TapeState } from "@/lib/audition-tape-shared";
import { okJson } from "@/lib/ok-json";

/** How often the panel asks after a tape that's being filmed. Each ask is also what lands it (the route collects). */
const ASK_EVERY_MS = 6000;

/**
 * The owner's audition tapes of this character (lib/audition-tape.ts): film one (the first is free), watch it land,
 * then download it and post it. While a tape is being filmed the panel asks again every few seconds, and the reader
 * can leave: the tape lands by itself and a notification says so. Why a tape can't be filmed or a take failed comes from
 * the server in the reader's language; the caption to post with stays in English, as the tape is spoken. `poster` is the
 * character's portrait (small copy) shown on the tape before it plays.
 */
export default function TapePanel({ id, initial, poster }: { id: string; initial: TapeState; poster?: string }) {
  const t = useT();
  const [state, setState] = useState(initial);
  const [seconds, setSeconds] = useState<TapeSeconds>(10);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = `/api/characters/${id}/tape`;
  const making = state.making;
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);

  const ask = useCallback(async () => {
    try {
      const next = (await fetch(url, { headers: { accept: "application/json" } }).then(okJson)) as TapeState | null;
      if (next && alive.current) setState(next);
    } catch {
      // Offline for a moment: the next ask tries again.
    }
  }, [url]);

  useEffect(() => {
    if (!making) return;
    const timer = setInterval(ask, ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [making, ask]);

  const film = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await requestJson(url, words.trim() ? { seconds, words: words.trim() } : { seconds });
      if (r.ok) {
        setState(r.data as unknown as TapeState);
        setWords("");
      } else setError(r.message);
    } catch {
      setError(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(state.caption);
      setCopied(true);
      setTimeout(() => alive.current && setCopied(false), 2500);
    } catch {
      setError(t("Couldn't copy. Select the caption and copy it by hand."));
    }
  };

  const newest = state.tapes[0] ?? null;
  const shown = state.tapes.find((tape) => tape.status === "ready") ?? null;
  const max = state.max_chars[seconds];
  const price = tapePrice(state, seconds);
  const priceWords = (n: number): string => (n === 0 ? t("Free") : t("{n} tokens", { n }));
  const tapeOf = t("{name}'s audition tape", { name: state.name });

  return (
    <section className="card tape-panel" id="tape" aria-labelledby="tape-head">
      <p className="kicker">{t("Audition tape")}</p>
      <h2 id="tape-head">{shown ? tapeOf : t("Put {name} on camera", { name: state.name })}</h2>

      {making ? (
        <div className="tape-making" role="status" aria-live="polite">
          <p>
            <strong>{t("Filming now. A tape takes about three minutes. You can leave this page: it lands by itself and you'll get a notification.")}</strong>
          </p>
          <p className="muted small">{t("They're saying: “{line}”", { line: making.line })}</p>
        </div>
      ) : null}

      {shown ? (
        <div className="tape-ready">
          {/* Nothing loads until it's played: a tape is about a megabyte. The portrait it was made from stands in until then. */}
          <video className="tape-video" controls playsInline preload="none" poster={poster} aria-label={tapeOf} data-track="tape-play">
            <source src={shown.url ?? undefined} type="video/mp4" />
          </video>
          <div className="tape-next">
            <p className="small">{`“${shown.line}”`}</p>
            <p className="tape-actions">
              <a className="button small" href={tapeDownloadUrl(shown.id)} download data-track="tape-download">
                {t("Download")}
              </a>
              <button type="button" className="button-ghost small" onClick={copy} data-track="tape-caption">
                {copied ? t("Copied") : t("Copy a caption")}
              </button>
            </p>
            <p className="muted small">
              {t("Post it anywhere you like, with your platform's AI label on. The caption says where people vote:")} <span className="tape-caption">{state.caption}</span>
            </p>
          </div>
        </div>
      ) : null}

      {!making && newest?.problem ? (
        <p className="error small" role="alert">
          {newest.problem}
        </p>
      ) : null}

      {state.blocked ? (
        <p className="muted small">{state.blocked}</p>
      ) : making ? null : (
        <form
          className="tape-form"
          onSubmit={(e) => {
            e.preventDefault();
            void film();
          }}
        >
          {!shown && (
            <p className="small">
              {t("A short clip of {name} talking to the camera, in their own voice, like a dating show's casting tape. It's made from their portrait and takes about three minutes.", { name: state.name })}{" "}
              {state.free ? t("Your first one is free.") : ""}
            </p>
          )}
          <fieldset className="tape-lengths">
            <legend className="small">{shown ? t("Film another take") : t("How long")}</legend>
            {TAPE_LENGTHS.map((s) => (
              <label key={s} className="tape-length">
                <input type="radio" name="tape-seconds" value={s} checked={seconds === s} onChange={() => setSeconds(s)} />
                <span>
                  {t("{n} seconds", { n: s })} · <strong>{priceWords(tapePrice(state, s))}</strong>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="tape-words">
            <span className="small">{t("What they say (leave it empty and they say this)")}</span>
            {/* i18n-ok: the placeholder is the character's own line, written from its sheet. */}
            <textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={max} rows={3} placeholder={state.line} aria-describedby="tape-words-count" />
            <span id="tape-words-count" className="muted small">
              {`${words.length} / ${max}`}
            </span>
          </label>
          <p>
            <button type="submit" className="primary" disabled={busy} data-track="tape-film">
              {busy ? t("Starting…") : price === 0 ? t("Film it, free") : t("Film it for {n} tokens", { n: price })}
            </button>
          </p>
        </form>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
