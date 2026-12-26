import Link from "next/link";
import Avatar from "@/app/Avatar";
import { english, type T } from "@/lib/i18n/translate";
import { showDay, showLastDay, type ShowRow } from "@/lib/show-rows";
import { storyLines } from "@/lib/show-story";

/**
 * The other shows on /watch (docs/shows-plan.md step 4): a card for each second show on now or coming up, with its
 * cast's faces, its story so far and a way in. Renders nothing while Botchelor is the only show.
 */
export default function ShowRows({ rows, t = english }: { rows: ShowRow[]; t?: T }) {
  if (!rows.length) return null;
  return (
    <section className="watch-block watch-shows" aria-labelledby="more-shows">
      <h2 id="more-shows" className="watch-block-head">
        {t("More shows")}
      </h2>
      <ul className="watch-shows-list">
        {rows.map((s) => (
          <li key={s.id} className="card watch-show-card">
            <p className="kicker">
              {s.state === "now"
                ? t("On now · until {day}", { day: showLastDay(s.season.ends_at) })
                : t("Season {n} starts {day}", { n: s.season.number ?? 1, day: showDay(s.season.starts_at) })}
            </p>
            <h3>
              <span aria-hidden="true">{s.emoji}</span> {s.title}
            </h3>
            <p className="muted small">{(s.story && storyLines(s.story, t).previously) ?? t(s.pitch)}</p>
            {s.story && <p className="small">{storyLines(s.story, t).tonight}</p>}
            {s.cast.length > 0 && (
              <ul className="season-faces" aria-label={t("The cast")}>
                {s.cast.map((c) => (
                  <li key={c.id}>
                    <Link href={`/characters/${c.id}`} title={c.name} prefetch={false} data-track="watch-show-face">
                      <Avatar seed={c.id} name={c.name} hue={c.hue} portraitSrc={c.portrait} size={40} decorative />
                      <span className="sr-only">{c.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="cta-row">
              {s.room && (
                <Link className="button" href={s.room} prefetch={false} data-track="watch-show-date">
                  {t("Watch the latest date")}
                </Link>
              )}
              <Link className={s.room ? "button-ghost" : "button"} href={`/shows/${s.id}`} prefetch={false} data-track="watch-show-page">
                {t("About the show")}
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
