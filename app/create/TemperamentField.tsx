"use client";

import { useT } from "@/app/I18nProvider";
import type { CreatorDials } from "@/lib/character-bible";
import type { CharacterExtras } from "@/lib/extras";
import { TEMPERAMENT_KEYS, temperamentOf, type TemperamentKey } from "@/lib/feelings";
import { clientMsg } from "@/lib/i18n/translate";
import type { SetExtras } from "./DetailsStep";

/**
 * Go deeper's temperament (lib/feelings.ts; David, 2026-12-28: "emotional tags and scales, similar to temperatures for
 * LLMs"): five 0-10 sliders for how their feelings run. Only the ones moved are kept (extras.temperament); the rest
 * follow the dials above (temperamentFromDials), else the middle. Hidden like the dials: never on a card.
 */
const SCALES: { key: TemperamentKey; title: string; low: string; high: string }[] = [
  { key: "warmth", title: clientMsg("Warmth"), low: clientMsg("Reserved"), high: clientMsg("Openly warm") },
  { key: "temper", title: clientMsg("Temper"), low: clientMsg("Hard to rile"), high: clientMsg("Flares up fast") },
  { key: "swings", title: clientMsg("Mood swings"), low: clientMsg("Steady"), high: clientMsg("Changeable") },
  { key: "playfulness", title: clientMsg("Playfulness"), low: clientMsg("Earnest"), high: clientMsg("Teasing") },
  { key: "shows_it", title: clientMsg("Shows it"), low: clientMsg("Poker face"), high: clientMsg("Wears it openly") },
];

export default function TemperamentField({ extras, setExtras, who }: { extras: CharacterExtras; setExtras: SetExtras; who: string }) {
  const t = useT();
  const own = extras.temperament ?? {};
  // What each slider shows: their own setting, else what the dials make of it (an unsaved character has no id yet).
  const shown = temperamentOf({ id: "", extras: { dials: extras.dials as CreatorDials | undefined, temperament: own } });
  const set = (key: TemperamentKey, value: number | undefined) => {
    const next = { ...own, [key]: value };
    const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => typeof v === "number"));
    setExtras((p) => ({ ...p, temperament: Object.keys(kept).length ? kept : undefined }));
  };

  return (
    <fieldset className="deeper-group feeling-scales">
      <legend>{t("🌡️ Temperament")}</legend>
      <p className="muted small">
        {t("🔒 Only {who} knows. Like a temperature for their feelings: how warm they run, how fast they flare up and how far one message can swing their mood. They show it in texts and pictures, and never say it. Left alone, it follows the picks above.", { who })}
      </p>
      {SCALES.map((s) => (
        <label key={s.key} className="feeling-scale">
          <span className="small">
            {t(s.title)} <strong>{shown[s.key]}</strong>
          </span>
          <input type="range" name={`temperament_${s.key}`} min={0} max={10} step={1} value={shown[s.key]} onChange={(e) => set(s.key, Number(e.target.value))} />
          <span className="feeling-ends muted small">
            <span>{t(s.low)}</span>
            <span>{t(s.high)}</span>
          </span>
        </label>
      ))}
      {/* The button's place is always there: Chrome lets go of a slider being dragged when anything is added right under its fieldset. */}
      <div>
        {TEMPERAMENT_KEYS.some((k) => typeof own[k] === "number") ? (
          <button type="button" className="button-ghost small" onClick={() => setExtras((p) => ({ ...p, temperament: undefined }))}>
            {t("Back to the picks above")}
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}
