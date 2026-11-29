"use client";

import { useState, type KeyboardEvent } from "react";
import { crisisFrom } from "@/app/CrisisNotice";
import { useT } from "@/app/I18nProvider";
import type { CrisisResources } from "@/lib/crisis";
import { SHEET_FIELD_MAX, type Sheet } from "@/lib/scene-sheet";
import type { StageKit } from "./Story";

/**
 * A scene's continuity sheet, "Where things stand" (lib/scene-sheet.ts): a fold of a few lines, as they're kept after
 * every reply so nothing in the scene appears or changes without the story saying so. Each line is the person's to
 * correct, and the next reply is told the corrected one. Asked for each time the fold is opened (it changes with every
 * reply), never before. The same fold in the show's companion and in After Dark's Step in; which lines it has and what
 * they're called is each page's (`fields`, `labels`), and so are its classes and data attributes (`kit`).
 *
 * `path`: GET answers `{ tracker }` (the sheet, or null with nothing noted), PUT `{ [field]: text }` answers the same;
 * a refusal that paused the scene comes back with the crisis resources (`onCrisis`), and `onBody` sees every answer
 * (each page takes its own state from it). `live`: the scene can still be written; otherwise the sheet is only read.
 *
 * No <form> in here: it may sit inside a page's own form, and a form inside a form isn't one. Save is a plain button,
 * and Enter in a line's box is that line's, never the page's.
 */
export default function SheetFold<F extends string>({
  kit,
  path,
  fields,
  labels,
  live,
  onCrisis,
  onBody,
}: {
  kit: StageKit;
  path: string;
  fields: readonly F[];
  labels: Record<F, string>;
  live: boolean;
  onCrisis?: (c: CrisisResources) => void;
  onBody?: (body: Record<string, unknown>) => void;
}) {
  const t = useT();
  // undefined: not asked for yet; null: nothing noted.
  const [sheet, setSheet] = useState<Sheet<F> | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ field: F; text: string } | null>(null);
  const c = kit.cls;

  async function load() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path);
      const d = (await res.json().catch(() => null)) as { tracker?: Sheet<F> | null } | null;
      if (res.ok && d) setSheet(d.tracker ?? null);
      else setError(t("That didn't load. Close this and open it again."));
    } catch {
      setError(t("That didn't load. Check your connection."));
    } finally {
      setBusy(false);
    }
  }

  /** One line corrected (an empty one clears it): what comes back is the sheet as it now stands. */
  async function save() {
    if (!editing || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ [editing.field]: editing.text }) });
      const d = (await res.json().catch(() => null)) as ({ tracker?: Sheet<F> | null; message?: string } & Record<string, unknown>) | null;
      if (d) onBody?.(d);
      const help = crisisFrom(d);
      if (help) {
        onCrisis?.(help);
        setError(help.message);
        // Nothing they wrote was kept, so it doesn't stay in the box either.
        setEditing(null);
        return;
      }
      if (!res.ok || !d) {
        setError(d?.message ?? t("That didn't go through. Try again in a moment."));
        return;
      }
      setSheet(d.tracker ?? null);
      setEditing(null);
    } catch {
      setError(t("That didn't go through. Check your connection."));
    } finally {
      setBusy(false);
    }
  }

  /** Enter in a line's box saves that line, and never sends the page's form. */
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setEditing(null);
    }
  };

  const now = sheet ?? null;
  return (
    <details
      className={`${c}-memory ${c}-tracker`}
      {...({ [`data-${kit.data}-tracker`]: sheet === undefined ? "closed" : sheet ? "noted" : "empty" } as Record<`data-${string}`, string>)}
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
        else setEditing(null);
      }}
    >
      <summary>🧭 {t("Where things stand")}</summary>
      <div className={`${c}-memory-body`}>
        {sheet === undefined && !error && <p className="muted small">{t("Loading…")}</p>}
        {sheet !== undefined && (
          <>
            <p className={`muted small ${c}-memory-intro`}>
              {t("Kept so the scene stays consistent.")} {live ? t("Correct anything that's wrong.") : t("It was kept as the scene went.")}
            </p>
            {sheet === null && <p className="muted small">{t("Nothing noted yet. It fills in after the first reply.")}</p>}
            {(sheet !== null || live) && (
              <ul className={`${c}-facts`}>
                {fields.map((f) => (
                  <li key={f} data-tracker-line={f}>
                    {editing?.field === f ? (
                      <span className={`${c}-fact-edit`} role="group" aria-label={t("Correct: {line}", { line: labels[f] })}>
                        <label className="muted small" htmlFor={`${c}-tracker-${f}`}>
                          {labels[f]}
                        </label>
                        <input
                          id={`${c}-tracker-${f}`}
                          value={editing.text}
                          maxLength={SHEET_FIELD_MAX}
                          autoFocus
                          autoComplete="off"
                          onChange={(e) => setEditing({ field: f, text: e.target.value })}
                          onKeyDown={onKey}
                        />
                        <button type="button" className="button-ghost small" disabled={busy} onClick={() => void save()} data-tracker-save>
                          {t("Save")}
                        </button>
                        <button type="button" className="button-ghost small" onClick={() => setEditing(null)}>
                          {t("Cancel")}
                        </button>
                      </span>
                    ) : (
                      <>
                        <span className={`${c}-fact-text`}>
                          <span className="muted small">{labels[f]}: </span>
                          {now?.[f] || <span className="muted">{t("not noted")}</span>}
                        </span>
                        {live && (
                          <span className={`${c}-fact-tools`}>
                            <button type="button" className="button-ghost small" disabled={busy} onClick={() => setEditing({ field: f, text: now?.[f] ?? "" })} aria-label={t("Change: {line}", { line: labels[f] })} data-tracker-change>
                              {t("Change")}
                            </button>
                          </span>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
