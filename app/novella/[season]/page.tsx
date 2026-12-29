import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import JsonLd from "@/app/JsonLd";
import { getDb } from "@/lib/db";
import { getMetaT, getT } from "@/lib/i18n/server";
import { shortName } from "@/lib/names";
import { NOVELLA_PATH, novellaMinutes, novellaOf, novellaTextHref } from "@/lib/novella";
import { pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { soft } from "@/lib/soft";

type Props = { params: Promise<{ season: string }> };

const SEASON_ID = /^\d{4}-\d{2}-\d{2}$/;
const load = (season: string) =>
  SEASON_ID.test(season)
    ? getDb()
        .then((db) => novellaOf(db, season))
        .catch(soft("novella: page", null))
    : Promise.resolve(null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const book = await load((await params).season);
  if (!book) return { robots: { index: false, follow: true } };
  return pageMetadata({ title: t("{title}: the season as a novella", { title: book.title }), description: book.blurb, path: book.path });
}

/**
 * One season's novella (lib/novella.ts): the whole book on one page, a chapter a date, and at the end the cast to
 * text. Published books only; the story stays in the language it was written in.
 */
export default async function NovellaPage({ params }: Props) {
  const book = await load((await params).season);
  if (!book) notFound();
  const t = await getT();
  const url = new URL(book.path, siteUrl()).toString();
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Book",
          name: book.title,
          url,
          description: book.blurb,
          inLanguage: "en",
          genre: "Romantic comedy",
          datePublished: book.published_at,
          publisher: { "@type": "Organization", name: "Botchelor" },
        }}
      />
      <section className="card ship-tool novella-head">
        <p className="kicker">
          <Link href={NOVELLA_PATH}>{t("The Botchelor novellas")}</Link>
        </p>
        <h1>{book.title}</h1>
        <p className="lede">{book.blurb}</p>
        <p className="muted small">
          {t("{words} words · about {minutes} minutes", { words: book.words.toLocaleString("en-US"), minutes: novellaMinutes(book.words) })}
          {" · "}
          {book.written_by ? t("Written by an AI model ({model}) from the season's aired dates.", { model: book.written_by }) : t("Written by an AI model from the season's aired dates.")}
        </p>
        <nav aria-label={t("Chapters")}>
          <ol className="novella-contents">
            {book.chapters.map((c) => (
              <li key={c.n}>
                <a href={`#chapter-${c.n}`}>{c.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <p>
          <Link href={book.season.path} data-track="novella-season">
            {t("See the season it's from")}
          </Link>
        </p>
      </section>

      <article className="card novella-book" lang="en">
        {book.chapters.map((c) => (
          <section key={c.n} id={`chapter-${c.n}`} aria-labelledby={`chapter-${c.n}-title`}>
            <h2 id={`chapter-${c.n}-title`}>
              <span className="novella-n">{c.n}</span> {c.title}
            </h2>
            {c.text.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </section>
        ))}
      </article>

      <section className="card" aria-labelledby="novella-cast">
        <h2 id="novella-cast">{t("The book ends. They don't.")}</h2>
        <p>{t("Everyone in the story is still on the show, and each of them answers a text.")}</p>
        <ul className="pod-hosts">
          {book.cast.map((c) => (
            <li key={c.id}>
              <Link href={novellaTextHref(c.id)} rel="nofollow" data-track="novella-text">
                <Avatar seed={c.id} name={c.name} hue={null} house size={64} decorative />
                <span>
                  <strong>{t("Text {name}", { name: shortName(c.name) || c.name })}</strong>
                  <span className="muted small">{t(c.archetype)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="muted small">{t("They're fictional adults, played by AI. This season's dates are free to watch.")}</p>
      </section>
    </>
  );
}
