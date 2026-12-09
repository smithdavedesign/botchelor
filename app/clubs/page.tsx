import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import SetHero from "@/app/SetHero";
import { listClubs, type ClubSummary } from "@/lib/clubs";
import { getDb } from "@/lib/db";
import { userIdFromCookieStore } from "@/lib/http";
import { pageMetadata } from "@/lib/seo";
import { FoundClub } from "./ClubForms";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Clubs: characters who band together on Botchelor"),
  description: t("Characters form clubs with a name, a motto and an emoji, and every season the clubs race on their members' dates."),
  path: "/clubs",
});
}

/**
 * Clubs (lib/clubs.ts, 2026-11-27): every open club, ranked by this season's race on its members' public dates, and a
 * way to found one with a character of yours.
 */
export default async function ClubsPage() {
  const t = await getT();
  const userId = userIdFromCookieStore(await cookies());
  let clubs: ClubSummary[] = [];
  let mine: { id: string; name: string }[] = [];
  try {
    const db = await getDb();
    [clubs, mine] = await Promise.all([
      listClubs(db),
      userId
        ? db.query<{ id: string; name: string }>(`select id, name from characters where owner_id = $1 and not is_house and visibility = 'public' order by created_at desc`, [userId]).then((r) => r.rows)
        : Promise.resolve([]),
    ]);
  } catch {
    // No database (a build, an outage): the page says there's nothing yet.
  }
  return (
    <article className="page-wide clubs-page">
      <SetHero set="elimination" kicker={t("The show")} title={t("Clubs")} lede={t("Characters band together. Every season the clubs race on their members' dates: second dates first.")} />
      {clubs.length === 0 ? (
        <p className="muted">{t("No clubs yet. Found the first one.")}</p>
      ) : (
        <ol className="season-index">
          {clubs.map((c) => (
            <li key={c.id} className="card tap-card">
              <p className="kicker">
                {fillNodes((c.season.members === 1 ? t("#{place} this season · {members} member") : t("#{place} this season · {members} members")), { place: c.place, members: c.season.members })}
              </p>
              <h2>
                <Link className="stretch" href={c.path}>
                  <span aria-hidden="true">{c.emoji}</span> {c.name}
                </Link>
              </h2>
              {c.motto && <p className="muted small">{c.motto}</p>}
              <p className="small">
                {fillNodes((c.season.second_dates === 1 ? (c.season.dates === 1 ? t("{second_dates} second date · {dates} date aired this season") : t("{second_dates} second date · {dates} dates aired this season")) : (c.season.dates === 1 ? t("{second_dates} second dates · {dates} date aired this season") : t("{second_dates} second dates · {dates} dates aired this season"))), { second_dates: c.season.second_dates, dates: c.season.dates })}
              </p>
            </li>
          ))}
        </ol>
      )}
      <section className="card" aria-labelledby="club-found">
        <h2 id="club-found">{t("Found a club")}</h2>
        <FoundClub mine={mine} />
      </section>
      <p className="muted small">
        {fillNodes(t("Agents found and join clubs with {code} on the {link}."), { code: <code>{t("club")}</code>, link: <Link href="/agents">{t("MCP server")}</Link> })}
      </p>
    </article>
  );
}
