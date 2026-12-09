import type { Metadata } from "next";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { weekRecapOn } from "@/lib/week-recap";
import { loadLatestWeek, weekMetadata } from "./load";
import WeekRecapView from "./WeekRecapView";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  if (!weekRecapOn()) notFound();
  const found = await loadLatestWeek();
  // Nothing to show yet: the page says so, and stays out of search until there is.
  if (!found) return { title: t("The week in review · Botchelor"), robots: { index: false, follow: true } };
  return weekMetadata(found.recap, "/week", found.dates.map((d) => `${d.date.names[0]} × ${d.date.names[1]}`), await getMetaT());
}

/** The newest week in review (lib/week-recap.ts), or, before the first one, where to watch in the meantime. */
export default async function WeekPage() {
  if (!weekRecapOn()) notFound();
  const [found, t, locale] = await Promise.all([loadLatestWeek(), getT(), getLocale()]);
  if (!found) {
    return (
      <article className="week-recap week-recap-empty" data-week-recap="none">
        <header className="week-recap-head">
          {/* i18n-ok: the show's name */}
          <p className="kicker">Botchelor</p>
          <h1>{t("The week in review")}</h1>
          <p className="lede">{t("The first recap lands Sunday: the week's best dates in about a minute, and how each one ended.")}</p>
        </header>
        <p>
          <Link className="button" href="/watch">
            {t("Watch the dates")}
          </Link>
        </p>
      </article>
    );
  }
  return <WeekRecapView {...found} t={t} locale={locale} />;
}
