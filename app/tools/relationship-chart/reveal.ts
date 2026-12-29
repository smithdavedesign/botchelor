"use client";

import { useEffect, useState, type RefObject } from "react";

/** From here on the chart and what's beside it stand next to each other (chart.module.css). */
const SIDE_BY_SIDE = "(min-width: 900px)";

/** With less than this much of a phone's screen left by its keyboard, there's room for the field and little else. */
const TIGHT = 640;

/** A browser's own bars come and go by less than this. */
const KEYBOARD = 90;
const EDGE = 6;

export type Span = { top: number; bottom: number };

/**
 * How far to scroll so that what's being worked on isn't behind something. `chart` and `work` are the whole chart and
 * the part of it that matters, `free` what nothing covers, all in the window. The whole chart where it fits; else that
 * part, from its top.
 */
export function scrollFor(chart: Span, work: Span, free: Span): number {
  const room = free.bottom - free.top;
  const wanted = chart.bottom - chart.top <= room ? chart : { top: work.top, bottom: Math.min(work.bottom, work.top + room) };

  if (wanted.top < free.top) return wanted.top - free.top;

  return wanted.bottom > free.bottom ? Math.min(wanted.bottom - free.bottom, wanted.top - free.top) : 0;
}

const isPhone = (): boolean => !window.matchMedia(SIDE_BY_SIDE).matches;

/** How much of the window's foot a phone's keyboard covers. Zoomed in, there's no telling. */
function keyboardHeight(): number {
  const seen = window.visualViewport;
  const covered = seen && seen.scale <= 1.02 ? window.innerHeight - seen.height - seen.offsetTop : 0;

  return covered > KEYBOARD ? covered : 0;
}

/** `dock` and `tools`: what lies over the foot of a phone's screen, while it does. */
function freeSpan(dock: Element | null, tools: Element | null): Span {
  const phone = isPhone();
  const header = document.querySelector(".site-header")?.getBoundingClientRect().height ?? 0;
  const keyboard = keyboardHeight();
  const over = window.innerHeight - (phone ? (dock ?? tools)?.getBoundingClientRect().height ?? 0 : 0);

  return {
    // The header is out of the way while a phone has a panel open (app/ux/chrome.css).
    top: (phone && dock ? 0 : header) + EDGE,
    bottom: (dock ? over - keyboard : Math.min(over, window.innerHeight - keyboard)) - EDGE,
  };
}

export function reveal(chart: Span, work: Span, { dock, tools }: { dock: Element | null; tools: Element | null }) {
  const by = scrollFor(chart, work, freeSpan(dock, tools));

  if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/**
 * Whether a phone's keyboard is up and leaves little room. `root` gets the height it covers as `--kb`, so what's fixed
 * to the foot of the screen can stand on it.
 */
export function useKeyboard(root: RefObject<HTMLElement | null>): boolean {
  const [tight, setTight] = useState(false);

  useEffect(() => {
    const seen = window.visualViewport;

    if (!seen) return;

    const look = () => {
      root.current?.style.setProperty("--kb", `${keyboardHeight()}px`);
      setTight(isPhone() && seen.height < TIGHT);
    };

    look();
    seen.addEventListener("resize", look);

    return () => seen.removeEventListener("resize", look);
  }, [root]);

  return tight;
}
