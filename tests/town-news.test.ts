// The day's news as a phone has it (lib/town-news.ts; app/town/TownStreet.tsx): one line over the pad that folds away by
// itself, never from under somebody reading it, into a dot on the bar's button for it; About's dot is for a notice that
// has folded into it and nobody has read there.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aboutDot, foldLater, listedInAbout, nextHi, type News } from "@/lib/town-news";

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
  const day = { night: true, event: { name: "Night market", line: "Stalls till late." } };
  const everything: News[] = ["story", "night", "event"];

  it("lists the day's notices About holds whole at its top", () => {
    expect(listedInAbout(day)).toEqual(["night", "event"]);
    expect(listedInAbout({ ...day, night: false })).toEqual(["event"]);
    expect(listedInAbout({ night: false, event: null })).toEqual([]);
  });

  // About opened before the first step, the notices whole in it: once the line had folded them, About's button wore a dot
  // for what had just been read, as the page kept as read only what had folded by the time it was opened.
  it("wears no dot for notices read in About, folded into it by then or not", () => {
    let read: News[] = [];
    // The page's openAbout, before anything has folded.
    const openAbout = () => (read = listedInAbout(day));
    openAbout();
    expect(aboutDot({ narrow: true, folded: [], closed: [], read })).toBe(false);
    expect(aboutDot({ narrow: true, folded: ["story", "night"], closed: [], read })).toBe(false);
    expect(aboutDot({ narrow: true, folded: everything, closed: [], read })).toBe(false);
  });

  it("wears one for a notice folded into it that nobody has read there or put away", () => {
    expect(aboutDot({ narrow: true, folded: ["night"], closed: [], read: [] })).toBe(true);
    // Read in About before the ceremony came on: the night is news to it.
    expect(aboutDot({ narrow: true, folded: everything, closed: [], read: listedInAbout({ ...day, night: false }) })).toBe(true);
    // Put away by hand, it is read.
    expect(aboutDot({ narrow: true, folded: ["night", "event"], closed: ["night", "event"], read: [] })).toBe(false);
    // Today's story has a button and a dot of its own.
    expect(aboutDot({ narrow: true, folded: ["story"], closed: [], read: [] })).toBe(false);
    // Wider than a phone held upright, the notices are on the map, whole: nothing folds into the bar.
    expect(aboutDot({ narrow: false, folded: everything, closed: [], read: [] })).toBe(false);
  });
});

describe("a plan member's hello by name", () => {
  const local = { id: "local-gull", kind: "local" };
  const base = { member: true, walkingAs: true, reach: local, greetedBefore: false };

  it("comes from the first local walked up to, only while you stay beside them, and only once a visit", () => {
    const hi = nextHi(null, base);
    expect(hi).toEqual({ id: "local-gull", live: true });
    expect(nextHi(hi, base)).toBe(hi);
    const gone = nextHi(hi, { ...base, reach: null });
    expect(gone).toEqual({ id: "local-gull", live: false });
    // Back beside them, or beside another local: nothing more is said by name.
    expect(nextHi(gone, base)).toBe(gone);
    expect(nextHi(gone, { ...base, reach: { id: "local-fogg", kind: "local" } })).toBe(gone);
  });

  it("never comes to somebody not on the plan, walking as nobody of their own, beside one of the cast, or already greeted on this tab", () => {
    expect(nextHi(null, { ...base, member: false })).toBeNull();
    expect(nextHi(null, { ...base, walkingAs: false })).toBeNull();
    expect(nextHi(null, { ...base, reach: { id: "house-wally", kind: "cast" } })).toBeNull();
    expect(nextHi(null, { ...base, reach: null })).toBeNull();
    expect(nextHi(null, { ...base, greetedBefore: true })).toEqual({ id: "", live: false });
  });
});
