import { SHIP_NAME_MAX } from "@/lib/ship-names";
import { english, type T } from "@/lib/i18n/translate";

/**
 * The ship name generator's two names. A plain GET form to /ship (app/ship/route.ts), which redirects to the
 * result's own address, so it works without JavaScript and every result is a link. Prefilled on a result page, where
 * it's `secondary` (outlined): the page's one filled button is the blind date.
 */
export default function ShipForm({ a = "", b = "", submit = "Make ship names", secondary = false, t = english }: { a?: string; b?: string; submit?: string; secondary?: boolean; t?: T }) {
  return (
    <form action="/ship" method="get" className="ship-form">
      <label>
        {t("First name")}
        <input type="text" name="a" required maxLength={SHIP_NAME_MAX} autoComplete="off" spellCheck={false} placeholder={t("e.g. Juniper")} defaultValue={a} />
      </label>
      <span className="ship-x" aria-hidden="true">
        ×
      </span>
      <label>
        {t("Second name")}
        <input type="text" name="b" required maxLength={SHIP_NAME_MAX} autoComplete="off" spellCheck={false} placeholder={t("e.g. Dex")} defaultValue={b} />
      </label>
      <button type="submit" className={secondary ? "secondary" : undefined}>
        {submit}
      </button>
    </form>
  );
}
