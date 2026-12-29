// Where visits come from and whether anyone shares: the directories as sources (lib/engagement.ts SOURCES), the
// cookieless landing count in the proxy (lib/landing.ts), and one share_click event for every Share control
// (app/engagement.ts shareEvent).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shareEvent } from "@/app/engagement";
import { sourceOf } from "@/lib/engagement";
import { landingOf } from "@/lib/landing";
import { proxy } from "@/proxy";

describe("directories are sources of their own", () => {
  it("names each directory and launch board the show is listed on, not 'other'", () => {
    const hosts: [string, string][] = [
      ["toolradar.com", "toolradar"],
      ["www.launchnest.io", "launchnest"],
      ["saashub.com", "saashub"],
      ["uneed.best", "uneed"],
      ["peerlist.io", "peerlist"],
      ["devhunt.org", "devhunt"],
      ["neuronfeed.com", "neuronfeed"],
      ["insidr.ai", "insidr"],
      ["www.futuretools.io", "futuretools"],
      ["smithery.ai", "smithery"],
      ["mcpmarket.com", "mcpmarket"],
    ];
    for (const [host, name] of hosts) expect(sourceOf({ ref_host: host }), host).toBe(name);
    expect(sourceOf({ ref_host: "notsaashub.com.example" })).toBe("other");
    expect(sourceOf({ ref_host: "some-blog.example" })).toBe("other");
  });

  it("names the MCP directories, Chub, Threads and LinkedIn", () => {
    const hosts: [string, string][] = [
      ["mcp.so", "mcp_so"],
      ["www.mcp.so", "mcp_so"],
      ["glama.ai", "glama"],
      ["lobehub.com", "lobehub"],
      ["www.pulsemcp.com", "pulsemcp"],
      ["chub.ai", "chub"],
      ["venus.chub.ai", "chub"],
      ["www.threads.net", "threads"],
      ["threads.com", "threads"],
      ["www.linkedin.com", "linkedin"],
      ["lnkd.in", "linkedin"],
    ];
    for (const [host, name] of hosts) expect(sourceOf({ ref_host: host }), host).toBe(name);
    expect(sourceOf({ ref_host: "notmcp.so.example" })).toBe("other");
    expect(sourceOf({ ref_host: "chub.ai.example" })).toBe("other");
  });
});

const req = (path: string, headers: Record<string, string> = {}) => {
  const url = new URL(path, "https://botchelor.com");
  return { pathname: url.pathname, search: url.searchParams, headers: new Headers(headers), host: "botchelor.com" };
};

describe("the landing count (lib/landing.ts)", () => {
  it("logs a tagged link as its source and the page, nothing else", () => {
    expect(landingOf(req("/making-of?utm_source=x"))).toEqual({ source: "x", path: "/making-of" });
    expect(landingOf(req("/?utm_source=hn&utm_medium=post"))).toEqual({ source: "hacker_news", path: "/" });
    expect(landingOf(req("/episodes/0b4c1e2a-1111-4222-8333-444455556666?ref=share"))).toEqual({ source: "share_link", path: "/episodes/:id" });
  });

  it("counts another site's referral by its name, never ours", () => {
    expect(landingOf(req("/alternatives/janitor-ai", { referer: "https://www.reddit.com/r/x/comments/1" }))).toEqual({ source: "reddit", path: "/alternatives/janitor-ai" });
    expect(landingOf(req("/", { referer: "https://toolradar.com/tools/botchelor" }))).toEqual({ source: "toolradar", path: "/" });
    expect(landingOf(req("/watch", { referer: "https://botchelor.com/" }))).toBeNull();
    expect(landingOf(req("/watch", { referer: "https://staging.botchelor.com/x" }))).toBeNull();
    expect(landingOf(req("/watch"))).toBeNull();
  });

  it("skips a prefetch, the router's own fetch and the 18+ gate's hop", () => {
    expect(landingOf(req("/?utm_source=x", { rsc: "1" }))).toBeNull();
    expect(landingOf(req("/?utm_source=x", { "next-router-prefetch": "1" }))).toBeNull();
    expect(landingOf(req("/?utm_source=x", { "sec-purpose": "prefetch" }))).toBeNull();
    expect(landingOf(req("/gate?from=%2Fswipe", { referer: "https://news.ycombinator.com/" }))).toBeNull();
    // A tag that isn't one (anything typed into the address) doesn't count, and an unknown ?ref isn't a source.
    expect(landingOf(req("/?utm_source=%3Cscript%3E"))).toBeNull();
    expect(landingOf(req("/?ref=whatever"))).toBeNull();
  });

  describe("in the proxy", () => {
    const lines: string[] = [];
    afterEach(() => {
      vi.restoreAllMocks();
      lines.length = 0;
    });
    const run = (path: string, headers: Record<string, string> = {}) => {
      vi.spyOn(console, "log").mockImplementation((s: unknown) => void lines.push(String(s)));
      proxy(new NextRequest(new URL(path, "https://botchelor.com"), { headers: { host: "botchelor.com", ...headers } }));
      return lines.filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l.event === "landing");
    };

    it("logs exactly { source, path } for ?utm_source=x: no id, address, device or country", () => {
      const [line, ...more] = run("/making-of?utm_source=x", { "user-agent": "Mozilla/5.0 (Macintosh) Safari/605", "cf-ipcountry": "DE", "x-forwarded-for": "203.0.113.9" });
      expect(more).toEqual([]);
      const { log, event, at, ...rest } = line;
      expect({ log, event, at: typeof at }).toEqual({ log: "analytics", event: "landing", at: "string" });
      expect(rest).toEqual({ source: "x", path: "/making-of" });
    });

    it("logs nothing for a bot, or a visit from one of our own pages", () => {
      expect(run("/making-of?utm_source=x", { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" })).toEqual([]);
      expect(run("/watch", { "user-agent": "Mozilla/5.0 Safari/605", referer: "https://botchelor.com/" })).toEqual([]);
    });
  });
});

/** Just enough of an element for shareEvent: attributes, and closest() for the selectors it asks. */
function el(attrs: Record<string, string>): Element {
  const node = {
    getAttribute: (k: string) => attrs[k] ?? null,
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    closest: (sel: string) => (sel === "[data-share]" && "data-share" in attrs ? node : null),
  };
  return node as unknown as Element;
}

describe("share_click (app/engagement.ts)", () => {
  it("is logged for a share control, with its kind and props, never a link", () => {
    expect(shareEvent(el({ "data-share": "share-episode", "data-track": "share-episode", "data-track-target": "copy" }))).toEqual({
      name: "share_click",
      props: { kind: "share-episode", target: "copy", area: "main" },
    });
    expect(shareEvent(el({ "data-share": "reel" }))).toEqual({ name: "share_click", props: { kind: "reel", area: "main" } });
    expect(shareEvent(el({ "data-track": "character-follow" }))).toBeNull();
    expect(shareEvent(el({ "data-share": "https://x.example/?a=1" }))).toBeNull();
  });

  it("is on every share control in the site", () => {
    const files = [
      "app/ShareButton.tsx",
      "app/ShareRecord.tsx",
      "app/ShareDateLink.tsx",
      "app/ShareDoubleLink.tsx",
      "app/episodes/[id]/ShareNext.tsx",
      "app/couples/[a]/[b]/CoupleActions.tsx",
      "app/characters/[id]/HeaderActions.tsx",
      "app/step-in/[id]/StepInStage.tsx",
      "app/showcase/reels/ReelFeed.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(join(process.cwd(), f), "utf8");
      expect(src, f).toMatch(/shareSheet\(|navigator\.share|clipboard\.writeText/);
      expect(src, f).toContain("data-share=");
    }
  });
});
