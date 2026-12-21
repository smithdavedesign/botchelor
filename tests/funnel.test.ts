import { afterEach, describe, expect, it, vi } from "vitest";
import { configureFunnel, externalReferrer, SEEN_MS, sendVisitWhenSeen, shouldSend, visitSeen } from "@/app/funnel";

const live = { production: true, webdriver: false, notrack: false, consentDenied: false };

describe("RepoHQ funnel beacon: when to send", () => {
  it("sends from production for a real visitor", () => {
    expect(shouldSend(live)).toBe(true);
  });

  it("never from a preview or local run, an automated browser, the owner's browser, or a visitor who said no", () => {
    expect(shouldSend({ ...live, production: false })).toBe(false);
    expect(shouldSend({ ...live, webdriver: true })).toBe(false);
    expect(shouldSend({ ...live, notrack: true })).toBe(false);
    expect(shouldSend({ ...live, consentDenied: true })).toBe(false);
  });

  it("names another site as the referrer, never our own pages", () => {
    const origin = "https://botchelor.vercel.app";
    expect(externalReferrer("https://www.reddit.com/r/CharacterAI/", origin)).toBe("https://www.reddit.com/r/CharacterAI/");
    expect(externalReferrer("https://botchelor.vercel.app/feed", origin)).toBeNull();
    expect(externalReferrer("", origin)).toBeNull();
    expect(externalReferrer("not a url", origin)).toBeNull();
  });
});

describe("RepoHQ funnel beacon: a visit counts once the page was really on screen", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A production browser whose page is `state` ("visible" | "hidden"), optionally still prerendering. */
  function browser(state: "visible" | "hidden", prerendering = false) {
    vi.useFakeTimers();
    const listeners = new Map<string, Set<() => void>>();

    const store = () => {
      const m = new Map<string, string>();

      return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    };

    const doc = {
      cookie: "",
      referrer: "",
      visibilityState: state,
      prerendering,
      addEventListener: (e: string, f: () => void) => void (listeners.get(e) ?? listeners.set(e, new Set()).get(e)!).add(f),
      removeEventListener: (e: string, f: () => void) => void listeners.get(e)?.delete(f),
    };

    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", doc);
    vi.stubGlobal("location", { origin: "https://botchelor.com", pathname: "/", search: "" });
    vi.stubGlobal("navigator", { webdriver: false });
    vi.stubGlobal("sessionStorage", store());
    vi.stubGlobal("localStorage", store());
    vi.stubGlobal("fetch", send);
    configureFunnel({ production: true, consentDefault: true });
    const fire = (e: string) => [...(listeners.get(e) ?? [])].forEach((f) => f());

    return { doc, send, fire, listening: () => [...listeners.values()].reduce((n, s) => n + s.size, 0) };
  }

  it("is a pure rule: two seconds on screen, or anything done", () => {
    expect(visitSeen({ visibleMs: SEEN_MS - 1, acted: false })).toBe(false);
    expect(visitSeen({ visibleMs: SEEN_MS, acted: false })).toBe(true);
    expect(visitSeen({ visibleMs: 0, acted: true })).toBe(true);
  });

  it("a page that loads and is gone within two seconds sends nothing", () => {
    const b = browser("visible");
    const stop = sendVisitWhenSeen();
    vi.advanceTimersByTime(SEEN_MS - 100);
    expect(b.send).not.toHaveBeenCalled();
    stop();
    vi.advanceTimersByTime(10_000);
    expect(b.send).not.toHaveBeenCalled();
    expect(b.listening()).toBe(0);
  });

  it("two seconds on screen sends one visit, and stops listening", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    vi.advanceTimersByTime(SEEN_MS);
    b.fire("scroll");
    expect(b.send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(b.send.mock.calls[0][1].body))).toMatchObject({ slug: "botchelor", kind: "visit", path: "/" });
    expect(b.listening()).toBe(0);
  });

  it("a scroll, click or key counts at once", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    b.fire("pointerdown");
    expect(b.send).toHaveBeenCalledTimes(1);
  });

  it("a prerendered or background page waits until it's shown, and only time on screen adds up", () => {
    const b = browser("hidden", true);
    sendVisitWhenSeen();
    b.fire("scroll");
    vi.advanceTimersByTime(60_000);
    expect(b.send).not.toHaveBeenCalled();
    b.doc.prerendering = false;
    b.doc.visibilityState = "visible";
    b.fire("prerenderingchange");
    vi.advanceTimersByTime(1500);
    b.doc.visibilityState = "hidden";
    b.fire("visibilitychange");
    vi.advanceTimersByTime(60_000);
    expect(b.send).not.toHaveBeenCalled();
    b.doc.visibilityState = "visible";
    b.fire("visibilitychange");
    vi.advanceTimersByTime(499);
    expect(b.send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(b.send).toHaveBeenCalledTimes(1);
  });
});
