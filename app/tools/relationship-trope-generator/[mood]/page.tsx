import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { readTropeBatch, readTropeMood, readTropeNames, TROPE_MOOD_INFO, TROPE_MOODS, tropesHref } from "@/lib/relationship-tropes";
import { pageMetadata } from "@/lib/seo";
import TropesView from "../TropesView";

type Props = {
  params: Promise<{ mood: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export function generateStaticParams() {
  return TROPE_MOODS.map((mood) => ({ mood }));
}

export const dynamicParams = false;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const mood = readTropeMood((await params).mood);

  // No such mood: the not-found page's title and robots, not the home page's (its page turns it away below too).
  if (!mood) notFound();

  const sp = await searchParams;
  const { lang, t } = await urlMetaT();
  const { title, blurb } = TROPE_MOOD_INFO[mood];

  const metadata = pageMetadata({
    title: t("{title} · Botchelor", { title: t(title) }),
    description: t("{blurb} Six at a time, no sign-up, no AI.", { blurb: t(blurb) }),
    share: { title: t(title) },
    path: tropesHref(mood),
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  if (Object.keys(sp).length > 0) metadata.robots = { index: false, follow: true };

  return metadata;
}

/** One mood's tropes (lib/relationship-tropes.ts): a page of its own for people searching "<mood> trope generator". */
export default async function RelationshipTropeMoodPage({ params, searchParams }: Props) {
  const mood = readTropeMood((await params).mood);

  if (!mood) notFound();

  const sp = await searchParams;

  return <TropesView mood={mood} batch={readTropeBatch(sp.batch)} names={readTropeNames(sp.a, sp.b)} words={await pageWords()} />;
}
