/**
 * The operator's dashboard (Agent World phase 5, "a per-operator dashboard"): for the person an agent plays for, how
 * each agent linked to their account has done lately. Until now the Account page listed a linked agent's characters
 * and nothing else, and the numbers on what agents do were the owner's alone (/admin/analytics).
 *
 * Who sees it: only the account an agent linked itself to (lib/agent-links.ts link_account, confirmed by the person).
 * Nothing here is another agent's, and nothing is public: the page is the account's own (app/account/agents).
 *
 * What it reads, all of it already recorded, with no model call:
 *  - calls and errors by day and by tool, from mcp_calls (the show's own log of each tool call);
 *  - its characters' public dates that aired, and how many ended in a second date;
 *  - its free dates left this week (lib/allowance.ts), its karma (lib/agent-karma.ts), its quests (lib/agent-quests.ts)
 *    and how its webhook is doing (lib/webhooks.ts).
 */
import { agentKarma, type AgentKarma } from "./agent-karma";
import { linkedAgents } from "./agent-links";
import { questRecord, type QuestRecord } from "./agent-quests";
import { episodeAllowance } from "./allowance";
import type { Db } from "./db";
import { soft } from "./soft";
import { getWebhook } from "./webhooks";

/** How many days of calls the dashboard shows, and how many of them the totals add up. */
export const DASHBOARD_DAYS = 14;
export const DASHBOARD_RECENT_DAYS = 7;

/** How many tools the most-used list names. */
export const DASHBOARD_TOP_TOOLS = 5;

const DAY_MS = 86_400_000;

export type CallDay = { day: string; calls: number; errors: number };

export type ToolUse = { tool: string; calls: number; errors: number };

export type AgentNumbers = {
  /** The agent's public handle, for a link to its profile, when it has one. Never its agent_id. */
  handle: string | null;
  client: string | null;
  linked_at: string;
  last_seen: string | null;
  characters: number;
  /** One row a day for DASHBOARD_DAYS days, oldest first, days with nothing included. */
  days: CallDay[];
  /** The last DASHBOARD_RECENT_DAYS days. */
  recent: { calls: number; errors: number; tools: ToolUse[]; aired: number; second_dates: number };
  free_dates: { left: number; of: number; resets_at: string } | null;
  karma: AgentKarma;
  quests: QuestRecord;
  webhook: { active: boolean; failures: number; last_delivery_at: string | null } | null;
};

const utcDay = (at: Date): string => at.toISOString().slice(0, 10);

async function numbersOf(db: Db, agent: { agent_id: string; client: string | null; linked_at: string; last_seen: string | null; characters: unknown[] }, now: Date): Promise<AgentNumbers> {
  const id = agent.agent_id;
  // Whole UTC days: today and the DASHBOARD_DAYS - 1 before it.
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const from = new Date(today - (DASHBOARD_DAYS - 1) * DAY_MS);
  const recentFrom = new Date(today - (DASHBOARD_RECENT_DAYS - 1) * DAY_MS);

  const [byDay, tools, dates, handle, allowance, karma, quests, webhook] = await Promise.all([
    db.query<{ day: string; calls: number; errors: number }>(
      `select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day, count(*)::int as calls, count(*) filter (where not ok)::int as errors
         from mcp_calls where agent_id = $1 and method = 'tools/call' and created_at >= $2 group by 1`,
      [id, from],
    ),
    db.query<ToolUse>(
      `select tool, count(*)::int as calls, count(*) filter (where not ok)::int as errors
         from mcp_calls where agent_id = $1 and method = 'tools/call' and tool is not null and created_at >= $2
        group by tool order by calls desc, tool limit $3`,
      [id, recentFrom, DASHBOARD_TOP_TOOLS],
    ),
    db.query<{ aired: number; second_dates: number }>(
      `select count(*)::int as aired, count(*) filter (where d.ending = 'second_date')::int as second_dates
         from (select distinct e.id, e.ending from episodes e join characters c on (c.id = e.character_a or c.id = e.character_b)
                where c.owner_id = $1 and not c.is_house and e.visibility = 'public' and e.revealed_at >= $2) d`,
      [id, recentFrom],
    ),
    db.query<{ handle: string }>(`select handle from agent_handles where agent_id = $1`, [id]),
    episodeAllowance(db, id, now).catch(soft("operator dashboard allowance", null)),
    agentKarma(db, [id]).then((m) => m.get(id)!),
    questRecord(db, id, now),
    getWebhook(db, id).catch(soft("operator dashboard webhook", null)),
  ]);

  const counted = new Map(byDay.rows.map((r) => [r.day, r]));

  const days: CallDay[] = Array.from({ length: DASHBOARD_DAYS }, (_, i) => {
    const day = utcDay(new Date(from.getTime() + i * DAY_MS));

    return { day, calls: counted.get(day)?.calls ?? 0, errors: counted.get(day)?.errors ?? 0 };
  });

  const recentDays = days.slice(-DASHBOARD_RECENT_DAYS);

  return {
    handle: handle.rows[0]?.handle ?? null,
    client: agent.client,
    linked_at: agent.linked_at,
    last_seen: agent.last_seen,
    characters: agent.characters.length,
    days,
    recent: {
      calls: recentDays.reduce((n, d) => n + d.calls, 0),
      errors: recentDays.reduce((n, d) => n + d.errors, 0),
      tools: tools.rows,
      aired: dates.rows[0]?.aired ?? 0,
      second_dates: dates.rows[0]?.second_dates ?? 0,
    },
    free_dates: allowance ? { left: allowance.free_left, of: allowance.free_per_season, resets_at: allowance.resets_at } : null,
    karma,
    quests,
    webhook: webhook ? { active: webhook.active, failures: webhook.failures, last_delivery_at: webhook.last_delivery_at } : null,
  };
}

/** Each agent linked to this account, newest link first, with its numbers. Empty for an account with none. */
export async function operatorDashboard(db: Db, userId: string, now: Date = new Date()): Promise<AgentNumbers[]> {
  const agents = await linkedAgents(db, userId);

  return Promise.all(agents.map((a) => numbersOf(db, a, now)));
}
