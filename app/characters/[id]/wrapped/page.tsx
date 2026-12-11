import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import ShareButton from "@/app/ShareButton";
import { fillNodes } from "@/app/fillNodes";
import { knownCharacterOnce } from "@/app/known-once";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";
import { getDb } from "@/lib/db";
import { getLocale, getMetaT, getT } from "@/lib/i18n/server";
import { characterWrapped, defaultWrappedYear, WRAPPED_WORDS, wrappedCardPath, wrappedPath } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string | string[] }> };

const yearOf = (raw: string | string[] | undefined): number => (typeof raw === "string" && /^\d{4}$/.test(raw) ? Number(raw) : defaultWrappedYear());

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  await notFoundFirst(() => knownCharacterOnce(id));
  const w = await characterWrapped(await getDb(), id, yearOf((await searchParams).year));
  if (!w) return { title: t("Character not found · Botchelor"), robots: { index: false, follow: false } };
  const title = t("{name}'s {year} Wrapped", { name: w.name, year: w.year });
  const description = t("{name}'s year on Botchelor: {dates} aired dates, {second} second dates, and a guess at next year.", { name: w.name, dates: w.dates, second: w.second_dates });
  const image = { url: wrappedCardPath(w.id, w.year), width: 1080, height: 1350, alt: title };
  return {
    title,
    description,
    alternates: { canonical: wrappedPath(w.id) },
    openGraph: { title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    // A summary of the character's own page: followed, not indexed.
    robots: { index: false, follow: true },
  };
}

/**
 * A character's Wrapped (lib/wrapped.ts): their year on the show as six cards, from the public record only, and one
 * picture to post. Their page's tallies, who they saw most, a line they said, and a guess at next year.
 */
export default async function WrappedPage({ params, searchParams }: Props) {
  const { id } = await params;
  const w = await characterWrapped(await getDb(), id, yearOf((await searchParams).year));
  if (!w) notFound();
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const words = WRAPPED_WORDS[w.kind];
  const month = new Date(Date.UTC(w.year, w.busiest_month, 15)).toLocaleDateString(locale, { month: "long", timeZone: "UTC" });
  const title = t("{name}'s {year} Wrapped", { name: w.name, year: w.year });
  const bars: { key: string; n: number; label: string }[] = [
    { key: "second", n: w.second_dates, label: t("second dates") },
    { key: "friends", n: w.friends, label: t("just friends") },
    { key: "disaster", n: w.disasters, label: t("disasters") },
  ];
  return (
    <div className="wrapped" data-kind={w.kind}>
      <section className="card wrapped-card wrapped-cover">
        <p className="kicker">{t("Botchelor Wrapped {year}", { year: w.year })}</p>
        <Avatar seed={w.id} name={w.name} hue={w.hue} house={w.house} size={144} eager />
        <h1>{w.name}</h1>
        <p className="wrapped-title">{t(words.title)}</p>
      </section>

      <section className="card wrapped-card">
        <p className="wrapped-big">{w.dates}</p>
        <h2>{w.dates === 1 ? t("aired date") : t("aired dates")}</h2>
        <p className="muted">
          {w.partners === 1 ? t("With one person. Busiest month: {month}.", { month }) : t("With {n} different people. Busiest month: {month}.", { n: w.partners, month })}
        </p>
      </section>

      <section className="card wrapped-card">
        <h2>{t("How they ended")}</h2>
        <ul className="wrapped-bars">
          {bars.map((b) => (
            <li key={b.key} className={`wrapped-bar wrapped-bar-${b.key}`}>
              <span className="wrapped-bar-n">{b.n}</span>
              <span className="wrapped-bar-label">{b.label}</span>
              <meter min={0} max={w.dates} value={b.n} aria-label={b.label} />
            </li>
          ))}
        </ul>
      </section>

      {/* Named only when they came back for more: with one date each, nobody was seen "the most". */}
      {w.top && w.top.dates >= 2 && (
        <section className="card wrapped-card">
          <h2>{t("Saw the most of")}</h2>
          <p className="wrapped-top">
            <Link href={`/characters/${w.top.id}`}>{w.top.name}</Link>
          </p>
          <p className="muted">{t("{n} dates.", { n: w.top.dates })}</p>
          <p>
            <Link href={`/couples/${w.id}/${w.top.id}`} data-track="wrapped-couple">
              {t("Their story so far")}
            </Link>
          </p>
        </section>
      )}

      {w.line && (
        <section className="card wrapped-card">
          <h2>{t("Said it out loud")}</h2>
          <blockquote className="wrapped-line">{`“${w.line.text}”`}</blockquote>
          <p className="muted">
            {fillNodes(t("On a date with {name}. {watch}"), { name: w.line.with, watch: <Link href={`/episodes/${w.line.episode_id}`} data-track="wrapped-watch">{t("Watch it")}</Link> })}
          </p>
        </section>
      )}

      <section className="card wrapped-card wrapped-next">
        <h2>{t("Our guess at next year")}</h2>
        <p className="wrapped-prediction">{t(words.prediction, { first: w.first, top: w.top?.name ?? "", next: w.year + 1 })}</p>
        <p className="cta-row">
          <ShareButton track="share-wrapped" path={wrappedPath(w.id, w.year)} title={title} label={`🔗 ${t("Share this Wrapped")}`} />
          <a className="button secondary" href={wrappedCardPath(w.id, w.year)} target="_blank" rel="noopener" data-track="wrapped-card" data-share="wrapped">
            {t("Get the picture")}
          </a>
        </p>
        <p className="cta-row">
          <Link className="button" href={`/characters/${w.id}`} data-track="wrapped-character">
            {t("Meet {name}", { name: w.first })}
          </Link>
        </p>
        <p className="muted small">{t("From the dates that aired in {year}. The guess is for fun: on the show, the date engine decides every ending.", { year: w.year })}</p>
      </section>
    </div>
  );
}
