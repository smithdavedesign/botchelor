"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { okJson } from "@/lib/ok-json";

type State = { on: boolean; linked: boolean; here: boolean };

/**
 * Settings' way to Telegram (lib/telegram.ts, docs/telegram.md): one button that makes a one-time link to the show's
 * bot, and once it's linked, which conversation Telegram talks to and the way out. The page renders it only while the
 * bot is set up and the person has an account. Coming back from Telegram, the tab asks again where things stand.
 */
export default function TelegramLink({ threadId, first }: { threadId: string; first: string }) {
  const t = useT();
  const [state, setState] = useState<State | null>(null);
  const [link, setLink] = useState<{ url: string; minutes: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const body = (await fetch(`/api/companion/telegram?thread=${encodeURIComponent(threadId)}`).then(okJson)) as State | null;
      if (body) setState(body);
    } catch {
      // The menu works without it: the button just isn't offered.
    }
  }, [threadId]);

  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [load]);

  async function act(body: { action: "link"; thread_id: string } | { action: "unlink" }) {
    setBusy(true);
    setError(null);
    try {
      const { ok, data, message } = await requestJson("/api/companion/telegram", body);
      if (!ok) return setError(message);
      setState(data.state as State);
      setLink(typeof data.url === "string" ? { url: data.url, minutes: Number(data.minutes) || 15 } : null);
    } catch {
      setError(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!state?.on) return null;
  return (
    <div className="telegram-link" data-telegram-link>
      {state.linked && state.here ? (
        <p className="small">✈️ {t("{name} texts you on Telegram too.", { name: first })}</p>
      ) : link ? (
        <>
          <a className="button-ghost small" href={link.url} target="_blank" rel="noopener noreferrer" data-track="telegram-open">
            ✈️ {t("Open Telegram and press Start")}
          </a>
          <p className="muted small">{t("The link works for {n} minutes.", { n: link.minutes })}</p>
        </>
      ) : (
        <button type="button" className="secondary small" disabled={busy} onClick={() => void act({ action: "link", thread_id: threadId })} data-track="telegram-link">
          ✈️ {state.linked ? t("Talk with {name} on Telegram", { name: first }) : t("Get {name}'s texts on Telegram", { name: first })}
        </button>
      )}
      {!state.linked && !link && <p className="muted small">{t("Words only there. Your free replies and your plan count the same.")}</p>}
      {state.linked && (
        <button type="button" className="link-button small" disabled={busy} onClick={() => void act({ action: "unlink" })} data-track="telegram-unlink">
          {t("Unlink Telegram")}
        </button>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
