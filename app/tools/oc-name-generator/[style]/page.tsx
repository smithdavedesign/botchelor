import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { midSentence } from "@/lib/i18n/words";
import { OC_NAME_STYLE_INFO, OC_NAME_STYLES, ocNamesHref, readBatch, readKind, readStyle } from "@/lib/oc-names";
import { pageMetadata } from "@/lib/seo";
import NamesView from "../NamesView";

type Props = {
  params: Promise<{ style: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export function generateStaticParams() {
  return OC_NAME_STYLES.map((style) => ({ style }));
}

export const dynamicParams = false;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const style = readStyle((await params).style);

  // No such style: the not-found page's title and robots, not the home page's (its page turns it away below too).
  if (!style) notFound();
  const sp = await searchParams;
  const { lang, t } = await urlMetaT();
  const info = OC_NAME_STYLE_INFO[style];
  const title = t(info.title);

  const description = t("{blurb} A free {title}, twelve names at a time. No sign-up, no AI.", {
    blurb: t(info.blurb),
    title: lang === DEFAULT_LOCALE ? title.toLowerCase() : midSentence(lang, title),
  });

  const metadata = pageMetadata({
    title: t("{title} · Botchelor", { title }),
    description,
    share: { title },
    path: ocNamesHref(style),
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  // The whole of it: cut to fit a search result, it would lose the sentence with the words people type.
  metadata.description = description;

  if (sp.kind !== undefined || sp.batch !== undefined) metadata.robots = { index: false, follow: true };

  return metadata;
}

/** One style's names (lib/oc-names.ts): a page of its own for people searching "<style> OC name generator". */
export default async function OcNameStylePage({ params, searchParams }: Props) {
  const style = readStyle((await params).style);

  if (!style) notFound();
  const sp = await searchParams;

  return <NamesView style={style} kind={readKind(sp.kind)} batch={readBatch(sp.batch)} words={await pageWords()} />;
}
