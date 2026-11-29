"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/app/I18nProvider";

/**
 * A photo full screen (2026-11-29, Dave: "I can't open the image or find a place to see the image full screen from a
 * date"): the date photos in texts, on the date and on a character's page open here. A native modal <dialog> in <body>,
 * so the page behind is inert and Escape closes it; a tap on the dark around the picture closes it too. More than one:
 * arrows, the arrow keys or a swipe move between them. Each photo can carry the way to the date it came from, and the
 * original opens in a new tab (to save it).
 */
export type ViewerPhoto = {
  src: string;
  alt: string;
  /** A line under the picture: who it's with, when. */
  caption?: string;
  /** Where it came from (the date), with the link's words. */
  href?: string;
  hrefLabel?: string;
};

export default function PhotoViewer({ photos, start, onClose }: { photos: readonly ViewerPhoto[]; start: number; onClose: () => void }) {
  if (!photos.length) return null;
  return createPortal(<ViewerDialog photos={photos} start={start} onClose={onClose} />, document.body);
}

function ViewerDialog({ photos, start, onClose }: { photos: readonly ViewerPhoto[]; start: number; onClose: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(Math.min(Math.max(start, 0), photos.length - 1));
  const touchX = useRef<number | null>(null);
  const many = photos.length > 1;
  const go = (step: number) => setI((n) => (n + step + photos.length) % photos.length);
  const photo = photos[i];

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    // The page behind stays still (html:has(.photo-viewer[open]), app/ux/photo-viewer.css).
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="photo-viewer"
      aria-label={photo.alt}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (!many) return;
        if (e.key === "ArrowRight") go(1);
        else if (e.key === "ArrowLeft") go(-1);
      }}
      onClick={(e) => {
        // The dark around the picture (the dialog itself or the stage), not the picture or a control.
        const el = e.target as HTMLElement;
        if (el === e.currentTarget || el.classList.contains("photo-viewer-stage")) onClose();
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const from = touchX.current;
        touchX.current = null;
        const to = e.changedTouches[0]?.clientX;
        if (!many || from === null || to === undefined || Math.abs(to - from) < 48) return;
        go(to < from ? 1 : -1);
      }}
    >
      <div className="photo-viewer-top">
        {many && (
          <span className="photo-viewer-count" aria-live="polite">
            {t("{n} of {total}", { n: i + 1, total: photos.length })}
          </span>
        )}
        <a className="photo-viewer-open" href={photo.src} target="_blank" rel="noopener">
          {t("Open the original")}
        </a>
        <button type="button" className="photo-viewer-x" aria-label={t("Close")} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="photo-viewer-stage">
        {/* eslint-disable-next-line @next/next/no-img-element -- our own asset or snapshot route, shown at its own size */}
        <img key={photo.src} src={photo.src} alt={photo.alt} decoding="async" />
      </div>
      {many && (
        <>
          <button type="button" className="photo-viewer-nav is-prev" aria-label={t("Previous photo")} onClick={() => go(-1)}>
            ‹
          </button>
          <button type="button" className="photo-viewer-nav is-next" aria-label={t("Next photo")} onClick={() => go(1)}>
            ›
          </button>
        </>
      )}
      {(photo.caption || photo.href) && (
        <div className="photo-viewer-foot">
          {photo.caption && <span>{photo.caption}</span>}
          {photo.href && (
            <Link className="button small" href={photo.href} onClick={onClose}>
              {photo.hrefLabel ?? t("Watch the date")}
            </Link>
          )}
        </div>
      )}
    </dialog>
  );
}

/** A button around a picture (its children) that opens it, and the photos with it, full screen. */
export function ZoomButton({ photos, index = 0, className, children }: { photos: readonly ViewerPhoto[]; index?: number; className?: string; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={["photo-zoom", className].filter(Boolean).join(" ")} aria-label={t("Open the photo full screen")} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && <PhotoViewer photos={photos} start={index} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A grid of photos, each opening full screen with the rest beside it; a short line under each when it has a caption. */
export function PhotoGrid({ photos, className = "profile-photos-grid" }: { photos: readonly ViewerPhoto[]; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className={`${className} photo-grid`}>
        {photos.map((p, n) => (
          <li key={p.src}>
            <button type="button" className="photo-zoom" aria-label={t("Open the photo full screen")} aria-haspopup="dialog" onClick={() => setOpen(n)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a pg asset from its own route */}
              <img src={p.src} alt={p.alt} loading="lazy" decoding="async" />
            </button>
            {p.caption && <span className="photo-grid-caption muted small">{p.caption}</span>}
          </li>
        ))}
      </ul>
      {open !== null && <PhotoViewer photos={photos} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}
