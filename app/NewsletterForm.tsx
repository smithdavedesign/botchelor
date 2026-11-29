"use client";

import { useState, type FormEvent } from "react";
import { useT } from "./I18nProvider";
import { trackConversion } from "./conversion";
import { issueWords, requestJson } from "./request";

/** Where a sign-up form is: the footer, /newsletter, or one of the pages that ask inline (app/NewsletterInline.tsx). */
export type NewsletterPlace = "footer" | "page" | "making-of" | "costs" | "ending";

/**
 * The Sunday letter's sign-up (lib/newsletter.ts): an address and the 18+ box, in the site footer, on /newsletter and
 * inline at the end of a few pages. The answer is the same whether the address was new or already on the list, so all
 * it ever says is to check the inbox. Only /newsletter's button is a loud one: it's that page's one job.
 */
export default function NewsletterForm({ place }: { place: NewsletterPlace }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState("busy");
    setError(null);
    try {
      const { status, data, message } = await requestJson("/api/newsletter", { email: String(form.get("email") ?? ""), attest: form.get("attest") === "on" });
      if (status === 201) {
        trackConversion("newsletter_signup", { place });
        setState("done");
        return;
      }
      // Its messages name their box ("Enter a valid email address."), so no field name before them (2026-11-22 audit).
      setError(issueWords(data) ?? message);
    } catch {
      setError(t("Network error. Try again."));
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <p className="notice newsletter-done" role="status">
        {t("Check your inbox: the letter starts once you click the link in our email. Nothing comes until you do.")}
      </p>
    );
  }

  const id = `newsletter-${place}`;
  const compact = place !== "page";
  return (
    <form className={`newsletter-form newsletter-form-${place}`} onSubmit={submit}>
      <label htmlFor={`${id}-email`} className={compact ? "sr-only" : undefined}>
        {t("Email")}
      </label>
      <div className="newsletter-row">
        <input id={`${id}-email`} type="email" name="email" required maxLength={254} autoComplete="email" placeholder={compact ? t("Your email") : undefined} />
        <button type="submit" className={compact ? "secondary" : undefined} disabled={state === "busy"}>
          {state === "busy" ? t("Signing up…") : t("Sign up")}
        </button>
      </div>
      <label className="check">
        <input type="checkbox" name="attest" required />
        <span>{t("I'm 18 or older.")}</span>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
