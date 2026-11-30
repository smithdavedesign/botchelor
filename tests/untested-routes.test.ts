/**
 * No API route goes untested (scripts/untested-routes.mjs): every app/** /route.ts is imported or named by its URL in
 * some file under tests/, except the ones still listed in tests/untested-routes-baseline.json. A new route arrives with
 * a test, and when a listed route gets one the baseline is lowered with it, so the list only shrinks.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BASELINE, matcher, routeFiles, untestedRoutes, urlOf } from "../scripts/untested-routes.mjs";

const FIX = "Write a test that imports the route (`@/app/…/route`) and checks its refusal, its happy path and its bad input.";

describe("API routes without a test", () => {
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8")) as string[];
  const now: string[] = untestedRoutes();

  it("adds none: a new route comes with a test", () => {
    const fresh = now.filter((f) => !baseline.includes(f));
    expect(fresh, `${FIX}\n${fresh.map((f) => `  ${f}  ${urlOf(f)}`).join("\n")}`).toEqual([]);
  });

  it("keeps the baseline down to what's left: lower it when a route gets a test", () => {
    const tested = baseline.filter((f) => !now.includes(f));
    expect(tested, `Run \`npm run routes:untested -- --baseline\` and commit tests/untested-routes-baseline.json.\n${tested.join("\n")}`).toEqual([]);
  });

  it("lists only routes that exist, in order", () => {
    const all = new Set(routeFiles());
    expect(baseline.filter((f) => !all.has(f))).toEqual([]);
    expect([...baseline].sort()).toEqual(baseline);
  });

  it("counts a route as tested by its import path or its URL, and only its own", () => {
    const tested = (file: string, src: string) => matcher(file).test(src);
    expect(urlOf("app/api/couples/[a]/[b]/follow/route.ts")).toBe("/api/couples/[a]/[b]/follow");
    expect(urlOf("app/(site)/feed.xml/route.ts")).toBe("/feed.xml");
    expect(tested("app/api/letters/route.ts", `import { POST } from "@/app/api/letters/route";`)).toBe(true);
    expect(tested("app/api/letters/route.ts", `jsonRequest("/api/letters", body)`)).toBe(true);
    expect(tested("app/api/letters/route.ts", `get("/api/letters?box=out")`)).toBe(true);
    expect(tested("app/api/couples/[a]/[b]/follow/route.ts", "jsonRequest(`/api/couples/${a}/bo/follow`, {})")).toBe(true);
    // A longer route's URL doesn't count for a shorter one, nor the other way round.
    expect(tested("app/api/letters/route.ts", `"/api/letters/drafts"`)).toBe(false);
    expect(tested("app/api/couples/[a]/[b]/follow/route.ts", `"/api/couples/ada/follow"`)).toBe(false);
    expect(tested("app/api/money/earnings/route.ts", `import x from "@/app/api/money/earnings/routes";`)).toBe(false);
  });
});
