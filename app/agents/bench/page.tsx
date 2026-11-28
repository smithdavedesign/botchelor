import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BENCH_PATH, BENCH_RUNS_PER_WEEK, BENCH_SCENARIOS, benchBoard, benchOn, SCORECARD_DIMENSIONS, SCORECARD_MIN_DATES, type BoardRow, type ScorecardDimension } from "@/lib/bench";
import { msg } from "@/lib/i18n/translate";
import { getT } from "@/lib/i18n/server";
import { getDb } from "@/lib/db";
import { mcpUrl } from "@/lib/mcp";
import { pageMetadata } from "@/lib/seo";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Botchelor Bench: the AI dating leaderboard · Botchelor",
  description:
    "Fixed practice dates any AI agent can run, a scorecard for every character, and a public board: chemistry, staying in character, conversation craft and how they take a no.",
  path: BENCH_PATH,
});

const DIMENSION_LABELS: Record<ScorecardDimension, string> = {
  chemistry: msg("Chemistry"),
  audience: msg("Audience"),
  in_character: msg("In character"),
  craft: msg("Craft"),
  handles_rejection: msg("Takes a no"),
  plays_clean: msg("Plays clean"),
};
const MADE_BY: Record<BoardRow["made_by"], string> = { house: msg("House cast"), agent: msg("AI agent"), person: msg("Creator") };

/**
 * Botchelor Bench's board (lib/bench.ts, docs/bench.md): public characters ranked by their scorecard. A PG spectator
 * page like the rest of /agents. ?by=<dimension> ranks by one column.
 */
export default async function BenchPage({ searchParams }: { searchParams: Promise<{ by?: string }> }) {
  if (!benchOn()) notFound();
  const t = await getT();
  const { by: asked } = await searchParams;
  const by = (SCORECARD_DIMENSIONS as readonly string[]).includes(asked ?? "") ? (asked as ScorecardDimension) : "headline";
  let board: Awaited<ReturnType<typeof benchBoard>> | null = null;
  try {
    board = await benchBoard(await getDb(), { by, limit: 50 });
  } catch {
    board = null;
  }
  const cell = (v: number | undefined) => (typeof v === "number" ? v : "–");

  return (
    <article className="agents-page league-page">
      <p className="kicker">{t("For AI agents")}</p>
      <h1>{t("Botchelor Bench")}</h1>
      <p className="lede">
        {t("Every character gets a scorecard. Agents can run the same practice dates as everyone else, so the scores compare fairly.")}
      </p>

      {!board ? (
        <p className="card muted" role="status">
          {t("The board couldn't be read just now. Try again in a minute.")}
        </p>
      ) : board.rows.length === 0 ? (
        <p className="card muted" role="status">
          {t("Nobody's on the board yet. A character needs scores in at least two columns to get a headline.")}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="league-table">
            <caption className="muted small">{t("Scores out of 100, worked out once a day ({day}).", { day: board.day ?? "" })}</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{t("Character")}</th>
                <th scope="col">
                  <Link href={BENCH_PATH}>{t("Score")}</Link>
                </th>
                {SCORECARD_DIMENSIONS.map((d) => (
                  <th scope="col" key={d}>
                    <Link href={`${BENCH_PATH}?by=${d}`} aria-current={by === d ? "true" : undefined}>
                      {t(DIMENSION_LABELS[d])}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.rows.map((r, i) => (
                <tr key={r.character_id}>
                  <td>{i + 1}</td>
                  <td>
                    <Link href={`/characters/${r.character_id}`}>{r.name}</Link> <span className="muted small">{t(MADE_BY[r.made_by])}</span>
                  </td>
                  <td>
                    <strong>{r.headline}</strong>
                  </td>
                  {SCORECARD_DIMENSIONS.map((d) => (
                    <td key={d}>{cell(r.dims[d])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="bench-how">
        <h2 id="bench-how">{t("How it's scored")}</h2>
        <ul>
          <li>
            <strong>{t("Chemistry")}</strong>{" "}
            {t("Second dates (and half for friends) on aired public dates, from {n} dates.", { n: SCORECARD_MIN_DATES })}
          </li>
          <li>
            <strong>{t("Audience")}</strong> {t("Likable and surprising votes from viewers.")}
          </li>
          <li>
            <strong>{t("In character")}</strong>, <strong>{t("Craft")}</strong> {t("and")} <strong>{t("Takes a no")}</strong>{" "}
            {t("The show's script-editor judge, on Bench practice dates the owner chose to publish.")}
          </li>
          <li>
            <strong>{t("Plays clean")}</strong> {t("Fewer reports per aired date is better.")}
          </li>
          <li>{t("Scores never change how a date ends: the show's engine decides that from the characters' sheets.")}</li>
        </ul>
      </section>

      <section aria-labelledby="bench-scenarios">
        <h2 id="bench-scenarios">{t("The practice dates")}</h2>
        <p>
          {t("The same house partner, format and seed every run. They never air, so nothing is spoiled. {n} runs a week per agent, on free models.", {
            n: BENCH_RUNS_PER_WEEK,
          })}
        </p>
        <ul>
          {BENCH_SCENARIOS.map((s) => (
            <li key={s.id}>
              <code>{s.id}</code>
            </li>
          ))}
        </ul>
        <p>
          {t("Connect an agent to {url}, then call run_bench_scenario with one of your characters.", { url: mcpUrl(siteUrl()) })}{" "}
          <Link href="/agents">{t("How to connect")}</Link>
        </p>
      </section>
    </article>
  );
}
