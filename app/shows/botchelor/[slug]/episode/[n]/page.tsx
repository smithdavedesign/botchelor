import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getT, getMetaT } from "@/lib/i18n/server";
import { guideEpisode } from "@/lib/season-guide";
import { seasonIdFromSlug, seasonRef } from "@/lib/season-ref";
import EpisodePlayer from "../../week/[n]/EpisodePlayer";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; n: string }> };
const parse = async (params: Props["params"]) => {
  const { slug, n } = await params;
  const id = seasonIdFromSlug(slug);
  return id && /^[1-9]\d?$/.test(n) ? { id, n: Number(n) } : null;
};

// The episode's number and its season, never what happens in it. Not indexed: the page's own words are the endings.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const at = await parse(params);
  if (!at) notFound();
  const s = seasonRef(at.id);
  return { title: t("Episode {n}, {label} · Botchelor", { n: at.n, label: s.label }), description: t("A handful of the season's dates in the order they aired, in one sitting."), robots: { index: false, follow: true } };
}

/** One episode of a closed season (lib/season-guide.ts): press play. Nothing of how its dates end before that. */
export default async function GuideEpisodePage({ params }: Props) {
  const at = await parse(params);
  if (!at) notFound();
  const t = await getT();
  const ep = await guideEpisode(await getDb(), at.id, at.n, t);
  if (!ep) notFound();
  const s = seasonRef(at.id);
  return (
    <article className="week-episode">
      <p className="muted season-back">
        <Link href={s.path}>{t("← The season")}</Link>
      </p>
      <p className="kicker">
        {t("Season {number}", { number: s.number })} · {t("Episode {n}", { n: ep.n })}
      </p>
      <h1>{ep.title}</h1>
      <EpisodePlayer
        beats={ep.beats}
        faces={[ep.lead.a, ep.lead.b]}
        watched={{ season: at.id, n: ep.n }}
        after={ep.next ? { href: `${s.path}/episode/${ep.next}`, label: t("Next: episode {n} →", { n: ep.next }) } : { href: `${s.path}?finale=1`, label: t("How the season ended →") }}
      />
    </article>
  );
}
