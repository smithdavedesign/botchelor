import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import StoryAction from "@/app/StoryAction";
import TownStrip from "@/app/TownStrip";
import { getDb } from "@/lib/db";
import { HTML_LANG } from "@/lib/i18n/locales";
import { getLocale, getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { soft } from "@/lib/soft";
import { neighbourhoodOfSlug } from "@/lib/town-map";
import { PLACE_MEMORY_DAYS, sharedTownFacts } from "@/lib/town-now";
import { NO_FACTS, placePage, placePagesOn, placePath, tonightBySlug, type PlaceFacts } from "@/lib/town-places";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the town's facts are shared for a minute.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const n = placePagesOn() ? neighbourhoodOfSlug(slug) : null;
  if (!n) notFound();
  const t = await getMetaT();
  return pageMetadata({
    title: t("{place}, Heartsease-on-Sea: who's there, its landmarks and tonight's dates", { place: n.name }),
    description: t("Who lives and works in {place}, its locals and landmarks, and the dates held there: one neighbourhood of Heartsease-on-Sea, the town where the Botchelor cast live.", { place: n.name }),
    path: placePath(slug),
    lang: await urlLocale(),
  });
}

/**
 * A neighbourhood's page (lib/town-places.ts; docs/PRDs/heartsease-world.md, phase 2): its people, locals, landmarks,
 * calendar days, the dates held there and today's paper about it. Read from the town's shared facts: no model and no
 * table of its own on a view. The place's own words (its description, a local's line, a landmark's legend) are the
 * show's English, like the tabloid's; everything around them is translated. Never how a date ended.
 */
export default async function PlacePageView({ params }: Props) {
  const { slug } = await params;
  if (!placePagesOn() || !neighbourhoodOfSlug(slug)) notFound();
  const now = new Date();
  let facts: PlaceFacts = NO_FACTS;
  try {
    facts = await sharedTownFacts(await getDb(), now);
  } catch (e) {
    soft("place page: town facts")(e);
  }
  const page = placePage(facts, slug, now);
  if (!page) notFound();
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const dayOf = new Intl.DateTimeFormat(HTML_LANG[locale], { month: "long", day: "numeric", timeZone: "UTC" });
  const when = (md: [number, number]) => dayOf.format(new Date(Date.UTC(2024, md[0] - 1, md[1])));
  const heldLately = (n: number) => (n === 1 ? t("1 date here in the last {days} days", { days: PLACE_MEMORY_DAYS }) : t("{n} dates here in the last {days} days", { n, days: PLACE_MEMORY_DAYS }));
  const roleWords = { works: (place: string) => t("works at {place}", { place }), regular: (place: string) => t("a regular at {place}", { place }), lives: () => t("lives here") };
  return (
    <article className="page-wide place-page">
      <header>
        <p className="kicker">{t("Heartsease-on-Sea")}</p>
        <h1>{page.name}</h1>
        <p className="lede">{page.description}</p>
        {page.today && <p className="muted small">{t("Today: {sky}.", { sky: page.today.sky })}</p>}
        {page.today?.happening && (
          <p className="notice small">
            <strong>{page.today.happening.name}.</strong> {page.today.happening.line}
          </p>
        )}
        {page.walk && (
          <p>
            <Link className="button" href={`/town/${page.slug}`} data-track="town-street-open">
              {t("Walk {street}", { street: page.name })}
            </Link>
          </p>
        )}
      </header>

      {page.tonight.length > 0 && (
        <section className="card" aria-labelledby="place-tonight">
          <h2 id="place-tonight">{t("Tonight")}</h2>
          <ul className="place-list">
            {page.tonight.map((d) => (
              <li key={d.episode_id}>
                <span>{t("{names} at {place}", { names: d.names, place: d.place })}</span>{" "}
                {d.aired ? (
                  <Link href={`/episodes/${encodeURIComponent(d.episode_id)}`} data-track="world-place-watch">
                    {t("Watch the date")}
                  </Link>
                ) : (
                  <span className="muted small">{t("On tonight")}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="place-people">
        <h2 id="place-people">{t("Who's here")}</h2>
        {page.cast.length + page.residents.length + page.house.length > 0 ? (
          <ul className="place-people">
            {page.cast.map((c) => (
              <li key={c.id}>
                <Avatar seed={c.id} name={c.name} hue={c.hue} house portraitSrc={c.portrait} size={48} decorative />
                <p>
                  <Link href={`/characters/${encodeURIComponent(c.id)}`}>{c.name}</Link> <span>{c.line}.</span>{" "}
                  {c.away ? (
                    <span className="muted small">{t("Away on the show this season.")}</span>
                  ) : (
                    <Link className="small" href={`/characters/${encodeURIComponent(c.id)}?text=1`} data-track="world-text-from-place">
                      {t("Text {name}", { name: c.short })}
                    </Link>
                  )}
                </p>
              </li>
            ))}
            {page.house.map((c) => (
              <li key={c.id}>
                <Avatar seed={c.id} name={c.name} hue={c.hue} house portraitSrc={c.portrait} size={48} decorative />
                <p>
                  <Link href={`/characters/${encodeURIComponent(c.id)}`}>{c.name}</Link> <span className="muted small">{t("In the house")}</span>
                </p>
              </li>
            ))}
            {page.residents.map((r) => (
              <li key={r.id}>
                <Avatar seed={r.id} name={r.name} hue={r.hue} portraitSrc={r.portrait} size={48} decorative />
                <p>
                  <Link href={`/characters/${encodeURIComponent(r.id)}`}>{r.name}</Link> <span className="muted small">{roleWords[r.role](r.place)}</span>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t("Nobody has taken a place here yet.")}</p>
        )}
        {page.house.length > 0 && (
          <p>
            <Link href="/house">{t("The house")} →</Link>
          </p>
        )}
      </section>

      {page.gossip.length > 0 && (
        <section className="card" aria-labelledby="place-paper">
          <h2 id="place-paper">{t("Today's paper")}</h2>
          <ul className="place-list">
            {page.gossip.map((s, i) => (
              <li key={i}>
                <strong>{s.headline}</strong> <StoryAction t={t} action={s.action} className="small" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {page.landmarks.length > 0 && (
        <section className="card" aria-labelledby="place-landmarks">
          <h2 id="place-landmarks">{t("Landmarks")}</h2>
          <ul className="place-list">
            {page.landmarks.map((l) => (
              <li key={l.id}>
                <strong>{l.name}.</strong> {l.lore}{" "}
                {l.dates > 0 && <span className="muted small">{heldLately(l.dates)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {page.locals.length > 0 && (
        <section className="card" aria-labelledby="place-locals">
          <h2 id="place-locals">{t("The locals")}</h2>
          <ul className="place-list">
            {page.locals.map((l) => (
              <li key={l.id}>
                <strong>{l.name}</strong>, {l.role}: “{l.line}”
              </li>
            ))}
          </ul>
        </section>
      )}

      {page.venues.length > 0 && (
        <section className="card" aria-labelledby="place-dates">
          <h2 id="place-dates">{t("Dates held here")}</h2>
          <ul className="place-list">
            {page.venues.map((v) => (
              <li key={v.id}>
                <strong>{v.name}</strong> <span className="muted small">{heldLately(v.dates)}</span>
                <ul>
                  {v.recent.map((d) => (
                    <li key={d.episode_id}>
                      <Link href={`/episodes/${encodeURIComponent(d.episode_id)}`} data-track="world-place-watch">
                        {t("Watch {names}", { names: d.names })}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      {page.calendar.length > 0 && (
        <section className="card" aria-labelledby="place-calendar">
          <h2 id="place-calendar">{t("On the town's calendar")}</h2>
          <ul className="place-list">
            {page.calendar.map((e) => (
              <li key={e.id}>
                <strong>{e.name}</strong> <span className="muted small">{e.from[0] === e.to[0] && e.from[1] === e.to[1] ? when(e.from) : `${when(e.from)} – ${when(e.to)}`}</span>
                <br />
                {e.line}
              </li>
            ))}
          </ul>
        </section>
      )}

      <TownStrip t={t} counts={tonightBySlug(facts)} current={page.slug} where="place" title={t("The rest of town")} />
      <p>
        <Link href="/pier-pressure">{t("Read Pier Pressure")}</Link>
      </p>
    </article>
  );
}
