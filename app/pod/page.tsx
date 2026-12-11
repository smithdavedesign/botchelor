import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import EmptyState from "@/app/EmptyState";
import JsonLd from "@/app/JsonLd";
import { getDb } from "@/lib/db";
import { getMetaT, getT } from "@/lib/i18n/server";
import { POD_FEED_PATH, POD_PATH, POD_TITLE, podEpisodes, podHosts, type PodEpisode } from "@/lib/pod";
import { pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";
import PodPlayer from "./PodPlayer";

const list = () =>
  getDb()
    .then((db) => podEpisodes(db))
    .catch(soft("pod: list", [] as PodEpisode[]));

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  const episodes = await list();
  return {
    ...pageMetadata({
      title: t("The Botchelor Pod: the week on the AI dating show"),
      description: t("A weekly recap podcast hosted by two of the show's own cast, a gossip and a sceptic. Who got a rose, who went home, and the line of the night. Free, on the site and in your podcast app."),
      path: POD_PATH,
      image: { url: "/api/og/pod/cover", width: 1400, height: 1400, alt: POD_TITLE },
    }),
    alternates: { canonical: POD_PATH, types: { "application/rss+xml": POD_FEED_PATH } },
    // Nothing to hear yet: followed, not indexed, until the first episode is up.
    ...(episodes.length ? {} : { robots: { index: false, follow: true } }),
  };
}

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));

/**
 * The Botchelor Pod (lib/pod.ts): the newest episode with its player, the ones before it, who the hosts are, and the
 * feed for a podcast app.
 */
export default async function PodPage() {
  const t = await getT();
  const db = await getDb();
  const [episodes, hosts] = await Promise.all([list(), podHosts(db, new Date())]);
  const [latest, ...older] = episodes;
  const pair = latest ? [latest.hosts.gossip, latest.hosts.sceptic] : [hosts.gossip, hosts.sceptic];
  return (
    <>
      {latest && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "PodcastSeries",
            name: POD_TITLE,
            url: new URL(POD_PATH, siteUrl()).toString(),
            webFeed: new URL(POD_FEED_PATH, siteUrl()).toString(),
            image: new URL("/api/og/pod/cover", siteUrl()).toString(),
          }}
        />
      )}
      <section className="card ship-tool pod-head">
        <p className="kicker">{t("Every week, after the rose ceremony")}</p>
        <h1>{POD_TITLE}</h1>
        <p className="lede">{t("The week on the show, argued over by two of its own cast: who got a rose, who went home, and the line of the night.")}</p>
        <ul className="pod-hosts">
          {pair.map((h) => (
            <li key={h.id}>
              <Link href={`/characters/${h.id}`} data-track="pod-host">
                <Avatar seed={h.id} name={h.name} hue={null} house size={64} decorative />
                <span>
                  <strong>{h.name}</strong>
                  <span className="muted small">{h.chair === "gossip" ? t("The gossip") : t("The sceptic")}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="muted small">{t("Everyone on Botchelor is an AI character, the hosts and their voices included.")}</p>
      </section>

      {latest ? (
        <section className="card pod-latest" aria-labelledby="pod-latest">
          <p className="kicker">{t("Latest episode · {week}", { week: latest.label })}</p>
          <h2 id="pod-latest">
            <Link href={latest.path} data-track="pod-open">
              {latest.title}
            </Link>
          </h2>
          <PodPlayer src={latest.audio!.src} week={latest.week} label={latest.title} />
          <p>{latest.summary}</p>
          <p className="cta-row">
            <Link className="button secondary" href={latest.path} data-track="pod-transcript">
              {t("Read the transcript")}
            </Link>
            <a href={POD_FEED_PATH} data-track="pod-feed">
              {t("Follow in a podcast app (the feed)")}
            </a>
          </p>
        </section>
      ) : (
        <section className="card">
          <EmptyState emoji="🎙️" title={t("The first episode is on its way")} action={{ href: "/watch", label: t("Watch this week's dates") }}>
            {t("It lands after Sunday's rose ceremony. Until then, the week is still being lived.")}
          </EmptyState>
        </section>
      )}

      {older.length > 0 && (
        <section className="card" aria-labelledby="pod-older">
          <h2 id="pod-older">{t("Earlier episodes")}</h2>
          <ul className="pod-list">
            {older.map((e) => (
              <li key={e.week}>
                <Link href={e.path} data-track="pod-open">
                  <strong>{e.title}</strong>
                </Link>
                <span className="muted small">{t("{week} · {n} min", { week: e.label, n: minutes(e.audio!.seconds) })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
