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

describe("RepoHQ funnel beacon: a visit counts when our own analytics would count the visitor", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A production browser whose page is `state` ("visible" | "hidden"), optionally still prerendering. */
  function browser(state: "visible" | "hidden", prerendering = false) {
    vi.useFakeTimers();
    const listeners = new Map<string, Set<(e: Event) => void>>();
    const add = (e: string, f: (e: Event) => void) => void (listeners.get(e) ?? listeners.set(e, new Set()).get(e)!).add(f);
    const remove = (e: string, f: (e: Event) => void) => void listeners.get(e)?.delete(f);

    const store = () => {
      const m = new Map<string, string>();

      return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    };

    const doc = { cookie: "", referrer: "", visibilityState: state, prerendering, addEventListener: add, removeEventListener: remove };

    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("window", { addEventListener: add, removeEventListener: remove });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("location", { origin: "https://botchelor.com", pathname: "/", search: "" });
    vi.stubGlobal("navigator", { webdriver: false });
    vi.stubGlobal("sessionStorage", store());
    vi.stubGlobal("localStorage", store());
    vi.stubGlobal("fetch", send);
    configureFunnel({ production: true, consentDefault: true });
    /** The browser's own event (isTrusted), or one a page script made up with dispatchEvent. */
    const fire = (e: string, isTrusted = true) => [...(listeners.get(e) ?? [])].forEach((f) => f({ isTrusted } as Event));
    const hide = () => {
      doc.visibilityState = "hidden";
      fire("visibilitychange");
    };

    return { doc, send, fire, hide, listening: () => [...listeners.values()].reduce((n, s) => n + s.size, 0) };
  }

  it("is a pure rule for a page going away: two seconds on screen, or scrolled", () => {
    expect(visitSeen({ visibleMs: SEEN_MS - 1, scrolled: false })).toBe(false);
    expect(visitSeen({ visibleMs: SEEN_MS, scrolled: false })).toBe(true);
    expect(visitSeen({ visibleMs: 0, scrolled: true })).toBe(true);
  });

  it("a page that is loaded, kept on screen and never touched or left sends nothing, however long", () => {
    const b = browser("visible");
    const stop = sendVisitWhenSeen();
    vi.advanceTimersByTime(10 * 60_000);
    expect(b.send).not.toHaveBeenCalled();
    stop();
    expect(b.listening()).toBe(0);
  });

  it("a scroll alone sends nothing until the page is left", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    b.fire("scroll");
    vi.advanceTimersByTime(60_000);
    expect(b.send).not.toHaveBeenCalled();
  });

  it("a tap, a click or a key sends one visit at once, and stops listening", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    b.fire("pointerdown");
    b.fire("keydown");
    expect(b.send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(b.send.mock.calls[0][1].body))).toMatchObject({ slug: "botchelor", kind: "visit", path: "/" });
    expect(b.listening()).toBe(0);
  });

  it("a tap a page script made up is not a hand", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    b.fire("pointerdown", false);
    b.fire("keydown", false);
    expect(b.send).not.toHaveBeenCalled();
  });

  it("a page hidden within two seconds, unscrolled, sends nothing", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    vi.advanceTimersByTime(SEEN_MS - 100);
    b.hide();
    expect(b.send).not.toHaveBeenCalled();
  });

  it("a page hidden after two seconds on screen sends one visit", () => {
    const b = browser("visible");
    sendVisitWhenSeen();
    vi.advanceTimersByTime(SEEN_MS);
    b.hide();
    b.hide();
    expect(b.send).toHaveBeenCalledTimes(1);
    expect(b.listening()).toBe(0);
  });

  it("a tab closed while on screen counts its time, and a scrolled page counts whatever its time", () => {
    const read = browser("visible");
    sendVisitWhenSeen();
    vi.advanceTimersByTime(SEEN_MS);
    read.fire("pagehide");
    expect(read.send).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();

    const scrolled = browser("visible");
    sendVisitWhenSeen();
    scrolled.fire("scroll");
    vi.advanceTimersByTime(300);
    scrolled.fire("pagehide");
    expect(scrolled.send).toHaveBeenCalledTimes(1);
  });

  it("a prerendered or background page counts nothing until it's shown, and only time on screen adds up", () => {
    const b = browser("hidden", true);
    sendVisitWhenSeen();
    b.fire("scroll");
    b.fire("pointerdown");
    vi.advanceTimersByTime(60_000);
    b.fire("visibilitychange");
    expect(b.send).not.toHaveBeenCalled();
    b.doc.prerendering = false;
    b.doc.visibilityState = "visible";
    b.fire("prerenderingchange");
    vi.advanceTimersByTime(1500);
    b.hide();
    vi.advanceTimersByTime(60_000);
    expect(b.send).not.toHaveBeenCalled();
    b.doc.visibilityState = "visible";
    b.fire("visibilitychange");
    vi.advanceTimersByTime(499);
    b.hide();
    expect(b.send).not.toHaveBeenCalled();
    b.doc.visibilityState = "visible";
    b.fire("visibilitychange");
    vi.advanceTimersByTime(1);
    b.hide();
    expect(b.send).toHaveBeenCalledTimes(1);
  });
});
