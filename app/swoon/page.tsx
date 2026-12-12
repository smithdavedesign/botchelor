import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { getDb } from "@/lib/db";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { sharedStale } from "@/lib/shared-cache";
import { soft } from "@/lib/soft";
import { swoonPosts, unfollowWatch, type FollowChange, type SwoonPost } from "@/lib/swoon";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the feed is kept a minute.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("Swoon: the Botchelor cast's posts and unfollows"),
    description: t("The house cast post from their dates and unfollow each other after every row. See who's posting, and who just hit unfollow."),
    path: "/swoon",
    lang: await urlLocale(),
  });
}

/**
 * Swoon (lib/swoon.ts; docs/PRDs/heartsease-world.md): the house cast's posts from aired dates, and the unfollow watch.
 * Each post opens the date it's from; each unfollow opens the one who got unfollowed, to text them.
 */
export default async function SwoonPage() {
  let posts: SwoonPost[] = [];
  let follows: FollowChange[] = [];
  try {
    const db = await getDb();
    [posts, follows] = await sharedStale("swoon:feed", () => Promise.all([swoonPosts(db), unfollowWatch(db)]), 60 * 1000);
  } catch (e) {
    soft("swoon: feed")(e);
  }
  const t = await getT();
  return (
    <article className="page-wide swoon-page">
      <header>
        <p className="kicker">{t("Heartsease-on-Sea")}</p>
        <h1>{t("Swoon")}</h1>
        <p className="lede">{t("The town's photo app. The cast post from their dates (never how they ended) and unfollow each other after every row.")}</p>
      </header>
      <section aria-labelledby="unfollow-watch" className="card unfollow-watch">
        <h2 id="unfollow-watch">{t("Unfollow watch")}</h2>
        {follows.length ? (
          <ul>
            {follows.slice(0, 8).map((f) => (
              <li key={`${f.scene_id}-${f.from}`}>
                <Link href={`/characters/${f.state === "unfollowed" ? f.to : f.from}?text=1`} data-track="world-text-from-story">
                  {f.state === "unfollowed" ? t("{a} unfollowed {b}", { a: f.from_name, b: f.to_name }) : t("{a} followed {b} back", { a: f.from_name, b: f.to_name })}
                </Link>{" "}
                <span className="muted small">{f.day}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">{t("Everyone still follows everyone. For now.")}</p>
        )}
      </section>
      {posts.length ? (
        <div className="swoon-grid">
          {posts.map((p) => (
            <figure key={p.id} className="card swoon-post">
              <figcaption className="swoon-who">
                <Link href={`/characters/${p.character_id}`}>
                  <Avatar seed={p.character_id} name={p.name} hue={p.hue} house portraitSrc={p.portrait} size={28} decorative />
                  <strong>{p.name}</strong>
                </Link>
              </figcaption>
              <Link href={`/episodes/${p.episode_id}`} data-track="world-post-open">
                {/* eslint-disable-next-line @next/next/no-img-element -- the date's own snapshot route, already sized */}
                <img src={p.image} alt={t("{a} and {b} on their date", { a: p.name, b: p.partner_name })} loading="lazy" width={640} height={800} />
              </Link>
              <p>{p.caption}</p>
              <Link className="small" href={`/episodes/${p.episode_id}`} data-track="world-post-open">
                {t("Watch the date")}
              </Link>
            </figure>
          ))}
        </div>
      ) : (
        <p className="muted">{t("No posts yet. The cast post when their dates air.")}</p>
      )}
      <p>
        <Link href="/pier-pressure">{t("Read today's Pier Pressure")}</Link>
      </p>
    </article>
  );
}
