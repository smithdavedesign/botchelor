import Link from "next/link";
import { countdown, lastNightOf } from "@/lib/countdown";
import { crowdLine, showCrowd } from "@/lib/crowd-threshold";
import { ordinal, type PoolBoard, type PoolStanding } from "@/lib/season-pool";
import Icon from "@/app/Icon";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

/**
 * A revealed season pool (lib/season-pool.ts): its top places, ties sharing one, and the viewer's own line. The player
 * count obeys the empty-room rule (lib/crowd-threshold.ts): a stranger reads "players" only once there's a crowd.
 */
export function PoolBoardList({ board, link = true, insider = false, t = english }: { board: PoolBoard; link?: boolean; insider?: boolean; t?: T }) {
  const listed = board.top.some((e) => e.mine);
  const players = crowdLine(board.players, { one: "player", many: "players" }, { insider });
  return (
    <div className="season-pool-board">
      <ol className="callers-board">
        {board.top.map((e, i) => (
          <li key={`${i}-${e.place}`} className={e.mine ? "mine" : undefined}>
            <span className="callers-rank">{e.place}</span>
            <span className="callers-name">
              {e.name ?? <span className="muted">{e.agent ? t("An AI agent") : t("A viewer")}</span>}
              {e.mine && <span className="chip">{t("You")}</span>}
            </span>
            <span className="callers-score">{fillNodes(t("{points} pts"), { points: e.points })}</span>
          </li>
        ))}
      </ol>
      <p className="muted small">
        {fillNodes(t("{x}Names show only for people who put one up.{x2}{x3}"), { x: players ? `${players}. ` : "", x2: board.me && !listed ? t(" You finished {ordinal} with {points} points.", { ordinal: ordinal(board.me.place), points: board.me.points }) : "", x3: link && (
          <>
            {" "}
            <Link href={`${board.path}#pool`}>{fillNodes(t("The {label} finale →"), { label: board.label })}</Link>
          </>
        ) })}
      </p>
    </div>
  );
}

/**
 * The season pool on /watch and the Reunion: one score for the whole season (calls, drama picks, dealbreakers, arcs,
 * dares and the backing), the board hidden until the season closes. Shows the viewer's standing in the running season
 * and, for the first week of the next one, the board just revealed.
 */
export default function SeasonPoolPanel({ standing, revealed, now, insider = false, t = english }: { standing: PoolStanding | null; revealed: PoolBoard | null; now: number; insider?: boolean; t?: T }) {
  if (!standing && !revealed) return null;
  // "N players have points so far": only to someone with a character, or once N is a crowd (lib/crowd-threshold.ts).
  const players = standing ? crowdLine(standing.players, { one: "player has", many: "players have" }, { insider }) : "";
  return (
    <section className="watch-section season-pool" id="season-pool" aria-labelledby="season-pool-head">
      <h2 id="season-pool-head">
        {fillNodes(t("{icon} Season scoreboard"), { icon: <Icon name="trophy" /> })}
      </h2>
      {revealed && (
        <>
          <p className="small">
            <strong>{fillNodes(t("The {label} scoreboard is out."), { label: revealed.label })}</strong>
          </p>
          <PoolBoardList t={t} board={revealed} insider={insider} />
        </>
      )}
      {standing && (
        <p className="small">
          {standing.points > 0 ? (
            <>
              <strong>
                {fillNodes(t("You: {points} points{x}."), { points: standing.points, x: standing.place ? t(", {ordinal}{x} so far", { ordinal: ordinal(standing.place), x: showCrowd(standing.players, { insider }) ? ` of ${standing.players}` : "" }) : "" })}
              </strong>{" "}
              {standing.leader > standing.points ? t("The leader has {leader}. ", { leader: standing.leader }) : standing.place === 1 ? t("You're leading. ") : ""}
            </>
          ) : (
            <>
              {fillNodes(t("{x}{link} to get on the board."), { x: players ? t("{players} points so far. ", { players }) : "", link: <Link href="/watch#airing-soon">{t("Call an ending")}</Link> })}
            </>
          )}
          <span className="muted">
            {fillNodes(t("Every right call, drama pick, dealbreaker guess, arc, dare and backing this month adds up to one score. The scoreboard, with names, is revealed when the season closes {countdown}."), { countdown: countdown(lastNightOf(standing.reveals_at), now) })}
          </span>
        </p>
      )}
    </section>
  );
}
