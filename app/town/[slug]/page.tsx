import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CrisisResources } from "@/app/Notices";
import { CRISIS_RESOURCES } from "@/lib/crisis";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { planState } from "@/lib/paid-plans";
import { portraitPathSql } from "@/lib/portrait-sql";
import { pageMetadata } from "@/lib/seo";
import { soft } from "@/lib/soft";
import { isTownPhase, neighbourhoodOfSlug, townOn, TOWN_SLUGS } from "@/lib/town-map";
import { lookFor } from "@/lib/town-looks";
import { lookSql, sharedTownFacts, townWorld, type LookRow, type TownWorldView } from "@/lib/town-now";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import TownStreet, { type TownMe } from "../TownStreet";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the street's facts are shared for a minute.
export const dynamic = "force-dynamic";

// The map is the whole window, under a phone's notch and home bar too: with this the browser says how wide those are
// (env(safe-area-inset-*)), and the bar, the pad and the action button keep clear of them (app/ux/town.css). It joins
// the root layout's theme colour: the two are merged a field at a time.
export const viewport: Viewport = { viewportFit: "cover" };

/** The site's four doors, for About: inside the town the header that holds them is out of sight. */
const DOORS = [
  { href: "/watch", label: msg("Watch") },
  { href: "/companion", label: msg("Companions") },
  { href: "/characters", label: msg("Characters") },
  { href: "/create", label: msg("Create") },
] as const;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string | string[]; find?: string | string[]; story?: string | string[] }> };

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

  const { rows } = await db.query<Omit<TownMe, "look"> & LookRow>(
    `select c.id, c.name, ${portraitPathSql("c")} as portrait, c.avatar_hue as hue, ${lookSql("c")} from characters c where c.owner_id = $1 and c.visibility = 'public' order by c.created_at desc limit 6`,
    [userId],
  );

  return rows.map((c) => ({ id: c.id, name: c.name, portrait: c.portrait, hue: c.hue, look: lookFor(c) }));
}

/**
 * The walkable town (docs/PRDs/walkable-heartsease.md), arriving in one neighbourhood: the whole map with everyone on
 * it is sent with the page, so its people and places are there before any script runs, and it is walked in the browser
 * (TownStreet), where it is the whole window. ?t=<phase> pins the time of day; without it the town is laid out for the
 * evening and the browser swaps to the visitor's own clock.
 *
 * What used to sit under the map (who is out, as words and links; the other streets) is drawn here all the same and
 * handed to TownStreet, which keeps it in its About sheet: closed until asked for, but always in the page's HTML, so a
 * search engine reads who is out and every street still links to the others. It ends with where to find help, as the
 * footer does, which is out of sight in here: docs/safety-protocol.md counts on that being on every page, and this is
 * one where people talk to companions.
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
  let member = false;
  const auth = authFromCookieStore(await cookies());

  try {
    const db = await getDb();
    const facts = await sharedTownFacts(db, now);
    view = townWorld(facts, slug, isTownPhase(asked) ? asked : "evening");

    if (auth?.authenticated) mine = await myCharacters(auth.userId).catch(soft("town: my characters", [] as TownMe[]));

    // On the companion plan, the town's locals greet the character you walk as by name (TownStreet): only a yes or no
    // leaves the server, never anything about the account.
    if (auth?.authenticated && mine.length) member = await planState(db, auth.userId, "companion", now).then((p) => p.active, soft("town: plan", false));
  } catch (e) {
    soft("town: street")(e);
  }

  if (!view) notFound();
  const t = await getT();
  const out = view.figures.filter((f) => f.kind !== "local" && f.slug === slug);

  const about = (
    <div className="town-about">
      <p className="kicker">
        <Link href="/town">{t("Heartsease-on-Sea")}</Link>
      </p>
      <p>{view.description}</p>
      {/* The other streets first: the way on is what About is opened for on a phone, and the list of who is out runs long. */}
      <h3 id="town-streets">{t("Other streets")}</h3>
      <nav aria-labelledby="town-streets" className="town-other">
        {NEIGHBOURHOODS.filter((n) => n.name !== view!.name).map((n) => {
          const s = n.key.replace(/^neighbourhood:/, "");

          return (
            <Link key={s} href={`/town/${s}`}>
              {n.name}
            </Link>
          );
        })}
      </nav>
      <h3 id="town-who">{t("Out on {street} right now", { street: view.name })}</h3>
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
      {/* The site's own doors: its header is out of sight in here, and these are not fetched until they are pressed, as
          the header's are not. */}
      <nav aria-label={t("More of Botchelor")} className="town-other town-doors">
        {DOORS.map((d) => (
          <Link key={d.href} prefetch={false} href={d.href}>
            {t(d.label)}
          </Link>
        ))}
      </nav>
      <CrisisResources t={t} />
    </div>
  );

  // No wrapper of the page's own: the town is a layer over the whole window, and it brings its own heading (the
  // neighbourhood's name, in its top bar) and the line that says everyone here is an AI character.
  // ?story=1: the day's story sent them to find this person (TownStreet's quest link, TownChat's way back); a clip's
  // /meet/<who> sends them with ?find= alone.
  return <TownStreet initial={view} pinned={isTownPhase(asked)} mine={mine} member={member} signedIn={Boolean(auth?.authenticated)} find={find} findFromStory={sp.story === "1"} help={CRISIS_RESOURCES} about={about} />;
}
