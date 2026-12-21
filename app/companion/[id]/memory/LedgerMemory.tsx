"use client";

import { useState } from "react";
import { useLocale, useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import type { LedgerView } from "@/lib/companion-ledger";

/**
 * The memory page's other half (lib/companion-ledger.ts, lib/companion-recaps.ts): the character's notes on each night
 * you talked, what it has told you about itself, and what it means to ask you about. All of it from this conversation
 * only; forget any one, or mark a follow-up done.
 */
export default function LedgerMemory({ threadId, first, initial, asks = null }: { threadId: string; first: string; initial: LedgerView; /** Whether it may text to ask about the ones with a day (lib/follow-up-texts.ts); null where that isn't offered. */ asks?: boolean | null }) {
  const t = useT();
  const locale = useLocale();
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

  async function edit(op: string, id: string) {
    setBusy(true);
    setError(null);
    try {
      const { ok, data, message } = await requestJson(`/api/companion/${threadId}/memory`, { op, id });
      if (ok && data.ledger) setView(data.ledger as LedgerView);
      else setError(message);
    } catch {
      setError(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!view.sittings.length && !view.self.length && !view.loops.length) return null;
  return (
    <section className="companion-memory companion-ledger">
      {error && <p className="error">{error}</p>}
      {view.loops.length > 0 && (
        <>
          <h2>{t("What {name} means to ask you about", { name: first })}</h2>
          {asks !== null && (
            <p className="muted small">
              {asks
                ? t("{name} texts you about the ones with a day, that evening.", { name: first })
                : t("{name} can text you about the ones with a day, that evening. Turn it on in the conversation's Settings.", { name: first })}
            </p>
          )}
          <ul className="companion-facts">
            {view.loops.map((l) => (
              <li key={l.id}>
                {l.due && <span className="chip">{day(l.due)}</span>}
                <span className="companion-fact-text">{l.text}</span>
                <span className="companion-fact-tools">
                  <button type="button" className="button-ghost small" disabled={busy} onClick={() => void edit("close_loop", l.id)}>
                    {t("Done")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.self.length > 0 && (
        <>
          <h2>{t("What {name} has told you about themself", { name: first })}</h2>
          <ul className="companion-facts">
            {view.self.map((s) => (
              <li key={s.id}>
                <span className="companion-fact-text">{s.text}</span>
                <span className="companion-fact-tools">
                  <button type="button" className="button-ghost small" disabled={busy} onClick={() => void edit("forget_self", s.id)}>
                    {t("Forget")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.sittings.length > 0 && (
        <>
          <h2>{t("{name}'s notes on your conversations", { name: first })}</h2>
          <ul className="companion-facts">
            {view.sittings.map((s) => (
              <li key={s.id}>
                <span className="chip">{day(s.to)}</span>
                <span className="companion-fact-text">{s.text}</span>
                <span className="companion-fact-tools">
                  <button type="button" className="button-ghost small" disabled={busy} onClick={() => void edit("forget_sitting", s.id)}>
                    {t("Forget")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
