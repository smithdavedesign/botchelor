import type { Metadata } from "next";
import JsonLd from "@/app/JsonLd";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { readTropeBatch, readTropeNames, TROPES_PATH } from "@/lib/relationship-tropes";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import TropesView from "./TropesView";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const { lang, t } = await urlMetaT();

  const metadata = pageMetadata({
    title: t("Relationship trope generator: random romance tropes · Botchelor"),
    // What a search result shows, in full (lib/seo.ts DESCRIPTION_MAX); the share cards say a little more.
    description: t("Free random romance tropes for your ship: enemies to lovers, fake dating, only one bed and more, each with a first scene. No sign-up, no AI."),
    share: {
      title: t("Relationship trope generator"),
      description: t("A free relationship trope generator: random romance tropes for your ship, six at a time, sweet, slow burn, angsty, funny or flirty, each with a first scene for your two characters. No sign-up, no AI."),
    },
    path: TROPES_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  // Another batch, or two names, is the same tool: one page in search, the rest followed but not indexed.
  if (Object.keys(sp).length > 0) metadata.robots = { index: false, follow: true };

  return metadata;
}

/** The relationship trope generator (lib/relationship-tropes.ts), every mood mixed; each mood has its own page at /tools/relationship-trope-generator/<mood>. */
export default async function RelationshipTropeGeneratorPage({ searchParams }: Props) {
  const sp = await searchParams;
  const words = await pageWords();

  return (
    <>
      <TropesView mood={null} batch={readTropeBatch(sp.batch)} names={readTropeNames(sp.a, sp.b)} words={words} faqData />
      {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
      <JsonLd data={toolJsonLd(TROPES_PATH, words)} />
    </>
  );
}
