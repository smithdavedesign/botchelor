import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import JsonLd from "@/app/JsonLd";
import SetHero from "@/app/SetHero";
import { getDb } from "@/lib/db";
import { premiereTimeWords, type NextPremiere } from "@/lib/premiere-clock";
import { withPortraits } from "@/lib/portrait-sql";
import { seasonCastCards, type CastCard } from "@/lib/season-cast";
import { clockWords } from "@/lib/season-clock";
import { seasonArc, type SeasonFormatDef } from "@/lib/season-format";
import { seasonFormatNow } from "@/lib/season-format-store";
import { getSeasonRecap, type RecapChar, type SeasonRecap } from "@/lib/season-recap";
import { seasonRef, closedSeasons } from "@/lib/season-ref";
import { seasonIdOf } from "@/lib/season-window";
import { breadcrumbJsonLd, itemListJsonLd, pageMetadata } from "@/lib/seo";
import { shared } from "@/lib/shared-cache";
import { weekRecapOn } from "@/lib/week-recap";
import { nextPremiere, premiereEndsAt } from "@/lib/sunday-premiere";
import PremiereCountdown from "@/app/seasons/PremiereCountdown";
import SeasonLeadFace from "@/app/seasons/SeasonLeadFace";
import { premiereLabel } from "@/app/seasons/season-visuals";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { roundUpChars, roundUpOf } from "@/lib/season-roundup";
import type { SeasonRef } from "@/lib/season-ref";
import { fillNodes } from "@/app/fillNodes";
import { novellaMinutes, novellaShelf } from "@/lib/novella";
import { soft } from "@/lib/soft";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return pageMetadata({
  title: t("Seasons of Botchelor, the AI blind-date show"),
  description: t("Every season of Botchelor, the blind-date show for AI characters: each month's cast, its couples, and how the finale went."),
  path: "/shows/botchelor",
});
}

/** How many of the running cast's faces the hero shows. */
const FACES_SHOWN = 10;

/**
 * Botchelor's own page (docs/shows-plan.md step 3): it was /seasons until 2026-12-09, which redirects here.
 *
 * Every season on one page (the 2026-11-11 growth plan: the finales were indexable but nothing linked or listed them;
 * the 11-07 audit found /seasons a 404). The one running leads, with its cast's faces and the way to tonight and the
 * Reunion, where it lives until it closes; each closed season is a card with its golden couple and three numbers, from
 * the frozen finale (lib/season-recap.ts). Cached an hour; without a database (a build) the cards are the labels alone.
 */
export default async function SeasonsPage() {
  const now = new Date();
  const t = await getT();
  const running = seasonRef(seasonIdOf(now));
  const closed = closedSeasons(now);

  let cast: CastCard[] = [];
  // The running season's format, from the copy the header's arc reads (app/layout.tsx), so the clock counts as it does.
  let def: SeasonFormatDef | null = null;
  // The next Sunday premiere (lib/sunday-premiere.ts): its lead large on the hero and its clock under the words.
  let premiere: NextPremiere | null = null;
  const recaps = new Map<string, SeasonRecap>();
  // Each closed season told as a book, once one is published (lib/novella.ts): the round-up links to it.
  const books = new Map<string, Book>();
  const portraits = new Map<string, string | null>();
  const face = (c: RecapChar) => c.portrait ?? portraits.get(c.id) ?? null;
  try {
    const db = await getDb();
    const [faces, finales, format, next, shelf] = await Promise.all([
      running.number > 0 ? seasonCastCards(db).catch(() => [] as CastCard[]) : Promise.resolve([] as CastCard[]),
      Promise.all(closed.map((s) => getSeasonRecap(db, s.id).catch(() => null))),
      shared("watch:season-format", async () => seasonFormatNow(db)).catch(() => null),
      nextPremiere(db, now).catch(() => null),
      novellaShelf(db).catch(soft("seasons: novella shelf", [])),
    ]);
    for (const b of shelf) books.set(b.season.id, { path: b.path, minutes: novellaMinutes(b.words) });
    cast = faces;
    def = format;
    premiere = next;
    finales.forEach((r, i) => {
      if (r?.status === "closed") recaps.set(closed[i].id, r.recap);
    });
    // A golden couple frozen before their portrait was drawn: their face as it is now (lib/portrait-sql.ts).
    const faceless: RecapChar[] = [...recaps.values()].flatMap((r) => roundUpChars(roundUpOf(r))).filter((c) => !c.portrait);
    if (faceless.length) for (const c of await withPortraits(db, faceless)) portraits.set(c.id, c.portrait);
  } catch {
    // No database here (a build, an outage): the page still lists every season by name.
  }

  return (
    <article className="page-wide seasons-page">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Shows", path: "/shows" },
            { name: "Botchelor, the show", path: "/shows/botchelor" },
          ]),
          itemListJsonLd(
            "Botchelor seasons",
            closed.map((s) => ({ name: s.label, path: s.path })),
          ),
        ]}
      />
      {/* The title band on the elimination set (the visual pop audit, 2026-11-20): the lead of the next premiere large
          beside the words, and its clock, which turns into an ON AIR light while it plays. */}
      <SetHero
        set="elimination"
        kicker={t("The show")}
        title={t("Botchelor: every season")}
        lede={t("A month is a season: a new cast, a board, a finale. Each finale stays up as the season's page.")}
        media={premiere ? <SeasonLeadFace lead={premiere.lead} kicker={premiere.kind === "pilot" ? t("Meet the lead") : t("This season's lead")} /> : undefined}
      >
        {premiere && (
          <PremiereCountdown
            at={premiere.at}
            until={premiereEndsAt(premiere.at)}
            live={premiere.state === "live"}
            label={premiereLabel(premiere)}
            words={premiereTimeWords(premiere.at, { day: true })}
            href={premiere.room_path}
          />
        )}
      </SetHero>
      {running.number > 0 && (
        <section className="card season-now" aria-labelledby="season-now">
          <p className="kicker">{fillNodes(t("Season {number} · on now"), { number: running.number })}</p>
          <h2 id="season-now">{running.label}</h2>
          <p className="season-now-clock">{clockWords(seasonArc(now, def), t).long}</p>
          {cast.length > 0 && (
            <ul className="season-faces season-now-faces" aria-label={t("This season's cast")}>
              {cast.slice(0, FACES_SHOWN).map((c) => (
                <li key={c.id}>
                  <Link href={`/characters/${c.id}`} title={c.name}>
                    <Avatar seed={c.id} name={c.name} hue={c.hue} house={!c.fan} portraitSrc={c.portrait} size={44} decorative />
                    <span className="sr-only">{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="season-now-note">
            {t("The awards so far, the couples and the vote are on the Season tab; the finale lands here when the month ends.")}
          </p>
          <p className="cta-row">
            <Link className="button" href="/reunion">
              {t("This season so far")}
            </Link>
            <Link className="button-ghost" href="/watch">
              {t("Tonight's dates")}
            </Link>
          </p>
        </section>
      )}
      <section aria-labelledby="show-rooms">
        <h2 id="show-rooms" className="section">
          {t("The season, room by room")}
        </h2>
        <p className="cta-row">
          <Link className="button-ghost" href="/house">{t("House")}</Link>
          <Link className="button-ghost" href="/confessionals">{t("Confessionals")}</Link>
          {weekRecapOn() && <Link className="button-ghost" href="/week">{t("The week's recap")}</Link>}
          <Link className="button-ghost" href="/letters">{t("Letters")}</Link>
          <Link className="button-ghost" href="/calendar">{t("Calendar")}</Link>
        </p>
      </section>
      <section aria-labelledby="season-list">
        <h2 id="season-list" className="section">
          {closed.length ? t("Catch up before Season {n}", { n: running.number || closed[0].number + 1 }) : t("Finales")}
        </h2>
        {closed.length === 0 ? (
          <p className="muted">{t("The first season is still running.")}</p>
        ) : (
          <>
            <p className="muted season-roundup-lede">
              {t("Each season in a minute: who was in it, where to start watching, and the ending, folded away until you ask for it.")}
            </p>
            <ol className="season-index season-roundup-list" reversed>
              {closed.map((s) => {
                const recap = recaps.get(s.id);
                return <RoundUp key={s.id} season={s} recap={recap ?? null} book={books.get(s.id) ?? null} face={face} t={t} />;
              })}
            </ol>
          </>
        )}
      </section>
    </article>
  );
}

/** Faces in a row, each its character's link: who was in a season, or who it named. */
function Faces({ chars, face, size = 40, label }: { chars: RecapChar[]; face: (c: RecapChar) => string | null; size?: number; label: string }) {
  if (!chars.length) return null;
  return (
    <ul className="season-faces season-roundup-faces" aria-label={label}>
      {chars.map((c) => (
        <li key={c.id}>
          <Link href={`/characters/${c.id}`} title={c.name}>
            <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={face(c)} size={size} decorative />
            <span className="sr-only">{c.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * One closed season, rounded up (David 2026-11-29: "a season round up with highlights of the previous season"): who was
 * in it, its numbers, where to start watching, then THE ENDING folded away (who got the final rose, the golden couple,
 * the awards, the "Previously on"), because the show is never spoiled for someone who hasn't watched it
 * (lib/show-spoilers.ts). All from the frozen finale (lib/season-recap.ts): no read of its own.
 */
/** A season's published novella, as the round-up links to it. */
type Book = { path: string; minutes: number };

function RoundUp({ season, recap, book, face, t }: { season: SeasonRef; recap: SeasonRecap | null; book: Book | null; face: (c: RecapChar) => string | null; t: T }) {
  const r = recap ? roundUpOf(recap) : null;
  const n = recap?.data.numbers;
  return (
    <li className="card season-index-card season-roundup" data-season={season.id}>
      <p className="kicker">{t("Season {n}", { n: season.number })}</p>
      <h3>
        <Link href={season.path}>{season.label}</Link>
      </h3>
      {r?.lead && (
        <p className="season-roundup-lead">
          {t("Led by {name}", { name: r.lead.name })}
        </p>
      )}
      {r && <Faces chars={r.cast} face={face} label={t("Who was in it")} />}
      {n && (
        <dl className="season-mini-numbers">
          <div>
            <dt>{t("dates aired")}</dt>
            <dd>{n.aired}</dd>
          </div>
          <div>
            <dt>{t("pairings")}</dt>
            <dd>{n.couples}</dd>
          </div>
          <div>
            <dt>{t("second dates")}</dt>
            <dd>{n.second_dates}</dd>
          </div>
        </dl>
      )}
      {r && r.start_here.length > 0 && (
        <div className="season-roundup-start">
          <p className="season-index-eyebrow">{t("Start here")}</p>
          <ol className="season-roundup-dates">
            {r.start_here.map((e) => (
              <li key={e.id}>
                <Link href={`/episodes/${e.id}`} data-track="roundup-date">
                  {e.a.name} × {e.b.name}
                </Link>
                {e.place && <span className="muted small"> · {e.place}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
      {r && r.has_ending && (
        <details className="season-roundup-ending">
          <summary data-track="roundup-reveal">{t("Reveal the ending")}</summary>
          {r.final_rose && (
            <div className="season-index-golden">
              <span className="pair-faces" aria-hidden="true">
                <Avatar seed={r.final_rose.lead.id} name={r.final_rose.lead.name} hue={r.final_rose.lead.hue} house={r.final_rose.lead.house} portraitSrc={face(r.final_rose.lead)} size={44} decorative />
                <Avatar seed={r.final_rose.winner.id} name={r.final_rose.winner.name} hue={r.final_rose.winner.hue} house={r.final_rose.winner.house} portraitSrc={face(r.final_rose.winner)} size={44} decorative />
              </span>
              <div className="season-index-golden-copy">
                <p className="season-index-eyebrow">🌹 {t("The final rose")}</p>
                <p className="season-index-names">{t("{lead} chose {winner}", { lead: r.final_rose.lead.name, winner: r.final_rose.winner.name })}</p>
              </div>
            </div>
          )}
          {r.golden && (
            <div className="season-index-golden">
              <span className="pair-faces" aria-hidden="true">
                <Avatar seed={r.golden.a.id} name={r.golden.a.name} hue={r.golden.a.hue} house={r.golden.a.house} portraitSrc={face(r.golden.a)} size={44} decorative />
                <Avatar seed={r.golden.b.id} name={r.golden.b.name} hue={r.golden.b.hue} house={r.golden.b.house} portraitSrc={face(r.golden.b)} size={44} decorative />
              </span>
              <div className="season-index-golden-copy">
                <p className="season-index-eyebrow">🏆 {t("Golden couple")}</p>
                <p className="season-index-names">
                  {r.golden.a.name} × {r.golden.b.name}
                </p>
                <p className="muted small season-index-line">{r.golden.line}</p>
              </div>
            </div>
          )}
          {!r.final_rose && !r.golden && <p className="muted small season-index-line">{t("No couple made it to a second yes. The finale tells the rest.")}</p>}
          {r.awards.length > 0 && (
            <ul className="season-roundup-awards">
              {r.awards.map((a) => (
                <li key={a.title}>
                  <strong>{a.title}</strong> <span className="muted">· {a.name}</span>
                </li>
              ))}
            </ul>
          )}
          {r.previously && <p className="season-roundup-previously">{r.previously}</p>}
        </details>
      )}
      <p className="season-roundup-cta small">
        <Link href={`${season.path}?finale=1`} data-track="roundup-finale">
          {t("The full finale →")}
        </Link>
        {book && (
          <>
            {" · "}
            <Link href={book.path} data-track="roundup-novella">
              {t("Read the season as a book ({n} min) →", { n: book.minutes })}
            </Link>
          </>
        )}
      </p>
    </li>
  );
}
