"use client";

import { useState, type FormEvent } from "react";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "../request";

/**
 * "Email me a link" in the sign-in card (lib/link-sign-in.ts sendSignInLink): the address on their account, and a link
 * that signs them in goes to it. The one way in for an account a chat's link made, which has no handle and no password,
 * and a way in without the password for any other account with an address. The answer is the same whether or not
 * there's such an account. `next`: where the card was headed, so a chat's link opens that chat.
 */
export default function EmailLink({ next, onBack }: { next: string | null; onBack: () => void }) {
  const t = useT();
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setBusy(true);
    setError(null);
    const r = await requestJson("/api/auth/email-link", next ? { email, next } : { email }).catch(() => null);
    setBusy(false);

    if (r?.ok) setAnswer(String(r.data.message ?? ""));
    else setError(r?.message ?? t("Network error. Try again."));
  }

  return (
    <div data-email-link>
      <h3>{t("Email me a link")}</h3>
      {answer ? (
        <p className="notice" role="status">
          {answer}
        </p>
      ) : (
        <form onSubmit={submit}>
          <p className="muted small">{t("Type the address on your account, and we'll email a link that signs you in. No password needed.")}</p>
          <label>
            {t("Email")}
            <input type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" autoFocus />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? "…" : t("Email me a link")}
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
      <p>
        <button type="button" className="link-button" onClick={onBack}>
          {t("Back to sign in")}
        </button>
      </p>
    </div>
  );
}
