import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import { awardsNight, type AwardsNight } from "@/lib/awards-night";
import { getDb } from "@/lib/db";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { shortName } from "@/lib/names";
import { RATING_CATEGORIES } from "@/lib/rules";
import { pageMetadata } from "@/lib/seo";
import { sharedStale } from "@/lib/shared-cache";

// Dynamic since its words follow the visitor's language (docs/i18n.md); a held night is kept a minute in memory.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ year: string }> };

const yearOf = (raw: string): number | null => (/^\d{4}$/.test(raw) ? Number(raw) : null);

/** A held night, kept a minute (lib/shared-cache.ts): its winners never change, only who of them is still listed. */
const nightOf = (year: number): Promise<AwardsNight | null> => sharedStale(`awards-night:${year}`, async () => awardsNight(await getDb(), year), 60 * 1000);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = yearOf((await params).year);
  if (!year || !(await nightOf(year))) notFound();
  const t = await getMetaT();
  const title = t("The Heartsease Awards {year}: the winners", { year });
  return pageMetadata({
    title,
    description: t("Every title the audience voted in {year}: who took it on New Year's Eve, and what they said when they did.", { year }),
    path: `/awards/${year}`,
    image: { url: `/api/og/awards/${year}`, width: 1200, height: 630, alt: title },
    lang: await urlLocale(),
  });
}

/**
 * A year's Heartsease Awards night (lib/awards-night.ts; the Heartsease world PRD, phase 3): each title, who took it,
 * and what they said. A winner's one action is a text to them (docs/PRDs/heartsease-world.md "One action per story").
 * The night's host opens it (lib/network-host.ts), and she can be texted too. The speeches and her opening are the
 * show's own words, in English like its scenes. No model call on a view.
 */
export default async function AwardsNightPage({ params }: Props) {
  const year = yearOf((await params).year);
  const night = year ? await nightOf(year) : null;
  if (!night) notFound();
  const t = await getT();
  const titleOf = new Map(RATING_CATEGORIES.map((c) => [c.id, c]));
  return (
    <article className="page-wide awards-page awards-night">
      <p className="muted season-back">
        <Link href="/awards">{t("← The standings now")}</Link>
      </p>
      <header>
        <p className="kicker">{t("Heartsease-on-Sea")}</p>
        <h1>{t("The Heartsease Awards {year}", { year: night.year })}</h1>
        <p className="lede">{t("New Year's Eve on the pier. Whoever led a title when the night began took it for the year. Here's who, and what they said.")}</p>
      </header>
      {night.host && (
        <section className="card awards-winner awards-host" aria-labelledby="awards-host">
          <h2 id="awards-host">
            <span aria-hidden>🎤</span> {t("Your host for the night")}
          </h2>
          <div className="awards-winner-who">
            <Avatar seed={night.host.id} name={night.host.name} hue={night.host.hue} house={night.host.house} portraitSrc={night.host.portrait} size={72} decorative />
            <p>
              <Link className="awards-winner-name" href={`/characters/${encodeURIComponent(night.host.id)}`}>
                {night.host.name}
              </Link>
            </p>
          </div>
          <blockquote>{night.host.line}</blockquote>
          <Link className="button small" href={`/characters/${encodeURIComponent(night.host.id)}?text=1`} data-track="world-text-from-host">
            {t("Text {name}", { name: shortName(night.host.name) })}
          </Link>
        </section>
      )}
      <ol className="awards-winners">
        {night.titles.map((w) => {
          const c = titleOf.get(w.category)!;
          return (
            <li key={w.category} className="card awards-winner" aria-labelledby={`winner-${w.category}`}>
              <h2 id={`winner-${w.category}`}>
                <span aria-hidden>{c.emoji}</span> {t(c.board)}
              </h2>
              <div className="awards-winner-who">
                <Avatar seed={w.winner.id} name={w.winner.name} hue={w.winner.hue} house={w.winner.house} portraitSrc={w.winner.portrait} size={72} decorative />
                <p>
                  <Link className="awards-winner-name" href={`/characters/${encodeURIComponent(w.winner.id)}`}>
                    {w.winner.name}
                  </Link>
                  <span className="muted small">{w.count === 1 ? t("1 vote") : t("{n} votes", { n: w.count })}</span>
                </p>
              </div>
              <blockquote>{w.speech}</blockquote>
              {w.runners_up.length > 0 && <p className="muted small">{t("Close behind: {names}", { names: w.runners_up.map((r) => r.name).join(", ") })}</p>}
              <Link className="button small" href={`/characters/${encodeURIComponent(w.winner.id)}?text=1`} data-track="world-text-from-awards">
                {t("Text {name}", { name: shortName(w.winner.name) })}
              </Link>
            </li>
          );
        })}
      </ol>
      <p className="muted small">{t("Just for fun: votes never change a date, the odds or anyone's points.")}</p>
      <p>
        <Link className="button" href="/awards">
          {t("Vote for next year's")}
        </Link>
      </p>
    </article>
  );
}
