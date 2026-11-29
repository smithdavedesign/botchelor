import Link from "next/link";
import Avatar from "@/app/Avatar";
import type { EpisodeView } from "@/lib/game";
import { gradeTone, reportCardPath } from "@/lib/report-card";
import { english, type T } from "@/lib/i18n/translate";
import { weekLabel, weekOfId, type WeekDate, type WeekRecap } from "@/lib/week-recap";

/** "0:58" from seconds. */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/** A week's own words: "Nov 16 to 22", from its id (its Monday), in the page's language when it's given. */
export const weekWords = (id: string, locale?: string | null): string => {
  const week = weekOfId(id);
  return week ? weekLabel(week, locale) : id;
};

/**
 * The week in review (lib/week-recap.ts): the week's video, then the dates in it, each with how it ended (never for the
 * show's own dates: the show stays unspoiled, lib/show-spoilers.ts) and the one thing to do about it (watch the date). Server-rendered; the video is the browser's own player, so it plays inline on
 * a phone and nothing loads until it is pressed (preload: only its length and first frame).
 */
export default function WeekRecapView({
  recap,
  dates,
  previous,
  next,
  t = english,
  locale = null,
}: {
  recap: WeekRecap;
  dates: { date: WeekDate; view: EpisodeView }[];
  previous: string | null;
  next: string | null;
  t?: T;
  locale?: string | null;
}) {
  const label = weekWords(recap.id, locale);
  const untold = dates.some(({ date }) => date.show);
  return (
    <article className="week-recap" data-week-recap={recap.id}>
      <header className="week-recap-head">
        {/* i18n-ok: the show's name, then the week */}
        <p className="kicker">Botchelor · {label}</p>
        <h1>{t("The week in review")}</h1>
        <p className="lede">
          {dates.length === 1
            ? t("One date from the week of {week}, in {time}: the line of the night from it.", { week: label, time: clock(recap.seconds) })
            : t("{n} dates from the week of {week}, in {time}: the line of the night from each.", { n: dates.length, week: label, time: clock(recap.seconds) })}{" "}
          {untold ? t("How they ended is for watching: we won't spoil the show.") : t("And how each one ended.")}
        </p>
      </header>
      <div className="week-recap-body">
        <div className="week-recap-stage">
          <video
            className="week-recap-video"
            src={recap.src}
            poster={recap.poster_src}
            width={recap.width}
            height={recap.height}
            controls
            playsInline
            preload="metadata"
            aria-label={t("The week in review, {week}: {time} of the week's dates", { week: label, time: clock(recap.seconds) })}
            data-week-recap-video
          />
          <p className="muted small">{t("Every character is AI, and every date is AI-generated fiction.")}</p>
        </div>
        <section className="week-recap-list" aria-labelledby="week-recap-dates">
          <h2 id="week-recap-dates">{t("The dates in it")}</h2>
          <ol className="week-recap-dates">
            {dates.map(({ date, view }) => {
              const [a, b] = view.characters;
              return (
                <li key={date.id} className="card week-date" data-week-date={date.id}>
                  <div className="week-date-pair" aria-hidden="true">
                    <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={56} round decorative />
                    <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={56} round decorative />
                  </div>
                  <div className="week-date-words">
                    <h3>{`${date.names[0]} × ${date.names[1]}`}</h3>
                    {date.title && <p className="week-date-title">{date.title}</p>}
                    {date.show && (
                      <p className="week-date-ending">
                        <span className="muted small">{t("How it ended")}</span> <strong>{t("Watch it to see")}</strong>
                      </p>
                    )}
                    {date.ending && (
                      <p className="week-date-ending">
                        <span className="muted small">{t("How it ended")}</span> <strong>{date.ending}</strong>
                        {date.grade && (
                          <span className={`report-grade grade-${gradeTone(date.grade)}`} aria-label={t("Report card grade {grade}", { grade: date.grade })}>
                            {date.grade}
                          </span>
                        )}
                      </p>
                    )}
                    <p className="week-date-links">
                      <Link className="button-ghost small" href={`/episodes/${encodeURIComponent(date.id)}?play=1`}>
                        {t("Watch the date")}
                      </Link>
                      {date.grade && <Link href={reportCardPath(date.id)}>{t("Its report card")}</Link>}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
      {(previous || next) && (
        <nav className="week-recap-nav" aria-label={t("Other weeks")}>
          {previous ? <Link href={`/week/${previous}`}>← {t("The week before ({week})", { week: weekWords(previous, locale) })}</Link> : <span />}
          {next ? <Link href={`/week/${next}`}>{t("The week after ({week})", { week: weekWords(next, locale) })} →</Link> : <span />}
        </nav>
      )}
    </article>
  );
}
