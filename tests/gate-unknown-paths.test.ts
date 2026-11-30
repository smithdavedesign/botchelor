// An address that is no page at all goes on to the not-found page, not the 18+ gate (2026-11-30: a guessed link from a
// launch post, /how-its-built, asked "Are you 18 or older?" before saying there's no such page). Every real page that
// was behind the gate still is: the proxy knows the app's sections (proxy.ts APP_SECTIONS), held here to the app folder.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { ADULT_COOKIE } from "@/lib/age";
import { APP_SECTIONS, isAppPath, proxy } from "@/proxy";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const page = (path: string, cookie?: string) => proxy(new NextRequest(`https://botchelor.com${path}`, { headers: { "user-agent": CHROME, ...(cookie ? { cookie } : {}) } }));
const passes = (res: Response) => res.status === 200 && res.headers.get("x-middleware-next") === "1" && res.headers.get("location") === null;
const gated = (res: Response) => res.status === 307 && new URL(res.headers.get("location") ?? "https://x/").pathname === "/gate";

describe("unknown addresses and the 18+ gate", () => {
  it("knows every section of the app, and nothing else", () => {
    const app = join(__dirname, "..", "app");
    // Route folders only: not the API (never gated), private folders (_x), groups ((x)), slots (@x) or a dynamic segment.
    const sections = readdirSync(app).filter((d) => statSync(join(app, d)).isDirectory() && d !== "api" && !/^[_(@[]/.test(d));
    expect([...APP_SECTIONS].sort()).toEqual(sections.sort());
  });

  it("sends an address that is no page on to the not-found page, cookie or not", () => {
    for (const p of ["/how-its-built", "/companions", "/blog/launch", "/Show-HN", "/pricing-plans"]) {
      expect(isAppPath(p), p).toBe(false);
      expect(passes(page(p)), p).toBe(true);
    }
  });

  it("still gates every real page that was gated, however its section is spelled", () => {
    for (const p of ["/shop", "/swipe", "/chat/abc", "/after-dark", "/admin", "/account?next=%2Fshop", "/SHOP", "/%73hop", "/sw%69pe/x"]) {
      expect(isAppPath(p.split("?")[0]), p).toBe(true);
      expect(gated(page(p)), p).toBe(true);
      expect(passes(page(p, `${ADULT_COOKIE}=1`)), p).toBe(true);
    }
    // The home page and the open show pass as before.
    for (const p of ["/", "/watch", "/episodes/abc"]) expect(passes(page(p)), p).toBe(true);
  });
});
