"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import type { DiscordLinkEnd, DiscordLinkState } from "@/lib/discord-app";
import { clientMsg } from "@/lib/i18n/translate";
import { okJson } from "@/lib/ok-json";

/** How the trip to Discord's page ended, in a line. */
const ENDS: Record<DiscordLinkEnd, string> = {
  linked: clientMsg("Linked. {name} is in your Discord messages now."),
  closed: clientMsg("Linked, but Discord didn't deliver our first message. Open the Botchelor app there and say something."),
  expired: clientMsg("That took too long, so nothing was linked. Try again."),
  refused: clientMsg("Nothing was linked."),
  failed: clientMsg("Discord didn't confirm it, so nothing was linked. Try again in a minute."),
};

/**
 * Settings' way to Discord (lib/discord-app.ts, docs/discord-app.md): one button that goes to Discord's own page to add
 * the show's app, and once it's linked, which conversation Discord talks with and the way out. The page renders it only
 * while the app is set up and the person has an account; `back` is how a trip to that page just ended.
 */
export default function DiscordLink({ threadId, first, back }: { threadId: string; first: string; back: DiscordLinkEnd | null }) {
  const t = useT();
  const [state, setState] = useState<DiscordLinkState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // SAFETY: what our own route answers a GET with (lib/discord-app.ts discordLinkState), or null.
      const body = (await fetch(`/api/companion/discord?thread=${encodeURIComponent(threadId)}`).then(okJson)) as DiscordLinkState | null;

      if (body) setState(body);
    } catch {
      // The menu works without it: the button just isn't offered.
    }
  }, [threadId]);

  useEffect(() => {
    void load();

    // Said once: a reload shouldn't open Settings and say it again.
    if (back) window.history.replaceState(window.history.state, "", window.location.pathname);
    // Back from Discord, where /who or /stop may have changed it.
    const again = () => void load();
    window.addEventListener("focus", again);

    return () => window.removeEventListener("focus", again);
  }, [load, back]);

  async function act(body: { action: "link"; thread_id: string } | { action: "unlink" }) {
    setBusy(true);
    setError(null);

    try {
      const { ok, data, message } = await requestJson("/api/companion/discord", body);

      if (!ok) return setError(message);

      // SAFETY: a 200 from our own route, which always sends both (app/api/companion/discord/route.ts).
      const { url, state: now } = data as { url: string | null; state: DiscordLinkState };

      if (url) return window.location.assign(url);

      setState(now);
    } catch {
      setError(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!state?.on) return null;

  return (
    <div className="discord-link" data-discord-link>
      {back && (
        <p className="small" role="status">
          {t(ENDS[back], { name: first })}
        </p>
      )}
      {state.linked && state.here ? (
        <p className="small">🎧 {t("{name} texts you on Discord too.", { name: first })}</p>
      ) : (
        <button type="button" className="secondary small" disabled={busy} onClick={() => void act({ action: "link", thread_id: threadId })} data-track="discord-link">
          🎧 {state.linked ? t("Talk with {name} on Discord", { name: first }) : t("Get {name}'s texts on Discord", { name: first })}
        </button>
      )}
      {!state.linked && (
        <p className="muted small">{t("Discord asks you to add the Botchelor app. Words only there, and {n} replies a day with or without the plan.", { n: state.per_day })}</p>
      )}
      {state.linked && (
        <p className="small">
          {state.open && (
            <a href={state.open} target="_blank" rel="noopener noreferrer" data-track="discord-open">
              {t("Open Discord")}
            </a>
          )}{" "}
          <button type="button" className="link-button small" disabled={busy} onClick={() => void act({ action: "unlink" })} data-track="discord-unlink">
            {t("Unlink Discord")}
          </button>
        </p>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
