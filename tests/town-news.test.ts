// The day's news as a phone has it (lib/town-news.ts; app/town/TownStreet.tsx): one line over the pad that folds away by
// itself, never from under somebody reading it, into a dot on the bar's button for it; About's dot is for a notice that
// has folded into it and nobody has read there.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aboutDot, foldLater, listedInAbout, type News } from "@/lib/town-news";

describe("the line of news folding away by itself (lib/town-news.ts foldLater)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("folds after its time, and not a moment before", () => {
    const fold = vi.fn();
    foldLater(fold, () => false, 8000);
    vi.advanceTimersByTime(7999);
    expect(fold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fold).toHaveBeenCalledTimes(1);
  });

  // The keys on the line, or a screen reader reading it out: after 8 seconds it went from under them, and focus with it.
  it("stays up while focus is in it, and folds within its time once focus has gone", () => {
    let focused = true;
    const fold = vi.fn();
    foldLater(fold, () => focused, 8000);
    vi.advanceTimersByTime(30_000);
    expect(fold).not.toHaveBeenCalled();
    focused = false;
    vi.advanceTimersByTime(8000);
    expect(fold).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(fold).toHaveBeenCalledTimes(1);
  });

  it("folds nothing once stopped, held at the time or not", () => {
    const fold = vi.fn();
    foldLater(fold, () => false, 8000)();
    let focused = true;
    const stop = foldLater(fold, () => focused, 8000);
    vi.advanceTimersByTime(20_000);
    stop();
    focused = false;
    vi.advanceTimersByTime(60_000);
    expect(fold).not.toHaveBeenCalled();
  });
});

describe("About's dot on a phone (lib/town-news.ts aboutDot, listedInAbout)", () => {
  const day = { ceremony: true, event: { name: "Night market", line: "Stalls till late." } };
  const everything: News[] = ["story", "ceremony", "event"];

  it("lists the day's notices About holds whole at its top", () => {
    expect(listedInAbout(day)).toEqual(["ceremony", "event"]);
    expect(listedInAbout({ ...day, ceremony: false })).toEqual(["event"]);
    expect(listedInAbout({ ceremony: false, event: null })).toEqual([]);
  });

  // About opened before the first step, the notices whole in it: once the line had folded them, About's button wore a dot
  // for what had just been read, as the page kept as read only what had folded by the time it was opened.
  it("wears no dot for notices read in About, folded into it by then or not", () => {
    let read: News[] = [];
    // The page's openAbout, before anything has folded.
    const openAbout = () => (read = listedInAbout(day));
    openAbout();
    expect(aboutDot({ narrow: true, folded: [], closed: [], read })).toBe(false);
    expect(aboutDot({ narrow: true, folded: ["story", "ceremony"], closed: [], read })).toBe(false);
    expect(aboutDot({ narrow: true, folded: everything, closed: [], read })).toBe(false);
  });

  it("wears one for a notice folded into it that nobody has read there or put away", () => {
    expect(aboutDot({ narrow: true, folded: ["ceremony"], closed: [], read: [] })).toBe(true);
    // Read in About before the ceremony came on: the ceremony is news to it.
    expect(aboutDot({ narrow: true, folded: everything, closed: [], read: listedInAbout({ ...day, ceremony: false }) })).toBe(true);
    // Put away by hand, it is read.
    expect(aboutDot({ narrow: true, folded: ["ceremony", "event"], closed: ["ceremony", "event"], read: [] })).toBe(false);
    // Today's story has a button and a dot of its own.
    expect(aboutDot({ narrow: true, folded: ["story"], closed: [], read: [] })).toBe(false);
    // Wider than a phone held upright, the notices are on the map, whole: nothing folds into the bar.
    expect(aboutDot({ narrow: false, folded: everything, closed: [], read: [] })).toBe(false);
  });
});
