import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import { knownCharacterOnce } from "@/app/known-once";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";
import { characterTimeline, characterTimelineOn, timelinePath, type TimelineEra, type TimelineMoment } from "@/lib/character-timeline";
import { getDb } from "@/lib/db";
import { getPublicCharacter } from "@/lib/game";
import { userIdFromCookieStore } from "@/lib/http";
import { getLocale, getMetaT, getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { shortName } from "@/lib/names";
import { ROLE_LABEL } from "@/lib/profile/credits";
import { RATING_CATEGORIES } from "@/lib/rules";
import { isMonthlySeason } from "@/lib/season-ref";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  // An unknown id gets the not-found page's title and robots (app/NotFoundBeforeLoading.tsx notFoundFirst).
  await notFoundFirst(() => knownCharacterOnce(id));
  if (!characterTimelineOn()) notFound();
  const c = await getPublicCharacter(await getDb(), id, userIdFromCookieStore(await cookies()));
  if (!c) return { title: t("Character not found · Botchelor"), robots: { index: false, follow: false } };
  return {
    title: t("{name}'s timeline · Botchelor", { name: c.name }),
    description: t("{name} on Botchelor, season by season: every season they were in, as what, and what the town has on record.", { name: c.name }),
    alternates: { canonical: timelinePath(c.id) },
    // The character's own page carries the content, and a ceremony's result is folded here, not hidden: followed, not indexed.
    robots: { index: false, follow: true },
  };
}

const BOARD = new Map(RATING_CATEGORIES.map((c) => [c.id as string, c.board]));

/** What a rose ceremony decided, in the visitor's language; the ledger's own sentence when the ceremony's row is gone. */
function showWords(m: TimelineMoment, t: T): string {
  const { week, lead } = m;
  if (m.kind === "saved" && week !== null) return t("Week {n}: saved by the audience's vote at the rose ceremony.", { n: week });
  if (!lead) return m.line;
  if (m.kind === "final_rose") return t("Got {lead}'s final rose.", { lead });
  if (m.kind === "runner_up") return t("Made {lead}'s final two and didn't get the final rose.", { lead });
  if (week === null) return m.line;
  if (m.kind === "rose") return t("Week {n}: kept a rose from {lead}.", { n: week, lead });
  if (m.kind === "date_rose") return t("Week {n}: earned a rose on a date with {lead}, before the ceremony.", { n: week, lead });
  if (m.kind === "sent_home") return t("Week {n}: sent home by {lead} at the rose ceremony.", { n: week, lead });
  return m.line;
}

/**
 * A character's timeline (lib/character-timeline.ts; the Heartsease world PRD, phase 4): every season it was part of as
 * an era, oldest first, with what the town has on record there. What the rose ceremonies decided is folded under each
 * era and never opens by itself, as an ended season's own page keeps it ("the show should remain unspoiled",
 * lib/show-spoilers.ts). A secret is the show's own words, in English like its scenes. No model call on a view.
 */
export default async function TimelinePage({ params }: Props) {
  if (!characterTimelineOn()) notFound();
  const { id } = await params;
  const db = await getDb();
  const viewerId = userIdFromCookieStore(await cookies());
  const c = await getPublicCharacter(db, id, viewerId);
  if (!c) notFound();
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  // A private character (its owner's choice): everyone but the owner sees only its name, as on its card.
  if (c.private && c.owner_id !== viewerId) {
    return (
      <article className="character-private">
        <p className="kicker">{t("Timeline")}</p>
        <h1>{c.name}</h1>
        <p className="muted">{t("🔒 Their creator keeps this character private.")}</p>
        <p>
          <Link href="/characters">{t("← Every character")}</Link>
        </p>
      </article>
    );
  }
  const timeline = await characterTimeline(db, id, { viewerId });
  if (!timeline) notFound();
  const first = shortName(c.name);
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  // One of the show's own months reads in the visitor's language; another show's season keeps the name its registry gave it.
  const monthOf = (e: TimelineEra) => (isMonthlySeason(e.season_id) ? new Date(`${e.season_id}T00:00:00Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" }) : e.label);
  const townWords = (m: TimelineMoment) => {
    const board = m.kind === "award" && m.category ? BOARD.get(m.category) : null;
    if (board && m.year) {
      return (
        <Link href={`/awards/${m.year}`} data-track="timeline-awards">
          {t("The Heartsease Awards {year}: voted {title} by the audience.", { year: m.year, title: t(board) })}
        </Link>
      );
    }
    if (m.kind === "secret_out" && m.secret) {
      return (
        <>
          {t("A secret of theirs came out:")} <q>{m.secret}</q>
        </>
      );
    }
    return m.line;
  };

  return (
    <article className="character-timeline">
      <p className="muted season-back">
        <Link href={`/characters/${c.id}`}>← {t("Back to {name}", { name: first })}</Link>
      </p>
      <header className="timeline-head">
        <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} size={72} />
        <div>
          <p className="kicker">{t("Timeline")}</p>
          <h1>{t("{name}'s timeline", { name: c.name })}</h1>
        </div>
      </header>
      <p className="lede">{t("Season by season, from the public record. What the rose ceremonies decided stays folded until you open it.")}</p>
      {timeline.first_aired && <p className="muted">{t("First date aired {date}.", { date: day(timeline.first_aired) })}</p>}
      {timeline.eras.length === 0 ? (
        <p className="card">{t("Nothing on the record yet. Once {name} has been part of a season, it starts here.", { name: first })}</p>
      ) : (
        <ol className="timeline-eras">
          {timeline.eras.map((e) => (
            <li key={e.season_id} className="card timeline-era" data-era-when={e.when} data-era-role={e.role ?? "none"}>
              <h2 className="timeline-era-head">
                <Link href={e.path} data-track="timeline-season">
                  {e.number ? `${t("Season {n}", { n: e.number })} · ` : ""}
                  {monthOf(e)}
                </Link>
                {e.format_title && <span className="muted">{e.format_title}</span>}
                {e.when === "now" && <span className="chip">{t("On now")}</span>}
                {e.when === "next" && <span className="chip">{t("Coming up")}</span>}
              </h2>
              {e.lead && <p className="timeline-era-name">{t("The {name} era", { name: e.lead })}</p>}
              {(e.role || e.dates > 0) && (
                <p className="timeline-era-part">
                  {e.role && (
                    <strong>
                      {t(ROLE_LABEL[e.role])}
                      {e.withdrawn ? ` ${t("(left the cast)")}` : ""}
                    </strong>
                  )}
                  {e.dates > 0 && (
                    <span className="muted">
                      {e.role ? " · " : ""}
                      {e.dates} {e.dates === 1 ? t("aired date") : t("aired dates")}
                    </span>
                  )}
                </p>
              )}
              {e.town.length > 0 && (
                <ul className="timeline-moments" data-moments="town">
                  {e.town.map((m, i) => (
                    <li key={`${m.kind}-${m.at}-${i}`} data-moment={m.kind}>
                      <time dateTime={m.at} className="muted">
                        {day(m.at)}
                      </time>{" "}
                      {townWords(m)}
                    </li>
                  ))}
                </ul>
              )}
              {(e.show.length > 0 || e.honours.length > 0) && (
                <details className="timeline-spoilers">
                  {/* A season without ceremonies (Open Season) still has honours to fold: its awards. */}
                  <summary data-track="timeline-spoilers">{e.show.length > 0 ? t("Spoilers inside: what the rose ceremonies decided") : t("Spoilers inside: the season's honours")}</summary>
                  <ul className="timeline-moments" data-moments="show">
                    {e.show.map((m, i) => (
                      <li key={`${m.kind}-${m.at}-${i}`} data-moment={m.kind}>
                        {showWords(m, t)}
                      </li>
                    ))}
                    {e.honours.map((h) => (
                      <li key={h.key} data-moment="honour">
                        {h.label}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
