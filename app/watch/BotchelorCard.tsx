"use client";

import Link from "next/link";
import { shortName } from "@/lib/names";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { textPath } from "@/lib/clip-text-path";
import { requestJson } from "@/app/request";
import { useWeeklyWordsAt } from "@/app/weekly-time";
import { useAction } from "@/app/useAction";
import { countdown } from "@/lib/countdown";
import { showCrowd, tallyLine } from "@/lib/crowd-threshold";
import type { CeremonyBoard, SuitorState } from "@/lib/ceremony";
import type { NextPremiere } from "@/lib/premiere-clock";
import { showSetBackground } from "@/lib/show-sets";
import Icon from "@/app/Icon";
import VoteCast from "@/app/motion/VoteCast";
import CeremonyReveal from "./CeremonyReveal";
import { fillNodes } from "@/app/fillNodes";

const STATE_WORD: Record<SuitorState, string> = { in: "still in", out: "went home", final_rose: "the final rose", runner_up: "runner-up" };


/** "today" or "on Thursday": the day a challenge's prize date is on (UTC, like the show's days). */
const dayWord = (day: string, now: number): string =>
  day === new Date(now).toISOString().slice(0, 10) ? "today" : `on ${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}`;

/**
 * The Botchelor (lib/ceremony.ts): the lead, the suitors with their roses or how they left, the audience's vote on who
 * goes home while it's open (counts once you've voted, like the situation vote), the countdown to Sunday's ceremony, and
 * the last ceremony in the show's words, and the walk-ons (open casting, lib/casting.ts). Only on a season running the
 * format; a classic season never renders it. The Sunday premiere (lib/sunday-premiere.ts), the lead's last-chance date
 * live in one room before the roses, is one line under the ceremony's.
 */
export default function BotchelorCard({
  board,
  now,
  premiere = null,
  insider = false,
}: {
  board: CeremonyBoard;
  now: number;
  premiere?: NextPremiere | null;
  insider?: boolean;
}) {
  const t = useT();
  const { busy, error, run } = useAction();
  const vote = (pick: string) => run(() => requestJson("/api/ceremony", { pick }));
  const voted = board.vote?.my_pick != null;
  const tally = voted && showCrowd(board.vote?.total ?? 0, { insider });
  const inPlay = board.suitors.filter((s) => s.state === "in").length;
  // The ceremony's times in the viewer's own clock (2026-11-28 design audit: they read in UTC).
  const closeWords = useWeeklyWordsAt(board.vote?.closes_at ?? "");
  const nextWords = useWeeklyWordsAt(board.next?.runs_at ?? "");
  return (
    <section id="rose-ceremony" className="card botchelor-card" aria-labelledby="botchelor-head" data-track-area="rose-ceremony">
      {/* "Your characters" only when some suitors are people's own (CeremonyBoard.players); the producers' picks aren't. */}
      <p className="kicker">
        {(board.players ?? 0) > 0
          ? t("This season · one lead, and people's characters among the suitors")
          : t("This season · one lead and {n} suitors", { n: board.suitors.length })}
      </p>
      <h2 id="botchelor-head"><Icon name="rose" /> {board.title}</h2>
      {/* "Previously on" (lib/season-story.ts): the night opens on what already aired, like a TV episode. */}
      {board.previously && board.previously.length > 0 && (
        <div className="previously-on" data-previously>
          <p className="kicker">{fillNodes(t("Previously on {title}"), { title: board.title })}</p>
          {board.previously.map((l, i) => (
            <p key={i} className="small">
              {l}
            </p>
          ))}
        </div>
      )}
      {/* The lead and the suitors on the show's stage, and the last verdict under the rose (lib/show-sets.ts). */}
      <div className="botchelor-house on-set" style={{ backgroundImage: showSetBackground("stage", 0.35) }}>
        <Link href={`/characters/${board.lead.id}`} className="botchelor-lead">
          {/* The lead holding out a rose, once their show kit has it (lib/show-shots.ts); their face until then. */}
          {board.lead.rose ? (
            // eslint-disable-next-line @next/next/no-img-element -- a PG shot from its own route, already small
            <img className="botchelor-lead-rose" src={board.lead.rose} alt="" width={72} height={90} />
          ) : (
            <Avatar seed={board.lead.id} name={board.lead.name} hue={board.lead.hue} house={board.lead.house} portraitSrc={board.lead.portrait} size={56} />
          )}
          <span>
            <strong>{board.lead.name}</strong>
            <span className="muted small"> {t("· the lead")}</span>
          </span>
        </Link>
        <ul className="botchelor-suitors" aria-label={t("The suitors")}>
          {board.suitors.map((s) => (
            <li key={s.id} className={`botchelor-suitor is-${s.state}`}>
              <Link href={`/characters/${s.id}`}>
                <Avatar seed={s.id} name={s.name} hue={s.hue} house={s.house} portraitSrc={s.portrait} size={40} />
                {/* The first name: the full one was cut off ("Nell Abio…") in a phone's two columns and a desktop's row. */}
                <span className="botchelor-suitor-name" title={s.name}>
                  {shortName(s.name)}
                </span>
                <span className="muted small">
                  {s.state === "out" ? "🥀 " : <><Icon name="rose" className="suitor-rose" />{" "}</>}
                  {STATE_WORD[s.state]}
                  {s.state === "out" && s.week ? t(" · week {week}", { week: s.week }) : ""}
                </span>
              </Link>
            </li>
          ))}
          {board.suitors.length === 0 && <li className="muted small">{t("No suitors yet: the cast is picked when the season starts.")}</li>}
        </ul>
      </div>
      {board.vote ? (
        <>
          <p className="muted small">
            <strong>{t("Who should {name} keep?", { name: board.lead.name })}</strong>{" "}
            {t("Your vote saves one suitor on {when}; {name}'s own dates decide who goes home.", { when: closeWords, name: board.lead.name })}{" "}
            {voted ? tallyLine(board.vote.total, { insider }) : t("Vote to see how it's going.")}
          </p>
          <p className="botchelor-ballot">
            {board.vote.choices.map((c) => (
              <span key={c.id}>
                <button type="button" className={board.vote?.my_pick === c.id ? "primary small" : "button-ghost small"} disabled={busy} data-track="ceremony-vote" onClick={() => vote(c.id)}>
                  {c.name}
                  {tally ? ` · ${c.votes}` : ""}
                </button>{" "}
              </span>
            ))}
          </p>
          <VoteCast pick={board.vote.my_pick} />
        </>
      ) : board.next ? (
        <p className="muted small">
          {board.next.finale
            ? t("The final rose {countdown}: {name} picks between the last {x}, by how the season's dates went.", { countdown: countdown(board.next.runs_at, now), name: board.lead.name, x: inPlay === 1 ? t("one") : inPlay })
            : inPlay <= 2
              ? t("Two remain. The final rose comes on the season's last Sunday.")
              : `${t("The next rose ceremony {when} ({day}).", { when: countdown(board.next.runs_at, now), day: nextWords })} ${t("The save vote opens on Thursday; {name}'s dates hand out the roses.", { name: board.lead.name })}`}
        </p>
      ) : null}
      {/* The night before the roses is when the lead is worth a text (the Companion, 2026-12-08). */}
      {board.lead.textable && (board.vote || board.next) ? (
        <p className="small">
          <Link href={textPath(board.lead.id)} className="button-ghost small" data-track="ceremony-text-lead">
            {t("Text {name} before the ceremony →", { name: shortName(board.lead.name) })}
          </Link>
        </p>
      ) : null}
      {/* A text the lead got this week (lib/viewer-quotes.ts): a plan member's, quoted with their say-so, never signed. */}
      {board.viewer_quote ? (
        <blockquote className="botchelor-line botchelor-viewer-quote small" data-viewer-quote>
          <span className="kicker">{t("On {name}'s phone this week", { name: shortName(board.lead.name) })}</span>
          <p>“{board.viewer_quote.text}”</p>
          <span className="muted">{t("A Companion Plan member, quoted with their OK")}</span>
        </blockquote>
      ) : null}
      {/* This week's date cards (lib/date-cards.ts): who has had their one-on-one with the lead since the last ceremony. */}
      {board.date_cards.length ? (
        <div className="botchelor-line small" data-date-cards>
          <strong>{t("This week's date cards")}</strong>{" "}
          {board.date_cards.map((c, i) => (
            <span key={c.face.id}>
              {i ? ", " : ""}
              <Link href={`/characters/${c.face.id}`}>{shortName(c.face.name)}</Link> {c.dated ? "✓" : <span className="muted">{t("(waiting)")}</span>}
            </span>
          ))}
        </div>
      ) : null}
      {/* The two-on-one (lib/date-cards.ts): two suitors, one date, one rose; the other goes home Sunday. */}
      {board.two_on_one ? (
        <p className="botchelor-line small" data-two-on-one>
          <span aria-hidden="true">💔</span>{" "}
          {board.two_on_one.kept && board.two_on_one.sent
            ? t("The two-on-one: {kept} left with the rose. {sent} goes home Sunday.", { kept: board.two_on_one.kept.name, sent: board.two_on_one.sent.name })
            : t("The two-on-one {when}: {a} and {b} date {lead} back to back. One leaves with a rose, the other goes home Sunday.", {
                when: board.two_on_one.day === new Date(now).toISOString().slice(0, 10) ? t("today") : t("on Wednesday"),
                a: board.two_on_one.pair[0].name,
                b: board.two_on_one.pair[1].name,
                lead: board.lead.name,
              })}
        </p>
      ) : null}
      {/* The bombshell (lib/bombshell.ts): mid-season the audience votes one audition into the house. */}
      {board.bombshell?.state === "open" && (
        <div className="bombshell-vote" data-bombshell="open">
          {/* The news band: a red "Breaking" plate and the auditions' names running past, as a channel breaks a story. */}
          <div className="breaking-band" aria-hidden="true">
            <span className="breaking-plate">
              {fillNodes(t("{span}Breaking"), { span: <span className="breaking-dot" /> })}
            </span>
            <span className="breaking-ticker">
              <span className="breaking-run">
                {[0, 1].map((k) => (
                  <span key={k}>
                    {(board.bombshell?.choices ?? []).map((c) => (
                      <span key={c.id}>{fillNodes(t("A bombshell is coming · Will it be {name}? ·"), { name: c.name })} </span>
                    ))}
                  </span>
                ))}
              </span>
            </span>
          </div>
          <p className="small">
            {fillNodes(t("{b} One of these auditions walks into the house {countdown}, and is safe at their first ceremony. Who should it be? {x}"), { b: <strong>{t("The bombshell.")}</strong>, countdown: countdown(board.bombshell.closes_at, now), x: board.bombshell.my_pick ? tallyLine(board.bombshell.total, { insider }) : "" })}
          </p>
          <p className="botchelor-ballot">
            {board.bombshell.choices.map((c) => (
              <span key={c.id}>
                <button
                  type="button"
                  className={board.bombshell?.my_pick === c.id ? "primary small" : "button-ghost small"}
                  disabled={busy}
                  data-track="bombshell-vote"
                  onClick={() => run(() => requestJson("/api/bombshell", { pick: c.id }))}
                >
                  {c.name}
                  {board.bombshell?.my_pick && showCrowd(board.bombshell.total, { insider }) ? ` · ${c.votes}` : ""}
                </button>{" "}
              </span>
            ))}
          </p>
          <VoteCast pick={board.bombshell.my_pick} />
        </div>
      )}
      {board.bombshell?.state === "joined" && board.bombshell.joined && (
        <p className="small" data-bombshell="joined">
          {fillNodes(t("{span} {b} {link} walked into the house mid-season."), { span: <span aria-hidden="true">💣</span>, b: <strong>{t("The bombshell:")}</strong>, link: <Link href={`/characters/${board.bombshell.joined.id}`}>{board.bombshell.joined.name}</Link> })}
        </p>
      )}
      {premiere?.kind === "weekly" && premiere.lead.id === board.lead.id && (
        <p className="muted small" data-premiere={premiere.state}>
          <span aria-hidden="true">📺</span> <strong>{premiere.finale ? t("The finale's premiere") : t("Sunday's premiere")}</strong>
          {premiere.state === "live" ? t(" is on now") : `, ${premiere.time_words}, ${countdown(premiere.at, now)}`}: {board.lead.name}&apos;s{" "}
          {premiere.finale ? t("last date before the final rose") : t("last-chance date")}
          {premiere.suitor ? (
            <>
              {fillNodes(t("with {link}"), { link: <Link href={`/characters/${premiere.suitor.id}`}>{premiere.suitor.name}</Link> })}
            </>
          ) : (
            t(", with the suitor in most danger")
          )}
          {t(", live in one room for everyone")}{premiere.roses_at ? (premiere.finale ? t(", then the final rose") : t(", then the roses")) : ""}.{" "}
          {premiere.room_path ? (
            <Link href={premiere.room_path} data-track="premiere-room">
              {premiere.state === "live" ? t("Watch it live →") : t("Its room →")}
            </Link>
          ) : (
            t("Its room opens on Watch about 40 minutes before.")
          )}
        </p>
      )}
      {board.last && (
        <div className="botchelor-last on-set" style={{ backgroundImage: showSetBackground("elimination", 0.45) }}>
          <p className="small">
            <strong>{board.last.finale ? t("The finale") : t("Week {week}'s ceremony", { week: board.last.week })}</strong>
            {showCrowd(board.last.total, { insider }) ? <span className="muted"> · {board.last.total} {board.last.total === 1 ? t("vote") : t("votes")}</span> : null}
          </p>
          {/* The roses one at a time, the last rose between two faces, then the limo (lib/ceremony-night.ts). */}
          <CeremonyReveal last={board.last} staged={board.staged} />
          <p className="cta-row">
            <Link className="button-ghost small" href={`${board.season_path}/week/${board.last.week}`} data-track="botchelor-week-episode">
              {t("Watch the whole week →")}
            </Link>
            {board.tell_all && (
              <Link className="button small" href={`${board.season_path}/tell-all`} data-track="botchelor-tell-all">
                {t("The Suitors Tell All")}
              </Link>
            )}
          </p>
        </div>
      )}
      {/* The week's house challenge (lib/house-conflict.ts): its winner takes the lead's next date in the rotation,
          trading days with whoever's turn it was. Decided by the show's rules, never by a vote. */}
      {board.challenge && (
        <p className="small botchelor-line" data-challenge>
          <span aria-hidden="true">🏆</span> <Link href={`/characters/${board.challenge.winner.id}`}>{board.challenge.winner.name}</Link>{" "}{t("won")}{" "}
          {board.challenge.title ? board.challenge.title.replace(/^The /, "the ") : t("the house challenge")}: {board.lead.name}{t("'s next date,")}{" "}
          {dayWord(board.challenge.day, now)}{t(", is theirs.")}{" "}
          {board.challenge.scene_path && (
            <Link href={board.challenge.scene_path} data-track="house-scene" data-track-where="botchelor-card">
              {t("See how →")}
            </Link>
          )}
        </p>
      )}
      {/* Open casting (lib/casting.ts): anyone's new character walks on for a first date with the lead; the count shows
          under the empty-room rule (decided on the server), and the finale names the people's rose. */}
      {board.walk_ons && (board.walk_ons.line || board.walk_ons.peoples_rose) && (
        <p className="muted small" data-walk-ons>
          {board.walk_ons.line && (
            <>
              <strong>{t("Walk-ons this week.")}</strong> {board.walk_ons.line}{" "}
              <Link href="/create" data-track="walk-on-create">
                {t("Send yours in →")}
              </Link>{" "}
            </>
          )}
          {board.walk_ons.peoples_rose && (
            <>
              {fillNodes(t("{b} {link}, the walk-on with the most roses ({roses})."), { b: <strong>{t("The people's rose:")}</strong>, link: <Link href={`/characters/${board.walk_ons.peoples_rose.id}`}>{board.walk_ons.peoples_rose.name}</Link>, roses: board.walk_ons.peoples_rose.roses })}
            </>
          )}
        </p>
      )}
      <p className="muted small">
        <Link href={`${board.season_path}#tea`} data-track="botchelor-tea">
          {t("The tea →")}
        </Link>{" "}
        ·{" "}
        <Link href={`${board.season_path}#fantasy`} data-track="botchelor-fantasy">
          {t("Fantasy league →")}
        </Link>
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
