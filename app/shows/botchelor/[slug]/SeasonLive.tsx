import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import Avatar from "@/app/Avatar";
import FaceLoop from "@/app/FaceLoop";
import Icon from "@/app/Icon";
import SetHero from "@/app/SetHero";
import VenuePhoto from "@/app/VenuePhoto";
import { premiereTimeWords } from "@/lib/premiere-clock";
import { countWord } from "@/lib/season-format";
import { SEASON_PREMISE, type ScheduleLine, type SeasonLiveData, type SeasonWeek, type Starter, type SuitorCard } from "@/lib/season-page";
import { premiereEndsAt } from "@/lib/sunday-premiere";
import PremiereCountdown from "@/app/seasons/PremiereCountdown";
import SeasonLeadFace from "@/app/seasons/SeasonLeadFace";
import FantasyLeague from "./FantasyLeague";
import { premiereLabel } from "@/app/seasons/season-visuals";
import CastFlair from "@/app/CastFlair";
import type { Flair } from "@/lib/show-flair";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";
import { fromPlace } from "@/lib/hometowns";

/** A returning character's flair, in the viewer's language (app/CastFlair.tsx). */
function Flairs({ flair, t = english }: { flair: Flair[] | undefined; t?: T }) {
  if (!flair?.length) return null;
  return (
    <span className="season-live-flair">
      <CastFlair flair={flair} t={t} />
    </span>
  );
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "Sunday, December 6": a ceremony's day as the show holds it (UTC). */
/** "Thursday, December 10": the day a vote opens (its midnight, UTC). */
const thursdayWords = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const sundayWords = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

/** One starter, Watch's latest-list card (app/EpisodeItem.tsx): the place's photo with both faces, the names, the title, the setting. It plays. */
function StarterCard({ starter, first, t = english }: { starter: Starter; first: boolean; t?: T }) {
  const { a, b } = starter;
  return (
    <li className="card episode-item tap-card season-live-starter">
      <VenuePhoto venue={starter.venue} className="episode-item-photo" eager={first}>
        <span className="pair-faces">
          <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={44} decorative eager={first} />
          <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={44} decorative eager={first} />
        </span>
        <span className="photo-chip">
          {fillNodes(t("{icon} Play"), { icon: <Icon name="play" /> })}
        </span>
      </VenuePhoto>
      <div className="episode-item-body">
        {/* Straight into the theater (?play=1): the date from its first line. */}
        <Link className="stretch episode-item-names" href={`/episodes/${starter.id}?play=1`} data-track="season-starter">
          <strong>
            <span className="nowrap">{a.name} ×</span> <span className="nowrap">{b.name}</span>
          </strong>
        </Link>
        {starter.title && <span className="episode-item-title">“{starter.title}”</span>}
        <p className="muted episode-item-setting">{starter.line}</p>
      </div>
    </li>
  );
}

function suitorLine(s: SuitorCard, lead: string): string {
  if (s.state === "final_rose") return "The final rose";
  if (s.state === "runner_up") return "Runner-up";
  if (s.state === "left") return "Left the show";
  if (s.state === "out") {
    const by = s.by === "vote" ? ", by your vote" : s.by === "lead" ? `, by ${lead}'s dates` : "";
    return s.went_home_on ? `Went home ${sundayWords(s.went_home_on)}${by}` : "Went home";
  }
  return "Still in";
}

/**
 * This week on the show (lib/season-page.ts seasonWeek): the week's twist, the next ceremony and its save vote, and next
 * week's twist. The vote itself is on Watch's Botchelor card, one tap away, so there is one ballot and one tally.
 */
function ThisWeek({ week, title, leadShort, t = english }: { week: SeasonWeek; title: string; leadShort: string; t?: T }) {
  const c = week.ceremony;
  if (!week.twist && !c) return null;
  return (
    <section className="card season-this-week" aria-labelledby="season-week-head" data-track-area="season-week">
      <p className="kicker">{fillNodes(t("This week on {title}"), { title })}</p>
      <h2 id="season-week-head">{week.twist?.label ?? t("The rose ceremony")}</h2>
      {week.twist && <p>{week.twist.tease}</p>}
      {Object.keys(week.hometowns).length > 0 && <p className="small">{t("Each suitor brings family home to meet {name}, and they sit in on the date.", { name: leadShort })}</p>}
      {c && c.vote === "open" && (
        <p className="cta-row">
          <Link className="button" href="/watch#rose-ceremony" data-track="season-week-vote">
            {t("Who should {name} keep? Vote →", { name: leadShort })}
          </Link>
          <span className="muted small">{t("Your vote saves one suitor at the ceremony on {day}; {name}'s dates decide who goes home.", { day: sundayWords(c.held_on), name: leadShort })}</span>
        </p>
      )}
      {c && c.vote === "soon" && <p className="small">{t("The save vote opens {day}. The roses go out {sunday}.", { day: thursdayWords(c.opens_at), sunday: sundayWords(c.held_on) })}</p>}
      {c && c.finale && (
        <p className="small">
          {t("The finale: {name} hands out the final rose on {day}.", { name: leadShort, day: sundayWords(c.held_on) })} {t("This week's last dates decide who gets it.")}
        </p>
      )}
      {week.next_twist && (
        <p className="muted small season-week-next">
          <strong>{fillNodes(t("Next week: {label}."), { label: week.next_twist.label })}</strong> {week.next_twist.tease}
        </p>
      )}
    </section>
  );
}

/** A suitor still in, this week (move 3, unequal dates): their dates with the lead since the last ceremony, and the two-on-one. */
function suitorWeekLine(id: string, week: SeasonWeek | null, leadShort: string, t: T): string | null {
  if (!week?.ceremony) return null;
  const n = week.dates[id];
  if (n === undefined) return null;
  // Finale week: the last dates before the final rose.
  if (week.ceremony.finale)
    return n === 0 ? t("Last date with {name} still to come", { name: leadShort }) : n === 1 ? t("1 last date with {name} this week", { name: leadShort }) : t("{n} last dates with {name} this week", { n, name: leadShort });
  const dates = n === 0 ? t("No date with {name} yet this week", { name: leadShort }) : n === 1 ? t("1 date with {name} this week", { name: leadShort }) : t("{n} dates with {name} this week", { n, name: leadShort });
  return week.two_on_one.includes(id) ? `${dates} · ${t("in the two-on-one")}` : dates;
}

/** Hometowns week (move 5): who a suitor still in brings home to meet the lead, and from where. */
function hometownLine(id: string, week: SeasonWeek | null, t: T): string | null {
  const v = week?.hometowns[id];
  if (!v) return null;
  const who = v.guest ? t("{name} ({relation})", { name: v.guest.name, relation: t(v.guest.relation) }) : v.family;
  if (!who) return null;
  return v.hometown ? t("Brings home {who}, from {place}", { who, place: fromPlace(v.hometown) }) : t("Brings home {who}", { who });
}

function SuitorWeek({ line }: { line: string | null }) {
  return line ? <span className="small season-week-dates">{line}</span> : null;
}

/** Preseason once the producers have picked the suitors (lib/season-cast.ts suitorQueue): who the 1st will cast. */
function PickedSuitors({ cast, leadShort, flair, t = english }: { cast: SuitorCard[]; leadShort: string; flair: ReadonlyMap<string, Flair[]>; t?: T }) {
  return (
    <>
      <h2 id="season-suitors-head">{t("Meet the suitors")}</h2>
      <ul className="casting-slots season-live-faces">
        {cast.map((s) => (
          <li key={s.id} className="casting-slot is-taken tap-card">
            <Avatar seed={s.id} name={s.name} hue={s.hue} house={s.house} portraitSrc={s.portrait} size={56} decorative />
            <span className="casting-slot-text">
              <Link className="stretch" href={`/characters/${s.id}`}>
                <strong>{s.name}</strong>
              </Link>
              <span className="muted small">{t("Dates {name} from the 1st", { name: leadShort })}</span>
              <Flairs t={t} flair={flair.get(s.id)} />
            </span>
          </li>
        ))}
      </ul>
      <p className="small">
        <Link href="/casting" data-track="season-casting">
          {t("Audition for a place →")}
        </Link>
      </p>
    </>
  );
}

/** "Five still in", or, with nobody left in the running (after the final rose), the cast as a whole. */
function suitorsHeading(suitors: SuitorCard[] | null): string {
  if (!suitors?.length) return "Picked as the season starts";
  const still = suitors.filter((s) => s.state === "in").length;
  if (!still) return "This season's suitors";
  const n = countWord(still);
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} still in`;
}

/** A schedule line's time in the show's zone with the US's beside it, as the premiere's own line says it (lib/premiere-clock.ts). */
function ScheduleWhen({ line }: { line: ScheduleLine }) {
  return <>{"words" in line.when ? line.when.words : premiereTimeWords(line.when.iso, line.when.style === "weekly" ? { weekly: true } : { day: true })}</>;
}

/**
 * The watch-first page of a lead season (lib/season-page.ts, docs/season-page.md), before it starts and while it runs:
 * what the month is, three of the lead's dates that play at once, the lead, the suitors, when things happen, and one
 * line on how the month differs from the others. Phone first: the hero is short, so the first date is on the first
 * screen at 390 px. Every part with nothing to show is left out, never an empty box.
 */
export default function SeasonLive({ data, flair = new Map(), episodes = null, t = english }: { data: SeasonLiveData; /** The held weeks to watch (SeasonEpisodes.tsx). */ episodes?: ReactNode; /** By character id: what each did on closed seasons. */ flair?: ReadonlyMap<string, Flair[]>; t?: T }) {
  // The tea items below are `t` too, so the translator is `tr` inside them.
  const tr = t;
  const { season, month, def, phase, arc, lead, starters, casting, suitors, schedule, contrast, premiere, previously, tea, week } = data;
  const leadShort = lead?.short ?? "the lead";
  return (
    <article className="season-live page-wide">
      {/* The title band on the elimination set (the visual pop audit, 2026-11-20): the lead large beside the words, the
          month's clock, and the next premiere's countdown, an ON AIR light while it plays. */}
      <SetHero
        set="elimination"
        kicker={t("Season {number} · {month} · {title}", { number: season.number, month, title: def.title })}
        title={SEASON_PREMISE}
        lede={def.pitch}
        media={lead ? <SeasonLeadFace lead={lead} kicker={phase === "preseason" ? t("{month}'s lead", { month }) : t("The lead")} /> : undefined}
      >
        <p className="season-now-clock">
          {arc ? (
            <>
              {fillNodes(t("Night {night} of {nights} · {x}"), { night: arc.night, nights: arc.nights, x: arc.to === "end" ? t("{days} left in the season", { days: days(arc.left) }) : arc.left === 0 ? t("the finale is tonight") : t("{days} to the finale", { days: days(arc.left) }) })}
            </>
          ) : (
            <>{fillNodes(t("Starts {premiereTimeWords}"), { premiereTimeWords: premiereTimeWords(data.starts_at, { day: true }) })}</>
          )}
        </p>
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
        {/* Before the month, the page's one thing to do is apply or vote: a button in the hero, on a phone's first screen
            too (the 2026-11-22 audit: it was a text link three screens down). */}
        {casting && (
          <p className="cta-row">
            <Link className="button" href="/casting" data-track="season-hero-casting">
              {casting.total > 0 ? t("Apply or vote") : t("Apply as a suitor")}
            </Link>
          </p>
        )}
      </SetHero>

      {/* "Previously on" (lib/season-story.ts): the night opens on what already aired. */}
      {previously && previously.length > 0 && (
        <section className="card previously-on" aria-labelledby="season-previously-head" data-previously>
          <span className="previously-rewind" aria-hidden="true" />
          <p className="kicker" id="season-previously-head">
            {fillNodes(t("Previously on {title}"), { title: def.title })}
          </p>
          {previously.map((l, i) => (
            <p key={i} className="previously-line" style={{ "--i": i } as CSSProperties}>
              {l}
            </p>
          ))}
        </section>
      )}

      {week && <ThisWeek t={t} week={week} title={def.title} leadShort={leadShort} />}

      {episodes}

      {starters.length > 0 && (
        <section className="season-live-starters" aria-labelledby="season-starters-head" data-track-area="season-starters">
          <h2 id="season-starters-head">
            {fillNodes(t("Start here: {countWord} {x}"), { countWord: countWord(starters.length), x: starters.length === 1 ? t("date") : t("dates") })}
          </h2>
          <p className="muted small">
            {fillNodes(t("{x}{x2}, from the first line to how it ends. Press one and it plays."), { x: lead ? t("{short}'s dates", { short: lead.short }) : t("The lead's dates"), x2: phase === "preseason" ? t(" before the season") : "" })}
          </p>
          <ul className="watch-latest-list season-live-starter-list">
            {starters.map((s, i) => (
              <StarterCard t={t} key={s.id} starter={s} first={i === 0} />
            ))}
          </ul>
        </section>
      )}

      <div className="season-live-cast">
        <section className="card season-live-lead" aria-labelledby="season-lead-head">
          <p className="kicker">{t("The lead")}</p>
          {lead ? (
            <div className="season-live-lead-row">
              <FaceLoop id={lead.id} radius={96 * 0.28}>
                <Avatar seed={lead.id} name={lead.name} hue={lead.hue} house={lead.house} portraitSrc={lead.portrait} size={96} decorative />
              </FaceLoop>
              <div className="season-live-lead-text">
                <h2 id="season-lead-head">
                  <Link href={`/characters/${lead.id}`}>{lead.name}</Link>
                </h2>
                <Flairs t={t} flair={flair.get(lead.id)} />
                <p>{lead.bio}</p>
                {lead.wants && (
                  <p className="small">
                    <strong>{t("Wants:")}</strong> {lead.wants}
                  </p>
                )}
                <p className="small">
                  <Link href={`/characters/${lead.id}`}>{fillNodes(t("{short}'s page →"), { short: lead.short })}</Link>
                </p>
              </div>
            </div>
          ) : (
            <>
              <h2 id="season-lead-head">{fillNodes(t("Named when {month} starts"), { month })}</h2>
              <p className="muted small">{t("The lead is one of the house cast: the most reviewed of last season's, unless the show picks one first.")}</p>
            </>
          )}
        </section>

        <section className="card season-live-suitors" aria-labelledby="season-suitors-head">
          <p className="kicker">{t("The suitors")}</p>
          {casting && casting.cast.length > 0 ? (
            <PickedSuitors t={t} cast={casting.cast} leadShort={leadShort} flair={flair} />
          ) : casting ? (
            <>
              <h2 id="season-suitors-head">{fillNodes(t("Casting is open: {countWord} places, the audience votes"), { countWord: countWord(casting.places) })}</h2>
              {casting.auditions && casting.auditions.length > 0 ? (
                <ol className="casting-slots season-live-faces" aria-label={t("Most votes first")}>
                  {casting.auditions.map((a) => (
                    <li key={a.character_id} className="casting-slot is-taken tap-card">
                      <Avatar seed={a.character_id} name={a.name} hue={a.hue} portraitSrc={a.portrait} size={56} decorative />
                      <span className="casting-slot-text">
                        <Link className="stretch" href={`/characters/${a.character_id}`}>
                          <strong>{a.name}</strong>
                        </Link>
                        <span className="muted small">
                          {a.votes === 1 ? t("{votes} vote", { votes: a.votes }) : t("{votes} votes", { votes: a.votes })}
                        </span>
                        {a.status === "approved" && <span className="chip">{t("Shortlisted")}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                casting.auditions && <p className="muted small">{t("Nobody has applied yet: the first character in could take a place.")}</p>
              )}
              <p className="small">
                <Link href="/casting" data-track="season-casting">
                  {t("Apply or vote →")}
                </Link>
              </p>
            </>
          ) : (
            <>
              <h2 id="season-suitors-head">{suitorsHeading(suitors)}</h2>
              {suitors && suitors.length > 0 ? (
                <ul className="casting-slots season-live-faces">
                  {suitors.map((s) => (
                    <li key={s.id} className={`casting-slot is-taken tap-card${s.state === "in" || s.state === "final_rose" ? "" : " is-out"}`}>
                      <Avatar seed={s.id} name={s.name} hue={s.hue} house={s.house} portraitSrc={s.portrait} size={56} decorative />
                      <span className="casting-slot-text">
                        <Link className="stretch" href={`/characters/${s.id}`}>
                          <strong>{s.name}</strong>
                        </Link>
                        <span className="muted small">{suitorLine(s, leadShort)}</span>
                        <SuitorWeek line={s.state === "in" ? suitorWeekLine(s.id, week, leadShort, t) : null} />
                        <SuitorWeek line={s.state === "in" ? hometownLine(s.id, week, t) : null} />
                        <Flairs t={t} flair={flair.get(s.id)} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">{t("The shortlisted applicants with the most votes take the places on the 1st.")}</p>
              )}
            </>
          )}
        </section>
      </div>

      {/* The tea (lib/season-story.ts): the last week's storylines, each linked to the date it happened on. */}
      {tea.length > 0 && (
        <section id="tea" className="card tea-board" aria-labelledby="season-tea-head" data-track-area="tea">
          <p className="kicker tea-stamp">{t("The tea")}</p>
          <h2 id="season-tea-head">{t("Who's feuding, who's flirting, who said what")}</h2>
          <ul className="tea-list">
            {tea.map((t) => (
              <li key={`${t.day}-${t.faces.map((f) => f.id).join("-")}`} className="tea-item">
                <span className="tea-tape" aria-hidden="true" />
                <span className="tea-faces" aria-hidden="true">
                  {t.faces.map((f) => (
                    <Avatar key={f.id} seed={f.id} name={f.name} hue={f.hue} house={f.house} portraitSrc={f.portrait} size={32} decorative />
                  ))}
                </span>
                <span className="tea-text">
                  <span className="tea-logline">{t.logline}</span>
                  <span className="muted small">
                    {t.faces.map((f, i) => (
                      <span key={f.id}>
                        {i > 0 ? " · " : ""}
                        <Link href={`/characters/${f.id}`}>{f.name}</Link>
                      </span>
                    ))}
                    {t.episode_id && (
                      <>
                        {" · "}
                        <Link href={`/episodes/${t.episode_id}`} data-track="tea-date">
                          {tr("Where it happened →")}
                        </Link>
                      </>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {phase === "season" && <FantasyLeague />}

      {schedule.length > 0 && (
        <section className="card season-live-when" aria-labelledby="season-when-head">
          <h2 id="season-when-head">{t("When things happen")}</h2>
          <ul className="season-live-schedule">
            {schedule.map((line) => (
              <li key={line.key}>
                <span className="season-live-time">
                  <ScheduleWhen line={line} />
                </span>
                <span>{line.what}</span>
              </li>
            ))}
            {/* Brief F's Sunday premiere (nextPremiere, lib/sunday-premiere.ts) gets one line here once it ships. */}
          </ul>
          {contrast && <p className="muted small season-live-contrast">{contrast}</p>}
        </section>
      )}

      <p className="muted small season-live-more">
        <Link href="/watch">{t("Watch what's on →")}</Link> · <Link href="/reunion">{t("This season so far →")}</Link> · <Link href="/shows/botchelor">{t("Every season →")}</Link>
      </p>
    </article>
  );
}
