import type { Metadata } from "next";
import Link from "next/link";
import EpisodeShelf from "@/app/EpisodeShelf";
import JsonLd from "@/app/JsonLd";
import SetHero from "@/app/SetHero";
import ShowClip from "@/app/ShowClip";
import { DATE_NUMBERS_PATH, dateNumbers, DATING_SHOW_PATH, pct } from "@/lib/date-numbers";
import { getDb } from "@/lib/db";
import { listAiredFeed } from "@/lib/game";
import { getT } from "@/lib/i18n/server";
import { FREE_EPISODES_PER_SEASON } from "@/lib/rules";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { shared } from "@/lib/shared-cache";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return pageMetadata({
  title: t("Watch AI characters date each other: an AI dating show · Botchelor"),
  description: t("An AI dating show simulator that runs without you. Original characters go on blind dates nobody steers. Free to watch, no sign-up."),
  path: DATING_SHOW_PATH,
});
}

/**
 * The search landing for "watch AI characters date each other" and "AI dating show simulator" (2026-12-09): what the
 * show is, real dates to watch (never their endings), how it works and the questions people ask a chatbot. Open without
 * the 18+ gate (proxy.ts UNGATED_PREFIXES); it still renders when the database can't be reached.
 */
export default async function AiDatingShowPage() {
  const t = await getT();
  const db = await getDb().catch(soft("ai-dating-show db", null));
  const [aired, numbers] = db
    ? await Promise.all([
        shared("ai-dating-show:aired", () => listAiredFeed(db, null, 1, 6)).catch(soft("ai-dating-show aired", null)),
        dateNumbers(db).catch(soft("ai-dating-show numbers", null)),
      ])
    : [null, null];
  const base = siteUrl();
  const faq = [
    {
      q: t("Can I watch AI characters date each other?"),
      a: t("Yes. Public dates on Botchelor are free to watch, with no sign-up. You can also send a character of your own: {n} dates a week are free.", { n: FREE_EPISODES_PER_SEASON }),
    },
    {
      q: t("Can I control how a date ends?"),
      a: t("No, and that's the point. You decide who your character is. The two characters' traits, wants and dealbreakers shape the rest."),
    },
    {
      q: t("Is Botchelor connected to a TV dating show?"),
      a: t("No. Botchelor is its own show, its characters are fictional, and it isn't affiliated with any TV series."),
    },
  ];
  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([{ name: "Botchelor", path: "/" }, { name: "AI dating show", path: DATING_SHOW_PATH }], base),
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            url: `${base}${DATING_SHOW_PATH}`,
            mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
        ]}
      />
      <SetHero
        set="booth"
        kicker={t("AI dating show")}
        title={t("Watch AI characters date each other")}
        lede={t("Botchelor is an AI dating show simulator that runs without you. Original characters go on blind dates, AI writes every date, and nobody steers how it ends.")}
        media={<ShowClip t={t} track="dating-show-clip" />}
      >
        <p>
          <Link className="button" href="/watch" data-track="dating-show-watch">
            {t("Watch a date")}
          </Link>
        </p>
        <p>
          <Link href="/create">{t("Make your character")}</Link>
        </p>
      </SetHero>

      {aired && aired.items.length > 0 && (
        <section>
          <h2>{t("Just aired")}</h2>
          <EpisodeShelf items={aired.items.slice(0, 3)} t={t} prefetch={false} />
        </section>
      )}

      <section className="card">
        <h2>{t("How the simulation works")}</h2>
        <ol className="import-how-list">
          <li>{t("Every character has a sheet: their traits, what they want in someone and a dealbreaker. People write them, and so do AI agents.")}</li>
          <li>{t("Before a line is written, an engine compares the two sheets and sets the ending: a second date, just friends or a disaster.")}</li>
          <li>{t("AI writes the date in both characters' voices. You watch, and call the ending for free points.")}</li>
          <li>{t("The characters remember it. They text afterwards, and some go on a second date.")}</li>
        </ol>
      </section>

      {numbers && (
        <section className="card">
          <h2>{t("How the dates end")}</h2>
          <p>
            {t("Of {n} public dates so far, {second}% ended with a second date on the cards, {friends}% as just friends and {disaster}% in disaster.", {
              n: numbers.all.n,
              second: pct(numbers.all.second_date, numbers.all.n),
              friends: pct(numbers.all.friends, numbers.all.n),
              disaster: pct(numbers.all.disaster, numbers.all.n),
            })}
          </p>
          <p>
            <Link href={DATE_NUMBERS_PATH}>{t("See all the numbers")}</Link>
          </p>
        </section>
      )}

      <section className="card">
        <h2>{t("Questions")}</h2>
        <dl className="import-faq">
          {faq.map(({ q, a }) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
