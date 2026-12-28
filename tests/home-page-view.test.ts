// The home page's view is counted (2026-11-28: a production report read 0 home landings on Nov 27 and 28 and asked
// whether home views had stopped logging). The beacon runs in the browser (app/engagement.ts), so this drives it
// with just enough of a browser for it to run: a production build, consent given, a first load of "/" and a
// client-side move away, and checks what reaches /api/e. Then the stored row, through the real route and database,
// keeps the path the report counts as a home landing ("/"), whatever the page's language or query.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanBeacon, resetBudgetsForTests } from "@/lib/engagement";

type Sent = { v: string; s: string; events: { e: string; path: string }[] };

/** A small stand-in for the browser the beacon needs: location, storage, cookies, sendBeacon and event listeners. */
function fakeBrowser(start: string) {
  const sent: Sent[] = [];
  const reads: Promise<void>[] = [];
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, fn: () => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]);
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  const url = new URL(start, "https://botchelor.com");
  const location = {
    get pathname() {
      return url.pathname;
    },
    get search() {
      return url.search;
    },
    origin: url.origin,
    go(to: string) {
      const next = new URL(to, url.origin);
      url.pathname = next.pathname;
      url.search = next.search;
    },
  };
  const document = {
    cookie: "bz_consent=granted",
    referrer: "",
    visibilityState: "visible",
    documentElement: { scrollHeight: 2000 },
    addEventListener: on,
  };
  const navigator = {
    webdriver: false,
    sendBeacon: (to: string, body: Blob) => {
      reads.push(body.text().then((t) => void sent.push({ ...(JSON.parse(t) as Sent), to } as Sent)));
      return true;
    },
  };
  const window = { addEventListener: on, innerHeight: 800, scrollY: 0, location };
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("location", location);
  vi.stubGlobal("navigator", navigator);
  vi.stubGlobal("localStorage", store());
  vi.stubGlobal("sessionStorage", store());
  return {
    sent,
    location,
    fire: (type: string) => (listeners.get(type) ?? []).forEach((fn) => fn()),
    events: async () => {
      await Promise.all(reads);
      return sent.flatMap((b) => b.events.map((e) => `${e.e} ${e.path}`));
    },
  };
}

/** A fresh copy of the browser modules, built as production (the flag Next inlines at build time). */
async function loadBeacon() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_DEPLOY_ENV", "production");
  const funnel = await import("@/app/funnel");
  const engagement = await import("@/app/engagement");
  // What <FunnelBeacon> does first, then <EngagementBeacon> (app/layout.tsx).
  funnel.configureFunnel({ production: true, consentDefault: false });
  engagement.startEngagement({ afterDarkHost: false });
  return engagement;
}

describe("a home page landing is counted", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  for (const start of ["/", "/?utm_source=chatgpt.com", "/?ref=share", "/gate?from=%2F"]) {
    it(`sends page_view / for a first load of ${start}`, async () => {
      const b = fakeBrowser(start);
      const { pageView } = await loadBeacon();
      pageView();
      b.fire("pagehide");
      expect((await b.events())[0]).toBe("page_view /");
    });
  }

  it("sends the home view before the next page's, on a move away from home", async () => {
    const b = fakeBrowser("/");
    const { pageView } = await loadBeacon();
    pageView();
    b.location.go("/create");
    pageView();
    b.fire("pagehide");
    const events = await b.events();
    expect(events.indexOf("page_view /")).toBe(0);
    expect(events).toContain("page_leave /");
    expect(events).toContain("page_view /create");
  });

  for (const [start, opened] of [["/create", "create_opened"], ["/de/create", "create_opened"], ["/import?from=cai", "import_opened"], ["/ko/import", "import_opened"]]) {
    it(`counts ${start} as opened, at the address it has`, async () => {
      const b = fakeBrowser(start);
      const { pageView } = await loadBeacon();
      pageView();
      b.fire("pagehide");
      expect((await b.events())[0]).toBe(`${opened} ${start.split("?")[0]}`);
    });
  }

  it("sends nothing outside a production build (so the case above is the one that counts)", async () => {
    const b = fakeBrowser("/");
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_DEPLOY_ENV", "preview");
    const funnel = await import("@/app/funnel");
    const engagement = await import("@/app/engagement");
    funnel.configureFunnel({ production: true, consentDefault: true });
    engagement.startEngagement({ afterDarkHost: false });
    engagement.pageView();
    b.fire("pagehide");
    expect(await b.events()).toEqual([]);
  });
});

describe("the stored home view", () => {
  beforeAll(() => resetBudgetsForTests());
  it("keeps the path the reports count as a home landing", () => {
    const b = cleanBeacon({ v: "11111111-1111-4111-8111-111111111111", s: "22222222-2222-4222-8222-222222222222", events: [{ e: "page_view", path: "/" }, { e: "page_view", path: "/?lang=es" }] });
    expect(b?.events.map((e) => e.path)).toEqual(["/", "/"]);
  });
});

describe("every page carries the beacons", () => {
  it("renders both from the root layout, unconditionally, after the page", () => {
    const layout = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");
    const funnel = layout.indexOf("<FunnelBeacon production=");
    const engagement = layout.indexOf("<EngagementBeacon afterDarkHost=");
    expect(funnel).toBeGreaterThan(0);
    expect(engagement).toBeGreaterThan(funnel);
    // Not behind a condition: `{x && <FunnelBeacon` or `? <EngagementBeacon` would count only some pages.
    for (const at of [funnel, engagement]) expect(layout.slice(at - 12, at)).not.toMatch(/(&&|\?|:)\s*$/);
  });
  it("counts a view on every move between pages", () => {
    const src = readFileSync(join(process.cwd(), "app/EngagementBeacon.tsx"), "utf8");
    expect(src).toMatch(/useEffect\(\(\) => \{\s*pageView\(\);\s*\}, \[pathname\]\);/);
  });
});
