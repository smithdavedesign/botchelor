/**
 * Tests that hard-code a date still ahead and also read the real clock are time bombs: they pass until the real date
 * gets there, then fail every CI run (2026-11-28: a fixed premiere start, 2026-12-06, would have stopped every merge from
 * that evening on). A new test with a date still ahead pins its clock (`vi.useFakeTimers({ now, toFake: ["Date"] })`,
 * `vi.setSystemTime`) or builds its dates from now. KNOWN lists the files that did neither on 2026-11-28; the weekly
 * clock-ahead workflow (.github/workflows/clock-ahead.yml) runs the whole suite 14, 45 and 90 days ahead (and at the
 * month's, year's and week's edges, scripts/clock-edges.mjs), which is what
 * says whether one of them really breaks. The list may only shrink. As the real clock passes a file's dates it stops
 * counting, so this test can't start failing by itself.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

/** The dates in a test's source, as UTC day numbers: "2026-12-06", Date.UTC(2026, 11, 6), new Date(2026, 11, 6). */
function datesIn(src: string): number[] {
  const out: number[] = [];
  for (const m of src.matchAll(/\b(20[2-4]\d)-(\d\d)-(\d\d)(?!\d)/g)) out.push(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  for (const m of src.matchAll(/(?:Date\.UTC|new Date)\(\s*(20[2-4]\d)\s*,\s*(\d{1,2})\s*(?:,\s*(\d{1,2}))?/g)) out.push(Date.UTC(+m[1], +m[2], +(m[3] ?? 1)));
  return out.filter((d) => Number.isFinite(d));
}

/** Reads the real clock itself: SQL `now()`, `Date.now()` or `new Date()`. */
const READS_CLOCK = /\bnow\(\)|new Date\(\)/;
const PINS_CLOCK = /useFakeTimers|setSystemTime/;
/** A date this far ahead is a sentinel ("never expires"), not a day the suite will reach. */
const HORIZON_DAYS = 730;

function timeBombs(): string[] {
  const today = Date.now() - (Date.now() % 86_400_000);
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".test.ts") ? [join(dir, e.name)] : []));
  return files(join(ROOT, "tests"))
    .filter((f) => {
      if (f === __filename) return false; // its own examples
      const src = readFileSync(f, "utf8");
      if (PINS_CLOCK.test(src) || !READS_CLOCK.test(src)) return false;
      return datesIn(src).some((d) => d > today && d < today + HORIZON_DAYS * 86_400_000);
    })
    .map((f) => relative(ROOT, f))
    .sort();
}

/** 2026-11-28. Remove a file when you pin its clock; never add one. */
const KNOWN = new Set<string>([
  "tests/after-dark-billing.test.ts",
  "tests/after-dark-invites.test.ts",
  "tests/after-dark-lapsed.test.ts",
  "tests/botchelor-suitors.test.ts",
  "tests/casting.test.ts",
  "tests/character-credits.test.ts",
  "tests/character-lessons.test.ts",
  "tests/companion-plan.test.ts",
  "tests/connections-caps.test.ts",
  "tests/group-b-2026-11-08.test.ts",
  "tests/hall-of-fame.test.ts",
  "tests/insights.test.ts",
  "tests/newsletter.test.ts",
  "tests/operator-pass.test.ts",
  "tests/overnight.test.ts",
  "tests/relationship-stages.test.ts",
  "tests/season-cast.test.ts",
  "tests/season-finale.test.ts",
  "tests/season-format-botchelor.test.ts",
  "tests/season-recap.test.ts",
  "tests/seasons.test.ts",
  "tests/show-seasons.test.ts",
  "tests/show-shots.test.ts",
  "tests/sunday-premiere.test.ts",
  "tests/tournaments.test.ts",
  "tests/user-feedback.test.ts",
  "tests/week-recap.test.ts",
]);

describe("tests with a date still ahead pin their clock", () => {
  it("no file outside the known list compares a date still ahead with the real clock", () => {
    const fresh = timeBombs().filter((f) => !KNOWN.has(f));
    expect(fresh, 'pin the clock (vi.useFakeTimers({ now: <a fixed instant>, toFake: ["Date"] })) or build the dates from now').toEqual([]);
  });

  it("reads the three spellings of a date", () => {
    expect(datesIn('"2026-12-06T23:00:00Z"')).toEqual([Date.UTC(2026, 11, 6)]);
    expect(datesIn("Date.UTC(2026, 11, 6, 23)")).toEqual([Date.UTC(2026, 11, 6)]);
    expect(datesIn("new Date(2027, 0)")).toEqual([Date.UTC(2027, 0, 1)]);
  });
});

/**
 * A test that takes today's day or month from the real clock (`new Date().toISOString().slice(0, 10)`, or `0, 7`) and
 * compares it with the one the code reads from its own clock later fails when the run crosses 00:00 UTC (at a month's
 * end, for the month keys). Hold the clock still for that test (`vi.useFakeTimers({ now: new Date(), toFake: ["Date"] })`)
 * or pass one `now` to both. KNOWN_TODAY lists the files that did neither on 2026-11-30; it may only shrink.
 */
const TODAY_FROM_CLOCK = /new Date\(\)\.toISOString\(\)\.slice\(0,\s*(?:7|10)\)/;

function todayFromClock(): string[] {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".test.ts") ? [join(dir, e.name)] : []));
  return files(join(ROOT, "tests"))
    .filter((f) => f !== __filename && TODAY_FROM_CLOCK.test(readFileSync(f, "utf8")) && !PINS_CLOCK.test(readFileSync(f, "utf8")))
    .map((f) => relative(ROOT, f))
    .sort();
}

/** 2026-11-30. Remove a file when you hold its clock; never add one. */
const KNOWN_TODAY = new Set<string>(["tests/group-b-2026-11-08.test.ts"]);

describe("tests that take today from the real clock hold it still", () => {
  it("no file outside the known list builds today's day or month key from an unpinned clock", () => {
    const fresh = todayFromClock().filter((f) => !KNOWN_TODAY.has(f));
    expect(fresh, 'hold the clock (vi.useFakeTimers({ now: new Date(), toFake: ["Date"] })) or pass one fixed now to the test and the code').toEqual([]);
  });

  it("reads the day and the month spellings", () => {
    expect(TODAY_FROM_CLOCK.test("[me.id, new Date().toISOString().slice(0, 10)]")).toBe(true);
    expect(TODAY_FROM_CLOCK.test("`${new Date().toISOString().slice(0, 7)}-01`")).toBe(true);
    expect(TODAY_FROM_CLOCK.test("new Date(at).toISOString().slice(0, 10)")).toBe(false);
  });
});
