"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { trackConversion } from "@/app/conversion";
import { useT } from "@/app/I18nProvider";
import { refusedBy, type Refused } from "@/app/request";

/** Pick which of your characters takes the date; the match is made with the date agreed, then on to their thread. */
export default function AcceptDateLink({ code, first, characters }: { code: string; first: string; characters: { id: string; name: string }[] }) {
  const t = useT();
  const router = useRouter();
  const [pick, setPick] = useState(characters[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refused | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/date-links/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ character_id: pick }),
      });
      const body = (await res.json().catch(() => ({}))) as { thread?: string };
      if (!res.ok || !body.thread) {
        setError(refusedBy(body, t));
        setBusy(false);
        return;
      }
      // A date agreed through a creator's link is a date started, for the funnel and its by-source table.
      trackConversion("date_started", { mode: "date_link" });
      router.push(body.thread);
    } catch {
      setError(refusedBy({}, t));
      setBusy(false);
    }
  }

  return (
    <form
      className="date-link-accept"
      onSubmit={(e) => {
        e.preventDefault();
        void accept();
      }}
    >
      {characters.length > 1 && (
        <label>
          <span className="small">{t("Who goes on the date?")}</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="submit" className="primary" disabled={busy || !pick}>
        {busy ? t("Matching…") : (characters.length === 1 ? t("💘 Go on a date with {first} as {x}", { first, x: characters[0].name.split(/\s+/)[0] }) : t("💘 Go on a date with {first}", { first }))}
      </button>
      {error && (
        <p className="thread-action-error" role="alert">
          {error.text} {error.link && <Link href={error.link.href}>{error.link.label}</Link>}
        </p>
      )}
    </form>
  );
}
