import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { getDb } from "@/lib/db";
import { getMetaT, getT, urlLocale } from "@/lib/i18n/server";
import { topRatedCharacters, type TopRated } from "@/lib/ratings";
import { RATING_CATEGORIES, type RatingCategory } from "@/lib/rules";
import { pageMetadata } from "@/lib/seo";
import { sharedStale } from "@/lib/shared-cache";
import { soft } from "@/lib/soft";

// Dynamic since its words follow the visitor's language (docs/i18n.md); the standings are kept a minute in memory.
export const dynamic = "force-dynamic";

/** How many a title's board shows. */
const PER_TITLE = 3;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("The Heartsease Awards: vote for any Botchelor character, any time"),
    description: t("Hottest, biggest flirt, best villain, messiest: give any Botchelor character a title and see who's winning each one, live."),
    path: "/awards",
    lang: await urlLocale(),
  });
}

/**
 * The Heartsease Awards (the Heartsease world PRD, phase 1, 2026-12-12; David: "open to vote or review any character
 * anytime"): every title's standings, live, all time. A title is a vote like the two ratings (lib/ratings.ts,
 * character_ratings), given on a character's page or over MCP (rate_character). Just for fun: it never changes a date,
 * the odds or anyone's points. Kept a minute (lib/shared-cache.ts); without a database it says the standings are coming.
 */
export default async function AwardsPage() {
  let boards: { id: RatingCategory; top: TopRated[] }[] = [];
  try {
    const db = await getDb();
    boards = await sharedStale(
      "awards:boards",
      () => Promise.all(RATING_CATEGORIES.map(async (c) => ({ id: c.id, top: await topRatedCharacters(db, c.id, PER_TITLE) }))),
      60 * 1000,
    );
  } catch (e) {
    boards = soft("awards: boards", [] as typeof boards)(e);
  }
  const t = await getT();
  const byId = new Map(boards.map((b) => [b.id, b.top]));
  return (
    <article className="page-wide awards-page">
      <header>
        <p className="kicker">{t("Heartsease-on-Sea")}</p>
        <h1>{t("The Heartsease Awards")}</h1>
        <p className="lede">{t("Voting never closes. Give any character a title on their page, change your mind whenever you like, and watch the standings move.")}</p>
      </header>
      <div className="boards">
        {/* Only titles someone has voted for (the PRD's review, 2026-12-12): nine mostly blank cards read as a dead page. */}
        {RATING_CATEGORIES.filter((c) => (byId.get(c.id) ?? []).length > 0).map((c) => {
          const top = byId.get(c.id) ?? [];
          return (
            <section key={c.id} className="card board" aria-labelledby={`award-${c.id}`}>
              <h2 id={`award-${c.id}`}>
                <span aria-hidden>{c.emoji}</span> {t(c.board)}
              </h2>
              <ol className="board-list">
                {top.map((r) => (
                  <li key={r.id}>
                    <Link href={`/characters/${r.id}#ratings`}>
                      <Avatar seed={r.id} name={r.name} hue={r.hue} house={r.house} portraitSrc={r.portrait} size={32} decorative />
                      <span>{r.name}</span>
                    </Link>{" "}
                    <span className="muted small">{r.count === 1 ? t("1 vote") : t("{n} votes", { n: r.count })}</span>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
      {boards.every((b) => b.top.length === 0) && <p className="muted">{t("No title has a vote yet. Be the first: open a character and give them one.")}</p>}
      <p className="muted small">{t("Just for fun: votes never change a date, the odds or anyone's points.")}</p>
      <p>
        <Link className="button" href="/characters">
          {t("Find a character to vote for")}
        </Link>
      </p>
    </article>
  );
}
