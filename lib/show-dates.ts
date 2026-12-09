/**
 * A second show's own dates (docs/shows-plan.md step 2): one a UTC day for each show on air, between two of its cast
 * still in, whoever has dated least as a pair (in a lead's season, the lead and a suitor). Made as an always-on room like
 * Botchelor's, written by the free models so it never takes one of the site's paid dates, and held against the show's own
 * day first. Marked as the show's when it's made (`episodes.made_for`), so Botchelor's lobby never lists or counts it.
 */
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { isHouseBotSql } from "./house-bots";
import { holdShowBudget, secondShows, type ShowRun } from "./show-run";
import { createTemplateParty } from "./watch";

/** What a date is held for: the checks and pictures that may follow one. */
export const SHOW_DATE_USD = 0.05;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type ShowDateRun = { show: string; room: string | null; reason?: "already_today" | "too_few" | "budget" | "failed" };

/** The pair due a date: fewest together this season, then the day's deal. Null with nobody to pair. */
export async function pairDue(db: Db, run: ShowRun, now: Date): Promise<[string, string] | null> {
  const ids = (
    await db.query<{ id: string }>(`select c.id from characters c where c.id = any($1::text[]) and (c.is_house or ${isHouseBotSql("c.owner_id")}) order by c.id`, [
      run.cast.filter((c) => c.in_play).map((c) => c.character_id),
    ])
  ).rows.map((r) => r.id);
  const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b): [string, string] => [a, b])).filter((p) => !run.format.lead || (run.lead !== null && p.includes(run.lead)));
  if (!pairs.length) return null;
  const { rows } = await db.query<{ lo: string; hi: string; n: number }>(
    `select least(character_a, character_b) as lo, greatest(character_a, character_b) as hi, count(*)::int as n from episodes
      where made_for = $1 and created_at >= $2 group by 1, 2`,
    [run.show.id, run.season.starts_at],
  );
  const dated = new Map(rows.map((r) => [[r.lo, r.hi].sort().join("|"), r.n]));
  const day = now.toISOString().slice(0, 10);
  const rank = (p: [string, string]): [number, number] => [dated.get([...p].sort().join("|")) ?? 0, seedFrom("show-date", run.show.id, day, ...p)];
  return pairs.map((p) => ({ p, r: rank(p) })).sort((x, y) => x.r[0] - y.r[0] || x.r[1] - y.r[1])[0].p;
}

/** The hourly job's part: today's date for each second show that hasn't had one. */
export async function runDueShowDates(db: Db, now: Date = new Date()): Promise<ShowDateRun[]> {
  const out: ShowDateRun[] = [];
  for (const run of await secondShows(db, now)) {
    const show = run.show.id;
    const today = await db.query(
      `select 1 from watch_parties w join episodes e on e.id = w.episode_id where w.kind = 'template' and e.made_for = $1 and w.created_at >= $2::timestamptz limit 1`,
      [show, `${now.toISOString().slice(0, 10)}T00:00:00Z`],
    );
    if (today.rows.length) {
      out.push({ show, room: null, reason: "already_today" });
      continue;
    }
    const pair = await pairDue(db, run, now);
    if (!pair) {
      out.push({ show, room: null, reason: "too_few" });
      continue;
    }
    if (!(await holdShowBudget(db, show, SHOW_DATE_USD, now))) {
      out.push({ show, room: null, reason: "budget" });
      continue;
    }
    const week = Math.floor((now.getTime() - Date.parse(run.season.starts_at)) / WEEK_MS);
    const twist = run.format.twists[Math.min(week, run.format.twists.length - 1)];
    const made = await createTemplateParty(db, pair[0], pair[1], {
      show,
      ...(run.format.venues ? { venuePool: run.format.venues } : {}),
      ...(twist?.format ? { format: twist.format } : {}),
      ...(twist?.producer ? { producer: twist.producer } : {}),
    });
    out.push(made?.ok ? { show, room: made.id } : { show, room: null, reason: "failed" });
  }
  return out;
}
