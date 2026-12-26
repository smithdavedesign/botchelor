import Link from "next/link";
import { COMPANION_EXTRAS, COMPANION_FAIR_USE_PER_MONTH, COMPANION_TRIAL_DAYS } from "@/lib/companion-shared";
import { planLink, planPrice } from "@/lib/paid-plans";
import type { T } from "@/lib/i18n/translate";
import { NotInStoreApp } from "@/app/StoreApp";

/**
 * The Companion Plan, said on the companions' own page (2026-11-28 design audit, item 2: the main paid product's page
 * named it in half a sentence, and only once its link was set). A night band under the list's header: the price, what it
 * adds, and a quiet outline button to its page (app/companion/plan), which takes the payment or says it isn't on sale
 * yet. Quiet: "Talk to …" above it is the page's one loud button, and on wide screens the band shares its first screen.
 */
export default function PlanBand({ t, lang }: { t: T; lang: string }) {
  const onSale = planLink("companion") !== null;
  const price = planPrice("companion").replace(/ a month$/, ` ${t("a month")}`);
  return (
    <NotInStoreApp>
    <aside className="companion-plan-band" aria-labelledby="companion-plan-band-head" data-track-area="companion-plan-band">
      <div>
        <p className="kicker">{onSale ? price : t("Not on sale yet.")}</p>
        <h2 id="companion-plan-band-head">{t("The Companion Plan")}</h2>
        <p className="money-pitch">{t("Be the one they text back.")}</p>
        {/* The free trial, said where the plan is (2026-12-09 site audit, item 1). */}
        {onSale && COMPANION_TRIAL_DAYS > 0 && <p className="money-trial">{t("Starts with a {n}-day free trial", { n: COMPANION_TRIAL_DAYS })}</p>}
        <ul>
          <li>{t("No daily limit on companion replies (fair use: {n} a month)", { n: COMPANION_FAIR_USE_PER_MONTH.toLocaleString(lang) })}</li>
          <li>{t("{n} voice notes a month in their own voices", { n: COMPANION_EXTRAS.voice.included })}</li>
          <li>{t("{n} pictures of the moment a month", { n: COMPANION_EXTRAS.picture.included })}</li>
          <li>{t("Cancel any time: it runs to the end of the month you paid for")}</li>
        </ul>
      </div>
      <Link className="button-ghost" href="/companion/plan" data-track="companion-plan-band">
        {t("See the plan")}
      </Link>
    </aside>
    </NotInStoreApp>
  );
}
