/**
 * The crowd's call (docs/predictions-reveal.md, 2026-12-21): how everyone's picks on one date split, "71% call a
 * disaster". Until now a pick was made alone: the page gave the show-wide prior (lib/endings-lately.ts) and nothing about
 * this date. Two moments show the split, and both keep picks fair:
 *
 *  - before the date airs, only to someone whose own pick is in, so the split can't be read before choosing;
 *  - once it has aired, to anyone who may see the date, beside the ending, with "an upset" when most of the crowd
 *    called something else.
 *
 * Counts only: no model call, no points, nothing the engine reads. The empty-room rule (lib/crowd-threshold.ts) decides
 * whether a split shows at all, so a stranger never sees "100%" from one pick. CROWD_CALL=0 turns it off.
 */
import { showCrowd } from "./crowd-threshold";
import type { Db } from "./db";
import { ENDINGS, type Ending } from "./rules";

type Env = Record<string, string | undefined>;

/** CROWD_CALL=0 hides the split everywhere; on by default. */
export const crowdCallOn = (env: Env = process.env): boolean => env.CROWD_CALL?.trim() !== "0";

/** An ending the crowd got wrong is "an upset" from this share of picks on another ending. */
export const UPSET_FROM_SHARE = 50;

export type CrowdCall = {
  /** How many people called this date. */
  total: number;
  /** Each ending's share of the picks, in whole percent. */
  shares: Record<Ending, number>;
  /** The ending most people picked; null on a tie for first, or with no picks. */
  top: Ending | null;
};

/** One number per ending, from a rule for each. */
const perEnding = (of: (ending: Ending) => number): Record<Ending, number> => ({ second_date: of("second_date"), friends: of("friends"), disaster: of("disaster") });

/** The split from counts (pure). */
export function crowdCallFrom(counts: Record<Ending, number>): CrowdCall {
  const total = ENDINGS.reduce((n, e) => n + counts[e], 0);
  const shares = perEnding((e) => (total ? Math.round((counts[e] / total) * 100) : 0));
  const best = Math.max(...ENDINGS.map((e) => counts[e]));
  const leaders = ENDINGS.filter((e) => counts[e] === best);

  return { total, shares, top: total > 0 && leaders.length === 1 ? leaders[0] : null };
}

/** Whether the date's real ending upset the crowd: a clear favourite, picked by at least half, that wasn't it. */
export function isUpset(call: CrowdCall, ending: Ending | null | undefined): boolean {
  return Boolean(ending && call.top && call.top !== ending && call.shares[call.top] >= UPSET_FROM_SHARE);
}

export type CrowdCallViewer = {
  /** The date has aired. */
  revealed: boolean;
  /** The viewer's own pick is in. */
  hasPick: boolean;
  /** Who is looking; someone with a character of their own sees a split from one pick up (lib/crowd-threshold.ts). */
  viewerId: string | null;
};

/** Whether this viewer may see a date's split at all, before any count is read. */
export function maySeeCrowdCall(viewer: Pick<CrowdCallViewer, "revealed" | "hasPick">, env: Env = process.env): boolean {
  return crowdCallOn(env) && (viewer.revealed || viewer.hasPick);
}

/**
 * One date's split for this viewer, or null when it's off, not theirs to see yet, or too small a crowd to show. One
 * read: the counts, and whether the viewer is an insider (the same test as isInsider, here in the same statement).
 */
export async function crowdCall(db: Db, episodeId: string, viewer: CrowdCallViewer): Promise<CrowdCall | null> {
  if (!maySeeCrowdCall(viewer)) return null;

  const { rows } = await db.query<{ pick: Ending; k: number; insider: boolean }>(
    `select pick, count(*)::int as k,
            exists (select 1 from characters c where c.owner_id = $2::text and not c.is_house) as insider
       from predictions where episode_id = $1 group by pick`,
    [episodeId, viewer.viewerId],
  );

  const call = crowdCallFrom(perEnding((e) => rows.find((r) => r.pick === e)?.k ?? 0));

  return showCrowd(call.total, { insider: Boolean(rows[0]?.insider) }) ? call : null;
}
