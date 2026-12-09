"use client";

import Link from "next/link";
import Avatar from "./Avatar";
import Reveal from "./Reveal";
import { requestJson } from "./request";
import { useAction } from "./useAction";
import { countdown } from "@/lib/countdown";
import { showCrowd, tallyLine } from "@/lib/crowd-threshold";
import type { RevealBoard, RevealResult } from "@/lib/weekly-reveal";
import Icon from "@/app/Icon";
import { WeeklyAt } from "./WeeklyTime";
import { useWeeklyWordsAt } from "./weekly-time";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";


/** The result line: whose secret came out, by how many votes (or that the producers picked), and their date. */
export function RevealResultLine({ last, insider = false }: { last: RevealResult; insider?: boolean }) {
  const t = useT();
  return (
    <p className="situation-last small weekly-reveal-result">
      <Icon name="unlock" /> <strong>{fillNodes(t("{name}'s secret is out:"), { name: last.name })}</strong> “{last.secret}”{" "}
      <span className="muted">
        {last.producers_pick ? t("Nobody voted, so the producers picked.") : showCrowd(last.total, { insider }) ? last.total === 1 ? t("{votes} of {total} vote.", { votes: last.votes, total: last.total }) : t("{votes} of {total} votes.", { votes: last.votes, total: last.total }) : t("The audience voted it out.")}
      </span>{" "}
      {last.room_path ? (
        <Link href={last.room_path} data-track="reveal-room">
          {last.partner ? t("{partner} has heard it: watch their date →", { partner: last.partner }) : t("Watch their date →")}
        </Link>
      ) : (
        <Link href={`/characters/${last.character_id}#secrets`}>{t("See their secrets →")}</Link>
      )}
    </p>
  );
}

/**
 * Sunday's reveal (lib/weekly-reveal.ts): one vote a week, in a 24-hour window, on whose secret comes out; at the close
 * the secret airs, and the winner goes on a live date with the cast member they've dated most, who has heard it. The
 * counts show once you've voted. /watch shows the card; home's tonight band links to it while the vote is open.
 */
export default function WeeklyReveal({ board, now, insider = false }: { board: RevealBoard; now: number; insider?: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const voted = board.my_pick !== null;
  // The reveal in the viewer's own clock (2026-11-28 design audit: it read in UTC).
  const airsWords = useWeeklyWordsAt(board.airs_at);
  const tally = voted && showCrowd(board.total, { insider });
  const vote = (pick: string) => run(() => requestJson("/api/weekly-reveal", { pick }));
  // The countdown that matters now: to the close, to the result, or to the next vote.
  const when =
    board.state === "open"
      ? `Closes ${countdown(board.closes_at, now)}`
      : board.state === "closed"
        ? `The vote is in: the secret comes out ${countdown(board.airs_at, now)}`
        : board.state === "soon"
          ? `The vote opens ${countdown(board.opens_at, now)}`
          : null;
  return (
    <section id="sunday-reveal" className="card situation weekly-reveal" aria-labelledby="sunday-reveal-head" data-track-area="sunday-reveal">
      <div className="situation-head">
        <div>
          <p className="kicker">{t("Every Sunday · the audience decides")}</p>
          <h2 id="sunday-reveal-head">
            {fillNodes(t("{icon} Sunday's reveal{x}"), { icon: <Icon name="unlock" />, x: board.state === "open" ? t(": whose secret comes out?") : "" })}
          </h2>
          {when && <p className="chip weekly-reveal-when">{when}</p>}
          {board.state === "open" ? (
            <p className="muted small">
              {fillNodes(t("Most votes wins. On {airsWords}, their next secret comes out, and they go on a date with the cast member they've dated most, who has heard it. Watch it live: the characters still decide how it ends. {x}"), { airsWords, x: voted ? tallyLine(board.total, { insider }) : t("Vote to see how it's going.") })}
            </p>
          ) : board.state === "soon" ? (
            <p className="muted small">
              {fillNodes(t("Once a week the audience votes one cast member's secret out. The vote runs for 24 hours from {weeklyAt}, and the secret airs on {airsWords}."), { weeklyAt: <WeeklyAt iso={board.opens_at} />, airsWords })}
            </p>
          ) : null}
        </div>
      </div>
      {board.choices.length > 0 && (
        <ul className="situation-choices">
          {board.choices.map((c) => {
            const mine = board.my_pick === c.id;
            const share = board.total ? Math.round((c.votes / board.total) * 100) : 0;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={`situation-choice${mine ? " mine" : ""}`}
                  aria-pressed={mine}
                  disabled={busy || board.state !== "open"}
                  onClick={() => vote(c.id)}
                  data-track="reveal-vote"
                >
                  <span className="situation-title">
                    <Avatar seed={c.id} name={c.name} hue={c.hue} house portraitSrc={c.portrait} size={32} decorative /> {c.name}
                    {mine && <span className="chip">{t("Your pick")}</span>}
                  </span>
                  <span className="situation-premise">
                    {fillNodes(t("{out} of {total} secrets out"), { out: c.out, total: c.total })}
                  </span>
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
      )}
      {error && <p className="error small">{error}</p>}
      {/* The envelope (app/Reveal.tsx): sealed while the vote is in and the secret is minutes away; opened, with the
          unseal once per week per browser, as soon as it's out. While a new vote is open the last result is a line. */}
      {board.state === "closed" && (
        <Reveal
          id={`${board.week_id}-sealed`}
          sealed
          kicker={t("This week's envelope")}
          sealedTitle={`Sealed until ${airsWords}`}
          sealedNote={voted ? "Your vote's in. The envelope opens for everyone at once." : "The vote is in. The envelope opens for everyone at once."}
        />
      )}
      {board.last && board.state !== "closed" && board.state !== "open" && (
        <Reveal
          id={board.last.week_id}
          kicker={t("This week's envelope")}
          who={<Avatar seed={board.last.character_id} name={board.last.name} hue={null} house size={56} decorative />}
          line={t("{x}'s secret is out", { x: board.last.name.split(" ")[0] })}
          detail={`“${board.last.secret}”`}
        >
          <RevealResultLine last={board.last} insider={insider} />
        </Reveal>
      )}
      {board.last && board.state === "open" && <RevealResultLine last={board.last} insider={insider} />}
    </section>
  );
}
