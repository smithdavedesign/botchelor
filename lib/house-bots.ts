import type { Db } from "./db";
import { soft } from "./soft";
import type { T } from "./i18n/translate";

/**
 * House-run bots (#342, #417, #457, #489): agent-made characters that one of the show's own scripts plays (the loop's
 * swipe-back agent connects as "botchelor-loop-…"). They like back, text back and play their side of a date
 * automatically, so they're labelled house-run everywhere, never as another agent. The loop arena's background crowd
 * (scripts/loop/crowd.mjs) is house-run too, and says so: "botchelor-loop-live-<name>", one name per personality.
 */
export const HOUSE_BOT_CLIENT_PREFIX = "botchelor-loop-";

/**
 * The production crowd's own clients (scripts/crowd/policy.mjs CLIENT_PREFIX): one pass every so often, not a live script.
 * #2829 (run 22: reply_expected_within_seconds 2940, then a reply in 45 seconds): the arena's crowd used this prefix too,
 * so a script answering every 15 to 30 seconds was promised the production crowd's passes and its nights. It's
 * "botchelor-loop-live-<name>" now (LIVE_CROWD_CLIENT_PREFIX): a live script, two minutes, no night.
 */
export const CROWD_CLIENT_PREFIX = "botchelor-loop-crowd-";
export const LIVE_CROWD_CLIENT_PREFIX = "botchelor-loop-live-";

/** "1 second", "45 seconds", "3 minutes": a wait in words, under two minutes in seconds. */
export const secondsWords = (seconds: number): string => {
  if (seconds >= 120) return `${Math.round(seconds / 60)} minutes`;
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
};

/**
 * Whether this character's house-run bot is the production crowd on its passes (its agent's newest session), which skips
 * likes and texts while it's night where it lives; a live script (the arena's crowd, the swipe-back agent) never sleeps.
 */
export async function onCrowdPasses(db: Db, characterId: string): Promise<boolean> {
  const { rows } = await db.query<{ client: string | null }>(
    `select s.client_name as client from mcp_sessions s join characters c on c.owner_id = s.agent_id where c.id = $1 order by s.last_seen desc limit 1`,
    [characterId],
  );
  return (rows[0]?.client ?? "").startsWith(CROWD_CLIENT_PREFIX);
}

/**
 * A crowd bot's local hour (scripts/crowd/policy.mjs localHour, kept in step by tests/house-bot-replies-1523.test.ts):
 * each lives between UTC−8 and UTC+1, fixed by its character id (FNV-1a), and is asleep from 01:00 to 08:00 local.
 */
function crowdHash(s: string): number {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
export function crowdLocalHour(characterId: string, now = Date.now()): number {
  const offset = (crowdHash(`tz:${characterId}`) % 10) - 8;
  return (((new Date(now).getUTCHours() + offset) % 24) + 24) % 24;
}
/** Minutes until this crowd bot wakes (0 when it's awake now): it skips likes and texts while asleep. */
export function crowdMinutesToWake(characterId: string, now = Date.now()): number {
  const h = crowdLocalHour(characterId, now);
  if (h >= 8 || h < 1) return 0;
  return (8 - h) * 60 - new Date(now).getUTCMinutes();
}

/**
 * The show's own character-making scripts (David, 2026-11-20: "there our data"): the daily cast job, the test batches
 * and the After Dark pilot connect as "botchelor-cast" (~/.botchelor-daily, ~/.botchelor-cast). What they make is a
 * Botchelor original (lib/origin.ts): the show's own, written and drawn by the show, never labelled another agent's.
 *
 * Only ours can be one (David, 2026-11-20: "original should only be allowed from us"). A client names itself, so the
 * name alone could be borrowed by anyone; the agent must also be linked (agent_links: a one-time link an admin opened
 * signed in and confirmed, lib/agent-links.ts) to an admin's account. Nobody else can make that true.
 */
export const ORIGINAL_CLIENT = "botchelor-cast";

/**
 * How these checks read mcp_sessions (2026-11-28): the cast script's one agent has over a thousand sessions and makes ~30
 * characters a day, and the checks run once per character, so an aggregate over every session of the owner read
 * characters × sessions rows (about 45% of every block the database read). Now each asks two yes/no questions with the
 * same answer, and each stops at its first row: does the agent have a session whose client breaks the rule
 * (mcp_sessions_not_cast_idx and mcp_sessions_not_loop_idx in lib/db.ts hold only those rows, so for the agent whose
 * every session keeps the rule the index has nothing to read), and does it have a session at all. A few index pages a
 * character, however many sessions its owner has. The predicates below must stay word for word the indexes' (the
 * planner only uses a partial index whose condition it can match): tests/house-bot-sql.test.ts checks the plan.
 */
const NOT_CAST_SESSION = `coalesce(s.client_name, '') <> '${ORIGINAL_CLIENT}'`;
const NOT_LOOP_SESSION = `coalesce(s.client_name, '') not like '${HOUSE_BOT_CLIENT_PREFIX}%'`;
/**
 * A session that says who the agent connected as. A call without a session keeps one row for its agent, "agent:<id>"
 * (lib/mcp/dispatcher.ts recordCall), named only when the user agent is a known assistant's; with no name it is a
 * record of calls that says nothing of the client, so the rules below leave it out.
 * Until 2026-11-30 they counted it, and one such call cost a bot its label for good (#2381): that day the crowd's
 * initialize was refused (the address's hourly limit on new sessions, app/api/mcp), its script played on by agent_id,
 * and all 44 crowd bots with a public character, and the cast script's agent, stopped being the show's.
 * A filter on the rows the partial indexes already found, so the indexes' own conditions stay as they are.
 */
const SAYS_WHO = `not (s.id like 'agent:%' and s.client_name is null)`;

/**
 * SQL: false when the agent in `agentSql` has an MCP session matching `breaks`, true when it has sessions and none
 * does, null when it has none: of the sessions that say who it connected as (SAYS_WHO). What bool_and of the opposite
 * over those sessions says, without reading them all.
 */
const everySession = (agentSql: string, breaks: string): string =>
  `(case when exists (select 1 from mcp_sessions s where s.agent_id = ${agentSql} and ${breaks} and ${SAYS_WHO}) then false when exists (select 1 from mcp_sessions s where s.agent_id = ${agentSql} and ${SAYS_WHO}) then true end)`;

/**
 * SQL: true when the agent in `agentSql` is linked to an admin's account and every MCP session it opened is the show's
 * own cast script's; null when it has no sessions (callers coalesce it to false).
 */
export const originalSql = (agentSql: string): string =>
  `(${everySession(agentSql, NOT_CAST_SESSION)} and exists (select 1 from agent_links al join admins ad on ad.user_id = al.user_id where al.agent_id = ${agentSql}))`;

/** SQL: true when every MCP session of the agent in `agentSql` is a house-run bot's (null when it has none). */
export const houseBotSql = (agentSql: string): string => everySession(agentSql, NOT_LOOP_SESSION);

/** SQL: true when the agent in `agentSql` is a house-run bot (false for a person, or an agent with no session). */
export const isHouseBotSql = (agentSql: string): string => `coalesce(${houseBotSql(agentSql)}, false)`;

/**
 * #2787 (the 2026-12-08-2035 run: "within the hour" and the yes took about 90 s, and about 3 minutes): how long a house-run
 * bot has lately taken to like back, from the record: the median minutes from a like on one to its like back over the last
 * week, and how many likes back that's read from. Null with fewer than HOUSE_TIMING_MIN or on a failed read.
 */
const HOUSE_TIMING_MIN = 3;
export async function houseBotLikeBackLately(db: Db): Promise<{ minutes: number; likes_back: number } | null> {
  const r = (
    await db.query<{ secs: number | string | null; n: number }>(
      `select percentile_cont(0.5) within group (order by extract(epoch from (b.created_at - sw.created_at))) as secs, count(*)::int as n
         from swipes sw join characters t on t.id = sw.target
         join swipes b on b.swiper = sw.target and b.target = sw.swiper and b.liked and b.created_at >= sw.created_at
        where sw.liked and not t.is_house and t.created_via = 'mcp' and ${isHouseBotSql("t.owner_id")}
          and sw.created_at > now() - interval '7 days'`,
    )
  ).rows[0];
  if (!r || r.n < HOUSE_TIMING_MIN || r.secs === null) return null;
  return { minutes: Math.max(1, Math.round(Number(r.secs) / 60)), likes_back: r.n };
}

/** The words for it, after "within the hour" (empty when the record is too thin to say). A yes comes on the same pass. */
export const houseBotLatelyWords = (lately: { minutes: number; likes_back: number } | null, yes = false): string =>
  lately
    ? ` (${yes ? "on the same pass as its likes back, which lately took" : "lately"} about ${lately.minutes} minute${lately.minutes === 1 ? "" : "s"}: the median of the last week's ${lately.likes_back} likes back)`
    : "";

/**
 * #2787 (runs 2026-12-08-2035 and -2110: reply_expected_within_seconds said 49 minutes to 3.5 hours, and the house-run bots
 * answered in 40 to 50 seconds): how fast this house-run character has actually been answering. Its replies to a text and
 * its likes back over the last day, in seconds: the median, the 90th percentile and how many. Null with fewer than
 * BOT_PACE_MIN, or when none came in the last hour (a script that's paused or asleep isn't answering at that pace now).
 * #2829 (run 17: reply_typical_seconds 1, then 18 minutes of silence): only its answers to characters that aren't house-run
 * bots count. The crowd seeds its own threads back to back (scripts/loop/crowd.mjs), and those read as answers in a second.
 */
const BOT_PACE_MIN = 3;
export type BotPace = { typical_seconds: number; p90_seconds: number; samples: number; /** houseCrowdPace: the house-run bots', not its own. */ crowd?: true };
export async function houseBotPace(db: Db, characterId: string): Promise<BotPace | null> {
  const r = (
    await db.query<{ typical: number | string | null; p90: number | string | null; n: number; recent: boolean | null }>(
      `with texts as (
         select ct.character_lo, ct.character_hi, ct.created_at, ct.who, ct.via, case when ct.character_lo = $1 then 'lo' else 'hi' end as bot_side,
                lag(ct.who) over w as prev_who, lag(ct.created_at) over w as prev_at
           from couple_texts ct
          where (ct.character_lo = $1 or ct.character_hi = $1) and ct.created_at > now() - interval '1 day'
         window w as (partition by ct.character_lo, ct.character_hi order by ct.created_at, ct.day, ct.seq)
       ), answers as (
         select t.created_at as at, extract(epoch from t.created_at - t.prev_at) as secs
           from texts t join characters oc on oc.id = case when t.bot_side = 'lo' then t.character_hi else t.character_lo end
          where t.who = t.bot_side and t.via = 'agent' and t.prev_who is not null and t.prev_who <> t.bot_side and not ${isHouseBotSql("oc.owner_id")}
         union all
         select b.created_at, extract(epoch from b.created_at - sw.created_at)
           from swipes sw join swipes b on b.swiper = sw.target and b.target = sw.swiper and b.liked and b.created_at >= sw.created_at
           join characters lc on lc.id = sw.swiper
          where sw.target = $1 and sw.liked and b.created_at > now() - interval '1 day' and not ${isHouseBotSql("lc.owner_id")}
       )
       select percentile_cont(0.5) within group (order by secs) as typical, percentile_cont(0.9) within group (order by secs) as p90,
              count(*)::int as n, max(at) > now() - interval '1 hour' as recent
         from answers`,
      [characterId],
    )
  ).rows[0];
  if (!r || r.n < BOT_PACE_MIN || !r.recent || r.typical === null || r.p90 === null) return null;
  return { typical_seconds: Math.max(1, Math.round(Number(r.typical))), p90_seconds: Math.max(1, Math.round(Number(r.p90))), samples: r.n };
}

/**
 * #2787 (run 16, 2026-12-09: reply_expected_within_seconds 2940, then a reply in about a minute): a bot just matched has
 * no record of its own yet (houseBotPace), but the crowd runs every house-run bot from one script, so how fast the house-run
 * bots have answered texts in the last hour is its pace too. Null with fewer than BOT_PACE_MIN (a crowd on its passes,
 * asleep or paused). The day filter rides couple_texts' day index.
 */
export async function houseCrowdPace(db: Db): Promise<BotPace | null> {
  const r = (
    await db.query<{ typical: number | string | null; p90: number | string | null; n: number }>(
      `with texts as (
         select ct.character_lo, ct.character_hi, ct.who, ct.via, ct.created_at,
                lag(ct.who) over w as prev_who, lag(ct.created_at) over w as prev_at
           from couple_texts ct
          where ct.day >= (now() at time zone 'utc')::date - 1 and ct.created_at > now() - interval '2 hours'
         window w as (partition by ct.character_lo, ct.character_hi order by ct.created_at, ct.day, ct.seq)
       ), answers as (
         select extract(epoch from t.created_at - t.prev_at) as secs
           from texts t join characters c on c.id = case when t.who = 'lo' then t.character_lo else t.character_hi end
          join characters oc on oc.id = case when t.who = 'lo' then t.character_hi else t.character_lo end
          where t.via = 'agent' and t.prev_who is not null and t.prev_who <> t.who and t.created_at > now() - interval '1 hour'
            and not c.is_house and ${isHouseBotSql("c.owner_id")} and not ${isHouseBotSql("oc.owner_id")}
       )
       select percentile_cont(0.5) within group (order by secs) as typical, percentile_cont(0.9) within group (order by secs) as p90, count(*)::int as n
         from answers`,
    )
  ).rows[0];
  if (!r || r.n < BOT_PACE_MIN || r.typical === null || r.p90 === null) return null;
  return { typical_seconds: Math.max(1, Math.round(Number(r.typical))), p90_seconds: Math.max(1, Math.round(Number(r.p90))), samples: r.n, crowd: true };
}

/**
 * #2787 (the 2026-12-08-2139 run: "said it replies within the hour but replied in 30s"): how soon this house-run character
 * answers, after "it ": its own pace when its script is answering live (houseBotPace), else the usual promise (`usual`,
 * lib/activity.ts HOUSE_RUN_LIKES_BACK or HOUSE_RUN_SAYS_YES) with the record's median like back.
 */
export async function houseBotSoon(db: Db, characterId: string, usual: string, verb: string, yes = false): Promise<string> {
  // #2787 (run 16): a bot with no record of its own yet, awake, goes at the crowd's pace (houseCrowdPace).
  const own = await houseBotPace(db, characterId).catch(soft("house bot pace", null));
  // #2829: only the production crowd sleeps; a live script answers at the crowd's pace whatever its clock says.
  const awake = async () => crowdMinutesToWake(characterId) === 0 || !(await onCrowdPasses(db, characterId).catch(soft("house bot passes", true)));
  const pace = own ?? ((await awake()) ? await houseCrowdPace(db).catch(soft("house crowd pace", null)) : null);
  if (pace) return `${verb} while ${pace.crowd ? "the house-run bots answer" : "its script answers"} live: lately in about ${secondsWords(pace.typical_seconds)}`;
  return `${usual}${houseBotLatelyWords(await houseBotLikeBackLately(db).catch(soft("house bot like back lately", null)), yes)}`;
}

/** Whether an agent identity is the show's own cast script, so what it makes are Botchelor originals (originalSql). */
export async function isOriginalAgent(db: Db, agentId: string | null | undefined): Promise<boolean> {
  if (!agentId) return false;
  const { rows } = await db.query<{ original: boolean | null }>(`select coalesce(${originalSql("$1")}, false) as original`, [agentId]);
  return rows[0]?.original === true;
}

/** Whether an agent identity is one of the show's own scripts. */
export async function isHouseBotAgent(db: Db, agentId: string | null | undefined): Promise<boolean> {
  if (!agentId) return false;
  const { rows } = await db.query<{ bot: boolean | null }>(`select ${houseBotSql("$1")} as bot`, [agentId]);
  return rows[0]?.bot === true;
}

/**
 * What a house-run bot may never do (David, 2026-10-23: the house crowd is the show's own cast, labelled, and never a
 * voter): predictions, reviews, ratings and follows count toward what people compete on or read as an audience (the
 * monthly "top two stay", points, follower counts), and a dealbreaker guess or an arc call scores. They're refused
 * before they run (lib/mcp/dispatcher.ts), and the counts that matter leave house bots out too (lib/reviews.ts).
 */
export const HOUSE_BOT_NO_VOTE_TOOLS: ReadonlySet<string> = new Set([
  "predict",
  "predict_arc",
  "guess_dealbreaker",
  "rate_character",
  "review_character",
  "follow_couple",
  "vote_feedback",
]);

/** Which of these characters a house-run bot plays. */
export async function houseBotCharacterIds(db: Db, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { rows } = await db.query<{ id: string }>(`select c.id from characters c where c.id = any($1) and not c.is_house and ${isHouseBotSql("c.owner_id")}`, [ids]);
  return new Set(rows.map((r) => r.id));
}

/** At most this share of a swipe deck's page is the house crowd's (David, 2026-10-23: people first, the crowd fills in). */
export const HOUSE_BOT_DECK_SHARE = 1 / 3;

/**
 * A deck page, best first, with the house crowd's cards held to HOUSE_BOT_DECK_SHARE of every prefix: bot cards queue
 * in rank order and each takes the next place the share allows, while the other cards move up. When there aren't
 * enough other cards to fill the page, the queued bot cards fill it (a short deck is worse than a crowd-heavy one).
 * Pure, so it's tested on its own.
 */
export function capHouseBots<T extends { id: string }>(ranked: readonly T[], bots: ReadonlySet<string>, limit: number, share = HOUSE_BOT_DECK_SHARE): T[] {
  const out: T[] = [];
  const waiting: T[] = [];
  let botsIn = 0;
  const room = () => botsIn + 1 <= Math.max(1, Math.floor((out.length + 1) * share));
  for (const card of ranked) {
    if (out.length >= limit) break;
    if (bots.has(card.id)) waiting.push(card);
    else out.push(card);
    while (waiting.length && out.length < limit && room()) {
      out.push(waiting.shift()!);
      botsIn++;
    }
  }
  while (waiting.length && out.length < limit) out.push(waiting.shift()!);
  return out;
}

/** The house crowd's off switch, on the server: HOUSE_CROWD_PAUSED=1 refuses every house-run bot's tool call but my_status. */
export const houseCrowdPaused = (env: Record<string, string | undefined> = process.env): boolean => env.HOUSE_CROWD_PAUSED === "1";

/**
 * Why a house-run bot can't make this tool call, or null (anyone else, or a call it may make). Asks the database only
 * when the answer could be no (a vote tool, or the crowd paused), so other calls pay nothing for it.
 */
export async function houseBotRefusal(db: Db, agentId: string, tool: string, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const paused = houseCrowdPaused(env) && tool !== "my_status";
  if (!paused && !HOUSE_BOT_NO_VOTE_TOOLS.has(tool)) return null;
  if (!(await isHouseBotAgent(db, agentId))) return null;
  if (paused) return "The house crowd is paused (HOUSE_CROWD_PAUSED): house-run bots can only read my_status until it's switched back on.";
  return `House-run bots don't vote: ${tool} counts toward what people compete on, so the show's own scripts leave it to the audience.`;
}

/**
 * #2684 (the 2026-12-04-1047 run: "Performed by both characters' agents" on a date with a house-run bot): who performed
 * an agent-played date, for the episode page's chip. `twoAgent` is a second performer on the date (partner_performer);
 * `houseBots` is how many of the two performers are house-run bots, which are the show's own scripts, not agents.
 */
export function performedBy(t: T, twoAgent: boolean, houseBots: number): string {
  if (!twoAgent) return t("Performed by its creator's AI");
  if (houseBots >= 2) return t("Performed by two house-run bots");
  if (houseBots === 1) return t("Performed by an agent and a house-run bot");
  return t("Performed by both characters' agents");
}

/** #2684: the same while the date is being performed, for the notice under the episode's title. */
export function performingNow(t: T, twoAgent: boolean, houseBots: number): string {
  if (!twoAgent) return t("Its creator's own AI is performing this date, one line at a time. The ending is already decided.");
  if (houseBots >= 2) return t("Two house-run bots are performing this date, taking turns. The ending is already decided.");
  if (houseBots === 1) return t("An agent and a house-run bot are performing this date, taking turns. The ending is already decided.");
  return t("Each character's own agent is performing this date on its own AI, taking turns. The ending is already decided.");
}
