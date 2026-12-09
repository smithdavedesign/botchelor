import type { Metadata } from "next";
import Link from "next/link";
import JsonLd from "@/app/JsonLd";
import CountUp from "@/app/motion/CountUp";
import PromoVideo from "@/app/PromoVideo";
import { busiestDay, claudeShare, dayNumber, episodes, longDay, MAKING_OF, MAKING_OF_PATH, REPO_URL, shortDay, type Frame, type MakingOf } from "@/lib/making-of";
import { PROMO } from "@/lib/promo-videos";
import { pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { fillNodes } from "@/app/fillNodes";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import { msg, type T } from "@/lib/i18n/translate";
import MemoryMap from "@/app/MemoryMap";
import NewsletterInline from "@/app/NewsletterInline";
import Episodes from "./Episodes";
import TimeMachine from "./TimeMachine";
import s from "./making-of.module.css";

const { totals, days, frames, first, dayOne } = MAKING_OF;
const n = (x: number) => x.toLocaleString("en-US");

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("The making of Botchelor: {days} days, built in public · Botchelor", { days: totals.days }),
  description: t("How one person and a crew of AI agents built Botchelor: {n} pull requests in {days} days, day by day, in {n2} screenshots and a time-lapse.", { n: n(totals.prs), days: totals.days, n2: n(totals.screenshots) }),
  path: MAKING_OF_PATH,
  // A JPEG (about 70 KB; the PNG was 840 KB), kept a week at the edge by next.config.ts.
  image: { url: "/making-of/share.jpg", width: 1200, height: 630, alt: "The making of Botchelor: the site on a laptop and a phone, day by day", type: "image/jpeg" },
});
}

/** How many of day one's commits the page lists before "and N more". */
const DAY_ONE_SHOWN = 7;

/** How a change gets made, in the order it happens (app/about's "How it's made" says the same, shorter). */
const LINE: { title: string; body: string }[] = [
  { title: msg("A task"), body: msg("From the founder, an audit, or a report filed by one of the AI visitors that try the show.") },
  { title: msg("An agent writes it"), body: msg("Claude Code, on its own copy of the code, tests included. Several work at once.") },
  { title: msg("A pull request"), body: msg("Every change, however small: {n} so far.") },
  { title: msg("Seven checks"), body: msg("Types, four shards of tests, a build and browser tests. One red check and it waits.") },
  { title: msg("It merges itself"), body: msg("Once every check is green, and botchelor.com deploys from main.") },
  { title: msg("Screenshots"), body: msg("For new features, a real browser, usually on the live site, saved next to the code. You've been scrolling through them.") },
];

/**
 * The data's own words in the page's language (lib/making-of-words.ts marks them): each episode's title and blurb and
 * each screenshot's caption, translated here on the server so the client parts get them ready. PR titles stay as written.
 */
function translated(data: MakingOf, t: T): Pick<MakingOf, "chapters" | "frames"> {
  return {
    chapters: data.chapters.map((c) => ({ ...c, title: t(c.title), blurb: t(c.blurb) })),
    frames: data.frames.map((f): Frame => ({ ...f, caption: t(f.caption) })),
  };
}

/**
 * The making of Botchelor (2026-11-23): the site as it grew, from the screenshots its pull requests committed, for the
 * curious, for Hacker News and Product Hunt. Every number comes from git and GitHub through lib/making-of-data.json
 * (scripts/making-of/collect.mjs); nothing here reads the database. Open without the 18+ gate (proxy.ts UNGATED_PAGES):
 * every picture on it is from the PG show.
 */
export default async function MakingOfPage() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const words = translated(MAKING_OF, t);
  const eps = episodes({ ...MAKING_OF, ...words });
  const busiest = busiestDay(days);
  const shown = dayOne.slice(0, DAY_ONE_SHOWN);
  const moreThatDay = dayOne.filter((c) => c.pr).length - shown.filter((c) => c.pr).length;

  const base = siteUrl();
  return (
    <article className={`page-wide ${s.page}`}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "VideoObject",
          name: `The making of Botchelor: ${totals.days} days in under a minute`,
          description: t("A time-lapse of botchelor.com being built, day by day, from the screenshots its pull requests committed."),
          thumbnailUrl: `${base}${PROMO.makingOf.poster}`,
          contentUrl: `${base}${PROMO.makingOf.src}`,
          uploadDate: MAKING_OF.last,
          embedUrl: `${base}${MAKING_OF_PATH}`,
        }}
      />
      <header className={s.band}>
        <div className={s.bandInner}>
          <p className={s.kicker}>
            <span className={s.rec} aria-hidden="true" /> {t("The making of Botchelor")}
          </p>
          <h1 className={s.title}>
            {t("{n} days,", { n: totals.days })} <em>{t("on camera.")}</em>
          </h1>
          <p className={s.lede}>
            {t(
              "Botchelor is a blind-date show for original characters. One person and a crew of AI agents built it in the open: {prs} pull requests in {days} days, and along the way {shots} screenshots from a real browser, each taken as proof that a change worked. Here are {frames} of them, day by day.",
              { prs: n(totals.prs), days: totals.days, shots: n(totals.screenshots), frames: frames.length },
            )}
          </p>
          <TimeMachine frames={words.frames} days={days} chapters={words.chapters} first={first} />
          <details className={s.dataTable}>
            <summary>{t("The chart as a table")}</summary>
            <table>
              <caption className="sr-only">{t("Pull requests merged each day, Pacific time")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("Day")}</th>
                  <th scope="col">{t("Date")}</th>
                  <th scope="col">{t("Pull requests merged")}</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>{dayNumber(d.day, first)}</td>
                    <td>{longDay(d.day, locale)}</td>
                    <td>{d.prs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      </header>

      <dl className={s.stats}>
        <div>
          <dt>{t("days from the first line")}</dt>
          <dd>
            <CountUp value={totals.days} />
          </dd>
        </div>
        <div>
          <dt>{t("pull requests merged")}</dt>
          <dd>
            <CountUp value={totals.prs} />
          </dd>
        </div>
        <div title={t("{a} of {b}", { a: n(totals.byClaude), b: n(totals.prs) })}>
          <dt>{t("of them opened by Claude Code")}</dt>
          <dd>
            <CountUp value={claudeShare(totals)} suffix="%" />
          </dd>
        </div>
        <div>
          <dt>{t("screenshots committed")}</dt>
          <dd>
            <CountUp value={totals.screenshots} />
          </dd>
        </div>
        <div>
          <dt>{t("merged on the busiest day, {day}", { day: shortDay(busiest.day, locale) })}</dt>
          <dd>
            <CountUp value={busiest.prs} />
          </dd>
        </div>
      </dl>

      <section className={s.dayOne} aria-labelledby="day-one">
        <div className={s.dayOneWords}>
          <p className={s.sectionKicker}>{t("Day one")}</p>
          <h2 id="day-one">{t("An idea before breakfast, a show by the afternoon.")}</h2>
          <p>
            {t(
              "The first commit is one line describing the show. Six hours later the first working version merged, with its tests passing. Here's day one, as git remembers it.",
            )}
          </p>
        </div>
        <ol className={s.script}>
          {shown.map((c) => (
            <li key={`${c.time}-${c.pr ?? "idea"}`}>
              <time className={s.scriptTime}>{c.time}</time>
              <span className={s.scriptLine}>
                {c.pr ? (
                  <a href={`${REPO_URL}/pull/${c.pr}`} rel="noopener" target="_blank">
                    #{c.pr}
                  </a>
                ) : (
                  <span className={s.scriptIdea}>{t("first commit")}</span>
                )}{" "}
                {c.title}
              </span>
            </li>
          ))}
          {moreThatDay > 0 && <li className={s.scriptMore}>{t("…and {n} more pull requests before midnight.", { n: moreThatDay })}</li>}
        </ol>
      </section>

      <section className={s.season} aria-labelledby="season">
        <p className={s.sectionKicker}>{t("The season so far")}</p>
        <h2 id="season">{t("Six weeks, six episodes.")}</h2>
        <p className={s.sectionLede}>{t("Each week as an episode, with the screenshots it brought. Open one to see it full size, with the pull request behind it.")}</p>
        <Episodes episodes={eps} first={first} />
      </section>

      <section className={s.line} aria-labelledby="how">
        <p className={s.sectionKicker}>{t("How a change gets made")}</p>
        <h2 id="how">{t("The production line.")}</h2>
        <ol className={s.lineSteps}>
          {LINE.map((step, k) => (
            <li key={step.title}>
              <span className={s.lineNo} aria-hidden="true">
                {k + 1}
              </span>
              <h3>{t(step.title)}</h3>
              <p>{t(step.body, { n: n(totals.prs) })}</p>
            </li>
          ))}
        </ol>
        <p className={s.lineNote}>
          {fillNodes(t("The code is public: {repo}. The founder sets the direction and makes the calls a machine shouldn't; {who} has the rest."), {
            // i18n-ok: the repository's address
            repo: <a href={REPO_URL}>github.com/smithdavedesign/botchelor</a>,
            who: <Link href="/about">{t("who builds it")}</Link>,
          })}
        </p>
      </section>

      <section className={s.memory} aria-labelledby="memory">
        <p className={s.sectionKicker}>{t("How a character remembers")}</p>
        <h2 id="memory">{t("One memory, with a wall down the middle.")}</h2>
        <p className={s.sectionLede}>
          {t(
            "Every character keeps one memory of its life: the PG show on one side, After Dark on the other, and only three things cross between them. On 1 December an agent drew this map from the code to check it, found two places where one person's night could colour someone else's, and closed both in four pull requests the same night.",
          )}
        </p>
        <MemoryMap t={t} id="making-of-memory" />
        <p className={s.lineNote}>
          {fillNodes(t("What's kept, and for how long, is in the {privacy}."), {
            privacy: <Link href="/privacy#after-dark-data">{t("privacy notice")}</Link>,
          })}
        </p>
      </section>

      <section className={s.film} aria-labelledby="film">
        <div className={s.filmWords}>
          <p className={s.sectionKicker}>{t("The short version")}</p>
          <h2 id="film">{t("{n} days in under a minute.", { n: totals.days })}</h2>
          <p>{t("The same screenshots as a time-lapse, to watch or to share.")}</p>
          <p>
            <a className={s.download} href={PROMO.makingOf.src} download data-track="making-of-video">
              {t("Download the video (MP4)")}
            </a>{" "}
            <Link href="/press">{t("or the whole press kit")}</Link>
          </p>
        </div>
        <PromoVideo video={PROMO.makingOf} className={s.filmPlayer} />
      </section>

      <section className={s.cta} aria-labelledby="cta">
        <h2 id="cta">{t("That's how it's made. Here's what it makes.")}</h2>
        <p>{t("Characters people write go on blind dates that the show writes. Free to watch, no account needed.")}</p>
        <p className={s.ctaButtons}>
          <Link className="button" href="/">
            {t("See what's on tonight")}
          </Link>
          <Link className={s.ctaLink} href="/create">
            {t("Make a character")} →
          </Link>
        </p>
      </section>

      <NewsletterInline place="making-of" t={t} />

      <p className={s.footnote}>
        {fillNodes(
          t(
            "Days are Pacific time. Each screenshot is shown as it was committed, by the pull request linked under it; numbers come from git and GitHub, last counted {day}. This page is rebuilt from the repository by {script}.",
            { day: shortDay(MAKING_OF.last, locale) },
          ),
          { script: <a href={`${REPO_URL}/blob/main/scripts/making-of/collect.mjs`}>{t("one script")}</a> },
        )}
      </p>
    </article>
  );
}
