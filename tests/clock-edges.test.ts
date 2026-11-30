import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clockEdges } from "../scripts/clock-edges.mjs";

// The weekly clock-ahead run (.github/workflows/clock-ahead.yml) tries the suite at the calendar edges as well as whole
// days ahead: whole days always land at the hour the run started (Monday 07:17), never in a month's last hours, and a
// month-end test turned main red from 15:00 UTC on 2026-11-30.
describe("the clock-ahead run's clocks", () => {
  it("lands on each next month end, 1st, year end, Sunday night and February's end, each once", () => {
    const at = (now: string) => clockEdges(new Date(now)).flatMap((c) => (c.at ? [c.at] : []));
    // Monday 2026-11-30 07:17, when the weekly run starts.
    expect(at("2026-11-30T07:17:00Z")).toEqual([
      "2026-11-30T15:30:00Z",
      "2026-11-30T23:30:00Z",
      "2026-12-01T00:30:00Z",
      "2026-12-31T23:30:00Z",
      "2026-12-06T23:50:00Z",
      "2027-02-28T23:50:00Z",
    ]);
    // In December the month's end is the year's: run once. A leap year's February ends on the 29th.
    expect(at("2027-12-06T07:17:00Z")).toEqual([
      "2027-12-31T15:30:00Z",
      "2027-12-31T23:30:00Z",
      "2028-01-01T00:30:00Z",
      "2027-12-12T23:50:00Z",
      "2028-02-29T23:50:00Z",
    ]);
    // Past this month's moments, the next month's.
    expect(at("2027-01-31T23:40:00Z").slice(0, 3)).toEqual(["2027-02-28T15:30:00Z", "2027-02-28T23:30:00Z", "2027-02-01T00:30:00Z"]);
    expect(clockEdges(new Date("2026-11-30T07:17:00Z")).filter((c) => c.days).map((c) => c.days)).toEqual([14, 45, 90]);
  });

  it("the workflow runs at the edges the script works out", () => {
    const yml = readFileSync(".github/workflows/clock-ahead.yml", "utf8");
    expect(yml).toContain("node scripts/clock-edges.mjs");
    expect(yml).toContain("CLOCK_AT: ${{ matrix.clock.at }}");
    expect(yml).toContain("CLOCK_AHEAD_DAYS: ${{ matrix.clock.days }}");
    expect(readFileSync("vitest.config.mts", "utf8")).toMatch(/process\.env\.CLOCK_AT \? \["tests\/setup-clock-ahead\.ts"\]/);
  });
});
