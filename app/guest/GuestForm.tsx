"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { trackConversion } from "@/app/conversion";
import { issueWords, requestJson } from "@/app/request";

/**
 * The ask for a guest spot (lib/guest-requests.ts): a creator name, an email to answer at, where they post, a line
 * about the character, and the 18+ box. The answer is the same whether the address has asked before or not.
 */
export default function GuestForm({ limits }: { limits: { name: number; link: number; about: number } }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim();
    setState("busy");
    setError(null);
    try {
      const about = text("about");
      const website = text("website");
      const { status, data, message } = await requestJson("/api/guest-requests", {
        name: text("name"),
        email: text("email"),
        link: text("link"),
        attest: form.get("attest") === "on",
        ...(about ? { about } : {}),
        ...(website ? { website } : {}),
      });
      if (status === 201) {
        trackConversion("guest_request", {});
        setState("done");
        return;
      }
      setError(issueWords(data) ?? message);
    } catch {
      setError(t("Network error. Try again."));
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <p className="notice notice-ok" role="status">
        {fillNodes(t("Got it. If it's a fit, you'll hear from us by email. Either way, {casting} is open to everyone."), { casting: <Link href="/casting">{t("the casting")}</Link> })}
      </p>
    );
  }

  return (
    <form className="guest-form" onSubmit={submit}>
      <label htmlFor="guest-name">{t("Your creator name")}</label>
      <input id="guest-name" type="text" name="name" required maxLength={limits.name} autoComplete="nickname" />
      <label htmlFor="guest-email">{t("Email")}</label>
      <input id="guest-email" type="email" name="email" required maxLength={254} autoComplete="email" />
      <label htmlFor="guest-link">{t("Where you post (a link or a handle)")}</label>
      <input id="guest-link" type="text" name="link" required maxLength={limits.link} inputMode="url" autoCapitalize="none" spellCheck={false} />
      <label htmlFor="guest-about">{t("The character, in a line or two (optional)")}</label>
      <textarea id="guest-about" name="about" rows={3} maxLength={limits.about} />
      {/* Not for people: a script that fills every box fills this one, and its ask is dropped (app/api/guest-requests). */}
      <div className="guest-form-trap" aria-hidden="true">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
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
      <p className="cta-row">
        <button type="submit" disabled={state === "busy"}>
          {state === "busy" ? t("Sending…") : t("Ask for a guest spot")}
        </button>
      </p>
    </form>
  );
}
