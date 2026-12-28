import type { Metadata } from "next";
import JsonLd from "@/app/JsonLd";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { OC_NAMES_PATH, readBatch, readKind } from "@/lib/oc-names";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import NamesView from "./NamesView";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const { lang, t } = await urlMetaT();

  const metadata = pageMetadata({
    title: t("OC name generator: names for your original character · Botchelor"),
    // What a search result shows, in full (lib/seo.ts DESCRIPTION_MAX); the share cards say a little more.
    description: t("Free names for original characters: fantasy, modern, sci-fi, gothic or cozy, feminine, masculine or neutral, twelve at a time. No sign-up, no AI."),
    share: {
      title: t("OC name generator"),
      description: t("A free name generator for original characters: fantasy, modern, sci-fi, gothic and cozy names, feminine, masculine or neutral, twelve at a time. No sign-up, no AI."),
    },
    path: OC_NAMES_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  // Another kind or batch is the same tool: one page in search, the rest followed but not indexed.
  if (sp.kind !== undefined || sp.batch !== undefined) metadata.robots = { index: false, follow: true };

  return metadata;
}

/** The OC name generator (lib/oc-names.ts), every style mixed; each style has its own page at /tools/oc-name-generator/<style>. */
export default async function OcNameGeneratorPage({ searchParams }: Props) {
  const sp = await searchParams;
  const words = await pageWords();

  return (
    <>
      <NamesView style={null} kind={readKind(sp.kind)} batch={readBatch(sp.batch)} words={words} />
      {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
      <JsonLd data={toolJsonLd(OC_NAMES_PATH, words)} />
    </>
  );
}
