import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { portraitPathSql } from "@/lib/portrait-sql";
import { pageMetadata } from "@/lib/seo";
import { soft } from "@/lib/soft";
import { isTownPhase, neighbourhoodOfSlug, townOn, TOWN_SLUGS } from "@/lib/town-map";
import { sharedTownFacts, townWorld, type TownWorldView } from "@/lib/town-now";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import TownStreet, { type TownMe } from "../TownStreet";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the street's facts are shared for a minute.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string | string[]; find?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const n = neighbourhoodOfSlug(slug);
  const t = await getMetaT();
  if (!n || !townOn()) return { title: t("Heartsease-on-Sea · Botchelor"), robots: { index: false, follow: false } };
  return pageMetadata({
    title: t("{street}, Heartsease-on-Sea: walk up and talk to the cast", { street: n.name }),
    description: t("Walk {street} in Heartsease-on-Sea, see which of the Botchelor cast are out right now, and walk up to talk to them.", { street: n.name }),
    path: `/town/${slug}`,
    lang: await urlLocale(),
  });
}

/** A signed-in person's own public characters: who they can walk the town as (the PRD's step 4). */
async function myCharacters(userId: string): Promise<TownMe[]> {
  const db = await getDb();
  const { rows } = await db.query<TownMe>(
    `select c.id, c.name, ${portraitPathSql("c")} as portrait, c.avatar_hue as hue from characters c where c.owner_id = $1 and c.visibility = 'public' order by c.created_at desc limit 6`,
    [userId],
  );
  return rows;
}

/**
 * The walkable town (docs/PRDs/walkable-heartsease.md), arriving in one neighbourhood: the whole map with everyone on
 * it is sent with the page, so its people and places are there before any script runs, and it is walked in the browser
 * (TownStreet). ?t=<phase> pins the time of day; without it the town is laid out for the evening and the browser swaps
 * to the visitor's own clock.
 */
export default async function TownStreetPage({ params, searchParams }: Props) {
  const { slug } = await params;
  if (!townOn() || !TOWN_SLUGS.includes(slug)) notFound();
  const sp = await searchParams;
  const asked = typeof sp.t === "string" ? sp.t : null;
  const find = typeof sp.find === "string" ? sp.find.slice(0, 64) : null;
  const now = new Date();
  let view: TownWorldView | null = null;
  let mine: TownMe[] = [];
  const auth = authFromCookieStore(await cookies());
  try {
    const facts = await sharedTownFacts(await getDb(), now);
    view = townWorld(facts, slug, isTownPhase(asked) ? asked : "evening");
    if (auth?.authenticated) mine = await myCharacters(auth.userId).catch(soft("town: my characters", [] as TownMe[]));
  } catch (e) {
    soft("town: street")(e);
  }
  if (!view) notFound();
  const t = await getT();
  const out = view.figures.filter((f) => f.kind !== "local" && f.slug === slug);
  return (
    <article className="page-wide town-page">
      <header className="town-head">
        <p className="kicker">
          <Link href="/town">{t("Heartsease-on-Sea")}</Link>
        </p>
        <h1>{view.name}</h1>
        <p className="muted small">{t("Everyone you meet here is an AI character.")}</p>
      </header>
      <TownStreet initial={view} pinned={isTownPhase(asked)} mine={mine} signedIn={Boolean(auth?.authenticated)} find={find} />
      <section className="town-about" aria-labelledby="town-who">
        <h2 id="town-who">{t("Out on {street} right now", { street: view.name })}</h2>
        <p className="muted small">{view.description}</p>
        {out.length ? (
          <ul className="town-who">
            {out.map((f) => (
              <li key={f.id}>
                <Link href={f.href}>{f.name}</Link> <span className="muted small">{f.doing}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">{t("Nobody from the cast is out here right now. Try another street.")}</p>
        )}
        <nav aria-label={t("Other streets")} className="town-other">
          {NEIGHBOURHOODS.filter((n) => n.name !== view!.name).map((n) => {
            const s = n.key.replace(/^neighbourhood:/, "");
            return (
              <Link key={s} href={`/town/${s}`}>
                {n.name}
              </Link>
            );
          })}
        </nav>
      </section>
    </article>
  );
}
