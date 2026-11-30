/**
 * `CLOCK_AHEAD_DAYS=30 npx vitest run …` runs tests as if it were that many days later: the wall clock (`Date.now()`,
 * `new Date()`, and so the test database's `now()`, which PGlite reads from it) is moved ahead and keeps running in real
 * time, while timers stay real. A test that fails only like this is a time bomb: it hard-codes a date that the real clock
 * will pass (2026-11-28: a fixed premiere start would have failed every CI run from 2026-12-06).
 *
 * `CLOCK_AT=2026-12-31T23:30:00Z` does the same from an exact moment: each test file starts there. Whole days ahead always
 * land at the hour the run started, so they never try the last hours of a month, where a test that adds a few hours to
 * now, or counts "this month" from a fixed offset, breaks (2026-11-30: a month-end test turned main red from 15:00 UTC
 * until it was fixed). The weekly .github/workflows/clock-ahead.yml runs the suite both ways (the moments come from
 * scripts/clock-edges.mjs); without either variable this file does nothing. A test that pins its own clock
 * (vi.useFakeTimers, vi.setSystemTime) takes over as usual.
 */
const days = Number(process.env.CLOCK_AHEAD_DAYS || 0);
const at = process.env.CLOCK_AT ? Date.parse(process.env.CLOCK_AT) : NaN;
if (process.env.CLOCK_AT && Number.isNaN(at)) throw new Error(`CLOCK_AT isn't a date: ${process.env.CLOCK_AT}`);
const g = globalThis as { Date: DateConstructor; __clockAhead?: boolean };
if ((days || !Number.isNaN(at)) && !g.__clockAhead) {
  const Real = Date;
  const realNow = Real.now.bind(Real);
  const ahead = Number.isNaN(at) ? days * 86_400_000 : at - realNow();
  const Ahead = function (this: unknown, ...args: unknown[]) {
    if (!new.target) return new Real(realNow() + ahead).toString();
    return args.length === 0 ? new Real(realNow() + ahead) : new Real(...(args as [number]));
  } as unknown as DateConstructor;
  Object.setPrototypeOf(Ahead, Real);
  // Writable, as Date's own are: vi.useFakeTimers' clock extends this Date and sets its own `now`.
  Object.defineProperty(Ahead, "prototype", { value: Real.prototype, writable: false });
  Object.defineProperty(Ahead, "now", { value: () => realNow() + ahead, writable: true, configurable: true });
  for (const k of ["UTC", "parse"] as const) Object.defineProperty(Ahead, k, { value: Real[k], writable: true, configurable: true });
  g.Date = Ahead;
  g.__clockAhead = true;
}

// A module, so a test can import it (tests/setup-clock-ahead.test.ts).
export {};
