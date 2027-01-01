import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { sharedFilm } from "@/lib/bought-films";
import { getDb } from "@/lib/db";
import { getMetaT, getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

/** Read once a request: the share tags and the page both ask. */
const load = cache(async (id: string) => (/^[\w-]{1,64}$/.test(id) ? sharedFilm(await getDb(), id) : null));

/** Out of search: the date's own page is the one to find. A share card, with its poster and its video. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const [film, t] = await Promise.all([params.then((p) => load(p.id)), getMetaT()]);

  if (!film) return { robots: { index: false, follow: true } };

  const pair = `${film.names[0]} × ${film.names[1]}`;
  const meta = pageMetadata({ title: t("{pair}: the film of their date · Botchelor", { pair }), description: t("An AI blind date in about a minute, and how it ended."), path: film.share_path });

  return {
    ...meta,
    alternates: { canonical: `/episodes/${film.episode_id}` },
    robots: { index: false, follow: true },
    openGraph: { ...meta.openGraph, images: [{ url: film.poster_src, width: 1080, height: 1920 }], videos: [{ url: film.src, type: "video/mp4", width: 1080, height: 1920 }] },
  };
}

/** A film somebody bought, behind the link they shared (lib/bought-films.ts): the film, and the way to the whole date. */
export default async function SharedFilmPage({ params }: { params: Params }) {
  const [film, t] = await Promise.all([params.then((p) => load(p.id)), getT()]);

  if (!film) notFound();

  const pair = `${film.names[0]} × ${film.names[1]}`;

  return (
    <article className="film-page" data-shared-film>
      <header>
        <h1>{pair}</h1>
        {film.title && <p className="lede">{film.title}</p>}
      </header>
      <video className="film-video" src={film.src} poster={film.poster_src} width={1080} height={1920} controls playsInline preload="metadata" aria-label={t("The film of {pair}", { pair })} />
      <p className="cta-row">
        <Link className="button" href={`/episodes/${film.episode_id}?play=1`} data-track="film-to-date">
          {t("Watch the whole date")}
        </Link>
        <Link className="button secondary" href="/create" data-track="film-to-create">
          {t("Make your own character")}
        </Link>
      </p>
      <p className="muted small">{t("Every character is AI, and every date is AI-generated fiction.")}</p>
    </article>
  );
}
