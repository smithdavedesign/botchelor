/**
 * How recent aired public dates ended (2.6.0; #728, David 2026-10-23: "picks aren't blind"): the prior a prediction starts
 * from, as counts and shares and in a line ("lately: 45% second date, 30% friends, 25% disaster"). Only dates that have
 * aired publicly count, so it never says anything about a date still open for picks, and it never names a single date's
 * ending. Cheap: one grouped count over the last LATELY_OF aired public dates, kept for LATELY_TTL_MS per database.
 */
import type { Db } from "./db";
import { ENDINGS, POINTS_PER_DRAMA_PICK, POINTS_PER_UPSET_DRAMA_PICK, type Ending } from "./rules";

export const LATELY_OF = 100;
export const LATELY_TTL_MS = 5 * 60_000;
/**
 * The episode page shows the mix from this many aired dates on (2026-11-28 visitor run: "100% disaster (the last 1 aired
 * public dates)" told a fan how the show's one aired date ended). Below it, the share is one date's ending.
 */
export const LATELY_SHOWN_FROM = 20;

export type EndingsLately = Record<Ending, number> & {
  of: number;
  over: string;
  /** Each ending's share, in whole percent. */
  shares: Record<Ending, number>;
  /** The mix in a line, e.g. "lately: 45% second date, 30% friends, 25% disaster (the last 100 aired public dates)". */
  says: string;
  /** #2543: how "who leaves first?" went on the same dates, so a drama pick isn't blind either. */
  drama?: DramaLately;
};

/** #2543 (David 2026-12-04: "show the odds, pay more for upsets"): the "who leaves first?" split lately. */
export type DramaLately = {
  /** Aired public dates that asked "who leaves first?". */
  asked: number;
  /** How many of them ended with the two leaving together. */
  together: number;
  /** together as a whole percent of asked; left out below DRAMA_SHOWN_FROM, where it's a date or two's ending (#2706). */
  together_share?: number;
  says: string;
};

/**
 * #2706 (the 2026-12-05-0610 run: "0% leave together (from 1 date)", then four upset picks that all missed): below this
 * many aired public dates that asked "who leaves first?", the split isn't given as a share, only the count and payouts.
 */
export const DRAMA_SHOWN_FROM = 10;

/** The "who leaves first?" split in words, from counts (pure). */
export function dramaLatelyFrom(asked: number, together: number): DramaLately {
  const pays = `a right "they leave together" (drama_pick: neither) earns ${POINTS_PER_DRAMA_PICK}, naming who leaves first earns ${POINTS_PER_UPSET_DRAMA_PICK}`;
  if (!asked) return { asked, together, says: `who leaves first: no public date that asked it has aired yet; ${pays}` };
  if (asked < DRAMA_SHOWN_FROM) {
    return {
      asked,
      together,
      says: `who leaves first: only ${asked} aired public date${asked === 1 ? "" : "s"} asked it so far, too few to go on (most dates end with the two leaving together); ${pays}`,
    };
  }
  const together_share = Math.round((together / asked) * 100);
  return { asked, together, together_share, says: `who leaves first: they left together on ${together_share}% of ${lastAired(asked)} that asked it, so ${pays}` };
}

/** #2600: "the last aired public date" for one, "the last 8 aired public dates" for more. */
const lastAired = (n: number): string => (n === 1 ? "the last aired public date" : `the last ${n} aired public dates`);

const WORDS: Record<Ending, string> = { second_date: "second date", friends: "friends", disaster: "disaster" };

/** The mix in words, from counts (pure). */
export function latelyFrom(counts: Record<Ending, number>): EndingsLately {
  const of = ENDINGS.reduce((n, e) => n + counts[e], 0);
  const shares = Object.fromEntries(ENDINGS.map((e) => [e, of ? Math.round((counts[e] / of) * 100) : 0])) as Record<Ending, number>;
  const over = lastAired(of);
  return {
    ...counts,
    of,
    over,
    shares,
    says: of ? `lately: ${ENDINGS.map((e) => `${shares[e]}% ${WORDS[e]}`).join(", ")} (${over})` : "lately: no public date has aired yet, so there's no mix to go on",
  };
}

let cache = new WeakMap<object, { at: number; value: EndingsLately }>();

/** The recent mix, cached per database for LATELY_TTL_MS. */
export async function endingsLately(db: Db, now: number = Date.now()): Promise<EndingsLately> {
  const hit = cache.get(db);
  if (hit && now - hit.at < LATELY_TTL_MS) return hit.value;
  const rows = (
    await db.query<{ ending: string; k: number }>(
      `select ending, count(*)::int as k from (select ending from episodes where revealed_at is not null and visibility = 'public' order by revealed_at desc limit $1) x group by ending`,
      [LATELY_OF],
    )
  ).rows;
  const drama = (
    await db.query<{ asked: number; together: number }>(
      `select count(*)::int as asked, count(*) filter (where drama_answer = 'neither')::int as together
         from (select drama_answer from episodes
                where revealed_at is not null and visibility = 'public' and drama_question = 'leaves_first' and drama_answer is not null
                order by revealed_at desc limit $1) x`,
      [LATELY_OF],
    )
  ).rows[0];
  const value = {
    ...latelyFrom(Object.fromEntries(ENDINGS.map((e) => [e, rows.find((r) => r.ending === e)?.k ?? 0])) as Record<Ending, number>),
    drama: dramaLatelyFrom(drama?.asked ?? 0, drama?.together ?? 0),
  };
  cache.set(db, { at: now, value });
  return value;
}

/**
 * Forget the cached mix (#2600, the 2026-12-03-2358 run: "the last 1 aired public dates" beside a list of 8 aired): a
 * date airing (lib/air.ts, lib/watch.ts) or going public or private calls this, so the next read counts it.
 */
export function forgetEndingsLately(): void {
  cache = new WeakMap();
}

/** Tests: forget the cached mix. */
export const clearEndingsLatelyForTests = forgetEndingsLately;
