"use client";

import { useEffect, useState, type FormEvent } from "react";
import { requestJson } from "../request";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

type Status = { status: "off" | "pending" | "on"; email: string | null; google_email: string | null; available: boolean };

/**
 * Email notifications (lib/email.ts) for a signed-in player: on with their Google address in one click, or with
 * another address after its confirmation link. Only what's waiting on them comes at once; the rest is one daily digest.
 */
export default function EmailNotifications({ confirmed }: { confirmed?: "confirmed" | "invalid" | null }) {
  const t = useT();
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(
    confirmed === "confirmed" ? { text: t("Email confirmed: it's on.") } : confirmed === "invalid" ? { text: t("That confirmation link has expired. Send a new one."), error: true } : null,
  );

  useEffect(() => {
    fetch("/api/me/email")
      .then((r) => r.json())
      .then((d) => setS(d as Status))
      .catch(() => {});
  }, []);
  // Arriving from "Email me" (/account#email-notifications): this card renders after its read, so the browser's own jump
  // to the anchor found nothing; go there now that it's on the page.
  const shown = Boolean(s?.available);
  useEffect(() => {
    if (shown && window.location.hash === "#email-notifications") document.getElementById("email-notifications")?.scrollIntoView({ block: "start" });
  }, [shown]);

  async function turnOn(email: string | null) {
    setBusy(true);
    setMessage(null);
    const res = await requestJson("/api/me/email", email ? { email } : {}).catch(() => null);
    setBusy(false);
    if (!res) return setMessage({ text: t("Network error. Try again."), error: true });
    if (!res.ok) return setMessage({ text: res.message, error: true });
    setS(res.data as Status);
    setMessage({ text: String(res.data.message ?? "") });
  }

  async function turnOff() {
    setBusy(true);
    const res = await requestJson("/api/me/email", {}, "DELETE").catch(() => null);
    setBusy(false);
    if (res?.ok) setS(res.data as Status);
    setMessage({ text: t("Email is off.") });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void turnOn(String(new FormData(event.currentTarget).get("email") ?? "").trim());
  }

  if (!s || !s.available) return null;
  return (
    // #email-notifications: where "Email me" lands from a page whose browser can't notify (app/notifications/PushToggle.tsx).
    <section className="card" id="email-notifications">
      <h2>{t("Email notifications")}</h2>
      <p className="muted">
        {t("Hear by email when someone's waiting on your second-date yes, or a second date is booked. Everything else (texts, couples moving up) comes as one daily digest. Unsubscribe from any email in one click.")}
      </p>
      {s.status === "on" ? (
        <p>
          {t("On, to")}{" "}<strong>{s.email}</strong>.{" "}
          <button type="button" className="link-button" onClick={turnOff} disabled={busy}>
            {t("Turn off")}
          </button>
        </p>
      ) : (
        <>
          {s.status === "pending" && (
            <p className="notice">
              {fillNodes(t("Waiting for you to confirm {b}: check its inbox for the link."), { b: <strong>{s.email}</strong> })}
            </p>
          )}
          {s.google_email && (
            <p>
              <button type="button" className="primary" onClick={() => turnOn(null)} disabled={busy}>
                {fillNodes(t("Email me at {google_email}"), { google_email: s.google_email })}
              </button>
            </p>
          )}
          <form onSubmit={submit}>
            <label>
              {s.google_email ? t("Or another address") : t("Your email")}
              <input type="email" name="email" required maxLength={254} autoComplete="email" placeholder={t("you@example.com")} />
            </label>
            <button type="submit" disabled={busy}>
              {t("Send a confirmation link")}
            </button>
          </form>
        </>
      )}
      {message && message.text && <p className={message.error ? "error" : "muted small"}>{message.text}</p>}
    </section>
  );
}
