"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import type { RecoveryStatus } from "@/lib/account-recovery";
import { okJson } from "@/lib/ok-json";
import { requestJson } from "../request";

/** How this account signs in, or null when that can't be read: the rest of the page works without this card. */
async function howItSignsIn(): Promise<RecoveryStatus | null> {
  try {
    // SAFETY: what our own route answers a GET with (lib/account-recovery.ts recoveryStatus), or null.
    return (await fetch("/api/auth/recovery").then(okJson)) as RecoveryStatus | null;
  } catch {
    return null;
  }
}

/**
 * For an account an email's link made (lib/link-sign-in.ts), which signs in with a link to its address and nothing else:
 * a handle and a password, if it wants them (lib/account-recovery.ts chooseFirstPassword). Having just opened a link is
 * what stands in for a current password, so without that the card sends one first.
 */
export default function FirstPassword({ onChosen }: { onChosen: () => Promise<void> }) {
  const t = useT();
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void howItSignsIn().then(setStatus);
  }, []);

  if (!status?.first_password || !status.email) return null;
  const { email, first_password: first } = status;

  /** One of the card's two calls, its buttons held meanwhile. Null when it never got there, which it has said. */
  async function send(url: string, body: Record<string, string>, method: "POST" | "PUT") {
    setBusy(true);

    try {
      return await requestJson(url, body, method);
    } catch {
      setNote({ text: t("Network error. Try again."), error: true });

      return null;
    } finally {
      setBusy(false);
    }
  }

  async function choose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const r = await send("/api/auth/password", { handle: String(form.get("handle") ?? ""), password: String(form.get("password") ?? "") }, "PUT");

    if (r?.ok) return onChosen();

    if (r) setNote({ text: r.message, error: true });

    // The half hour ran out while the form was open: back to sending a link.
    if (r?.data.error === "open_link_first") setStatus(await howItSignsIn());
  }

  async function sendLink() {
    const r = await send("/api/auth/email-link", { email }, "POST");

    if (r) setNote(r.ok ? { text: t("A link is on its way. Open it in this browser, then come back to this page.") } : { text: r.message, error: true });
  }

  return (
    <section className="card" id="password">
      <h2>{t("How you sign in")}</h2>
      <p>{fillNodes(t("You sign in with a link we email to {b}."), { b: <strong>{email}</strong> })}</p>
      {first === "now" ? (
        <form onSubmit={choose}>
          <p className="muted small">{t("You can choose a handle and a password too, and sign in without an email. A link still works, and it's how you get back in if you forget the password.")}</p>
          <label>
            {t("Handle")}
            <input type="text" name="handle" required minLength={3} maxLength={20} autoComplete="username" placeholder={t("3-20 letters, numbers or _")} />
          </label>
          <label>
            {t("Password")}
            <input type="password" name="password" required minLength={8} maxLength={200} autoComplete="new-password" />
          </label>
          <button type="submit" disabled={busy}>
            {t("Save")}
          </button>
        </form>
      ) : (
        <>
          <p className="muted small">{t("You can choose a handle and a password too, and sign in without an email. Open a link from your email first, so we know it's you.")}</p>
          <button type="button" className="button-ghost" onClick={sendLink} disabled={busy}>
            {t("Email me a link")}
          </button>
        </>
      )}
      {note && (
        <p className={note.error ? "error" : "notice"} role={note.error ? "alert" : "status"}>
          {note.text}
        </p>
      )}
    </section>
  );
}
