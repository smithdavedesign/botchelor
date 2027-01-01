"use client";

import { useEffect } from "react";
import { trackConversion } from "./conversion";
import { configureFunnel, NOTRACK_KEY, sendVisitWhenSeen } from "./funnel";

/**
 * Counts this browser session's visit for RepoHQ (app/funnel.ts), once the page has really been on screen. Opening any page with ?repohq-notrack=1 marks the
 * browser as the owner's, so its visits, dates and Buy clicks are never counted.
 * It also sends the two conversions that land on a page after a redirect: sign_up after an account made with Google or
 * from an email's link (their routes' one-shot cookie) and purchase on Stripe's return to /shop?checkout=success.
 */
export default function FunnelBeacon({ production, consentDefault }: { production: boolean; consentDefault: boolean }) {
  useEffect(() => {
    try {
      if (new URLSearchParams(location.search).get("repohq-notrack") === "1") localStorage.setItem(NOTRACK_KEY, "1");
    } catch {
      /* storage blocked */
    }
    configureFunnel({ production, consentDefault });

    const stop = sendVisitWhenSeen();

    try {
      // Set by app/api/auth/google/callback and app/api/auth/link on a new account.
      const method = /(?:^|;\s*)bz_signup=(google|email)(?:;|$)/.exec(document.cookie)?.[1];

      if (method) {
        document.cookie = "bz_signup=; Path=/; SameSite=Lax; Max-Age=0";
        trackConversion("sign_up", { method });
      }
      const url = new URL(location.href);
      if ((url.pathname === "/shop" || url.pathname === "/films") && url.searchParams.get("checkout") === "success") {
        // Drop the flag so a refresh doesn't count the purchase twice (the thank-you notice is already rendered).
        url.searchParams.delete("checkout");
        history.replaceState(history.state, "", url.pathname + url.search + url.hash);
        trackConversion("purchase", { currency: "USD" });
      }
    } catch {
      /* analytics must never break the page */
    }

    return stop;
  }, [production, consentDefault]);
  return null;
}
