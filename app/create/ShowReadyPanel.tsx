"use client";

import { fillNodes } from "@/app/fillNodes";
import { useWords } from "@/app/I18nProvider";
import type { CharacterExtras } from "@/lib/extras";
import { rowIn } from "@/lib/i18n/words";
import { moveTitle, SHOW_FIELDS, showReadiness, type ShowField, type ShowMoveId } from "@/lib/show-ready";
import type { SetExtras } from "./DetailsStep";

/**
 * "Ready for the show" on the builder's review (lib/show-ready.ts): which of the show's format moves this character
 * can already carry, and the one or two details that would unlock more, each a jump back to where it's filled in.
 * Optional and never blocking: a character with none of it still dates and still gets cast.
 */
export default function ShowReadyPanel({
  extras,
  setExtras,
  name,
  jump,
}: {
  extras: CharacterExtras;
  setExtras: SetExtras;
  name: string;
  jump: (to: "voice" | "details") => void;
}) {
  const { t, locale } = useWords();
  const r = showReadiness(extras);
  const who = name.trim();
  const asks = r.asks.filter((f): f is Exclude<ShowField, "villain_ok"> => f !== "villain_ok").slice(0, 3);
  const titles = (moves: readonly ShowMoveId[]) => rowIn(locale, moves.map((id) => t(moveTitle(id))));
  const unlockedBy = (f: ShowField) => titles(r.unlock.filter((u) => u.missing.includes(f)).map((u) => u.move));
  return (
    <section className="card show-ready" aria-labelledby="show-ready-title">
      <h3 id="show-ready-title">
        <span aria-hidden>🎬 </span>
        {t("Ready for the show")} <span className="badge">{r.score}%</span>
      </h3>
      <span className="meter-track" role="meter" aria-label={t("Ready for the show")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.score}>
        <span className="meter-fill" style={{ width: `${r.score}%` }} />
      </span>
      {r.ready.length > 0 && (
        <p className="small">
          {who ? t("{name} can already carry: {moves}.", { name: who, moves: titles(r.ready) }) : t("They can already carry: {moves}.", { moves: titles(r.ready) })}
        </p>
      )}
      {asks.length > 0 && (
        <ul className="list small">
          {asks.map((f) => {
            const { label, step, ask } = SHOW_FIELDS[f];
            return (
              <li key={f} className="muted">
                {fillNodes(t(ask, { moves: unlockedBy(f) }), {
                  add: (
                    <button type="button" className="link-button" onClick={() => jump(step)}>
                      {t("Add “{detail}”", { detail: t(label) })}
                    </button>
                  ),
                })}
              </li>
            );
          })}
        </ul>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={extras.villain_ok === true}
          onChange={(e) => setExtras((p) => ({ ...p, villain_ok: e.target.checked ? true : undefined }))}
        />
        <span>
          {who ? t("Happy for the show to make {name} a season's villain.", { name: who }) : t("Happy for the show to make them a season's villain.")}{" "}
          <span className="muted small">{t("Only ever from their real record (who they clash with on dates), never invented. Off by default.")}</span>
        </span>
      </label>
    </section>
  );
}
