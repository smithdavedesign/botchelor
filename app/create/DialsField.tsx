"use client";

import { useT } from "@/app/I18nProvider";
import { DIAL_TEXT_MAX, type CreatorDials } from "@/lib/character-bible";
import type { CharacterExtras } from "@/lib/extras";
import { clientMsg } from "@/lib/i18n/translate";
import type { SetExtras } from "./DetailsStep";

/**
 * Go deeper's dials (docs/PRDs/lifelike-characters.md, phase 3b): how a character handles the truth, conflict and
 * getting close. Five picks and two lines, all optional; they shape its dates, texts and After Dark nights once all five
 * picks are set (lib/character-bible.ts dialsOf), and they're never shown on a card (David, 2026-12-09).
 */
const GROUPS = [
  {
    key: "directness",
    title: clientMsg("When they have something hard to say"),
    options: [
      { id: "blunt", label: clientMsg("Says it straight out") },
      { id: "plain", label: clientMsg("Says it kindly but clearly") },
      { id: "polite", label: clientMsg("Says something nice first") },
      { id: "hints", label: clientMsg("Drops hints") },
    ],
  },
  {
    key: "honesty",
    title: clientMsg("How they tell the truth"),
    options: [
      { id: "truthful", label: clientMsg("As it was, even if it looks bad") },
      { id: "spins", label: clientMsg("The version that flatters them") },
      { id: "white_lies", label: clientMsg("Small kind lies") },
      { id: "lies_when_cornered", label: clientMsg("Honest until cornered") },
    ],
  },
  {
    key: "conflict",
    title: clientMsg("When it gets tense"),
    options: [
      { id: "fights", label: clientMsg("Argues it out") },
      { id: "freezes", label: clientMsg("Goes quiet") },
      { id: "jokes", label: clientMsg("Makes a joke") },
      { id: "leaves", label: clientMsg("Changes the subject or leaves") },
    ],
  },
  {
    key: "attachment",
    title: clientMsg("How fast they fall"),
    options: [
      { id: "slow", label: clientMsg("Slowly") },
      { id: "steady", label: clientMsg("Steadily") },
      { id: "fast", label: clientMsg("Fast") },
    ],
  },
  {
    key: "when_hurt",
    title: clientMsg("When they're hurt"),
    options: [
      { id: "sulks", label: clientMsg("Sulks") },
      { id: "goes_cold", label: clientMsg("Goes polite and cold") },
      { id: "overexplains", label: clientMsg("Explains too much") },
      { id: "lashes_out", label: clientMsg("Snaps back") },
    ],
  },
] as const;

/** `who`: their first name, or "" while they have none. */
export default function DialsField({ extras, setExtras, who }: { extras: CharacterExtras; setExtras: SetExtras; who: string }) {
  const t = useT();
  const dials = extras.dials ?? {};
  const set = (next: CreatorDials) => {
    const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as CreatorDials;
    setExtras((p) => ({ ...p, dials: Object.keys(kept).length ? kept : undefined }));
  };
  const picked = GROUPS.filter((g) => dials[g.key]).length;

  return (
    <fieldset className="deeper-group dials">
      <legend>{t("🧭 How they handle things")}</legend>
      <p className="muted small">
        {who
          ? t("🔒 Only {who} knows. How they handle the truth, a fight and falling for someone: they show it on dates and in texts, and never say it. Used once all five are picked ({n} of 5).", { who, n: picked })
          : t("🔒 Only they know. How they handle the truth, a fight and falling for someone: they show it on dates and in texts, and never say it. Used once all five are picked ({n} of 5).", { n: picked })}
      </p>
      {GROUPS.map((g) => (
        <div key={g.key} className="dials-row">
          <p className="small">{t(g.title)}</p>
          <ul className="chips">
            {g.options.map((o) => {
              const on = dials[g.key] === o.id;

              return (
                <li key={o.id}>
                  <button
                    type="button"
                    name={`dial_${g.key}_${o.id}`}
                    className={on ? "chip chip-on" : "chip"}
                    aria-pressed={on}
                    onClick={() => set({ ...dials, [g.key]: on ? undefined : o.id })}
                  >
                    {t(o.label)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <label className="dials-text">
        <span className="small">{t("What they play down or lie about")}</span>
        <input
          type="text"
          name="dial_hides"
          maxLength={DIAL_TEXT_MAX}
          placeholder={t("e.g. That the bakery barely breaks even")}
          value={dials.hides ?? ""}
          onChange={(e) => set({ ...dials, hides: e.target.value || undefined })}
        />
      </label>
      <label className="dials-text">
        <span className="small">{t("What gets the truth out of them")}</span>
        <input
          type="text"
          name="dial_unlock"
          maxLength={DIAL_TEXT_MAX}
          placeholder={t("e.g. Being asked twice, kindly")}
          value={dials.unlock ?? ""}
          onChange={(e) => set({ ...dials, unlock: e.target.value || undefined })}
        />
      </label>
    </fieldset>
  );
}
