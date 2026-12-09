"use client";

import Link from "next/link";
import { requestJson } from "./request";
import { useAction } from "./useAction";
import VoteCast from "@/app/motion/VoteCast";
import { showCrowd } from "@/lib/crowd-threshold";
import type { SeasonBallot } from "@/lib/season-vote";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/** "in 12 days", "in 5h": how long the ballot stays open. */
function closesIn(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((Date.parse(iso) - now) / 60_000));
  if (mins >= 2 * 24 * 60) return `${Math.floor(mins / (24 * 60))} days`;
  return mins >= 60 ? `${Math.floor(mins / 60)}h` : `${mins}m`;
}

/**
 * Next season's show (lib/season-vote.ts): every format on one ballot, one vote a viewer, changeable until the month
 * ends; the winner is next month's format. Counts show once you've voted, like tonight's situation.
 */
export default function SeasonFormatVote({ ballot, now, insider = false }: { ballot: SeasonBallot; now: number; insider?: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();
  // Already set (lib/season-vote.ts decidedFormat): say what it is, with the way to its page. No ballot beside it.
  if (ballot.decided) {
    const d = ballot.decided;
    return (
      <section id="next-season" className="card situation season-vote season-vote-decided" aria-labelledby="season-vote-head" data-track-area="season-vote">
        <p className="kicker">{t("Next season · it's set")}</p>
        <h2 id="season-vote-head">
          {fillNodes(t("{season_label} is {span} {title}"), { season_label: ballot.season_label, span: <span aria-hidden="true">{d.emoji}</span>, title: d.title })}
        </h2>
        <p className="muted">{d.pitch}</p>
        <p className="cta-row">
          <Link className="button" href={d.path} data-track="next-season-page">
            {fillNodes(t("See {season_label}"), { season_label: ballot.season_label })}
          </Link>
          <Link className="button-ghost" href="/casting" data-track="next-season-casting">
            {t("Casting is open")}
          </Link>
        </p>
        <p className="muted small">{t("The viewers' vote opens again for the season after.")}</p>
      </section>
    );
  }
  const voted = ballot.my_pick !== null;
  const tally = voted && showCrowd(ballot.total, { insider });
  const vote = (pick: string) => run(() => requestJson("/api/season-vote", { pick }));
  const leading = ballot.choices.find((c) => c.slug === ballot.leading);
  return (
    <section id="next-season" className="card situation season-vote" aria-labelledby="season-vote-head" data-track-area="season-vote">
      <p className="kicker">{t("Next season · you pick the show")}</p>
      <h2 id="season-vote-head">{fillNodes(t("What should {season_label} be?"), { season_label: ballot.season_label })}</h2>
      <p className="muted small">
        {fillNodes(t("Every format is the same cast with a different twist. Most votes wins (at least {min_votes} votes, or it's a classic month); voting closes in {closesIn}. {x}"), { min_votes: ballot.min_votes, closesIn: closesIn(ballot.closes_at, now), x: !voted
          ? t("Vote to see how it's going.")
          : tally
            ? (ballot.total === 1 ? t("{total} vote so far{x2}", { total: ballot.total, x2: leading ? t(": {title} is ahead.", { title: leading.title }) : "." }) : t("{total} votes so far{x2}", { total: ballot.total, x2: leading ? t(": {title} is ahead.", { title: leading.title }) : "." }))
            : t("Your vote's in.") })}
      </p>
      <ul className="situation-choices season-vote-choices">
        {ballot.choices.map((c) => {
          const mine = ballot.my_pick === c.slug;
          const share = ballot.total ? Math.round((c.votes / ballot.total) * 100) : 0;
          return (
            <li key={c.slug}>
              <button type="button" className={`situation-choice${mine ? " mine" : ""}`} aria-pressed={mine} disabled={busy} onClick={() => vote(c.slug)}>
                <span className="situation-title">
                  <span aria-hidden="true">{c.emoji}</span> {c.title}
                  {c.slug === ballot.current && <span className="chip">{t("On now")}</span>}
                  {mine && <span className="chip">{t("Your pick")}</span>}
                </span>
                <span className="situation-premise">{c.pitch}</span>
                {tally && (
                  <span className="situation-bar">
                    <span style={{ width: `${share}%` }} aria-hidden="true" />
                    <em>
                      {share}%<span className="sr-only"> {t("of votes")}</span>
                    </em>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <VoteCast pick={ballot.my_pick} />
      {error && <p className="error small">{error}</p>}
    </section>
  );
}
