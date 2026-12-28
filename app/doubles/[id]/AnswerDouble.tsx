"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { refusedBy, type Refused } from "@/app/request";

/** Accept books both tables (yours spends one of your dates); decline says not this time. */
export default function AnswerDouble({ id }: { id: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refused | null>(null);
  const [done, setDone] = useState<{ declined?: boolean; episode_b?: string } | null>(null);

  async function answer(action: "accept" | "decline") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/doubles/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await res.json().catch(() => ({}))) as { episode_b?: string };
      if (!res.ok) setError(refusedBy(body, t));
      else setDone(action === "decline" ? { declined: true } : { episode_b: body.episode_b });
    } catch {
      setError(refusedBy({}, t));
    } finally {
      setBusy(false);
    }
  }

  if (done?.declined) return <p className="muted">{t("Declined — the other couple hears, and nothing was spent.")}</p>;
  if (done?.episode_b) {
    return (
      <p>
        {fillNodes(t("Booked! Both tables are being written — {link}."), { link: <Link href={`/episodes/${done.episode_b}`}>{t("watch your couple's date")}</Link> })}
      </p>
    );
  }
  return (
    <p className="row-actions">
      <button type="button" className="primary" onClick={() => void answer("accept")} disabled={busy}>
        {busy ? t("Booking…") : t("Accept — book both tables")}
      </button>
      <button type="button" onClick={() => void answer("decline")} disabled={busy}>
        {t("Not this time")}
      </button>
      <span className="muted"> {t("Accepting spends one of your dates; theirs spends theirs.")}</span>
      {error && (
        <span className="thread-action-error" role="alert">
          {error.text} {error.link && <Link href={error.link.href}>{error.link.label}</Link>}
        </span>
      )}
    </p>
  );
}
