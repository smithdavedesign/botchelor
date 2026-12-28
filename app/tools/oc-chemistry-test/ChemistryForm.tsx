import { CHEMISTRY_RESULT_PATH, fieldParam, SHEET_LIMITS, SIDES, TYPED_IN, type ChemistryForm as Values, type Side } from "@/lib/chemistry-test";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { msg } from "@/lib/i18n/translate";
import type { PageWords } from "@/lib/i18n/words";

/**
 * Each side's words. The examples read as examples (2026-11-22: grey words in every box looked like answers already
 * given): each field's starts "e.g." in italics (globals.css .chem-form ::placeholder, as /create's wizard does), and the
 * three traits share one "e.g." line under their heading, since three to a row leaves no room for one in each box.
 */
const SIDE_WORDS: Record<Side, { who: string; threeTraits: string; name: string; traits: string; want: string; dealbreaker: string }> = {
  a: {
    who: msg("First character"),
    threeTraits: msg("First character's three traits"),
    name: msg("e.g. Juniper"),
    traits: msg("e.g. curious, warm, dry-witted"),
    want: msg("e.g. Someone who gets lost on purpose"),
    dealbreaker: msg("e.g. People who are always on their phone"),
  },
  b: {
    who: msg("Second character"),
    threeTraits: msg("Second character's three traits"),
    name: msg("e.g. Dex"),
    traits: msg("e.g. restless, funny, loyal"),
    want: msg("e.g. Someone curious enough to keep up"),
    dealbreaker: msg("e.g. Cynics"),
  },
};

/**
 * The OC chemistry test's two characters, each with /create's fields and limits (lib/chemistry-test.ts SHEET_LIMITS).
 * A plain GET form to the result, so it works without JavaScript and every result is a link. Filled in again on a
 * result page. `typed` is the language the test reads the boxes in, the page's unless they hold words from another.
 */
export default function ChemistryForm({
  words: { t, locale, to },
  values = {},
  typed = locale,
  again = false,
}: {
  words: PageWords;
  values?: Values;
  typed?: Locale;
  again?: boolean;
}) {
  return (
    <form action={to(CHEMISTRY_RESULT_PATH)} method="get" className="chem-form">
      {SIDES.map((side) => {
        const said = SIDE_WORDS[side];

        const input = (field: "name" | "want" | "dealbreaker") => (
          <input
            type="text"
            name={fieldParam(side, field)}
            required
            maxLength={SHEET_LIMITS[field]}
            autoComplete="off"
            placeholder={t(said[field])}
            defaultValue={values[fieldParam(side, field)] ?? ""}
          />
        );

        return (
          <fieldset key={side} className="chem-side">
            <legend>{t(said.who)}</legend>
            <label>
              {t("Name")}
              {input("name")}
            </label>
            <div className="chem-traits" role="group" aria-label={t(said.threeTraits)}>
              <span>{t("Three traits")}</span>
              <small className="muted chem-eg" id={`chem-eg-${side}`}>
                {t(said.traits)}
              </small>
              {([1, 2, 3] as const).map((i) => (
                <input
                  key={i}
                  type="text"
                  name={fieldParam(side, `trait${i}`)}
                  required
                  maxLength={SHEET_LIMITS[`trait${i}`]}
                  autoComplete="off"
                  aria-label={t("Trait {n}", { n: i })}
                  aria-describedby={`chem-eg-${side}`}
                  defaultValue={values[fieldParam(side, `trait${i}`)] ?? ""}
                />
              ))}
            </div>
            <label>
              {t("What they want from a date")}
              {input("want")}
            </label>
            <label>
              {t("Their dealbreaker")}
              {input("dealbreaker")}
            </label>
          </fieldset>
        );
      })}
      {typed !== DEFAULT_LOCALE && <input type="hidden" name={TYPED_IN} value={typed} />}
      <button type="submit">{again ? t("Test again") : t("Test their chemistry")}</button>
    </form>
  );
}
