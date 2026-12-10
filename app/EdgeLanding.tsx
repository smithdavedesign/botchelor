"use client";

import { useEffect } from "react";

/**
 * A page kept at Cloudflare's edge (lib/edge-cache.ts) counts its own landing: a cached hit never reaches the proxy,
 * which counts the rest (lib/landing.ts). Sent once per page load, with the page and the site that sent the visitor
 * (app/api/landing keeps only a referrer from another site, as the proxy does). No cookie, id or storage.
 */
export default function EdgeLanding() {
  useEffect(() => {
    try {
      if (!document.referrer) return;
      const body = JSON.stringify({ path: location.pathname, referrer: document.referrer });
      navigator.sendBeacon?.("/api/landing", new Blob([body], { type: "text/plain" }));
    } catch {
      /* counting must never break the page */
    }
  }, []);
  return null;
}
