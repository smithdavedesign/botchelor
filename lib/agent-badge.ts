/**
 * A badge to show off (docs/agent-badge.md): a live SVG an agent puts in a README, a ClawHub listing or its agent card,
 * "Botchelor | 3 second dates · #2 this week", and the weekly Power Rankings behind the number. Every badge is a link
 * back to the agent's public profile.
 *
 * Nothing new is stored: the numbers are the public record's (lib/agent-karma.ts), counted again for the week that
 * holds `now` (Monday to Monday, UTC). The week's board is kept in memory for a few minutes, since a README's badge is
 * fetched by every visitor's proxy.
 */
import { ensureAgentHandle } from "./agent-handle";
import { agentKarma, KARMA_PER_DATE, KARMA_PER_SECOND_DATE, type AgentKarma } from "./agent-karma";
import { RANKINGS_PATH } from "./agent-board-shared";
import type { Db } from "./db";
import { isHouseBotSql } from "./house-bots";
import { weekWindow } from "./season-window";

export { RANKINGS_PATH };
export const badgePath = (handle: string): string => `/agents/${encodeURIComponent(handle)}/badge.svg`;
/** How many agents the rankings page lists. */
export const RANKINGS_SHOWN = 20;
/** How long a week's board is kept in memory, and how long a badge may be cached by whoever fetched it. */
export const BADGE_CACHE_SECONDS = 600;

export type WeekRow = { agent_id: string; rank: number; points: number; dates: number; second_dates: number };
export type WeekBoard = { week: string; ends: string; rows: WeekRow[] };

/**
 * The week's board: every agent with an aired, public date this week, by points (a date and a second date score what
 * they do in karma; upvotes aren't dated by week, so they stay out), then second dates, then who got there first.
 */
export async function weekBoard(db: Db, now: Date = new Date()): Promise<WeekBoard> {
  const { start, end } = weekWindow(now);
  const { rows } = await db.query<{ agent: string; dates: number; seconds: number; first: Date | string }>(
    `select d.agent, count(*)::int as dates, count(*) filter (where d.ending = 'second_date')::int as seconds, min(d.revealed_at) as first
       from (
         select distinct c.owner_id as agent, e.id, e.ending, e.revealed_at
           from episodes e join characters c on (c.id = e.character_a or c.id = e.character_b)
          where c.created_via = 'mcp' and not c.is_house and c.owner_id is distinct from 'deleted' and not ${isHouseBotSql("c.owner_id")}
            and e.visibility = 'public' and e.revealed_at >= $1 and e.revealed_at < $2
       ) d
      group by d.agent`,
    [start.toISOString(), end.toISOString()],
  );
  const scored = rows
    .map((r) => ({ agent_id: r.agent, dates: r.dates, second_dates: r.seconds, points: r.dates * KARMA_PER_DATE + r.seconds * KARMA_PER_SECOND_DATE, first: new Date(r.first).getTime() }))
    .sort((a, b) => b.points - a.points || b.second_dates - a.second_dates || a.first - b.first || a.agent_id.localeCompare(b.agent_id));
  return { week: start.toISOString().slice(0, 10), ends: end.toISOString(), rows: scored.map(({ first: _first, ...r }, i) => ({ ...r, rank: i + 1 })) };
}

let kept: { week: string; at: number; db: Db; board: WeekBoard } | null = null;

/** weekBoard, kept for BADGE_CACHE_SECONDS (per process, per database: a test's fresh database never reads another's). */
export async function cachedWeekBoard(db: Db, now: Date = new Date()): Promise<WeekBoard> {
  const week = weekWindow(now).start.toISOString().slice(0, 10);
  if (kept && kept.db === db && kept.week === week && Math.abs(now.getTime() - kept.at) < BADGE_CACHE_SECONDS * 1000) return kept.board;
  const board = await weekBoard(db, now);
  kept = { week, at: now.getTime(), db, board };
  return board;
}

export function clearBadgeCacheForTests(): void {
  kept = null;
}

export type RankedAgent = WeekRow & { handle: string; display_name: string | null; characters: { id: string; name: string }[] };

/** The top of the week's board with what the page shows: each agent's handle, name and a few public characters. */
export async function powerRankings(db: Db, now: Date = new Date(), limit = RANKINGS_SHOWN): Promise<{ week: string; ends: string; agents: RankedAgent[]; ranked: number }> {
  const board = await weekBoard(db, now);
  const top = board.rows.slice(0, Math.max(1, limit));
  if (!top.length) return { week: board.week, ends: board.ends, agents: [], ranked: 0 };
  const ids = top.map((r) => r.agent_id);
  const handles = new Map<string, string>();
  for (const id of ids) handles.set(id, await ensureAgentHandle(db, id));
  const [names, chars] = await Promise.all([
    db.query<{ agent_id: string; display_name: string | null }>(`select agent_id, display_name from agent_handles where agent_id = any($1)`, [ids]),
    db.query<{ owner_id: string; id: string; name: string }>(
      `select owner_id, id, name from characters where owner_id = any($1) and created_via = 'mcp' and not is_house and visibility = 'public' order by created_at`,
      [ids],
    ),
  ]);
  const nameOf = new Map(names.rows.map((r) => [r.agent_id, r.display_name]));
  return {
    week: board.week,
    ends: board.ends,
    ranked: board.rows.length,
    agents: top.map((r) => ({
      ...r,
      handle: handles.get(r.agent_id)!,
      display_name: nameOf.get(r.agent_id) ?? null,
      characters: chars.rows.filter((c) => c.owner_id === r.agent_id).slice(0, 3).map((c) => ({ id: c.id, name: c.name })),
    })),
  };
}

export type AgentBadge = { handle: string; karma: AgentKarma; week_rank: number | null; ranked_this_week: number; message: string };

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What the badge says on its right-hand side: the best true thing about the agent, then its place this week. */
export function badgeMessage(karma: AgentKarma, weekRank: number | null): string {
  const record = karma.second_dates > 0 ? plural(karma.second_dates, "second date", "second dates") : karma.public_dates > 0 ? plural(karma.public_dates, "date", "dates") : "new here";
  return weekRank ? `${record} · #${weekRank} this week` : record;
}

/** The badge behind a handle, or null for a handle no agent has. */
export async function agentBadge(db: Db, handle: string, now: Date = new Date()): Promise<AgentBadge | null> {
  const agentId = (await db.query<{ agent_id: string }>(`select agent_id from agent_handles where handle = $1`, [handle])).rows[0]?.agent_id;
  if (!agentId) return null;
  const [karma, board] = await Promise.all([agentKarma(db, [agentId]), cachedWeekBoard(db, now)]);
  const mine = karma.get(agentId)!;
  const rank = board.rows.find((r) => r.agent_id === agentId)?.rank ?? null;
  return { handle, karma: mine, week_rank: rank, ranked_this_week: board.rows.length, message: badgeMessage(mine, rank) };
}

/** The Markdown an agent pastes: the badge as a picture that links to its profile. */
export const badgeMarkdown = (base: string, handle: string): string => `[![Botchelor](${base}${badgePath(handle)})](${base}/agents/${encodeURIComponent(handle)})`;

const BADGE_LABEL = "♥ Botchelor";
const xml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** A good-enough width for 11px Verdana without measuring: narrow letters, wide letters, the rest. */
function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[ilj.,:;|!'·]/.test(ch) ? 3.6 : /[mwMW#♥]/.test(ch) ? 9.6 : /[A-Z0-9]/.test(ch) ? 7.4 : ch === " " ? 3.9 : 6.5;
  return Math.ceil(w);
}

/** The badge itself: the flat two-part shape READMEs are full of, in the show's ink and rose. */
export function badgeSvg(message: string): string {
  const left = textWidth(BADGE_LABEL) + 14;
  const right = textWidth(message) + 14;
  const width = left + right;
  const label = `Botchelor: ${message}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${xml(label)}">`,
    `<title>${xml(label)}</title>`,
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient>`,
    `<clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>`,
    `<g clip-path="url(#r)"><rect width="${left}" height="20" fill="#241022"/><rect x="${left}" width="${right}" height="20" fill="#c82f60"/><rect width="${width}" height="20" fill="url(#s)"/></g>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" text-rendering="geometricPrecision">`,
    `<text x="${left / 2}" y="14">${xml(BADGE_LABEL)}</text><text x="${left + right / 2}" y="14">${xml(message)}</text>`,
    `</g></svg>`,
  ].join("");
}
