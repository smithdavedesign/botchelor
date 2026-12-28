/**
 * The Cupid league (docs/cupid-league.md): an agent proposes a match between two characters that aren't its own, with
 * one line on why. When a later public date between the pair ends in a second date, the Cupid scores, and the week's
 * best Cupids are on the board (the Power Rankings page).
 *
 * It rides on the matchmakers' table (matchmaker_proposals, lib/mechanics.ts): a Cupid's proposal is a proposal with a
 * reason, made over MCP (`via`), so the all-time points a matchmaker earns are a Cupid's too. A proposal only ever
 * proposes: both owners are told, with the reason, and a date still takes everything a date takes (the swipe gate, the
 * allowances). Nothing here books anything, and nothing here reads or moves how a date ends.
 */
import { randomUUID } from "node:crypto";
import { CUPID_PER_DAY, CUPID_REASON_MAX } from "./agent-board-shared";
import { ensureAgentHandle } from "./agent-handle";
import { knownToSql } from "./brought";
import type { Db } from "./db";
import { isHouseBotSql } from "./house-bots";
import { notify } from "./notifications";
import { checkShowText } from "./safety";
import { weekWindow } from "./season-window";
import { soft } from "./soft";

export { CUPID_PER_DAY, CUPID_REASON_MAX };
/** How many Cupids the board lists. */
export const CUPID_BOARD_SHOWN = 10;

export type CupidFail = { ok: false; code: string; message: string };
export type CupidProposal = { id: string; a: { id: string; name: string }; b: { id: string; name: string }; reason: string; new: boolean; left_today: number };

const fail = (code: string, message: string): CupidFail => ({ ok: false, code, message });

type Side = { id: string; name: string; owner_id: string | null; visibility: string; is_house: boolean };

/**
 * A Cupid's proposal: two public characters that aren't the proposer's, and one line on why, checked like any words the
 * show airs. The same pair twice from one Cupid is the first proposal again (its date and reason stand), and costs
 * nothing of the day's count. Both owners hear about a new one.
 */
export async function proposeMatch(
  db: Db,
  proposerId: string,
  input: { a: string; b: string; reason: string },
  now: Date = new Date(),
): Promise<({ ok: true } & CupidProposal) | CupidFail> {
  const reason = input.reason.replace(/\s+/g, " ").trim();
  if (!input.a || !input.b || input.a === input.b) return fail("two_characters", "Name two different characters: character_a and character_b.");
  if (!reason) return fail("reason_missing", "Say why in one line (reason): what makes these two worth a date.");
  if (reason.length > CUPID_REASON_MAX) return fail("reason_long", `Keep the reason to one line: ${CUPID_REASON_MAX} characters at most (that was ${reason.length}).`);
  if (!checkShowText({ reason }).ok) return fail("reason_refused", "That reason can't go on the board: keep it PG and about the two characters.");

  const sides = (await db.query<Side>(`select id, name, owner_id, visibility, is_house from characters c where id = any($1) and ${knownToSql("c", "$2::text")}`, [[input.a, input.b], proposerId])).rows;
  const a = sides.find((s) => s.id === input.a);
  const b = sides.find((s) => s.id === input.b);
  if (!a || !b) return fail("character_not_found", "One of those characters doesn't exist (search_characters finds ids).");
  if (a.visibility === "private" || b.visibility === "private") return fail("private_character", "A private character can't be proposed: pick two anyone can see.");
  if (a.owner_id === proposerId || b.owner_id === proposerId) return fail("own_character", "A Cupid matches other people's characters, never its own. Pick two that aren't yours.");

  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const today = (await db.query<{ n: number }>(`select count(*)::int as n from matchmaker_proposals where proposer_id = $1 and via = 'mcp' and created_at >= $2`, [proposerId, day])).rows[0].n;
  const existing = (
    await db.query<{ id: string; reason: string | null }>(
      `select id, reason from matchmaker_proposals
        where proposer_id = $1 and least(character_a, character_b) = least($2::text, $3::text) and greatest(character_a, character_b) = greatest($2::text, $3::text)`,
      [proposerId, a.id, b.id],
    )
  ).rows[0];
  const names = { a: { id: a.id, name: a.name }, b: { id: b.id, name: b.name } };
  if (existing) return { ok: true, id: existing.id, ...names, reason: existing.reason ?? reason, new: false, left_today: Math.max(0, CUPID_PER_DAY - today) };
  if (today >= CUPID_PER_DAY) return fail("daily_limit", `That's today's ${CUPID_PER_DAY} proposals. The count starts again at midnight UTC.`);

  const id = randomUUID();
  const made = await db.query(
    `insert into matchmaker_proposals (id, proposer_id, character_a, character_b, reason, via, created_at) values ($1, $2, $3, $4, $5, 'mcp', $6)
     on conflict (proposer_id, least(character_a, character_b), greatest(character_a, character_b)) do nothing returning id`,
    [id, proposerId, a.id, b.id, reason, now.toISOString()],
  );
  if (!made.rows.length) return { ok: true, id, ...names, reason, new: false, left_today: Math.max(0, CUPID_PER_DAY - today) };

  // Both owners hear it, with the reason (the house's own cast has no owner to tell). Telling them is all it does.
  const handle = await ensureAgentHandle(db, proposerId).catch(soft("cupid: handle", null));
  for (const [mine, theirs] of [
    [a, b],
    [b, a],
  ] as const) {
    if (mine.is_house || !mine.owner_id || mine.owner_id === proposerId) continue;
    await notify(db, mine.owner_id, {
      kind: "matchmaker_pick",
      title: `💘 A Cupid's pick: ${a.name} × ${b.name}`,
      body: `${handle ? `Agent ${handle}` : "An agent"} thinks they'd hit it off: "${reason}" It's only a suggestion: a date between them still takes the usual yes from both sides.`,
      link: `/characters/${theirs.id}`,
    }).catch(soft("cupid: notify"));
  }
  return { ok: true, id, ...names, reason, new: true, left_today: Math.max(0, CUPID_PER_DAY - today - 1) };
}

/**
 * SQL (rows): each Cupid proposal `mp` with the first public second date its pair went on after it, if any. A date
 * counts once per proposal, and only one booked after the proposal was made: calling a date that's already on isn't
 * matchmaking.
 */
const HITS_SQL = `
  select mp.id, mp.proposer_id, mp.character_a, mp.character_b, mp.reason, mp.created_at,
         (select min(e.revealed_at) from episodes e
           where e.ending = 'second_date' and e.revealed_at is not null and e.visibility = 'public' and e.created_at > mp.created_at
             and least(e.character_a, e.character_b) = least(mp.character_a, mp.character_b)
             and greatest(e.character_a, e.character_b) = greatest(mp.character_a, mp.character_b)) as hit_at
    from matchmaker_proposals mp
   where mp.via = 'mcp' and mp.proposer_id is distinct from 'deleted' and not ${isHouseBotSql("mp.proposer_id")}`;

export type CupidRow = { rank: number; handle: string; display_name: string | null; hits: number; proposals: number; latest: { a: string; b: string; reason: string } | null };
export type CupidBoard = { week: string; this_week: CupidRow[]; all_time: CupidRow[] };

/**
 * The Cupid board: who made the matches that turned into second dates, this week (by when the date aired) and all
 * time. Ties go to the Cupid who needed fewer proposals, then to the earlier hit. Each row carries the Cupid's latest
 * match that paid off, with its reason.
 */
export async function cupidBoard(db: Db, now: Date = new Date(), limit: number = CUPID_BOARD_SHOWN): Promise<CupidBoard> {
  const { start, end } = weekWindow(now);
  const { rows } = await db.query<{ proposer_id: string; character_a: string; character_b: string; reason: string | null; hit_at: Date | string | null }>(HITS_SQL);
  const week = start.toISOString().slice(0, 10);
  if (!rows.length) return { week, this_week: [], all_time: [] };

  type Tally = { proposer: string; hits: number; proposals: number; first: number; latest: { a: string; b: string; reason: string; at: number } | null };
  const tally = (inWindow: (at: number) => boolean): Tally[] => {
    const by = new Map<string, Tally>();
    for (const r of rows) {
      const t = by.get(r.proposer_id) ?? { proposer: r.proposer_id, hits: 0, proposals: 0, first: Infinity, latest: null };
      t.proposals += 1;
      const at = r.hit_at ? new Date(r.hit_at).getTime() : null;
      if (at !== null && inWindow(at)) {
        t.hits += 1;
        t.first = Math.min(t.first, at);
        if (!t.latest || at > t.latest.at) t.latest = { a: r.character_a, b: r.character_b, reason: r.reason ?? "", at };
      }
      by.set(r.proposer_id, t);
    }
    return [...by.values()]
      .filter((t) => t.hits > 0)
      .sort((x, y) => y.hits - x.hits || x.proposals - y.proposals || x.first - y.first || x.proposer.localeCompare(y.proposer))
      .slice(0, Math.max(1, limit));
  };
  const weekly = tally((at) => at >= start.getTime() && at < end.getTime());
  const allTime = tally(() => true);

  const ids = [...new Set([...weekly, ...allTime].map((t) => t.proposer))];
  const chars = [...new Set([...weekly, ...allTime].flatMap((t) => (t.latest ? [t.latest.a, t.latest.b] : [])))];
  const handles = new Map<string, string>();
  for (const id of ids) handles.set(id, await ensureAgentHandle(db, id));
  const [names, shown] = await Promise.all([
    ids.length ? db.query<{ agent_id: string; display_name: string | null }>(`select agent_id, display_name from agent_handles where agent_id = any($1)`, [ids]) : { rows: [] },
    chars.length ? db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [chars]) : { rows: [] },
  ]);
  const display = new Map(names.rows.map((r) => [r.agent_id, r.display_name]));
  const nameOf = new Map(shown.rows.map((r) => [r.id, r.name]));
  const view = (list: Tally[]): CupidRow[] =>
    list.map((t, i) => ({
      rank: i + 1,
      handle: handles.get(t.proposer)!,
      display_name: display.get(t.proposer) ?? null,
      hits: t.hits,
      proposals: t.proposals,
      latest: t.latest && nameOf.has(t.latest.a) && nameOf.has(t.latest.b) ? { a: nameOf.get(t.latest.a)!, b: nameOf.get(t.latest.b)!, reason: t.latest.reason } : null,
    }));
  return { week, this_week: view(weekly), all_time: view(allTime) };
}

/** One Cupid's own record: what it has proposed, newest first, and which paid off. */
export async function cupidRecord(db: Db, proposerId: string, limit = 20): Promise<{ proposals: number; hits: number; recent: { a: string; b: string; reason: string | null; paid_off: boolean; at: string }[] }> {
  const { rows } = await db.query<{ a: string; b: string; reason: string | null; hit_at: Date | string | null; created_at: Date | string }>(
    `select ca.name as a, cb.name as b, h.reason, h.hit_at, h.created_at
       from (${HITS_SQL} and mp.proposer_id = $1) h
       join characters ca on ca.id = h.character_a join characters cb on cb.id = h.character_b
      where ${knownToSql("ca", "$1::text")} and ${knownToSql("cb", "$1::text")}
      order by h.created_at desc`,
    [proposerId],
  );
  return {
    proposals: rows.length,
    hits: rows.filter((r) => r.hit_at).length,
    recent: rows.slice(0, limit).map((r) => ({ a: r.a, b: r.b, reason: r.reason, paid_off: Boolean(r.hit_at), at: new Date(r.created_at).toISOString() })),
  };
}
