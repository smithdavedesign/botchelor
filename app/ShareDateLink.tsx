"use client";

import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/**
 * "Share a date link" for one of your characters (lib/date-invites.ts): whoever opens it can make a character and is
 * matched with yours, the date agreed. The phone's share sheet where there is one, else the link is copied.
 */
export default function ShareDateLink({ characterId, first }: { characterId: string; first: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/date-links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ character_id: characterId }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; accepted?: number; message?: string };
      if (!res.ok || !body.url) {
        setNote(body.message ?? t("That didn't work; try again in a moment."));
        return;
      }
      setUrl(body.url);
      const text = `${first} wants to go on a blind date. Send your OC:`;
      const taken = body.accepted ? ` ${body.accepted === 1 ? "1 date" : `${body.accepted} dates`} from it so far.` : "";
      if (typeof navigator.share === "function") {
        await navigator.share({ title: t("A blind date with {first}", { first }), text, url: body.url }).catch(() => {});
        setNote(t("Shared.{taken}", { taken }));
      } else {
        await navigator.clipboard.writeText(body.url);
        setNote(t("Link copied: post it anywhere. Whoever takes it is matched with {first}, the date agreed.{taken}", { first, taken }));
      }
    } catch {
      setNote(url ? t("Copy it: {url}", { url }) : t("That didn't work; try again in a moment."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card invite-row share-date-link" aria-label={t("A date link for {first}", { first })}>
      <span className="invite-row-icon" aria-hidden="true">
        💌
      </span>
      <div className="invite-row-text">
        <strong>{fillNodes(t("A date link for {first}"), { first })}</strong>
        <span className="muted small">{fillNodes(t("Anyone with it can make a character and match with {first} in one click."), { first })}</span>
        {note && (
          <span className="muted small" role="status">
            {note}
          </span>
        )}
        {url && <span className="share-date-url small">{url}</span>}
      </div>
      <button type="button" className="secondary small" onClick={() => void share()} disabled={busy} data-track="share-date-link" data-share="share-date-link">
        {busy ? "…" : t("Share it")}
      </button>
    </section>
  );
}
