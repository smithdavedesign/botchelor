import { CHEMISTRY_RESULT_PATH, SHEET_LIMITS, TYPED_IN } from "@/lib/chemistry-test";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import type { PageWords } from "@/lib/i18n/words";

/**
 * The ship compatibility test's quick form: two names and nothing else, the love-calculator way in (lib/true-love.ts
 * reads them). A plain GET form to the result, like the full one (ChemistryForm), so it works without JavaScript and
 * every result is a link. Laid out as the ship name generator's two names are (globals.css .ship-form).
 */
export default function NamesForm({ words: { t, locale, to }, a = "", b = "" }: { words: PageWords; a?: string; b?: string }) {
  return (
    <form action={to(CHEMISTRY_RESULT_PATH)} method="get" className="ship-form chem-names">
      <label>
        {t("First name")}
        <input type="text" name="a_name" required maxLength={SHEET_LIMITS.name} autoComplete="off" spellCheck={false} placeholder={t("e.g. Juniper")} defaultValue={a} />
      </label>
      <span className="ship-x" aria-hidden="true">
        ×
      </span>
      <label>
        {t("Second name")}
        <input type="text" name="b_name" required maxLength={SHEET_LIMITS.name} autoComplete="off" spellCheck={false} placeholder={t("e.g. Dex")} defaultValue={b} />
      </label>
      {locale !== DEFAULT_LOCALE && <input type="hidden" name={TYPED_IN} value={locale} />}
      <button type="submit">{t("Test them")}</button>
    </form>
  );
}
