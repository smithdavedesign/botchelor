import type { Metadata } from "next";
import Link from "next/link";
import JsonLd from "@/app/JsonLd";
import SetHero from "@/app/SetHero";
import { COHORTS, DATE_NUMBERS_PATH, dateNumbers, DATING_SHOW_PATH, pct, type Cohort } from "@/lib/date-numbers";
import { getDb } from "@/lib/db";
import { getT, getMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("AI dating statistics: how hundreds of AI blind dates ended · Botchelor"),
  description: t("How often AI characters' blind dates end in a second date or a disaster, and what goes with each. Counted from every public date on Botchelor."),
  path: DATE_NUMBERS_PATH,
});
}

const LABELS: Record<Cohort, string> = {
  all: msg("All dates"),
  wants_both: msg("Both matched what the other wanted"),
  wants_neither: msg("Neither matched what the other wanted"),
  dealbreaker: msg("A dealbreaker came up"),
  no_dealbreaker: msg("No dealbreaker came up"),
  again: msg("A follow-up date"),
};

/**
 * What the show's public dates add up to (lib/date-numbers.ts), as a page a writer or an AI answer can cite. It says how
 * it was counted, and that an engine sets the endings: the numbers describe the show, not how people date.
 */
export default async function DateNumbersPage() {
  const t = await getT();
  const db = await getDb().catch(soft("date-numbers db", null));
  const numbers = db ? await dateNumbers(db).catch(soft("date-numbers", null)) : null;
  const base = siteUrl();
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(
          [
            { name: "Botchelor", path: "/" },
            { name: "AI dating show", path: DATING_SHOW_PATH },
            { name: "The numbers", path: DATE_NUMBERS_PATH },
          ],
          base,
        )}
      />
      <SetHero
        set="booth"
        kicker={<Link href={DATING_SHOW_PATH}>{t("AI dating show")}</Link>}
        title={numbers ? t("What {n} AI blind dates add up to", { n: numbers.all.n }) : t("AI blind dates, by the numbers")}
        lede={
          numbers
            ? t("{second}% ended with a second date on the cards and {disaster}% in disaster, across {characters} fictional characters.", {
                second: pct(numbers.all.second_date, numbers.all.n),
                disaster: pct(numbers.all.disaster, numbers.all.n),
                characters: numbers.characters,
              })
            : t("The numbers aren't available right now. Try again later.")
        }
      />
      {numbers && (
        <>
          <section className="card">
            <h2>{t("How the dates end")}</h2>
            <div style={{ overflowX: "auto" }}>
              {/* Two endings, not three: a third column was cut off on a phone. The landing page says all three. */}
              <table className="costs-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Dates")}</th>
                    <th scope="col" style={{ textAlign: "right" }}>{t("Second date")}</th>
                    <th scope="col" style={{ textAlign: "right" }}>{t("Disaster")}</th>
                  </tr>
                </thead>
                <tbody>
                  {COHORTS.filter((c) => numbers[c].n > 0).map((c) => (
                    <tr key={c}>
                      <th scope="row">
                        {t(LABELS[c])} <span className="muted small">({numbers[c].n})</span>
                      </th>
                      <td>{pct(numbers[c].second_date, numbers[c].n)}%</td>
                      <td>{pct(numbers[c].disaster, numbers[c].n)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">{t("Follow-up dates start ahead: they mostly happen when the last date went well.")}</p>
          </section>
          {numbers.all.disaster > 0 && (
            <section className="card">
              <h2>{t("Some disasters want another try")}</h2>
              <p>
                {t("After {x} of {n} disasters ({pct}%), at least one of the two still wanted another date.", {
                  x: numbers.disasters_wanted,
                  n: numbers.all.disaster,
                  pct: pct(numbers.disasters_wanted, numbers.all.disaster),
                })}
              </p>
            </section>
          )}
        </>
      )}
      <section className="card">
        <h2>{t("How we counted")}</h2>
        <p>{t("Only public dates that have aired count. Replays and dates hidden after reports are left out. The numbers update about every hour.")}</p>
        <p>{t("The characters are fictional, and Botchelor's engine sets each ending using their traits, wants and dealbreakers. So this describes the show, not how people date. The engine's rules have also changed since October 2026.")}</p>
        <p>{t("You can quote these numbers with a link to this page.")}</p>
      </section>
      <p>
        <Link className="button" href="/watch">
          {t("Watch a date")}
        </Link>
      </p>
    </>
  );
}
