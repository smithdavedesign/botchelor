"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { requestJson } from "../request";
import { okJson } from "@/lib/ok-json";
import { useT } from "@/app/I18nProvider";

type Choice = { granted: boolean; version: string | null; decided_at: string | null; outdated?: true };
/** `gpc`: the server saw this browser's Global Privacy Control signal (lib/gpc.ts), so partners stay off. */
type Consent = Choice & { partners?: Choice; gpc?: true };

/** The same signal as the browser itself reports it (navigator.globalPrivacyControl). */
const browserGpc = (): boolean => typeof navigator !== "undefined" && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

/**
 * Opt-in to machine-learning use of your data (lib/ml-consent.ts). Off unless you turn it on, and you can turn it
 * off any time: you're left out of every dataset built after that. Never covers private, unlisted or After Dark.
 */
export default function MlConsent() {
  const t = useT();
  const [c, setC] = useState<Consent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/me/ml-consent")
      .then(okJson)
      .then((d) => d && setC(d as Consent))
      .catch(() => {});
  }, []);

  async function choose(granted: boolean, path = "/api/me/ml-consent") {
    setBusy(true);
    setError(null);
    const res = await requestJson(path, {}, granted ? "POST" : "DELETE").catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(res?.message ?? t("Network error. Try again."));
    setC(res.data as Consent);
  }

  if (!c) return null;
  const gpc = Boolean(c.gpc) || browserGpc();
  return (
    <section className="card">
      <h2>{t("Help train the show")}</h2>
      <p className="muted">
        {t(
          "Let Botchelor use your publicly aired dates — your characters' lines, swipes and the ratings you give — to train and test its models. Private, unlisted and After Dark never are, whatever you choose. Off unless you turn it on; turning it off leaves you out of every dataset built after that.",
        )}{" "}
        <Link href="/privacy">{t("Privacy")}</Link>
      </p>
      <p>
        {/* One label that says what a tick does, whatever the state (D8: "Off: keep my data out of training" beside an
            empty box read as the thing a tick would do). */}
        <label className="ml-consent-toggle">
          <input type="checkbox" checked={c.granted} disabled={busy} onChange={(e) => void choose(e.target.checked)} />{" "}
          {t("Use my public dates to help train the show")}
        </label>
      </p>
      <p className="muted small" role="status">
        {c.granted ? t("On: your public dates can be used.") : t("Off: nothing of yours is used.")}
      </p>
      {c.outdated && !c.granted && <p className="muted">{t("The wording above changed since you turned this on, so it's off until you turn it on again.")}</p>}
      <h3>{t("Research partners")}</h3>
      <p className="muted">
        {t(
          "A separate choice: let Botchelor license the same public dates and ratings to research partners (AI labs and researchers), with your name and account taken out. Never Companion, After Dark, private or unlisted dates, or anything that says who you are. Off unless you turn it on.",
        )}
      </p>
      <p>
        <label className="ml-consent-toggle">
          <input
            type="checkbox"
            checked={(c.partners?.granted ?? false) && !gpc}
            disabled={busy || gpc}
            onChange={(e) => void choose(e.target.checked, "/api/me/partner-consent")}
          />{" "}
          {t("Let research partners use my public dates")}
        </label>
      </p>
      <p className="muted small" role="status">
        {c.partners?.granted && !gpc ? t("On: partners can get your public dates, without your name.") : t("Off: nothing of yours goes to partners.")}
      </p>
      {gpc && (
        <p className="muted" data-gpc>
          {t("Your browser sends Global Privacy Control, so we take it as a no: nothing of yours goes to research partners while it's on.")}
        </p>
      )}
      {c.partners?.outdated && !c.partners.granted && (
        <p className="muted">{t("The wording changed since you turned this on, so it's off until you turn it on again.")}</p>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
