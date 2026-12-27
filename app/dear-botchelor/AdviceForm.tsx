"use client";

import { useState, type FormEvent } from "react";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { useT } from "@/app/I18nProvider";
import { trackConversion } from "@/app/conversion";
import { issueWords, requestJson } from "@/app/request";
import type { CrisisResources } from "@/lib/crisis";

/**
 * The question box of Dear Botchelor (lib/advice.ts): the dilemma, and nothing about who is asking. `askFor` is the
 * house character whose page (or ?by= link) the asker came from: they get a chair when it's answered.
 */
export default function AdviceForm({ max, min, askFor }: { max: number; min: number; askFor?: { id: string; name: string } | null }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  const [left, setLeft] = useState(max);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim();
    setState("busy");
    setError(null);
    setCrisis(null);
    try {
      const website = text("website");
      const { status, data, message } = await requestJson("/api/advice", { question: text("question"), ...(askFor ? { for: askFor.id } : {}), ...(website ? { website } : {}) });
      const help = crisisFrom(data);
      if (help) {
        setCrisis(help);
      } else if (status === 201) {
        trackConversion("advice_question", {});
        setState("done");
        return;
      } else {
        setError(issueWords(data) ?? t(message));
      }
    } catch {
      setError(t("Network error. Try again."));
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <p className="notice notice-ok" role="status">
        {t("Sent. A person reads every question, and a few each week go to the cast. If yours is picked, it appears here with three takes.")}
      </p>
    );
  }

  return (
    <form className="guest-form advice-form" onSubmit={submit}>
      <label htmlFor="advice-question">{askFor ? t("Your question for {name}", { name: askFor.name }) : t("Your dating dilemma")}</label>
      <textarea
        id="advice-question"
        name="question"
        rows={4}
        required
        minLength={min}
        maxLength={max}
        placeholder={t("He left me on read for two days. Do I text again?")}
        aria-describedby="advice-left"
        onChange={(e) => setLeft(max - e.currentTarget.value.length)}
      />
      <p className="muted small" id="advice-left">
        {t("{n} characters left. No names, and nothing that identifies a real person.", { n: left })}
      </p>
      {/* Not for people: a script that fills every box fills this one, and its question is dropped (app/api/advice). */}
      <div className="guest-form-trap" aria-hidden="true">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {crisis && <CrisisNotice resources={crisis} onClose={() => setCrisis(null)} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="cta-row">
        <button type="submit" disabled={state === "busy"} data-track="advice-ask">
          {state === "busy" ? t("Sending…") : t("Ask the cast")}
        </button>
      </p>
    </form>
  );
}
