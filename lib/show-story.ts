/**
 * A second show's "Previously" and "Tonight" (docs/shows-plan.md step 2): Botchelor's come from the producer's nightly
 * beat (lib/producer.ts, one a day for Botchelor); another show's are read from what it has already done, its last aired
 * date and its next recoupling. $0: no model, nothing stored. Never says how a date ended. Facts, not words: the pages
 * word them in the visitor's language (storyLines), as one cached copy serves every language.
 */
import type { Db } from "./db";
import type { T } from "./i18n/translate";
import { shortName } from "./names";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { nextRecouplingDay } from "./season-format";
import type { ShowRun } from "./show-run";

export type ShowStory = { previously: { a: string; b: string } | null; tonight: "recoupling" | "date" };

/** The two lines as a visitor reads them. */
export function storyLines(story: ShowStory, t: T): { previously: string | null; tonight: string } {
  return {
    previously: story.previously ? t("Previously: {a} and {b} went on a date.", story.previously) : null,
    tonight: story.tonight === "recoupling" ? t("Tonight: the Recoupling. Everyone chooses again.") : t("Tonight: another pair, another date."),
  };
}

export async function showStory(db: Db, run: ShowRun, now: Date = new Date()): Promise<ShowStory> {
  const window = { start: new Date(run.season.starts_at), end: new Date(run.season.ends_at) };
  const last = (
    await db.query<{ a: string; b: string }>(
      `select ca.name as a, cb.name as b from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
        where e.made_for = $1 and e.status = 'ready' and e.visibility = 'public' and e.revealed_at >= $2 and e.revealed_at <= $3
          and ca.visibility = 'public' and cb.visibility = 'public' and (select count(*) from reports r where r.episode_id = e.id) < $4
        order by e.revealed_at desc limit 1`,
      [run.show.id, run.season.starts_at, now.toISOString(), REPORT_HIDE_THRESHOLD],
    )
  ).rows[0];
  const night = run.format.lead ? null : nextRecouplingDay(run.format, now, window);
  const today = now.toISOString().slice(0, 10);
  return {
    previously: last ? { a: shortName(last.a), b: shortName(last.b) } : null,
    tonight: night === today ? "recoupling" : "date",
  };
}
