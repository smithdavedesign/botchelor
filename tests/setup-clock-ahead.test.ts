import { afterEach, describe, expect, it, vi } from "vitest";

// tests/setup-clock-ahead.ts, which the clock-ahead workflow loads first: CLOCK_AT sets the tests' wall clock to an exact
// moment (a month's last half hour, say), where CLOCK_AHEAD_DAYS can only move it by whole days from the run's own hour.
// The moment here is in the past: the shim moves the clock either way, and no test reads a date the real clock will pass.
describe("CLOCK_AT", () => {
  const g = globalThis as { Date: DateConstructor; __clockAhead?: boolean };
  // In the clock-ahead run itself the shim is on already: put back whatever was there.
  const Real = Date;
  const wasOn = g.__clockAhead;
  afterEach(() => {
    g.Date = Real;
    g.__clockAhead = wasOn;
    if (!wasOn) delete g.__clockAhead;
    vi.unstubAllEnvs();
  });

  it("starts the tests' clock at that moment, and it keeps running", async () => {
    vi.stubEnv("CLOCK_AHEAD_DAYS", "");
    vi.stubEnv("CLOCK_AT", "2026-01-31T23:30:00Z");
    delete g.__clockAhead;
    vi.resetModules();
    await import("./setup-clock-ahead");
    const moved = Date.now() - Real.UTC(2026, 0, 31, 23, 30);
    expect(moved).toBeGreaterThanOrEqual(0);
    expect(moved).toBeLessThan(60_000);
    expect(new Date().toISOString().slice(0, 13)).toBe("2026-01-31T23");
    // A date given stays that date.
    expect(new Date("2026-02-01T00:00:00Z").getTime()).toBe(Real.UTC(2026, 1, 1));
  });
});
