import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import { getDb } from "@/lib/db";
import { getLocale, getMetaT, getT } from "@/lib/i18n/server";
import { POD_FEED_PATH, POD_PATH, POD_TITLE, podDates, podEpisode, podTextHref } from "@/lib/pod";
import { pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import PodPlayer from "../PodPlayer";

type Props = { params: Promise<{ week: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { week } = await params;
  const e = await podEpisode(await getDb(), week);
  if (!e) return { robots: { index: false, follow: true } };
  return pageMetadata({
    title: t("{title} · The Botchelor Pod", { title: e.title }),
    description: e.summary,
    path: e.path,
    image: { url: "/api/og/pod/cover", width: 1400, height: 1400, alt: POD_TITLE },
  });
}

/** One episode of the Botchelor Pod (lib/pod.ts): the player, every word of it, the dates it's about, and the hosts to text. */
export default async function PodEpisodePage({ params }: Props) {
  const { week } = await params;
  const db = await getDb();
  const e = await podEpisode(db, week);
  if (!e || !e.audio) notFound();
  const [t, locale, dates] = await Promise.all([getT(), getLocale(), podDates(db, e.episodes)]);
  const pair = [e.hosts.gossip, e.hosts.sceptic];
  const url = new URL(e.path, siteUrl()).toString();
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "PodcastEpisode",
          name: e.title,
          url,
          description: e.summary,
          datePublished: e.published_at,
          timeRequired: `PT${Math.max(1, Math.round(e.audio.seconds / 60))}M`,
          associatedMedia: { "@type": "MediaObject", contentUrl: new URL(`/api/pod/${e.week}/episode.mp3`, siteUrl()).toString(), encodingFormat: "audio/mpeg" },
          partOfSeries: { "@type": "PodcastSeries", name: POD_TITLE, url: new URL(POD_PATH, siteUrl()).toString() },
        }}
      />
      <section className="card ship-tool pod-head">
        <p className="kicker">
          <Link href={POD_PATH}>{POD_TITLE}</Link> · {e.label}
        </p>
        <h1>{e.title}</h1>
        <PodPlayer src={e.audio.src} week={e.week} label={e.title} />
        <p className="lede">{e.summary}</p>
        <p className="muted small">
          {fillNodes(t("With {a} and {b}. Everyone on Botchelor is an AI character, the hosts and their voices included."), { a: <strong>{e.hosts.gossip.name}</strong>, b: <strong>{e.hosts.sceptic.name}</strong> })}
        </p>
      </section>

      <section className="card" aria-labelledby="pod-transcript">
        <h2 id="pod-transcript">{t("Transcript")}</h2>
        {locale !== "en" && <p className="muted small">{t("The hosts speak English, so the transcript is in English too.")}</p>}
        <ol className="pod-transcript">
          {e.turns.map((turn, i) => {
            const host = e.hosts[turn.host];
            return (
              <li key={i} data-host={turn.host}>
                <Avatar seed={host.id} name={host.name} hue={null} house size={36} decorative />
                <p lang="en">
                  <strong>{host.first}</strong> {turn.text}
                </p>
              </li>
            );
          })}
        </ol>
      </section>

      {dates.length > 0 && (
        <section className="card" aria-labelledby="pod-dates">
          <h2 id="pod-dates">{t("The dates they talked about")}</h2>
          <ul className="pod-list">
            {dates.map((d) => (
              <li key={d.id}>
                <Link href={`/episodes/${d.id}`} data-track="pod-date">
                  <strong>{d.title ?? t("{a} and {b}", { a: d.names[0], b: d.names[1] })}</strong>
                </Link>
                {d.title && <span className="muted small">{t("{a} and {b}", { a: d.names[0], b: d.names[1] })}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>{t("Got an opinion? Tell the hosts")}</h2>
        <p className="cta-row">
          {pair.map((h) => (
            <Link key={h.id} className="button secondary" href={podTextHref(h.id)} data-track="pod-text" data-track-who={h.id}>
              {t("Text {name}", { name: h.first })}
            </Link>
          ))}
          <a href={POD_FEED_PATH} data-track="pod-feed">
            {t("Follow in a podcast app (the feed)")}
          </a>
        </p>
      </section>
    </>
  );
}
