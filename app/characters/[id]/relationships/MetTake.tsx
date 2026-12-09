"use client";

import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/**
 * "What did you think of them?" for someone your character met at a group night without dating (the web's
 * remember_meeting): one line, private to you, carried into a later first date with them.
 */
export default function MetTake({ characterId, aboutId, aboutName, initial }: { characterId: string; aboutId: string; aboutName: string; initial: string | null }) {
  const t = useT();
  const [note, setNote] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}/met-notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ about: aboutId, note }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) setError(body.message ?? t("That didn't save; try again in a moment."));
      else setSaved(note.trim());
    } catch {
      setError(t("That didn't save; try again in a moment."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="met-take"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label>
        <span className="small">{fillNodes(t("What did you think of {aboutName}? (private to you)"), { aboutName })}</span>
        <input type="text" value={note} maxLength={160} onChange={(e) => setNote(e.target.value)} placeholder={t("Funny, sharp, worth a real date…")} />
      </label>
      <button type="submit" className="small" disabled={busy || !note.trim() || note.trim() === saved}>
        {busy ? t("Saving…") : saved ? t("Update") : t("Remember")}
      </button>
      {saved && !busy && note.trim() === saved && <span className="muted small"> {t("Saved: it rides into a first date with them.")}</span>}
      {error && (
        <span className="thread-action-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
