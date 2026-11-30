#!/usr/bin/env node
/**
 * The clocks .github/workflows/clock-ahead.yml runs the unit suite at (tests/setup-clock-ahead.ts): whole days ahead
 * (CLOCK_AHEAD_DAYS), and the next of each calendar edge a test can trip on (CLOCK_AT): a month's last afternoon and
 * last half hour, the first half hour of the 1st, the year's last half hour, a Sunday night (the week turns) and the end
 * of February. Whole days ahead always land at the hour the run started, so they never reach these.
 *
 *   node scripts/clock-edges.mjs   prints the list as JSON, for the workflow's matrix
 */
import { fileURLToPath } from "node:url";

const DAYS_AHEAD = [14, 45, 90];

const pad = (n) => String(n).padStart(2, "0");
const at = (y, m, d, hh, mm) => new Date(Date.UTC(y, m, d, hh, mm));
/** The last day of month `m` (0-based) of year `y`. */
const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** The first of `candidates(y, m)` across this month and the next 24 that's after `now`. */
function next(now, candidate) {
  for (let i = 0; i < 25; i++) {
    const y = now.getUTCFullYear() + Math.floor((now.getUTCMonth() + i) / 12);
    const m = (now.getUTCMonth() + i) % 12;
    const t = candidate(y, m);
    if (t && t > now) return t;
  }
  throw new Error("no edge in two years");
}

/** The next Sunday at hh:mm UTC after `now`. */
function nextSunday(now, hh, mm) {
  for (let i = 0; i < 8; i++) {
    const t = at(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i, hh, mm);
    if (t.getUTCDay() === 0 && t > now) return t;
  }
  throw new Error("no Sunday in a week");
}

/** Every clock to run at, `{ name, days }` or `{ name, at }`, each moment once (in December the month's end is the year's). */
export function clockEdges(now = new Date()) {
  const edges = [
    ["month end", next(now, (y, m) => at(y, m, lastDay(y, m), 15, 30))],
    ["month end", next(now, (y, m) => at(y, m, lastDay(y, m), 23, 30))],
    ["the 1st", next(now, (y, m) => at(y, m, 1, 0, 30))],
    ["year end", next(now, (y, m) => (m === 11 ? at(y, 11, 31, 23, 30) : null))],
    ["Sunday night", nextSunday(now, 23, 50)],
    ["February's end", next(now, (y, m) => (m === 1 ? at(y, 1, lastDay(y, 1), 23, 50) : null))],
  ];
  const seen = new Set();
  const moments = [];
  for (const [label, t] of edges) {
    const iso = t.toISOString().replace(".000Z", "Z");
    if (seen.has(iso)) continue;
    seen.add(iso);
    moments.push({ name: `${label} ${iso.slice(0, 10)} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`, at: iso });
  }
  return [...DAYS_AHEAD.map((days) => ({ name: `+${days}d`, days })), ...moments];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(JSON.stringify(clockEdges()));
