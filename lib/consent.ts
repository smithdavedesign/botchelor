/**
 * Cookie consent for Google Analytics (Google Consent Mode v2). Our own engagement log (app/engagement.ts) follows the
 * same choice: nothing is sent when analytics cookies are turned off.
 *
 * Visitors in the EEA, the UK and Switzerland start with analytics cookies off and see a banner, and get no Google tags
 * at all until they allow them (googleTagsTiming); everyone else starts with them on. Either way the choice lives in the CONSENT_COOKIE, which the privacy page can change at any time.
 * Ad storage is always denied: the site runs no ads.
 */

export const CONSENT_COOKIE = "bz_consent";

// EEA (EU 27 + Iceland, Liechtenstein, Norway), the UK and Switzerland, as ISO 3166-1 alpha-2 codes.
const CONSENT_REGIONS = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT",
  "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO", "GB", "CH",
]);

/** An unknown country (no geo header) asks, so a gap in geo data never sets cookies without consent. */
export function consentRequired(country: string | null | undefined): boolean {
  return !country || CONSENT_REGIONS.has(country.toUpperCase());
}

export type AnalyticsConsent = { granted: boolean; ask: boolean };

/** A stored choice wins; otherwise the region decides, and a consent region gets the banner. */
export function analyticsConsent(stored: string | null | undefined, country: string | null | undefined): AnalyticsConsent {
  if (stored === "granted") return { granted: true, ask: false };
  if (stored === "denied") return { granted: false, ask: false };
  const required = consentRequired(country);
  return { granted: !required, ask: required };
}

/** The consent default, which must run before the Google tags load (it shares their dataLayer). */
export function consentDefaultScript(granted: boolean): string {
  const state = JSON.stringify({
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: granted ? "granted" : "denied",
  });
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',${state});`;
}

/**
 * When the Google tags may load. In a consent region they don't load at all until the visitor allows analytics
 * (Consent Mode's basic mode: an advanced-mode page still sends Google cookieless pings while consent is denied), so
 * the server sends none ("after_grant") and app/GoogleTagsOnConsent.tsx adds them in the browser right after a grant.
 * Everywhere else they load with the page ("now"), the consent default saying whether they may set cookies.
 */
export type GoogleTagsTiming = "now" | "after_grant";
export function googleTagsTiming(stored: string | null | undefined, country: string | null | undefined): GoogleTagsTiming {
  return consentRequired(country) && stored !== "granted" ? "after_grant" : "now";
}

/** The window event saveConsent sends with the choice ({ granted }), for tags that wait for it. */
export const CONSENT_EVENT = "bz:consent";

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[] };

/** What consentDefaultScript(true) does, in the browser: for tags added only after a grant. */
export function startGrantedConsent(w: GtagWindow = window): void {
  w.dataLayer = w.dataLayer || [];
  if (typeof w.gtag !== "function") {
    const layer = w.dataLayer;
    // gtag.js reads an Arguments object off the dataLayer, not an array (Google's own snippet).
    w.gtag = function gtag() {
      layer.push(arguments);
    };
  }
  w.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
}

/** Store the visitor's choice for a year and apply it to the Google tags already on the page (or let waiting ones load). */
export function saveConsent(granted: boolean): void {
  const value = granted ? "granted" : "denied";
  document.cookie = `${CONSENT_COOKIE}=${value}; Max-Age=31536000; Path=/; SameSite=Lax; Secure`;
  try {
    (window as GtagWindow).gtag?.("consent", "update", { analytics_storage: value });
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: { granted } }));
  } catch {
    /* analytics must never break the page */
  }
}
