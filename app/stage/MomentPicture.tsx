"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/app/I18nProvider";
import { MOMENT_PICTURE_ASK_EVERY_MS, MOMENT_PICTURE_ASK_TIMES } from "@/lib/moment-picture";

/**
 * While a picture of the moment is being drawn somewhere this page didn't start it (another tab, a reload in the
 * middle of a draw), the page asks again every few seconds until it lands, then stops (lib/moment-picture.ts). The same
 * wait in the show's companion and in After Dark's Step in; `ask` is each page's own read of its pictures.
 */
export function useWhileDrawing(drawing: boolean, ask: () => void | Promise<void>, key = ""): void {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => {
    if (!drawing) return;
    let asked = 0;
    const timer = setInterval(() => {
      if (++asked > MOMENT_PICTURE_ASK_TIMES) return clearInterval(timer);
      void Promise.resolve(latest.current()).catch(() => {});
    }, MOMENT_PICTURE_ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [drawing, key]);
}

/**
 * 📷 under a reply: the picture made of that moment, when there is one, and the button that asks for one, with its
 * price on it before anything is made. Under the picture, the choice to have it stand in the character's place beside
 * the scene, and (under the one that stands there) "always the newest picture". The show's companion's (PG); After
 * Dark's Step in has the same controls in the same order under its replies (app/after-dark/step-in/[id]/StepInPicture.tsx),
 * in its own words. Each page says what happens; this is only the controls. Plain buttons, never a form: the page's
 * one form is its composer's.
 *
 * `beside`: null where there's no scene to stand beside (a text thread). `newest`: null where it isn't offered.
 * `price`: "" when the next one is already paid for. `left`: a line said once, after one is made here.
 */
export default function MomentPicture({
  name,
  src,
  href,
  drawing,
  canAsk,
  price,
  left = null,
  error = null,
  beside = null,
  newest = null,
  moving = false,
  onAsk,
  onBeside,
  onNewest,
  track,
}: {
  name: string;
  src: string | null;
  href: string | null;
  drawing: boolean;
  canAsk: boolean;
  price: string;
  left?: string | null;
  error?: string | null;
  beside?: boolean | null;
  newest?: boolean | null;
  moving?: boolean;
  onAsk: () => void;
  onBeside?: () => void;
  onNewest?: () => void;
  /** The click names (data-track): `${track}`, `${track}-beside`, `${track}-newest`. */
  track?: string;
}) {
  const t = useT();
  if (!src && !canAsk && !drawing) return null;
  return (
    <span className={src ? "stage-picture has-picture" : "stage-picture"} data-moment-picture={drawing ? "drawing" : src ? "drawn" : "none"}>
      {src && (
        <a className="stage-picture-frame" href={href ?? src} target="_blank" rel="noreferrer" aria-label={t("Open the picture of {name} at this moment", { name })}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private file from the thread's own picture route */}
          <img src={src} alt={t("{name}, at this moment", { name })} width={480} height={640} loading="lazy" decoding="async" />
        </a>
      )}
      {src && beside !== null && onBeside && (
        <button
          type="button"
          className="button-ghost small"
          onClick={onBeside}
          disabled={moving}
          aria-pressed={beside}
          title={beside ? t("Showing in {name}'s place in the scene. Press to take it away again.", { name }) : t("Show this picture in {name}'s place in the scene.", { name })}
          data-moment-picture-beside={beside ? "on" : "off"}
          data-track={track ? `${track}-beside` : undefined}
        >
          {beside ? `✓ ${t("The scene's picture")}` : t("Use as the scene's picture")}
        </button>
      )}
      {/* Under the picture that stands there: whether the next one made should take its place by itself. */}
      {src && beside && newest !== null && onNewest && (
        <button
          type="button"
          className="button-ghost small"
          onClick={onNewest}
          disabled={moving}
          aria-pressed={newest}
          title={t("Every picture you make takes this place in the scene as soon as it's ready.")}
          data-moment-picture-newest={newest ? "on" : "off"}
          data-track={track ? `${track}-newest` : undefined}
        >
          {newest ? `✓ ${t("Always the newest picture")}` : t("Always the newest picture")}
        </button>
      )}
      {drawing ? (
        <span className="muted small stage-picture-wait" role="status">
          📷 {t("Taking a picture of {name} at this moment… about half a minute.", { name })}
        </span>
      ) : canAsk ? (
        <button
          type="button"
          className="button-ghost small"
          onClick={onAsk}
          title={t("A picture of {name} at this moment, as you see them. You're never in it.", { name })}
          data-moment-picture-ask
          data-track={track}
        >
          📷 {src ? t("Another picture") : t("Picture of this moment")}
          {price ? ` · ${price}` : ""}
        </button>
      ) : null}
      {left && !drawing && (
        <span className="muted small" data-moment-picture-left>
          {left}
        </span>
      )}
      {error && (
        <span className="error small" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
