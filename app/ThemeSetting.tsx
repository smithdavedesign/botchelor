"use client";

import { NotInStoreApp } from "@/app/StoreApp";
import { useState } from "react";
import { applyTheme, THEME_LABELS, THEMES, type Theme } from "@/lib/theme";
import { useT } from "@/app/I18nProvider";

/**
 * Appearance, on /account (docs/brand.md, Themes): Light, Dark or System. The design system keeps the theme setting
 * here, not in the header, which holds five kinds of thing and no more. A pick applies at once and is kept in a
 * cookie (lib/theme.ts) so every later page is painted right from the server.
 */
export default function ThemeSetting({ initial }: { initial: Theme }) {
  const t = useT();
  const [theme, setTheme] = useState<Theme>(initial);
  const pick = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };
  return (
    <section className="card" id="appearance" aria-labelledby="appearance-head">
      <h2 id="appearance-head">{t("Appearance")}</h2>
      <NotInStoreApp>
        <p className="muted small">{t("Light or dark for the show. After Dark is always night.")}</p>
      </NotInStoreApp>
      <fieldset className="theme-picker">
        <legend className="sr-only">{t("Theme")}</legend>
        {THEMES.map((th) => (
          <label key={th} className="theme-option">
            <input type="radio" name="theme" value={th} checked={theme === th} onChange={() => pick(th)} />
            <span>
              {t(THEME_LABELS[th])}
              {th === "system" && <span className="muted small"> {t("(follows your device)")}</span>}
            </span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}
