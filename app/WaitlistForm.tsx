"use client";

import { useState, type FormEvent } from "react";
import { requestJson } from "./request";
import { useT } from "@/app/I18nProvider";

/**
 * A waitlist for something not open yet (After Dark, for now: its subscribe page tags it `after-dark`). The page around
 * it says what it's for. `refSlug` is the cleaned `?ref=` tag. It was the home page's "Season 1" signup until
 * 2026-10-21: seasons have run monthly since launch, with no sign-up, so the home page dropped it.
 */
export default function WaitlistForm({ refSlug }: { refSlug: string | null }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const community = String(form.get("community") ?? "").trim();
    const ref = String(form.get("ref") ?? "");
    setState("busy");
    setError(null);
    try {
      const { status, message } = await requestJson("/api/waitlist", {
        email: String(form.get("email") ?? ""),
        attest: form.get("attest") === "on",
        ...(community ? { community } : {}),
        ...(ref ? { ref } : {}),
      });
      if (status === 201) {
        setState("done");
        return;
      }
      setError(message);
    } catch {
      setError(t("Network error. Try again."));
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <section className="card">
        <p className="notice notice-ok">{t("You're on the list. We'll email you once, when it opens.")}</p>
      </section>
    );
  }

  return (
    <form className="card" onSubmit={submit}>
      {/* No heading of its own: the page folds it under "Email me when it opens" (app/after-dark/subscribe/page.tsx). */}
      <p className="muted">{t("One email when it opens, and nothing else. We never share it.")}</p>
      <label>
        {t("Email")}
        <input type="email" name="email" required maxLength={254} autoComplete="email" />
      </label>
      <label>
        {t("Where do you roleplay? (optional)")}
        <input type="text" name="community" maxLength={80} placeholder={t("A Discord server, a subreddit, an app…")} />
      </label>
      <input type="hidden" name="ref" defaultValue={refSlug ?? ""} />
      <label className="check">
        <input type="checkbox" name="attest" required />
        <span>{t("I'm 18 or older.")}</span>
      </label>
      <button type="submit" disabled={state === "busy"}>
        {state === "busy" ? t("Joining…") : t("Join the waitlist")}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
