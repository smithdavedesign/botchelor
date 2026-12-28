"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { usePagePath } from "@/app/usePagePath";
import { okJson } from "@/lib/ok-json";

type Premiere = { at: string; state: "scheduled" | "built" | "live"; kind: "pilot" | "weekly"; finale: boolean; lead: string; suitor: string | null; room_path: string | null };

const HOUR = 3_600_000;

/** "2d 4h", "3h 10m", "12 min". */
function left(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60_000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ${mins % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** "Sun 3 pm", in the viewer's own zone. */
const when = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "short" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: d.getMinutes() ? "2-digit" : undefined });
  return `${day} ${time}`;
};

/** Room the week chip keeps from the logo and the nav on each side, in px. */
const CHIP_MARGIN = 16;

/**
 * Where the week chip goes: in the header's empty middle (between the logo and the nav), whole when it fits, without
 * its name when only the countdown fits, and not at all when neither does. It never hangs over the page, where it sat
 * on the character page's tabs and the pricing hero.
 */
export function chipFit(gap: number, full: number, short: number): "full" | "short" | "none" {
  const room = gap - 2 * CHIP_MARGIN;
  if (full <= room) return "full";
  if (short <= room) return "short";
  return "none";
}

/**
 * The show's on-air bar (2026-11-28, Dave: "people should always know when the next drama is"): under the header on
 * every show page. While Sunday's premiere is live, a red "Live now" bar into its room; in the day before it, a night
 * bar counting down; the rest of the week, a small countdown chip. Reads /api/on-air once (kept a minute at the edge),
 * so it costs a page nothing on the server; nothing shows until it answers, and nothing at all with no premiere ahead.
 * Not inside the live room itself, where it would only point at the page it's on. The live and tonight bars hang under
 * the sticky header (absolutely placed), below the season strip while that's in view, and the page's main column leaves
 * them a band of their own height at its top (2026-12-06 audit: they covered the back link, kickers and hero tops). The week chip sits in the
 * header's empty middle, absolutely placed so it never moves the nav, and is left out where the row has no room for it
 * (chipFit): it never sits on the strip or the page. Nothing pushes the page when it arrives, and it stays in view as
 * the page scrolls; ✕ puts it away for that premiere, in this tab. Styles: app/ux/broadcast.css.
 */
export default function OnAirBar() {
  const path = usePagePath();
  const [p, setP] = useState<Premiere | null>(null);
  const [now, setNow] = useState(0);
  const [hidden, setHidden] = useState<string | null>(null);
  // How far below the header the bar hangs: past the season strip while it's on screen (David 2026-11-28: the chip sat
  // on the strip, and in the header's row it shifted the nav), then up under the header as the strip scrolls away.
  const [drop, setDrop] = useState(0);
  // Tucked away while the page scrolls down, back on the way up (2026-12-06 audit, Dave "do all"): on a phone the header,
  // this bar and the bottom nav took about a quarter of the screen. Styles: app/ux/broadcast.css [data-tucked].
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let raf = 0;
    const read = () => {
      raf = 0;
      const y = window.scrollY;
      if (y < 120) setTucked(false);
      else if (y > last + 8) setTucked(true);
      else if (y < last - 8) setTucked(false);
      else return;
      last = y;
    };
    const queue = () => {
      if (!raf) raf = window.requestAnimationFrame(read);
    };
    window.addEventListener("scroll", queue, { passive: true });
    return () => {
      window.removeEventListener("scroll", queue);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);
  // The week chip's place in the header's row (chipFit); null until measured, while it stays invisible.
  const chip = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ x: number; mode: "full" | "short" | "none" } | null>(null);
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const strip = document.querySelector<HTMLElement>(".season-strip");
      const header = document.querySelector<HTMLElement>(".site-header");
      setDrop(strip && header ? Math.max(0, Math.round(strip.getBoundingClientRect().bottom - header.getBoundingClientRect().bottom)) : 0);
    };
    const queue = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [path, p]);
  useLayoutEffect(() => {
    const el = chip.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const header = el.closest<HTMLElement>(".site-header");
      const logo = header?.querySelector<HTMLElement>(":scope > .logo");
      const nav = header?.querySelector<HTMLElement>(":scope > .nav");
      const name = el.querySelector<HTMLElement>(".on-air-name");
      if (!header || !logo || !nav) return setFit({ x: 0, mode: "none" });
      const h = header.getBoundingClientRect();
      const l = logo.getBoundingClientRect();
      const n = nav.getBoundingClientRect();
      // Side by side in one row only: a wrapped nav leaves no middle to sit in.
      const sameRow = n.top < l.bottom && n.bottom > l.top;
      const gap = sameRow ? n.left - l.right : 0;
      const nameW = name ? name.scrollWidth : 0;
      const short = el.offsetWidth - (name ? name.offsetWidth : 0);
      const mode = chipFit(gap, short + nameW, short);
      const w = mode === "full" ? short + nameW : short;
      setFit({ x: Math.round(l.right - h.left + (gap - w) / 2), mode });
    };
    const queue = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", queue);
    // The nav changes width as its meter and picker load.
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(queue);
    const nav = el.closest(".site-header")?.querySelector(":scope > .nav");
    if (ro && nav) ro.observe(nav);
    return () => {
      window.removeEventListener("resize", queue);
      ro?.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [path, p, now]);
  useEffect(() => {
    let gone = false;
    fetch("/api/on-air")
      .then(okJson)
      .then((d: { premiere: Premiere | null } | null) => !gone && setP(d?.premiere ?? null))
      .catch(() => null);
    setNow(Date.now());
    try {
      setHidden(window.sessionStorage.getItem("bz-on-air-hide"));
    } catch {
      /* private window: shown each page */
    }
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      gone = true;
      window.clearInterval(t);
    };
  }, []);
  if (!p || !now) return null;
  const at = Date.parse(p.at);
  const live = p.state === "live" || (p.room_path !== null && now >= at);
  if (live && p.room_path && path === p.room_path) return null;
  const mode = live ? "live" : at - now <= 24 * HOUR ? "soon" : "week";
  const key = `${p.at}:${mode}`;
  const style = { "--on-air-drop": `${drop}px` } as CSSProperties;
  if (hidden === key) return null;
  const close = (
    <button
      type="button"
      className="on-air-close"
      aria-label="Hide this"
      onClick={() => {
        setHidden(key);
        try {
          window.sessionStorage.setItem("bz-on-air-hide", key);
        } catch {
          /* hidden for this page only */
        }
      }}
    >
      ✕
    </button>
  );
  const name = p.kind === "pilot" ? "Meet the lead" : p.finale ? "The finale's premiere" : "Sunday's premiere";
  const what = p.kind === "pilot" ? `${p.lead}'s first night` : p.suitor ? `${p.lead}'s last-chance date with ${p.suitor}` : `${p.lead}'s last-chance date`;
  if (live) {
    return (
      <div className="on-air-bar is-live" data-on-air="live" data-tucked={tucked || undefined} style={style}>
        <span className="on-air-dot" aria-hidden="true" />
        <strong>Live now</strong>
        <span className="on-air-what">
          {name}: {what}
        </span>
        {p.room_path && (
          <Link href={p.room_path} className="on-air-go" data-track="on-air-watch">
            Watch →
          </Link>
        )}
        {close}
      </div>
    );
  }
  if (mode === "soon") {
    return (
      <div className="on-air-bar is-soon" data-on-air="soon" data-tucked={tucked || undefined} style={style}>
        <strong>Tonight</strong>
        <span className="on-air-what">
          {name}: {what}, {when(p.at)}
        </span>
        <span className="on-air-left">in {left(at - now)}</span>
        {close}
      </div>
    );
  }
  return (
    <div
      ref={chip}
      className="on-air-bar is-week"
      data-on-air="week"
      data-fit={fit?.mode ?? "measure"}
      style={{ "--on-air-x": `${fit?.x ?? 0}px` } as CSSProperties}
    >
      <Link href="/watch#rose-ceremony" className="on-air-chip" data-track="on-air-chip" aria-label={`${name} · ${when(p.at)} · ${left(at - now)}`}>
        <span className="on-air-dot" aria-hidden="true" />
        <span className="on-air-name">{name} · </span>
        {when(p.at)} · <span className="on-air-left">{left(at - now)}</span>
      </Link>
      {close}
    </div>
  );
}
