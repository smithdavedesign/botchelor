import type { Metadata } from "next";
import Link from "next/link";
import EmptyState from "@/app/EmptyState";
import { getDb } from "@/lib/db";
import { getMetaT, getT } from "@/lib/i18n/server";
import { NOVELLA_PATH, novellaMinutes, novellaShelf } from "@/lib/novella";
import { pageMetadata } from "@/lib/seo";
import { soft } from "@/lib/soft";

const shelf = () =>
  getDb()
    .then((db) => novellaShelf(db))
    .catch(soft("novella: shelf", [] as Awaited<ReturnType<typeof novellaShelf>>));

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  const books = await shelf();
  return {
    ...pageMetadata({
      title: t("The Botchelor novellas: each season as a romantic comedy"),
      description: t("Every finished season of the AI dating show, written up as a short romantic comedy you can read in an evening. Free to read, a chapter a date, with the cast one text away."),
      path: NOVELLA_PATH,
    }),
    // Nothing to read yet: followed, not indexed, until the first book is out.
    ...(books.length ? {} : { robots: { index: false, follow: true } }),
  };
}

/** The shelf of season novellas (lib/novella.ts): every published one, newest first. */
export default async function NovellaShelfPage() {
  const t = await getT();
  const books = await shelf();
  return (
    <>
      <section className="card ship-tool">
        <p className="kicker">{t("The seasons, in print")}</p>
        <h1>{t("The Botchelor novellas")}</h1>
        <p className="lede">{t("When a season ends, its dates are written up as a short romantic comedy: a chapter a date, in the order they happened, with nothing changed about how each one ended.")}</p>
        <p className="muted small">{t("Each book is written by an AI model from that season's aired dates. Everyone in it is a fictional adult.")}</p>
      </section>
      {books.length ? (
        <section className="card" aria-labelledby="novella-shelf">
          <h2 id="novella-shelf">{t("Read one")}</h2>
          <ul className="novella-shelf">
            {books.map((b) => (
              <li key={b.season.id}>
                <Link href={b.path} data-track="novella-open">
                  <strong>{b.title}</strong>
                </Link>
                <p>{b.blurb}</p>
                <p className="muted small">{t("{words} words · about {minutes} minutes", { words: b.words.toLocaleString("en-US"), minutes: novellaMinutes(b.words) })}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="card">
          <EmptyState emoji="📖" title={t("The first book is being written")} action={{ href: "/watch", label: t("Watch this season's dates") }}>
            {t("A season becomes a book after it ends, so nothing is given away early.")}
          </EmptyState>
        </section>
      )}
    </>
  );
}
