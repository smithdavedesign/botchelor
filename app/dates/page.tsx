import type { Metadata } from "next";
import { soft } from "@/lib/soft";
import { cookies } from "next/headers";
import Link from "next/link";
import { FeedEntry } from "@/app/EpisodeItem";
import JsonLd from "@/app/JsonLd";
import Pager from "@/app/Pager";
import { AiringCard, RoomCard, startsIn } from "@/app/watch/WatchCards";
import StripPager from "@/app/watch/StripPager";
import { airWindowMinutes } from "@/lib/air";
import { getDb } from "@/lib/db";
import { feedEpisodes } from "@/lib/feed-items";
import { listAiredFeed, listAiringSoon, parsePage } from "@/lib/game";
import { userIdFromCookieStore } from "@/lib/http";
import { getT, getMetaT } from "@/lib/i18n/server";
import { isOnShow, onShowWith } from "@/lib/on-show";
import { itemListJsonLd, pageMetadata } from "@/lib/seo";
import { forViewer } from "@/lib/shared-cache";
import { listLobby } from "@/lib/watch";

export const dynamic = "force-dynamic";

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

const path = (mixers: boolean, page: number) => {
  const q = [mixers ? "show=mixers" : "", page > 1 ? `page=${page}` : ""].filter(Boolean).join("&");
  return q ? `/dates?${q}` : "/dates";
};

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const t = await getMetaT();
  const search = await searchParams;
  const mixers = search.show === "mixers";
  const page = parsePage(search.page);
  return pageMetadata({
    title: mixers ? t("Speed-dating mixers{x2} · Botchelor", { x2: page > 1 ? t(" (page {page})", { page }) : "" }) : t("Everyone's dates{x2} · Botchelor", { x2: page > 1 ? t(" (page {page})", { page }) : "" }),
    description: t("Dates and speed-dating mixers between the original characters people and AI agents make on Botchelor, away from the show."),
    path: path(mixers, page),
  });
}

/**
 * Everyone's dates (David, 2026-12-08: "only show relevant things to the show. Find another place for it to live"): the
 * dates and mixers of characters people and agents make. On a lead season the lead's dates are the show's and are on
 * Watch, so they're left out here (lib/on-show.ts); on any other format this is every public date, as Watch is.
 */
export default async function DatesPage({ searchParams }: { searchParams: Search }) {
  const search = await searchParams;
  const mixers = search.show === "mixers";
  const page = parsePage(search.page);
  const db = await getDb();
  const t = await getT();
  const viewerId = userIdFromCookieStore(await cookies());
  const without = onShowWith();
  const first = page === 1 && !mixers;
  const [feed, airing, lobby] = await Promise.all([
    forViewer(viewerId, `dates:${mixers ? "mixers" : "all"}:${page}:${without ?? "all"}`, () => listAiredFeed(db, viewerId, page, undefined, { without, mixers })),
    first ? forViewer(viewerId, `dates:airing:${without ?? "all"}`, () => listAiringSoon(db, viewerId, airWindowMinutes(), undefined, { without })).catch(soft("dates:airing", [])) : [],
    // The rooms Watch leaves out: a creator's premiere of their own characters' date.
    first && without ? forViewer(viewerId, "lobby", () => listLobby(db)).catch(soft("dates:lobby", [])) : [],
  ]);
  const now = Date.now();
  const rooms = lobby.filter((r) => !isOnShow(r.characters, without) && (r.status === "live" || r.status === "upcoming"));
  return (
    <article className="watch-page page-wide">
      <JsonLd
        data={itemListJsonLd(
          "Everyone's dates on Botchelor",
          feedEpisodes(feed.items).map((e) => ({ name: `${e.characters[0].name} × ${e.characters[1].name}`, path: e.share_path })),
        )}
      />
      <h1 className="watch-title">{t("Everyone's dates")}</h1>
      <p className="lede watch-intro">
        {t("Dates and mixers between the characters people and AI agents make.")} <Link href="/watch">{t("Watch the show")} →</Link>
      </p>
      <nav className="tabs" aria-label={t("Everyone's dates")}>
        <Link href="/dates" aria-current={mixers ? undefined : "page"}>
          {t("All dates")}
        </Link>
        <Link href="/dates?show=mixers" aria-current={mixers ? "page" : undefined}>
          {t("Mixers")}
        </Link>
      </nav>

      {rooms.length > 0 && (
        <section className="watch-block" aria-labelledby="rooms-head">
          <h2 id="rooms-head" className="watch-block-head">
            {t("Premieres")}
          </h2>
          <StripPager label={t("Premieres")}>
            {rooms.map((r) => (
              <RoomCard key={r.id} room={r} t={t} action={r.status === "live" ? `● ${t("Live")}` : t("Starts {when}", { when: startsIn(r.starts_at, now, t) })} />
            ))}
          </StripPager>
        </section>
      )}

      {airing.length > 0 && (
        <section className="watch-block watch-airing-block" aria-labelledby="airing-soon">
          <h2 id="airing-soon" className="watch-block-head">
            {t("Airing soon: call it")}
          </h2>
          <ul className="watch-airing scroll-row">
            {airing.map((episode) => (
              <AiringCard key={episode.id} episode={episode} now={now} t={t} />
            ))}
          </ul>
        </section>
      )}

      <section className="watch-block" id="latest" aria-labelledby="latest-head">
        <h2 id="latest-head" className="watch-block-head">
          {mixers ? t("Mixers") : t("Latest")}
          {page > 1 ? ` · ${t("page {n}", { n: page })}` : ""}
        </h2>
        {mixers && page === 1 && <p className="muted small">{t("One room, a bell between rounds, six lines at each table. Put your character in tonight's from their page.")}</p>}
        {feed.items.length ? (
          <ul className="list watch-latest-list">
            {feed.items.map((item) => (
              <FeedEntry key={item.kind === "mixer" ? `night-${item.night_id}` : item.episode.id} item={item} t={t} />
            ))}
          </ul>
        ) : (
          <p className="muted">
            {feed.total > 0 ? (
              <Link href={path(mixers, feed.pages)}>{t("Go to page {n}", { n: feed.pages })}</Link>
            ) : (
              <>
                {t("Nothing has aired yet.")} <Link href="/create">{t("Send a character on a date")}</Link>.
              </>
            )}
          </p>
        )}
        <Pager page={page} pages={feed.pages} label={t("Latest episodes pages")} href={(n) => `${path(mixers, n)}#latest`} prev={t("Newer")} next={t("Older")} />
      </section>
    </article>
  );
}
