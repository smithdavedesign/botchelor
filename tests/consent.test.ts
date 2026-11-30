import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import GoogleTagsOnConsent from "@/app/GoogleTagsOnConsent";
import { analyticsConsent, CONSENT_EVENT, consentDefaultScript, consentRequired, googleTagsTiming, saveConsent, startGrantedConsent } from "@/lib/consent";

describe("analytics cookie consent", () => {
  it("asks in the EEA, the UK and Switzerland, and when the country is unknown", () => {
    for (const c of ["DE", "fr", "GB", "CH", "NO"]) expect(consentRequired(c)).toBe(true);
    expect(consentRequired(null)).toBe(true);
    expect(consentRequired("US")).toBe(false);
  });

  it("starts denied with a banner in consent regions, granted without one elsewhere", () => {
    expect(analyticsConsent(undefined, "DE")).toEqual({ granted: false, ask: true });
    expect(analyticsConsent(undefined, "US")).toEqual({ granted: true, ask: false });
  });

  it("a stored choice wins everywhere and hides the banner", () => {
    expect(analyticsConsent("granted", "DE")).toEqual({ granted: true, ask: false });
    expect(analyticsConsent("denied", "US")).toEqual({ granted: false, ask: false });
    expect(analyticsConsent("junk", "DE")).toEqual({ granted: false, ask: true });
  });

  it("the default always denies ad storage and sets analytics from the choice", () => {
    const denied = consentDefaultScript(false);
    expect(denied).toContain("gtag('consent','default'");
    expect(denied).toContain('"analytics_storage":"denied"');
    expect(denied).toContain('"ad_storage":"denied"');
    expect(consentDefaultScript(true)).toContain('"analytics_storage":"granted"');
  });
});

describe("Google tags in consent regions (basic consent mode)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("load with the page outside consent regions, whatever the stored choice (consent mode keeps them cookieless)", () => {
    expect(googleTagsTiming(undefined, "US")).toBe("now");
    expect(googleTagsTiming("denied", "US")).toBe("now");
    expect(googleTagsTiming("granted", "US")).toBe("now");
  });

  it("in the EEA, the UK, Switzerland or an unknown country, load only once allowed", () => {
    for (const c of ["DE", "GB", "CH", null]) {
      expect(googleTagsTiming(undefined, c)).toBe("after_grant");
      expect(googleTagsTiming("denied", c)).toBe("after_grant");
      expect(googleTagsTiming("junk", c)).toBe("after_grant");
      expect(googleTagsTiming("granted", c)).toBe("now");
    }
  });

  it("the waiting tags render nothing on the server, before any choice", () => {
    expect(renderToStaticMarkup(createElement(GoogleTagsOnConsent, { gaId: "G-TEST123", gtmId: "GTM-TEST1" }))).toBe("");
  });

  it("a grant tells the waiting tags, and their dataLayer starts granted (ads still denied)", () => {
    const events: Event[] = [];
    const doc = { cookie: "" };
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", { dispatchEvent: (e: Event) => events.push(e) });
    saveConsent(true);
    expect(doc.cookie).toContain("bz_consent=granted");
    expect(events.map((e) => [e.type, (e as CustomEvent).detail])).toEqual([[CONSENT_EVENT, { granted: true }]]);
    saveConsent(false);
    expect((events[1] as CustomEvent).detail).toEqual({ granted: false });

    const w = {} as { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void };
    startGrantedConsent(w as unknown as Window);
    expect(typeof w.gtag).toBe("function");
    const [first] = w.dataLayer as ArrayLike<unknown>[];
    expect(Array.from(first)).toEqual(["consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" }]);
  });
});
