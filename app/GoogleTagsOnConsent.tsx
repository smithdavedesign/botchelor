"use client";

import { GoogleAnalytics, GoogleTagManager } from "@next/third-parties/google";
import { useEffect, useState } from "react";
import { CONSENT_EVENT, startGrantedConsent } from "@/lib/consent";

/**
 * The Google tags for a visitor in a consent region who hasn't allowed analytics (lib/consent.ts googleTagsTiming):
 * nothing at all until they allow it on the banner or the privacy page, then the same tags the page would have had.
 */
export default function GoogleTagsOnConsent({ gaId, gtmId, nonce }: { gaId: string | null; gtmId: string | null; nonce?: string }) {
  const [granted, setGranted] = useState(false);
  useEffect(() => {
    const onChoice = (e: Event) => {
      if (!(e as CustomEvent<{ granted?: boolean }>).detail?.granted) return;
      try {
        startGrantedConsent();
      } catch {
        /* analytics must never break the page */
      }
      setGranted(true);
    };
    window.addEventListener(CONSENT_EVENT, onChoice);
    return () => window.removeEventListener(CONSENT_EVENT, onChoice);
  }, []);
  if (!granted) return null;
  return (
    <>
      {gtmId && <GoogleTagManager gtmId={gtmId} nonce={nonce} />}
      {gaId && <GoogleAnalytics gaId={gaId} nonce={nonce} />}
    </>
  );
}
