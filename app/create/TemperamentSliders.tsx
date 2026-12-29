"use client";

import { fillNodes } from "@/app/fillNodes";
import { useWords } from "@/app/I18nProvider";
import type { SoulSignals } from "@/lib/engine";
import { msg } from "@/lib/i18n/translate";
import { labelIn } from "@/lib/i18n/words";
import { describeTemperament, TEMPERAMENT_AXES } from "@/lib/temperament";

export type TemperamentSource = "set" | "soul" | "sheet";

const SOURCE_NOTE: Record<TemperamentSource, string> = {
  set: msg("Set by you (or trained from a look or image)."),
  soul: msg("Read from their soul's words. Move a slider to set it yourself."),
  sheet: msg("Read from their traits and voice — change those and it follows. Move a slider to set it yourself."),
};

/**
 * The temperament the engine decides their dates with (lib/temperament.ts): four private dials. They start where
 * the character's own words put them, and moving one sets them explicitly. Private, like the soul.
 */
export default function TemperamentSliders({
  value,
  source,
  onChange,
  onReset,
}: {
  value: SoulSignals;
  source: TemperamentSource;
  onChange: (next: SoulSignals) => void;
  onReset: (() => void) | null;
}) {
  const said = useWords();
  const { t } = said;

  return (
    <fieldset className="temperament">
      <legend className="wizard-legend">{t("How they are on a date")}</legend>
      <p className="muted small">
        {fillNodes(t("How the engine reads them on a date — it changes how dates tend to go, never one particular ending. Private: nobody else sees it. Right now: {temperament}."), {
          temperament: <strong>{describeTemperament(value, said)}</strong>,
        })}
      </p>
      {TEMPERAMENT_AXES.map((a) => (
        <label key={a.key} className="temperament-row">
          <span className="temperament-label">{labelIn(t, a)}</span>
          <span className="temperament-end muted small">{labelIn(t, a.low)}</span>
          <input
            type="range"
            name={`temperament_${a.key}`}
            min={0}
            max={100}
            step={5}
            value={Math.round(value[a.key] * 100)}
            aria-valuetext={t("{n} of 100", { n: Math.round(value[a.key] * 100) })}
            onChange={(e) => onChange({ ...value, [a.key]: Number(e.target.value) / 100 })}
          />
          <span className="temperament-end muted small">{labelIn(t, a.high)}</span>
        </label>
      ))}
      <p className="muted small">
        {t(SOURCE_NOTE[source])}{" "}
        {onReset && (
          <button type="button" className="link-button" onClick={onReset}>
            {t("Let their words decide again")}
          </button>
        )}
      </p>
    </fieldset>
  );
}
