/**
 * `CLOCK_AHEAD_DAYS=30 npx vitest run …` runs tests as if it were that many days later: the wall clock (`Date.now()`,
 * `new Date()`, and so the test database's `now()`, which PGlite reads from it) is moved ahead and keeps running in real
 * time, while timers stay real. A test that fails only like this is a time bomb: it hard-codes a date that the real clock
 * will pass (2026-11-28: a fixed premiere start would have failed every CI run from 2026-12-06). The weekly
 * .github/workflows/clock-ahead.yml runs the suite like this; without the variable this file does nothing. A test that
 * pins its own clock (vi.useFakeTimers, vi.setSystemTime) takes over as usual.
 */
const days = Number(process.env.CLOCK_AHEAD_DAYS || 0);
const g = globalThis as { Date: DateConstructor; __clockAhead?: boolean };
if (days && !g.__clockAhead) {
  const ahead = days * 86_400_000;
  const Real = Date;
  const realNow = Real.now.bind(Real);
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
