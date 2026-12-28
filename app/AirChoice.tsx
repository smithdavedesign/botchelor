"use client";
import { useT } from "@/app/I18nProvider";

/**
 * Where a date goes once it's filmed, said before the date is spent (2026-11-22 audit): on the show for anyone to watch
 * by default (David's call: dates air), or private with one tick. Until now only the builder's review said so, in small
 * print. Ticked, the booking sends `visibility: "private"` (app/api/episodes: a private date never airs and stays out of
 * every public count); either way its host can change it later on the date's own page. `linkOnly`: one of the two is a
 * private character, so left alone the date is unlisted (lib/rules.ts dateVisibility).
 */
export default function AirChoice({ keepPrivate, linkOnly = false, onChange, disabled = false }: { keepPrivate: boolean; linkOnly?: boolean; onChange: (keep: boolean) => void; disabled?: boolean }) {
  const t = useT();
  const airs = linkOnly ? t("🔗 Only people with the link can watch it.") : t("📺 It airs on the show: anyone can watch it.");

  return (
    <div className="air-choice" data-air={keepPrivate ? "private" : linkOnly ? "unlisted" : "public"}>
      <p className="small air-choice-note" aria-live="polite">
        {keepPrivate ? t("🔒 Private: only you can watch it, and it stays off the air.") : airs}
      </p>
      <label className="check small air-choice-toggle">
        <input type="checkbox" checked={keepPrivate} disabled={disabled} onChange={(e) => onChange(e.target.checked)} data-track="date-keep-private" />
        {t("Keep it private")}
      </label>
    </div>
  );
}
