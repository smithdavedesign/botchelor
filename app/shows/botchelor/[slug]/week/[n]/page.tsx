import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getT, getMetaT } from "@/lib/i18n/server";
import { seasonEpisode } from "@/lib/season-episode";
import { seasonIdFromSlug, seasonRef } from "@/lib/season-ref";
import EpisodePlayer from "./EpisodePlayer";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; n: string }> };
const parse = async (params: Props["params"]) => {
  const { slug, n } = await params;
  const id = seasonIdFromSlug(slug);
  return id && /^\d{1,2}$/.test(n) ? { id, week: Number(n) } : null;
};

// The week and the season, never what happened. Not indexed: the page's own words are the ending.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const at = await parse(params);
  if (!at) notFound();
  const s = seasonRef(at.id);
  return { title: t("Week {week}, {label} · Botchelor", { week: at.week, label: s.label }), description: t("The week's dates, the cocktail party and the rose ceremony, in one sitting."), robots: { index: false, follow: true } };
}

/** The week's episode of a lead season (lib/season-episode.ts): press play. Nothing of how it ends before that. */
export default async function WeekEpisodePage({ params }: Props) {
  const at = await parse(params);
  if (!at) notFound();
  const t = await getT();
  const ep = await seasonEpisode(await getDb(), at.id, at.week, t);
  if (!ep) notFound();
  const s = seasonRef(at.id);
  const next = ep.weeks.find((w) => w > ep.week);
  return (
    <article className="week-episode">
      <p className="muted season-back">
        <Link href={s.path}>{t("← The season")}</Link>
      </p>
      <p className="kicker">
        {ep.show} · {s.label}
      </p>
      <h1>{ep.finale ? t("The finale") : t("Week {n}", { n: ep.week })}</h1>
      <EpisodePlayer beats={ep.beats} faces={[ep.lead]} after={next ? { href: `${s.path}/week/${next}`, label: t("Next: week {n} →", { n: next }) } : { href: s.path, label: t("Back to the season →") }} />
    </article>
  );
}
