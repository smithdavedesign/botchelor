import { describe, expect, it } from "vitest";
import { arrive, handle, internalRequest, json, ORIGINAL_STATUS_HEADER } from "@/lib/http";

// A 502, 503 or 504 never reaches the browser on botchelor.com: the edge answers with its own 504 page instead
// (docs/hosting.md "Answers that don't arrive", measured 2026-11-30). handle() sends those as a 409 with the same body.
const outside = () => new Request("http://localhost/api/thing", { method: "GET" });

describe("answers the edge would swap", () => {
  for (const status of [502, 503, 504]) {
    it(`a ${status} from outside arrives as a 409 with its words and its code in a header`, async () => {
      const route = handle(async () => json({ error: "hive_paused", message: "Pictures are paused. Nothing was charged." }, status));
      const res = await route(outside());
      expect(res.status).toBe(409);
      expect(res.headers.get(ORIGINAL_STATUS_HEADER)).toBe(String(status));
      expect(res.headers.get("content-type")).toMatch(/application\/json/);
      expect(await res.json()).toEqual({ error: "hive_paused", message: "Pictures are paused. Nothing was charged." });
    });
  }

  it("a call from inside the app keeps the real code (the MCP tools and the daily job read it)", async () => {
    const route = handle(async () => json({ error: "paused" }, 503));
    const res = await route(internalRequest("u1"));
    expect(res.status).toBe(503);
    expect(res.headers.get(ORIGINAL_STATUS_HEADER)).toBeNull();
  });

  it("a route a monitor reads by status keeps it (keep5xx: /api/health)", async () => {
    const route = handle(async () => json({ ok: false, db: "unreachable" }, 503), { keep5xx: true });
    expect((await route(outside())).status).toBe(503);
  });

  it("other codes pass through untouched, 500 included", async () => {
    for (const status of [200, 400, 409, 429, 500]) {
      const res = arrive(outside(), json({}, status));
      expect(res.status).toBe(status);
      expect(res.headers.get(ORIGINAL_STATUS_HEADER)).toBeNull();
    }
  });

  it("/api/health keeps its 503", async () => {
    const src = (await import("node:fs")).readFileSync("app/api/health/route.ts", "utf8");
    expect(src).toMatch(/\{ keep5xx: true \}\);\s*$/);
  });
});
