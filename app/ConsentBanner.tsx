"use client";

import Link from "next/link";
import { useState } from "react";
import { saveConsent } from "@/lib/consent";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/** Asks visitors in consent regions before Google Analytics may set cookies (lib/consent.ts). */
export default function ConsentBanner() {
  const t = useT();
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const choose = (granted: boolean) => {
    saveConsent(granted);
    setOpen(false);
  };
  return (
    <div className="consent-banner" role="region" aria-label={t("Cookie choice")}>
      <p>
        {fillNodes(t("May we use Google Analytics cookies to see which pages people use? Nothing you type is ever sent. {link}"), { link: <Link href="/privacy">{t("Privacy")}</Link> })}
      </p>
      <div className="consent-actions">
        <button type="button" className="secondary small" onClick={() => choose(false)}>
          {t("No thanks")}
        </button>
        <button type="button" className="small" onClick={() => choose(true)}>
          {t("Allow")}
        </button>
      </div>
    </div>
  );
}

/** The privacy page's switch, so anyone (in any region) can change their choice later. */
export function ConsentChoice() {
  const t = useT();
  const [saved, setSaved] = useState<string | null>(null);
  const choose = (granted: boolean) => {
    saveConsent(granted);
    setSaved(granted ? "Analytics cookies allowed." : "Analytics cookies turned off.");
  };
  return (
    <div className="consent-actions">
      <button type="button" className="secondary small" onClick={() => choose(false)}>
        {t("Turn off analytics cookies")}
      </button>
      <button type="button" className="small" onClick={() => choose(true)}>
        {t("Allow analytics cookies")}
      </button>
      {saved && <span role="status">{saved}</span>}
    </div>
  );
}
