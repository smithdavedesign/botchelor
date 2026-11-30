"use client";

import Link from "next/link";
import Avatar, { tapePoster } from "@/app/Avatar";
import { requestJson } from "@/app/request";
import { useAction } from "@/app/useAction";
import VoteCast from "@/app/motion/VoteCast";
import type { CastingBoard as Board } from "@/lib/auditions";
import { showCrowd } from "@/lib/crowd-threshold";
import { useT } from "@/app/I18nProvider";

/**
 * The auditions as cards, each with its votes and a vote button (one vote a viewer, moved by voting again). The vote
 * counts show for a crowd or to an insider (the empty-room rule, lib/crowd-threshold.ts: "0 votes" under the only
 * applicant told a creator nobody was watching); the dates aired always show.
 */
export default function CastingBoard({ board, viewer, insider = false }: { board: Board; viewer: string | null; insider?: boolean }) {
  const { busy, error, run } = useAction();
  const t = useT();
  const vote = (id: string) => run(() => requestJson("/api/casting", { character_id: id }));
  const counts = showCrowd(board.auditions.reduce((s, a) => s + a.votes, 0), { insider });
  if (!board.auditions.length) {
    return (
      <section className="card">
        <p>No auditions yet for {board.label}. Be the first: open one of your characters and press <em>Audition</em>.</p>
      </section>
    );
  }
  return (
    <section aria-label={`Auditions for ${board.label}`}>
      {error && <p className="error small" role="alert">{error}</p>}
      <ul className="casting-grid">
        {board.auditions.map((a) => {
          const mine = board.my_vote === a.character_id;
          return (
            <li key={a.character_id} className={`card casting-card${mine ? " is-voted" : ""}`}>
              {/* Their audition tape (lib/audition-tape.ts), a small copy of the portrait as its poster (the original is
                  1024px): nothing else loads until it's played. What they say shows under it, for anyone watching
                  without sound or not at all. */}
              {a.tape_url && (
                <>
                  <video className="tape-video casting-tape" controls playsInline preload="none" poster={tapePoster(a.portrait)} aria-label={t("{name}'s audition tape", { name: a.name })} data-track="casting-tape-play">
                    <source src={a.tape_url} type="video/mp4" />
                  </video>
                  {a.tape_line && <p className="small casting-tape-line">{`“${a.tape_line}”`}</p>}
                </>
              )}
              <Link href={`/characters/${a.character_id}`} className="casting-face">
                <Avatar seed={a.character_id} name={a.name} hue={a.hue} size={96} portraitSrc={a.portrait} decorative />
                <strong>{a.name}</strong>
              </Link>
              {a.creator_handle && a.creator_name && (
                <p className="small muted casting-credit">
                  by <Link href={`/creators/${a.creator_handle}`}>{a.creator_name}</Link>
                </p>
              )}
              <p className="muted small casting-bio">{a.bio}</p>
              <p className="small">
                {a.status === "approved" && <span className="chip">Shortlisted</span>}{" "}
                {board.prize && a.status === "approved" && a.tape_url && a.posted && <span className="chip">{t("In the running for the ${usd}", { usd: board.prize.usd })}</span>}{" "}
                <span className="muted">
                  {counts ? `${a.votes} vote${a.votes === 1 ? "" : "s"} · ` : ""}
                  {a.aired} {a.aired === 1 ? "date" : "dates"} aired
                </span>
              </p>
              <button
                type="button"
                className={mine ? "button-ghost small" : "primary small"}
                aria-pressed={mine}
                disabled={busy || mine}
                onClick={() => vote(a.character_id)}
                data-track="audition-vote"
                title={viewer ? undefined : "Votes are one a viewer."}
              >
                {mine ? "Your vote" : board.my_vote ? "Move my vote here" : "Vote"}
              </button>
            </li>
          );
        })}
      </ul>
      <VoteCast pick={board.my_vote} />
    </section>
  );
}
