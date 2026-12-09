"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/app/Avatar";
import Icon from "@/app/Icon";
import { useT } from "@/app/I18nProvider";
import type { NightFace } from "@/lib/ceremony-night";
import type { Beat } from "@/lib/season-episode";
import { showSetBackground } from "@/lib/show-sets";

/** How long a beat with no clip stays up: long enough to read, never a blink. */
const readMs = (b: Beat) => Math.min(9000, Math.max(3200, 1400 + b.lines.join(" ").length * 55));

/** The week's episode, one beat at a time: a clip runs to its end, a picture long enough to read. Plays on by itself until paused. */
export default function EpisodePlayer({ beats, lead, after }: { beats: Beat[]; lead: NightFace; after: { href: string; label: string } }) {
  const t = useT();
  const [at, setAt] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const b = beats[at];
  const clip = b?.clip && !broken.has(b.clip) ? b.clip : null;
  const image = b?.image && !broken.has(b.image) ? b.image : null;
  const last = at >= beats.length - 1;
  const go = (n: number) => setAt(Math.min(beats.length - 1, Math.max(0, n)));
  const drop = (src: string) => setBroken((s) => new Set(s).add(src));
  useEffect(() => {
    if (!playing || !b) return;
    if (last) {
      if (!clip) setPlaying(false);
      return;
    }
    if (clip) return; // the clip moves it on
    const id = window.setTimeout(() => setAt((n) => n + 1), readMs(b));
    return () => window.clearTimeout(id);
  }, [playing, b, last, clip]);

  if (!b)
    return (
      <div className="week-screen is-cover" style={{ backgroundImage: showSetBackground("stage", 0.45) }}>
        <Avatar seed={lead.id} name={lead.name} hue={lead.hue} house={lead.house} portraitSrc={lead.portrait} size={96} decorative />
        <button
          type="button"
          className="primary"
          data-track="week-episode-play"
          onClick={() => {
            setAt(0);
            setPlaying(true);
          }}
        >
          <Icon name="play" /> {t("Play the episode")}
        </button>
      </div>
    );
  return (
    <section aria-label={t("The episode")}>
      <div className="week-screen" style={image || clip ? undefined : { backgroundImage: showSetBackground("stage", 0.45) }}>
        {clip ? (
          // The words said are the caption under it.
          <video
            key={clip}
            src={clip}
            poster={image ?? undefined}
            autoPlay={playing}
            controls
            playsInline
            onError={() => drop(clip)}
            onEnded={() => {
              if (!playing) return;
              if (last) setPlaying(false);
              else go(at + 1);
            }}
          />
        ) : image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a PG still from its own route, already small
          <img key={image} src={image} alt="" onError={() => drop(image)} />
        ) : (
          <span className="week-faces">
            {(b.faces ?? [lead]).map((f) => (
              <Avatar key={f.id} seed={f.id} name={f.name} hue={f.hue} house={f.house} portraitSrc={f.portrait} size={96} decorative />
            ))}
          </span>
        )}
      </div>
      <p className="cta-row week-controls">
        <button type="button" className="button-ghost small" disabled={at === 0} onClick={() => go(at - 1)}>
          {t("Back")}
        </button>
        {last ? (
          <Link className="button small" href={after.href} data-track="week-episode-after">
            {after.label}
          </Link>
        ) : (
          <>
            <button type="button" className="button-ghost small" onClick={() => setPlaying((p) => !p)}>
              {playing ? t("Pause") : t("Play")}
            </button>
            <button type="button" className="primary small" onClick={() => go(at + 1)}>
              {t("Next")}
            </button>
          </>
        )}
        <span className="muted small">
          {at + 1} / {beats.length}
        </span>
      </p>
      <div className="week-words" aria-live="polite">
        <p className="kicker">{b.kicker}</p>
        {b.lines.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
        {b.href && (
          <p className="small">
            <Link href={b.href} data-track="week-episode-date">
              {t("Watch the whole date →")}
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
