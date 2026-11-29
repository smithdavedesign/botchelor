import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error: a plain .mjs script with no type declarations
import { judge, targets, run, UA } from "../scripts/smoke-live.mjs";
import { OUR_TRAFFIC } from "@/lib/our-traffic";

type Target = { name: string; url?: string; status?: number[]; type?: string; marker?: string };

describe("live smoke check", () => {
  const list = targets("https://show.test", "https://ad.test") as Target[];
  const byName = (n: string) => list.find((t) => t.name === n)!;

  it("passes a good page and fails an error page, a wrong status or a missing marker", () => {
    const home = byName("home");
    expect(judge(home, { status: 200, type: "text/html", body: "<title>Botchelor</title>" })).toBeNull();
    expect(judge(home, { status: 500, type: "text/html", body: "" })).toBe("HTTP 500");
    expect(judge(home, { status: 200, type: "text/html", body: "Botchelor <p>Technical difficulties</p>" })).toMatch(/error page/);
    expect(judge(home, { status: 200, type: "text/html", body: "Application error: a client-side exception has occurred" })).toMatch(/error page/);
    expect(judge(home, { status: 200, type: "text/html", body: "<title>Elsewhere</title>" })).toBe('missing "Botchelor"');
  });

  it("checks content types, and the MCP route's 405", () => {
    expect(judge(byName("og image"), { status: 200, type: "image/png", body: "" })).toBeNull();
    expect(judge(byName("og image"), { status: 200, type: "text/html", body: "" })).toMatch(/content-type/);
    expect(judge(byName("mcp route"), { status: 405, type: "application/json; charset=utf-8", body: "{}" })).toBeNull();
    expect(judge(byName("mcp route"), { status: 502, type: "text/html", body: "" })).toBe("HTTP 502");
  });

  it("only reads: never a /watch/<id> page, and its user agent is left out of analytics", () => {
    for (const t of list) if (t.url) expect(t.url).not.toMatch(/\/watch\/./);
    expect(OUR_TRAFFIC.test(UA)).toBe(true);
    const src = readFileSync("scripts/smoke-live.mjs", "utf8");
    expect(src).not.toMatch(/method:\s*["'](POST|PUT|PATCH|DELETE)/i);
  });

  it("walks every target and reports the failures by name", async () => {
    const realFetch = globalThis.fetch;
    const seen: string[] = [];
    globalThis.fetch = (async (url: string) => {
      seen.push(url);
      const u = String(url);
      const type = u.includes("/api/og/") ? "image/png" : u.includes("/api/") ? "application/json" : "text/html";
      const body = u.endsWith("/watch") ? '<a href="/episodes/abcdef123">x</a>'
        : u.endsWith("/characters/house-sable") ? "Botchelor" // no "Sable": this one fails
        : 'Botchelor /episodes/ /characters/ MCP <urlset # Botchelor';
      return new Response(type.startsWith("image/") ? new Uint8Array([1]) : body, { status: u.endsWith("/api/mcp") ? 405 : 200, headers: { "content-type": type } });
    }) as typeof fetch;
    try {
      const lines: string[] = [];
      const failed = await run("https://show.test", "https://ad.test", { gap: 0, retryAfter: 0, log: (l: string) => lines.push(l) });
      expect(failed).toEqual(["a house character"]);
      expect(seen).toContain("https://show.test/episodes/abcdef123");
      expect(lines.at(-1)).toBe("smoke: 1 failed: a house character");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
