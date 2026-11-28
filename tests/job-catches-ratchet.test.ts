/**
 * The scheduled job routes' swallowing catches (2026-11-28 audit): `.catch(() => null)` in a job dropped the step's
 * error and the route still answered ok: true, so a step failing every day looked exactly like one that worked. The
 * three job routes had about a hundred of them; none is allowed back. A step carried on past goes through
 * lib/job-meter.ts jobFailures instead: `.catch(failures.soft("<step>", null))` (or the daily job's `soft`), which keeps
 * the fallback, logs `[soft] <job>: <step>: <error>` and names the step in the answer's failed_steps.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const JOBS = join(ROOT, "app/api/jobs");

function routes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? routes(join(dir, e.name)) : e.name === "route.ts" ? [join(dir, e.name)] : []));
}

/** `.catch(() =>` and `.catch(()=>`, with any spacing: a catch that never looks at its error. */
const SWALLOW = /\.catch\(\s*\(\s*\)\s*=>/g;

describe("the job routes' catches", () => {
  it("finds the job routes", () => {
    const found = routes(JOBS).map((f) => relative(ROOT, f));
    expect(found).toEqual(expect.arrayContaining(["app/api/jobs/daily/route.ts", "app/api/jobs/lobby/route.ts", "app/api/jobs/after-dark-daily/route.ts"]));
  });

  it("none swallows a step's error", () => {
    const hits = routes(JOBS).flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .flatMap((line, i) => (line.match(SWALLOW) ? [`${relative(ROOT, f)}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits, "use jobFailures' soft(\"<step>\", fallback) (lib/job-meter.ts) in place of .catch(() => …)").toEqual([]);
  });

  it("the pattern catches both spellings", () => {
    expect("x.catch(() => null)".match(SWALLOW)).toHaveLength(1);
    expect("x.catch(()=>0)".match(SWALLOW)).toHaveLength(1);
    expect('x.catch(soft("a", null))'.match(SWALLOW)).toBeNull();
  });
});
