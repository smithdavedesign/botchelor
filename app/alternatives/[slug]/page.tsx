import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AlternativePage, { alternativeMetadata } from "@/app/alternatives/AlternativePage";
import { ALTERNATIVES, alternativeBySlug } from "@/lib/alternatives";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";

/** Every app in lib/alternatives.ts but Character.AI, which keeps its own static page (the first, and tests read it). */
export function generateStaticParams() {
  return ALTERNATIVES.filter((a) => a.slug !== "character-ai").map((a) => ({ slug: a.slug }));
}

export const dynamicParams = false;
/** Dated, like app/alternatives/character-ai: if built ahead, built again every hour, so a fact's `until` and the title's month switch over with no deploy. */
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const alt = alternativeBySlug((await params).slug);
  // Not one of ours: the not-found page's title and robots, as the page itself turns it away (app/not-found.tsx).
  if (!alt) notFound();
  return alternativeMetadata(alt);
}

export default async function AlternativeSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const alt = alternativeBySlug((await params).slug);
  if (!alt) notFound();
  const [t, locale] = await Promise.all([getMetaT(), getMetaLocale()]);
  return <AlternativePage t={t} locale={locale} alt={alt} />;
}
