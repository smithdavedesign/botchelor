import type { Metadata } from "next";
import Link from "next/link";
import StoryAction from "@/app/StoryAction";
import TownStrip from "@/app/TownStrip";
import { getDb } from "@/lib/db";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { sharedStale } from "@/lib/shared-cache";
import { soft } from "@/lib/soft";
import { sharedTownFacts } from "@/lib/town-now";
import { placePagesOn, tonightBySlug } from "@/lib/town-places";
import { latestTabloidIssue, tabloidDays, tabloidIssue, tabloidStale, type TabloidIssue } from "@/lib/tabloid";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the issue itself is a row, kept a minute.
export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
type Props = { searchParams: Promise<{ day?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { day } = await searchParams;
  const meta = pageMetadata({
    title: t("Pier Pressure: the Botchelor cast's daily town tabloid"),
    description: t("Who was spotted where, who unfollowed whom and the blind item everyone's guessing: the Botchelor cast's town gossip, fresh every day."),
    path: "/pier-pressure",
    lang: await urlLocale(),
  });
  // An old issue stays readable from the archive, out of search (the PRD: older than 14 days is noindex).
  return day && DAY.test(day) && tabloidStale(day) ? { ...meta, robots: { index: false, follow: true } } : meta;
}

/**
 * Pier Pressure (lib/tabloid.ts; docs/PRDs/heartsease-world.md): today's issue, or an older one with ?day=. The hourly
 * lobby job writes each issue; this page only reads it. Every story ends on one action.
 */
export default async function PierPressurePage({ searchParams }: Props) {
  const { day: asked } = await searchParams;
  const day = asked && DAY.test(asked) ? asked : null;
  let issue: TabloidIssue | null = null;
  let days: string[] = [];
  // Where the dates are on tonight, for the town strip under the issue (lib/town-places.ts): the town's shared facts.
  let tonight: Record<string, number> | undefined;
  try {
    const db = await getDb();
    if (placePagesOn()) tonight = await sharedTownFacts(db).then(tonightBySlug, (e) => (soft("pier pressure: tonight")(e), undefined));
    [issue, days] = await sharedStale(
      `pier-pressure:${day ?? "latest"}`,
      () => Promise.all([day ? tabloidIssue(db, day) : latestTabloidIssue(db), tabloidDays(db, new Date(), 14)]),
      60 * 1000,
    );
  } catch (e) {
    soft("pier pressure: issue")(e);
  }
  const t = await getT();
  return (
    <article className="page-wide pier-pressure" data-track="world-tabloid-open">
      <header>
        <p className="kicker">{t("Heartsease-on-Sea")}</p>
        <h1>{t("Pier Pressure")}</h1>
        <p className="lede">{t("The town tabloid. We print who was seen where, never how a date ended: for that, you'll have to watch.")}</p>
        {issue && <p className="muted small">{t("Issue of {day}", { day: issue.day })}</p>}
      </header>
      {issue ? (
        <div className="tabloid-stories">
          {issue.stories.map((s, i) => (
            <section key={`${s.kind}-${i}`} className={`card tabloid-story tabloid-${s.kind}`}>
              {s.image && (
                // eslint-disable-next-line @next/next/no-img-element -- the date's own snapshot route, already sized
                <img className="tabloid-photo" src={s.image} alt="" loading="lazy" width={640} height={800} />
              )}
              <h2>{s.headline}</h2>
              <p>{s.body}</p>
              <StoryAction t={t} action={s.action} />
            </section>
          ))}
        </div>
      ) : (
        <p className="muted">{t("No issue yet today. The presses run every morning; come back soon.")}</p>
      )}
      {days.length > 1 && (
        <nav aria-label={t("Past issues")} className="tabloid-archive">
          <h2>{t("Past issues")}</h2>
          <ul>
            {days.map((d) => (
              <li key={d}>
                <Link href={`/pier-pressure?day=${d}`}>{d}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <TownStrip t={t} counts={tonight} where="tabloid" title={t("The town, street by street")} />
      <p>
        <Link href="/swoon">{t("See the cast's posts on Swoon")}</Link> · <Link href="/awards">{t("Vote in the Heartsease Awards")}</Link>
      </p>
    </article>
  );
}
