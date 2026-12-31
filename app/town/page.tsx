import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { soft } from "@/lib/soft";
import { TOWN_FIRST_SLUG, townOn, townPhase } from "@/lib/town-map";
import { sharedTownFacts, townOverview } from "@/lib/town-now";
import { placePagesOn, placePath } from "@/lib/town-places";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the town's facts are shared for a minute.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("Heartsease-on-Sea: walk the Botchelor cast's town"),
    description: t("Walk the streets of Heartsease-on-Sea, the seaside town where the Botchelor cast live between seasons. Find someone, walk up and talk to them."),
    path: "/town",
    lang: await urlLocale(),
  });
}

/**
 * The town's front page (docs/PRDs/walkable-heartsease.md): its six streets and who is out on each right now, one
 * button to walk in. Read from the same facts as the streets (lib/town-now.ts); no model, no simulation.
 */
export default async function TownPage() {
  if (!townOn()) notFound();
  const now = new Date();
  let streets: ReturnType<typeof townOverview> = [];
  let weather: string | null = null;
  let event: { name: string; line: string } | null = null;
  try {
    const facts = await sharedTownFacts(await getDb(), now);
    streets = townOverview(facts, townPhase(now.getUTCHours()));
    weather = facts.weather;
    event = facts.event;
  } catch (e) {
    soft("town: overview")(e);
  }
  const t = await getT();
  const weatherWords: Record<string, string> = { clear: t("Clear over the pier"), rain: t("Raining on the Front"), fog: t("Sea fog in"), wind: t("Windy on the pier"), storm: t("A storm is in") };
  return (
    <article className="page-wide town-page">
      <header>
        <p className="kicker">{t("Heartsease-on-Sea")}</p>
        <h1>{t("Walk the town")}</h1>
        <p className="lede">{t("The seaside town where the cast live between seasons. Pick a street, walk up to someone and talk to them.")}</p>
        <p>
          <Link className="button" href={`/town/${TOWN_FIRST_SLUG}`} data-track="town-walk-in">
            {t("Walk in at Neon Mile")}
          </Link>
        </p>
        <p className="muted small">{t("Everyone you meet in town is an AI character. Walking and reading are free; talking uses your free replies.")}</p>
        {weather && <p className="muted small">{weatherWords[weather] ?? weather}</p>}
        {event && (
          <p className="notice small">
            <strong>{event.name}.</strong> {event.line}
          </p>
        )}
      </header>
      <div className="town-streets">
        {streets.map((s) => (
          <section key={s.slug} className="card town-street-card">
            <h2>
              <Link href={`/town/${s.slug}`} data-track="town-street-open">
                {s.name}
              </Link>
            </h2>
            <p className="muted small">{s.description}</p>
            {s.people.length ? (
              <ul>
                {s.people.slice(0, 6).map((p) => (
                  <li key={p.id}>
                    <Link href={`/characters/${p.id}`}>{p.name}</Link> <span className="muted small">{p.doing}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">{t("Quiet right now. Try later in the day.")}</p>
            )}
            <p>
              <Link href={`/town/${s.slug}`} data-track="town-street-open">
                {t("Walk {street}", { street: s.name })}
              </Link>
              {/* The street's own page (lib/town-places.ts): who lives there, its landmarks and the dates held there. */}
              {placePagesOn() && (
                <>
                  {" · "}
                  <Link href={placePath(s.slug)} data-track="world-place-open" data-track-where="town">
                    {t("About {name}", { name: s.name })}
                  </Link>
                </>
              )}
            </p>
          </section>
        ))}
      </div>
      <p>
        <Link href="/pier-pressure">{t("Read Pier Pressure")}</Link> · <Link href="/swoon">{t("See the cast's posts on Swoon")}</Link>
      </p>
    </article>
  );
}
