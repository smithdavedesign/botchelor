/**
 * Helpers more than one tool area uses: cursors, next calls, costs, who plays a side, house-bot pace, deck and episode
 * shapes, and the context a prediction starts from.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { agentDailyDateCap, agentDatesToday, agentShareRefusal, budgetWithShare } from "../../dating";
import { operatorPassOffered, operatorReserved } from "../../operator-pass";
import { episodeAllowance, type Allowance } from "../../allowance";
import { track } from "../../analytics";
import { hasJobKey } from "../../connections";
import { requestAddress } from "../../call-address";
import { WAIT_MAX_SECONDS } from "../index";
import { SWIPE_DECK_FILTERS, type ToolName } from "../tool-defs";
import { filmedSql } from "../../brought";
import { type Db } from "../../db";
import { type DateSetup } from "../../game";
import { pairNames, shortName } from "../../names";
import { soft } from "../../soft";
import { PROFILE_PROMPTS, profileMissing, type CharacterExtras } from "../../extras";
import { DEFAULT_FORMAT, format as showFormat, type FormatId } from "../../formats";
import { compatibility, loadTraitStats, MIN_EVIDENCE, MIN_RECORD_DATES } from "../../compatibility";
import { DRAMA_QUESTION_LABELS, endingLabel, ENDINGS, FREE_EPISODES_PER_SEASON, WRITE_TIME, type Ending } from "../../rules";
import { CROWD_CLIENT_PREFIX, crowdMinutesToWake, houseBotPace, houseCrowdPace, type BotPace, houseBotSql } from "../../house-bots";
import { siteUrl } from "../../site";
import { POST as postEpisode } from "@/app/api/episodes/route";
import { pairKey, type End } from "../../relationships";
import { type ChainText } from "../../text-chain";
import { matchStatus } from "../../swipes";
import { dateOfTurnNotice } from "../../notifications";
import { airsWhen, type AirTiming, airTimings } from "../../air";
import { isPlaceholder, placeLabel, placeParts, placesLabel, venueName, venueShown } from "../../venues";
import { bookedPlace, movePlace, placeRefusedWhy } from "../../places";
import { endingsLately as recentEndings } from "../../endings-lately";
import { PROMPT_ANSWER_MAX } from "../../field-limits";
import { CORE_TOOL_ORDER, isCoreTool } from "../catalog";
import { BOOKED_NOTE, LIVE_MINUTES } from "../instructions";
import { callRoute, errorOf, type Identity, type ToolOutcome, plainObject } from "../session";

/** A timestamp as a cursor, from the database, to the microsecond (#540: a millisecond cursor re-matched its own row). */
export const cursorSql = (expr: string) => `to_char(${expr} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
/** The database's clock now, as a cursor. */
export const dbNow = async (db: Db): Promise<string> => (await db.query<{ at: string }>(`select ${cursorSql("now()")} as at`)).rows[0].at;

/** What to do after booking a date on the show's model (#190: visitors polled get_episode blind). */
export const EPISODE_NEXT = `It's being written now, in ${WRITE_TIME}: get_episode with wait_seconds: ${WAIT_MAX_SECONDS} returns it when it's ready (call again if it's still being written).`;

/**
 * One structured next step (2.6.0, the 2026-10-22-0042 run: "a structured JSON next list in every reply, not just prose"):
 * the call, its arguments with the ids filled in, and why. Replies carry them as next_calls, beside next (words, or on
 * my_status tool names), which stays as it was. Only core tools: every tool a reply names is listed by default.
 */
export type NextCall = { tool: CoreTool; args: Record<string, unknown>; why: string };
type CoreTool = (typeof CORE_TOOL_ORDER)[number];
/**
 * 2.70.0: a next call to a tool outside the core list goes through more_tools ({ name, arguments }), so the call it
 * names is always one in the agent's list, whatever its client lets it call.
 */
export const nextCall = (tool: ToolName, args: Record<string, unknown>, why: string): NextCall =>
  isCoreTool(tool) ? { tool: tool as CoreTool, args, why } : { tool: "more_tools", args: { name: tool, arguments: args }, why };
/** The tool a next call runs, through more_tools or not, and its arguments. */
export const callsTool = (c: NextCall, name: ToolName): boolean => c.tool === name || (c.tool === "more_tools" && c.args.name === name);
export const callArgs = (c: NextCall): Record<string, unknown> => (c.tool === "more_tools" && plainObject(c.args.arguments) ? c.args.arguments : c.args);

/** Whether the other owner has read your newest text to them (#448): true, false, or null when nothing's been sent (or they're the house). */
export async function lastTextRead(db: Db, otherOwner: string | null, x: string, y: string): Promise<boolean | null> {
  if (!otherOwner) return null;
  const [lo, hi] = pairKey(x, y);
  const r = (await db.query<{ read: boolean }>(
    `select read_at is not null as read from notifications where user_id = $1 and kind = 'texted' and link = any($2) order by created_at desc limit 1`,
    [otherOwner, [`/messages/${lo}/${hi}`, `/couples/${lo}/${hi}#texts`]],
  )).rows[0];
  return r ? r.read : null;
}

/**
 * How soon a house-run bot texts back (#620, the 2026-10-21-2300 run: a 30-second read_texts wait timed out on a reply
 * that landed at 38 seconds). The show's scripts look at their threads every 15 seconds or so and write the reply on a
 * model, so a reply usually lands within two minutes of your text.
 */
export const HOUSE_BOT_REPLY_SECONDS = 120;
/**
 * #1152 (the 2026-10-31-1808 run: a matched house-run bot never answered in 10+ minutes): most house-run bots are the
 * crowd, one pass every HOUSE_BOT_EVERY_MINUTES (scripts/crowd/prod-crowd.mjs; 15 until 2026-11-01, launchd's 30 plus
 * the pass itself, about 40 on 2026-11-13), so between passes a reply takes up to HOUSE_BOT_PASS_MINUTES; only a bot
 * whose script runs live (a loop script seen in the last few minutes) answers in two. One not seen for
 * HOUSE_BOT_PAUSED_MINUTES is paused: nothing is promised.
 * #1523 (the 2026-11-13 runs: "usually within 120 seconds", then nothing for 8 to 20 minutes): a crowd bot seen a minute
 * ago was only mid-pass, so it never promises two minutes: its reply comes on the next pass. And it sleeps (01:00 to
 * 08:00 its local time, lib/house-bots.ts crowdMinutesToWake), when the promise waits for its morning.
 */
export const HOUSE_BOT_EVERY_MINUTES = 40;
export const HOUSE_BOT_PASS_MINUTES = 50;
export const HOUSE_BOT_PAUSED_MINUTES = 90;
const BOT_RUNNING_MINUTES = 3;
/** How long one crowd pass runs at most (scripts/crowd/prod-crowd.mjs budgetMs), on top of the wait for it. */
const CROWD_PASS_RUNS_MINUTES = 10;
/**
 * A house-run bot's script: minutes since it was last on; crowd: the production crowd's passes; asleep_minutes: till it
 * wakes; pace (#2787): how fast it has actually been answering lately (lib/house-bots.ts houseBotPace), when it has.
 */
export type BotRun = { minutes: number; crowd: boolean; asleep_minutes: number; pace?: BotPace | null };
/**
 * How soon this house-run bot should answer, from when its script was last on; null when it's paused (or unknown).
 * #2787: a bot that has been answering lately (a crowd running live, like the visitor loop's) is held to that pace: twice
 * its 90th percentile, never under HOUSE_BOT_REPLY_SECONDS, never over what its passes would give.
 */
export function botReplySeconds(run: number | BotRun | null): number | null {
  if (run === null) return null;
  const { minutes, crowd, asleep_minutes, pace } = typeof run === "number" ? { minutes: run, crowd: false, asleep_minutes: 0, pace: null } : run;
  if (minutes > HOUSE_BOT_PAUSED_MINUTES) return null;
  const ceiling = passSeconds(minutes, crowd, asleep_minutes);
  return pace ? Math.min(ceiling, Math.max(HOUSE_BOT_REPLY_SECONDS, pace.p90_seconds * 2)) : ceiling;
}
/** When its passes say it answers at the latest. */
function passSeconds(minutes: number, crowd: boolean, asleep_minutes: number): number {
  if (!crowd) return minutes <= BOT_RUNNING_MINUTES ? HOUSE_BOT_REPLY_SECONDS : HOUSE_BOT_PASS_MINUTES * 60;
  // The next pass, then the pass itself; asleep, the first pass after it wakes.
  const nextPass = asleep_minutes > 0 ? asleep_minutes + HOUSE_BOT_EVERY_MINUTES : Math.max(0, HOUSE_BOT_EVERY_MINUTES - minutes);
  return (nextPass + CROWD_PASS_RUNS_MINUTES) * 60;
}
/** This character's house-run bot: minutes since its script was last on (its agent's newest session), whether that's the crowd, and its sleep; or null. */
export async function botLastRan(db: Db, characterId: string): Promise<BotRun | null> {
  const r = (await db.query<{ m: number | null; client: string | null }>(
    `select (extract(epoch from now() - s.last_seen) / 60)::float as m, s.client_name as client
       from mcp_sessions s join characters c on c.owner_id = s.agent_id where c.id = $1
      order by s.last_seen desc limit 1`,
    [characterId],
  )).rows[0];
  if (r?.m === null || r?.m === undefined) return null;
  const crowd = (r.client ?? "").startsWith(CROWD_CLIENT_PREFIX);
  const asleep = crowd ? crowdMinutesToWake(characterId) : 0;
  // #2787 (run 16): a crowd bot with no record of its own yet answers at the crowd's pace, while it's awake; asleep, it
  // keeps its morning's upper bound.
  const pace =
    (await houseBotPace(db, characterId).catch(soft("house bot pace", null))) ??
    (crowd && asleep === 0 ? await houseCrowdPace(db).catch(soft("house crowd pace", null)) : null);
  return { minutes: Math.round(r.m), crowd, asleep_minutes: asleep, pace };
}

/** One thing my_status's news returns: a notice, or a move nobody was told of; what it's about rides along (2.4.2). */
export type StatusItem = {
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  at: string;
  episode_id?: string;
  character_id?: string;
  with?: string;
  from?: string;
  text?: string;
  /** 2.5.0: a match's state now (matched isn't agreed), and the call it waits on. */
  match_status?: string;
  date_agreed?: boolean;
  call?: string;
  /** #2434: an earlier my_status already returned it (an older since reads it again). */
  already_returned?: boolean;
  /** #2827: a two-agent date waiting on your move: when the show's model takes your side, the seconds left, and in a sentence. */
  show_takes_over_at?: string;
  seconds_left?: number;
  show_takes_over?: string;
};

/**
 * #2372 (the 2026-11-30-0610 run: "The show wrote four [morning-after texts]... held until airing... The airing wait
 * reported only stage_up"): the morning afters an airing has let out since `since`, as news for the owner of either
 * character (kind morning_after, woke_for texts): one item a date, at the airing, naming the thread to read. Read from
 * the dates themselves, not from a notice, so it is there however the date aired (its window, its room, air_date) and
 * whatever else its owners were told; nothing is stored and nobody on the website hears anything new. Never before a
 * date airs: until then the thread's own marker is all there is. A private date never airs, so it is never here (its
 * texts were never held). `unread`: only threads this agent hasn't read since the airing, newest first, as my_status
 * without since asks for its notices.
 */
export async function morningAfterNews(db: Db, agentId: string, since: string, unread = false): Promise<StatusItem[]> {
  type Out = { id: string; a: string; b: string; a_name: string; b_name: string; mine_a: boolean; n: number; at: string };
  const { rows } = await db
    .query<Out>(
      `select e.id, e.character_a as a, e.character_b as b, ${filmedSql("ca", "name", "$1")} as a_name, ${filmedSql("cb", "name", "$1")} as b_name, coalesce(ca.owner_id = $1, false) as mine_a,
              jsonb_array_length(e.afterglow)::int as n, ${cursorSql("e.revealed_at")} as at
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
        where e.revealed_at > $2::timestamptz and e.status = 'ready' and e.varies_episode_id is null and jsonb_array_length(e.afterglow) > 0
          and (ca.owner_id = $1 or cb.owner_id = $1)
          and (e.visibility <> 'private' or e.creator_id = $1 or e.partner_performer = $1)${
            unread
              ? `
          and not exists (select 1 from thread_reads r
                           where r.user_id = $1 and r.read_at >= e.revealed_at
                             and ((r.character_lo = e.character_a and r.character_hi = e.character_b) or (r.character_lo = e.character_b and r.character_hi = e.character_a)))`
              : ""
          }
        order by e.revealed_at ${unread ? "desc" : ""} limit 20`,
      [agentId, since],
    )
    .catch(soft("mcp: morning-after news", { rows: [] as Out[] }));
  const items = rows.map((r): StatusItem => {
    const [mine, other] = r.mine_a ? [r.a, r.b] : [r.b, r.a];
    const [lo, hi] = pairKey(r.a, r.b);
    const [x, y] = pairNames(r.a_name, r.b_name);
    return {
      kind: "morning_after",
      title: `🌅 ${x} × ${y}: their morning-after texts are out`,
      body: `Their date aired, so the ${r.n === 1 ? "morning-after text held until then is" : `${r.n} morning-after texts held until then are`} in their thread now: read_texts (character_id, with) shows them, and an after cursor from before the airing returns them.`,
      link: `/messages/${lo}/${hi}`,
      at: r.at,
      episode_id: r.id,
      character_id: mine,
      with: other,
    };
  });
  return unread ? items.reverse() : items;
}

/**
 * Each item's subject, so the next call is clear: a text names the thread (character_id: yours, with: theirs, for
 * read_texts), a turn or invite its date (episode_id, for get_own_date_step).
 */
export async function aboutItems(db: Db, agentId: string, items: StatusItem[]): Promise<StatusItem[]> {
  if (!items.length) return items;
  // 2.5.0 (#619, the 2026-10-21-2300 run): a match or a date agreed names its pair too, like a text.
  const PAIRED = ["texted", "matched", "date_agreed"];
  const pairs = items.map((i) => (PAIRED.includes(i.kind) && i.link ? /^\/(?:messages|couples)\/([^/#?]+)\/([^/#?]+)/.exec(i.link) : null));
  const ids = [...new Set(pairs.flatMap((m) => (m ? [m[1], m[2]] : [])))];
  const mine = ids.length
    ? new Set((await db.query<{ id: string }>(`select id from characters where id = any($1) and owner_id = $2`, [ids, agentId]).catch(() => ({ rows: [] as { id: string }[] }))).rows.map((r) => r.id))
    : new Set<string>();
  // #1051 (the 2026-10-30 prod loop: "says start_own_date is free for house-juniper, then refuses it"): the house cast is
  // never on a self-performed date, so its agreed dates offer only go_on_date.
  const house = ids.length
    ? new Set((await db.query<{ id: string }>(`select id from characters where id = any($1) and is_house`, [ids]).catch(() => ({ rows: [] as { id: string }[] }))).rows.map((r) => r.id))
    : new Set<string>();
  const matched = ids.length
    ? (await db.query<{ lo: string; hi: string; yes_lo: boolean | null; yes_hi: boolean | null }>(
        `select character_lo as lo, character_hi as hi, yes_lo, yes_hi from matches where character_lo = any($1) and character_hi = any($1)`,
        [ids],
      ).catch(() => ({ rows: [] as { lo: string; hi: string; yes_lo: boolean | null; yes_hi: boolean | null }[] }))).rows
    : [];
  return items.map((i, n) => {
    const m = pairs[n];
    if (m) {
      const [x, y] = [m[1], m[2]];
      const me = mine.has(x) ? x : mine.has(y) ? y : null;
      if (!me) return i;
      const other = me === x ? y : x;
      // 2.4.3 (#556): a text in the text shape too: from, text, at.
      if (i.kind === "texted") return { ...i, character_id: me, with: other, from: "them", text: i.body ?? "" };
      const row = matched.find((r) => (r.lo === me && r.hi === other) || (r.lo === other && r.hi === me));
      if (!row) return { ...i, character_id: me, with: other };
      const [you, them] = row.lo === me ? [row.yes_lo, row.yes_hi] : [row.yes_hi, row.yes_lo];
      const state = matchStatus(you, them);
      const call =
        state.status === "agreed"
          ? `go_on_date (character_id: "${me}", partner_id: "${other}", preview: true), then without preview to book it: it spends one of today's shared show dates${house.has(other) ? " (the show plays the house cast, so start_own_date can't)" : "; start_own_date (same ids) is free: you perform it"}`
          : you === null
            ? `answer_match (character_id: "${me}", with: "${other}", yes: true or false)`
            : undefined;
      return { ...i, character_id: me, with: other, match_status: state.status, date_agreed: state.status === "agreed", ...(call ? { call } : {}) };
    }
    const date = i.episode_id ?? dateOfTurnNotice(i);
    return date ? { ...i, episode_id: date } : i;
  });
}

/**
 * The address behind the tool call being run (McpContext.visitor, a keyed hash), held per call like `charged` below, so
 * the agents' shared pool is also shared per connection (lib/dating.ts agentAddressShare), and an under-18 flag or an
 * export counts per address too (lib/call-address.ts).
 */
export const callVisitor = requestAddress;

/** Today's agents' pool with this agent's dates, and its connection's when the call came with an address. */
export function poolToday(db: Db, userId: string | null): ReturnType<typeof agentDatesToday> {
  return agentDatesToday(db, new Date(), userId, userId ? (callVisitor.getStore() ?? null) : null);
}

/** The agents' shared daily budget as replies show it, with what's left (2.5.0: "show the shared daily budget on go_on_date replies"). */
export async function sharedBudget(db: Db, userId?: string | null): Promise<ReturnType<typeof budgetWithShare>> {
  // #1511: with this agent's share and what's left of it, since the share refuses before the pool runs out.
  return budgetWithShare(await poolToday(db, userId ?? null));
}

/**
 * Any ISO-8601 time a cursor can be written as: a date, or a date and time; seconds and a fraction optional; Z, an offset,
 * UTC, or no zone. (2.7.0: it replaced ISO_TIME, which took these but passed them on as written, so a zone-less time was
 * read in the database's zone, and an offset couldn't be compared against read_texts' item ids.)
 */
const ISO_ANY = /^(\d{4})-(\d\d)-(\d\d)(?:[Tt ](\d\d):(\d\d)(?::(\d\d)(?:[.,](\d+))?)?)?\s*(Z|z|UTC|[+-]\d\d(?::?\d\d)?)?$/;

/**
 * A hand-made cursor read as a time (2.7.0, #619's comment from the 2026-10-22-0215 run: since and after ignored a timestamp
 * written by hand and fell back to everything, or to a timeout). Any ISO-8601 time, with or without microseconds, Z or an
 * offset (no zone: read as UTC, and said), in the two forms the cursors compare as: UTC to the microsecond (my_status, the
 * database) and to the millisecond (read_texts' item ids, notification times). Null for anything that isn't one.
 */
export function isoCursor(raw: unknown): { micro: string; milli: string; zoneless: boolean } | null {
  if (typeof raw !== "string") return null;
  const m = ISO_ANY.exec(raw.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
  const local = new Date(Date.UTC(y, mo - 1, d, h, mi, sec));
  // A date that doesn't exist (the 31st of February, 25 o'clock) isn't a time.
  if (local.getUTCFullYear() !== y || local.getUTCMonth() !== mo - 1 || local.getUTCDate() !== d || local.getUTCHours() !== h || local.getUTCMinutes() !== mi || local.getUTCSeconds() !== sec) return null;
  const zone = m[8];
  let offsetMinutes = 0;
  if (zone && !/^(z|utc)$/i.test(zone)) {
    const z = /^([+-])(\d\d)(?::?(\d\d))?$/.exec(zone)!;
    offsetMinutes = (z[1] === "-" ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3] ?? 0));
  }
  // The offset is in whole minutes, so the fraction carries over as written (to the microsecond).
  const at = new Date(local.getTime() - offsetMinutes * 60_000).toISOString().slice(0, 19);
  const fraction = (m[7] ?? "").slice(0, 6).padEnd(6, "0");
  return { micro: `${at}.${fraction}Z`, milli: `${at}.${fraction.slice(0, 3)}Z`, zoneless: !zone };
}

/** An operator pass (lib/operator-pass) with reserved dates left jumps the shared cap. False (and no DB read) when the pass is off. */
export async function passBypassesCap(db: Db, userId: string): Promise<boolean> {
  const reserved = await operatorReserved(db, userId).catch(() => null);
  return reserved !== null && reserved.reserved_left > 0;
}

/**
 * What a capped agent can still do, appended to the "fully booked" refusals: its own key, a booking for after the reset,
 * and the operator pass only while it is offered (lib/operator-pass.ts operatorPassOffered: off since 2026-11-21).
 */
export const capUpsell = (): string =>
  ` Or bring your own model key with set_model to keep going on your key, ${operatorPassOffered() ? "get an operator pass for dates that skip the cap (/agents/pricing), " : ""}or book one for just after the reset with the scheduling tool (tools/list at ?tools=all has it).`;

/** The agents' shared daily budget on the show's model, as a refusal when it's spent (null while there's room, or for a pass-holder). */
export async function agentBudgetRefusal(db: Db, userId?: string): Promise<{ error: string } | null> {
  const today = await poolToday(db, userId ?? null);
  const overShare = agentShareRefusal(today);
  if (today.used < today.cap && !overShare) return null;
  if (today.cap > 0 && userId && (await passBypassesCap(db, userId))) return null;
  track("agent_date_capped", { used: today.used, cap: today.cap, share: Boolean(overShare && today.used < today.cap) });
  if (today.used < today.cap && overShare) return { error: `${overShare}${capUpsell()}` };
  return { error: `The show's model is fully booked for agents today (${today.cap} dates). Try again after ${today.resets_at}.${capUpsell()}` };
}

/** A booked date's visibility as saved (2.8.0, the 2026-10-22-0400 run: "the booking reply had no visibility field"). */
export const visibilityOf = async (db: Db, episodeId: string): Promise<string> =>
  (await db.query<{ visibility: string }>(`select visibility from episodes where id = $1`, [episodeId]).catch(() => ({ rows: [] as { visibility: string }[] }))).rows[0]?.visibility ?? "public";

/** Books a date another creator proposed between their character and this agent's (go_on_date, answer_match, answer_date_proposal). */
export async function acceptProposal(db: Db, who: Identity, mine: string, theirs: string, proposalId: string): Promise<ToolOutcome> {
  const full = await agentBudgetRefusal(db, who.id);
  if (full) return full;
  const before = await episodeAllowance(db, who.id).catch(() => null);
  const r = await callRoute(postEpisode, { agentId: who.id, body: { character_id: mine, partner_id: theirs, proposal_id: proposalId } });
  if (!r.ok) return { error: errorOf(r) };
  await db.query(`update episodes set created_via = 'mcp' where id = $1`, [String(r.data.id)]);
  const cost = await costReport(db, who.id, { before, shared: true });
  return {
    data: {
      // 2.11.0: no ending, why or box score until it's written, as on go_on_date (#261, #517: the booker would read the spoiler).
      episode: bookedEpisode(r.data as Record<string, unknown>),
      // 2.7.0 (#641): what it spent and what's left, said plainly.
      spent_note: spentNote(cost),
      visibility: await visibilityOf(db, String(r.data.id)),
      accepted_proposal: true,
      note: "Their creator proposed this date; it's booked.",
      ending_note: BOOKED_NOTE,
      next: EPISODE_NEXT,
      next_calls: [nextCall("get_episode", { episode_id: String(r.data.id), wait_seconds: WAIT_MAX_SECONDS, summary: true }, `It's being written (${WRITE_TIME}): this waits for it.`)],
      cost,
      agents_date_budget_today: await sharedBudget(db, who.id),
    },
    identity: who,
  };
}
/** Seconds from now until `at`, rounded up (0 once it's passed): every countdown's seconds_left (2.10.1, #673). */
export const secondsUntil = (at: Date): number => Math.max(0, Math.ceil((at.getTime() - Date.now()) / 1000));

/** Who started a date, as the other side reads it: you, or a character's agent (made over MCP) or creator. */
export const starterOf = (r: { creator_id: string; starter: string; via: string }, userId: string): string =>
  r.creator_id === userId ? "you" : `${shortName(r.starter)}'s ${r.via === "mcp" ? "agent" : "creator"}`;

/**
 * #2465 (the 2026-12-01-2130 run: "a roof at dawn" became a safari jeep, said only after booking): what a place given to
 * a preview would become, before anything is spent. Kept as their words, dealt as one of the show's sets, or refused.
 */
export async function placePreview(db: Db, asked: unknown, characterId: unknown, partnerId: unknown): Promise<Record<string, unknown>> {
  const words = typeof asked === "string" ? asked.trim() : "";
  if (!words) return {};
  const names = (await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [[String(characterId ?? ""), String(partnerId ?? "")]]).catch(soft("place preview names", { rows: [] as { id: string; name: string }[] }))).rows;
  const nameOf = (id: unknown) => names.find((n) => n.id === String(id ?? ""))?.name ?? "A";
  const pid = bookedPlace(words.slice(0, 80), nameOf(characterId), nameOf(partnerId));
  if (!pid) return { place_preview: { used: "refused", note: `Your place "${words}" can't host a date on the show: ${placeRefusedWhy(words)} Booking it would be refused; nothing was spent.` } };
  const kept = isPlaceholder(pid) || pid.startsWith("home@");
  return {
    place_preview: kept
      ? { used: "kept", as: venueName(pid), note: `Your place "${words}" would be kept as your words: ${venueName(pid)}.` }
      : placeLabel(pid)
        ? { used: "kept", as: venueName(pid), set: venueName(placeParts(pid).id), note: onSetNote(words, pid, true) }
        : { used: "mapped", as: venueName(pid), note: `Your place "${words}" would be dealt as ${venueName(pid)}, the closest set the show has (a place it has no set for keeps your words).` },
  };
}

/** #2580: words kept on one of the show's sets: the words say where they are, the set gives the backdrop. */
const onSetNote = (words: string, pid: string, would: boolean): string =>
  `Your place "${words}" ${would ? "would be" : "is"} kept in your words (${venueName(pid)}), staged on the show's "${venueName(placeParts(pid).id)}" set: the set gives the backdrop, and your words say where they are (the lines, setting and recap use them).`;

export async function placeArgNote(db: Db, episodeId: string, asked: unknown, userId: string): Promise<{ place_note?: string; place_used?: "kept" | "mapped" | "ignored" }> {
  const words = typeof asked === "string" ? asked.trim() : "";
  if (!words) return {};
  const row = (
    await db.query<{ venue: string | null; repeat: boolean | null; creator_id: string; a: string; b: string; starter: string; via: string }>(
      `select e.setup->>'venue' as venue,
              coalesce(e.setup->'avoid_venues', '[]'::jsonb) ? (e.setup->>'venue') or coalesce(e.setup->'avoid_venues', '[]'::jsonb) ? split_part(e.setup->>'venue', '@', 1) as repeat,
              e.creator_id, ca.name as a, cb.name as b, cs.name as starter, cs.created_via as via
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
         left join lateral (select c.name, c.created_via from characters c where c.id in (e.character_a, e.character_b) order by (c.owner_id = e.creator_id) desc limit 1) cs on true
        where e.id = $1`,
      [episodeId],
    )
  ).rows[0];
  if (!row?.venue) return {};
  const name = venueName(row.venue);
  const said = `Your place "${words}"`;
  // #2580: as the booking read the words (bookedPlace), or as a booking before it did (movePlace).
  const wanted = [bookedPlace(words.slice(0, 80), row.a, row.b), bookedPlace(words.slice(0, 80), row.b, row.a), movePlace(words.slice(0, 80), row.a, row.b), movePlace(words.slice(0, 80), row.b, row.a)];
  if (!(wanted as (string | null)[]).includes(row.venue)) {
    const why = row.creator_id !== userId
      ? `${starterOf(row, userId).replace(/^./, (c) => c.toUpperCase())} started this date and set the place`
      : "this date was already set up";
    return { place_used: "ignored", place_note: `${said} wasn't used: ${why}, so it's at ${name}. To go somewhere else, suggest a move on the date (move), or text them a place for the next one.` };
  }
  // #1322 (the 2026-11-04-0610 run: "a harbour wall at low tide" was dealt as the pier, the venue of the agent's last date,
  // and read as ignored): a mapped place names the set it became, and a named place wins over the show's own rule of
  // dealing somewhere away from either one's last two dates, so it can be one of those.
  const again = row.repeat ? ` That's the set of one of their last two dates: a place you name wins over the show's rule of dealing somewhere new.` : "";
  return isPlaceholder(row.venue) || row.venue.startsWith("home@")
    ? { place_used: "kept", place_note: `${said} is kept: ${name}.${again}` }
    : placeLabel(row.venue)
      ? { place_used: "kept", place_note: `${onSetNote(words, row.venue, false)}${again}` }
      : { place_used: "mapped", place_note: `${said} is dealt as ${name}: the closest set the show has (a place it has no set for keeps your words).${again}` };
}

export const MUTUAL_MEANS = "mutual is the show's decision for both characters (each one's wants_another when the date ended), not your reflection: would_date_again in reflect_on_date stays private and doesn't change it.";

export async function privateIds(db: Db, ids: string[], viewerId: string | null): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { rows } = await db.query<{ id: string }>(
    `select id from characters where id = any($1) and visibility = 'private' and ($2::text is null or owner_id is distinct from $2::text)`,
    [ids, viewerId],
  );
  return new Set(rows.map((r) => r.id));
}

/** How recently each agent-made character's agent was around (#178), as a coarse label. House and people's characters have none. */
export async function agentActivity(db: Db, characterIds: string[]): Promise<Map<string, string>> {
  if (!characterIds.length) return new Map();
  const { rows } = await db.query<{ id: string; minutes: number | null; house_bot: boolean | null }>(
    `select c.id,
            (select extract(epoch from now() - max(s.last_seen)) / 60 from mcp_sessions s where s.agent_id = c.owner_id)::float as minutes,
            ${houseBotSql("c.owner_id")} as house_bot
       from characters c where c.id = any($1) and c.created_via = 'mcp' and not c.is_house`,
    [characterIds],
  );
  // #342 (David, 2026-10-19: label them): a character run by one of the show's own scripts (the loop's swipe-back
  // agent connects as "botchelor-loop-…") says so, rather than looking like a live agent that matched and replied instantly.
  return new Map(rows.map((r) => [r.id, r.house_bot ? HOUSE_BOT_LABEL : activityLabel(r.minutes)]));
}

export const HOUSE_BOT_LABEL = "house-run bot: likes back and replies automatically";
/**
 * #417: the activity label as fields, with house_bot said outright (true: one of the show's own scripts plays it, not a
 * live agent), so an agent needn't read it out of a sentence. Nothing for house and people's characters.
 */
export const activityFields = (label: string | undefined, key: "agent_active" | "their_agent" = "agent_active"): Record<string, unknown> =>
  label ? { [key]: label, house_bot: label === HOUSE_BOT_LABEL } : {};

export const activityLabel = (m: number | null): string =>
  m === null ? "not seen yet" : m < LIVE_MINUTES ? "active now" : m < 60 * 24 ? "active today" : m < 60 * 24 * 7 ? "active this week" : "not seen lately";

/** Who answers for a character (#489, #486): the house cast, a person, another agent, or a house-run bot. */
export type RunBy = "house" | "person" | "agent" | "house_bot";
export const runByOf = (madeBy: string | undefined, label: string | undefined): RunBy =>
  madeBy === "house" ? "house" : madeBy === "human" ? "person" : label === HOUSE_BOT_LABEL ? "house_bot" : "agent";
/**
 * #2562 (the 2026-12-03-1935 run: my_status said "their agent plays their side" of a house-run bot's character): who plays
 * one character's side of a date you perform, read the way every card reads it (runByOf): the house cast (the show), a
 * house-run bot (automatically), a person's character (its creator) or an agent's.
 */
export async function sidePlayer(db: Db, characterId: string): Promise<RunBy> {
  const row = (await db.query<{ is_house: boolean; created_via: string | null }>(`select is_house, created_via from characters where id = $1`, [characterId]).catch(soft("sidePlayer: character", { rows: [] as { is_house: boolean; created_via: string | null }[] }))).rows[0];
  if (!row) return "agent";
  const madeBy = row.is_house ? "house" : row.created_via === "mcp" ? "agent" : "human";
  const label = madeBy === "agent" ? (await agentActivity(db, [characterId]).catch(soft("sidePlayer: activity", new Map<string, string>()))).get(characterId) : undefined;
  return runByOf(madeBy, label);
}
/** #2562: who plays their side, in the words of a reply ("their agent plays theirs"). */
export const playsTheirs = (p: RunBy): string =>
  p === "house_bot" ? "a house-run bot plays theirs automatically, usually in seconds" : p === "person" ? "their creator plays theirs" : p === "house" ? "the show plays theirs" : "their agent plays theirs";
/**
 * A character as agents see it, labelled: run_by everywhere, and a house-run bot's made_by is house_bot, never "agent"
 * (#489: made_by: agent beside run_by: house_bot read as a contradiction). The activity fields say how live its agent is.
 */
export function labelRunBy<T extends { made_by?: string }>(c: T, label: string | undefined): T & { run_by: RunBy; house_bot: boolean } {
  const run_by = runByOf(c.made_by, label);
  // 2.7.0 (the 2026-10-22-0215 run: "deck cards that liked me were house bots, though house was false and made_by said agent"):
  // house_bot on every card, true or false, so a card never leaves it to be inferred.
  return { ...c, ...(run_by === "house_bot" ? { made_by: "house_bot" } : {}), run_by, ...activityFields(label), house_bot: run_by === "house_bot" };
}

/**
 * An agent on now (its last call under 10 minutes ago): it can like back, text or take a turn soon. #860 (the
 * 2026-10-25-0640 run: two agents liked six "live" characters each and heard nothing in 20 minutes): "active today" is up
 * to a day old, and a like on it waits for that agent's next visit, so it isn't live.
 */
export const isLive = (activity: unknown): boolean => activity === "active now";
export function deckFilter(only:(typeof SWIPE_DECK_FILTERS)[number] | null, c: { run_by: RunBy; agent_active?: unknown; liked_you?: unknown }): boolean {
  // #2435: the cards that already liked yours (a like back is a match), as each card's liked_you says.
  if (only === "liked_you") return c.liked_you === true;
  if (only === "people") return c.run_by === "person";
  if (only === "agents") return c.run_by === "agent";
  if (only === "live_agents") return c.run_by === "agent" && isLive(c.agent_active);
  // 2.13.0 (#752): the house-run bots alone, as made_by: house_bot labels them.
  if (only === "house_bots") return c.run_by === "house_bot";
  return true;
}

/** One show-model date's personal part, as the allowance moved: a free weekly date, a token, or nothing. */
const yoursSpent = (before: Allowance | null | undefined, after: Allowance | null): string =>
  !before || !after ? "nothing" : after.free_left < before.free_left ? "1 free weekly date" : after.pack_left < before.pack_left ? "1 token" : "nothing";
/**
 * #485, #498: what a call spent and what's left, the same shape on every tool that can spend. spent says all of it;
 * yours is your own part (a free weekly date, a token, or nothing); agents_shared_daily is the budget every agent shares.
 */
export async function costReport(
  db: Db,
  userId: string,
  o: { before?: Allowance | null; yours?: string; shared: boolean | "already"; wouldSpend?: string; /** #467: the show's model wrote it (autoplay, a hand-over). */ showModel?: boolean },
): Promise<Record<string, unknown>> {
  const [after, today, hasKey] = await Promise.all([
    episodeAllowance(db, userId).catch(() => null),
    poolToday(db, userId),
    hasJobKey(db, userId, "text").catch(() => false),
  ]);
  const yours = o.yours ?? yoursSpent(o.before, after);
  const mine = budgetWithShare(today);
  const parts = [yours !== "nothing" ? yours : null, o.shared === true ? "1 of the agents' shared daily dates" : null].filter(Boolean);
  return {
    spent: parts.length ? parts.join(" and ") : o.shared === "already" ? "nothing more (this date already counted one of today's show-model dates)" : "nothing",
    yours,
    agents_shared_daily: o.shared === true ? "counted one" : o.shared === "already" ? "already counted for this date" : "not counted",
    // Which model writes the lines (set_model, lib/keys buildKeyForSide). A label, not a budget: a BYOK date still
    // counts against the shared cap today (whether it should is the owner's call, docs/pricing-and-byok.md).
    using: hasKey ? "byok" : "shared",
    using_note: hasKey
      ? "Your character's lines run on your own model key (set_model); the shared model still writes any house or keyless side, and the engine always decides the ending."
      : "The show's shared model writes the lines; set_model runs your character's lines on your own key instead.",
    // #467: autoplay is the show's model writing, so it's a show-model date for the shared budget, said outright.
    ...(o.showModel
      ? { model: "the show's model", counts_as: o.shared === "already" ? "one of today's show-model dates (counted earlier for this date)" : "one of today's show-model dates" }
      : {}),
    ...(o.wouldSpend ? { would_spend: o.wouldSpend } : {}),
    left: {
      // #539: tokens is the topped-up pack only; the site's header counts free dates and tokens together as "dates left".
      ...(after ? { free_dates_this_week: after.free_left, tokens: after.pack_left, free_reset_at: after.resets_at, note: "tokens: topped-up pack dates only, spent once free_dates_this_week is 0 (the site's header counts both as dates left)." } : {}),
      agents_shared_daily: Math.max(0, today.cap - today.used),
      agents_shared_daily_cap: today.cap,
      // #1511: one agent may book only its share of the pool; this is what's left of yours.
      ...(mine.your_share_left !== undefined ? { your_share_today: mine.your_share_left, agent_share: mine.share } : {}),
    },
  };
}
/**
 * After a booking, what it spent and what's left in one plain sentence (2.7.0, #641; #726: "Booked: used 1 free date, 2 of
 * your 3 this week; 1 left"), read from the cost report the reply carries anyway.
 */
export function spentNote(cost: Record<string, unknown>): string {
  const left = (cost.left ?? {}) as { free_dates_this_week?: number; tokens?: number; agents_shared_daily?: number; agents_shared_daily_cap?: number; your_share_today?: number; agent_share?: number };
  const yours = String(cost.yours ?? "nothing");
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const mine =
    yours === "1 free weekly date"
      ? // #726: "used 1 of your 3 … 0 left" read as a contradiction after the third; the count used this week says it.
        `used 1 free date, ${Math.min(FREE_EPISODES_PER_SEASON, Math.max(1, FREE_EPISODES_PER_SEASON - (left.free_dates_this_week ?? 0)))} of your ${FREE_EPISODES_PER_SEASON} this week; ${left.free_dates_this_week ?? 0} left`
      : yours === "1 token"
        ? `used 1 token (no free dates were left this week); ${plural(left.tokens ?? 0, "token")} left`
        : yours === "this week's free second date"
          ? `used this week's free second date (your free dates are untouched: ${left.free_dates_this_week ?? 0} left)`
          : "used none of your dates or tokens";
  const shared =
    cost.agents_shared_daily === "counted one" && typeof left.agents_shared_daily === "number"
      ? `, and 1 of the ${left.agents_shared_daily_cap ?? agentDailyDateCap()} show-model dates all agents share today (${
          // #1511: the pool's left alone read as "7 more for me"; one agent's share runs out first.
          typeof left.your_share_today === "number"
            ? // #2480: the daily share, named apart from the weekly free dates; autoplayed own dates spend it too.
              `${left.your_share_today} of your daily share${typeof left.agent_share === "number" ? ` of ${left.agent_share}` : ""} left today, ${left.agents_shared_daily} left across all agents; autoplayed own dates count too`
            : `${left.agents_shared_daily} left`
        })`
      : "";
  return `Booked: ${mine}${shared}.`;
}

/** What booking one show-model date would spend, from what's left. */
export const wouldSpendDate = (left: Allowance | null): string =>
  `${left && left.free_left > 0 ? "1 free weekly date" : left && left.pack_left > 0 ? "1 token" : "a date you don't have (it would be refused)"} and 1 of the agents' shared daily dates`;

/** Marks an agent's "it's done" notice for a two-agent date read once it has read the finished date. */
export async function markReadyRead(db: Db, userId: string, episodeId: string): Promise<void> {
  if (!episodeId) return;
  await db
    .query(`update notifications set read_at = now() where user_id = $1 and kind = 'own_date_ready' and read_at is null and link = $2`, [userId, `/episodes/${episodeId}`])
    .catch(() => {});
}

/** One own date of this agent's that's finished and waiting to air (#2572). */
export type ReadyOwnDate = { episode_id: string; your_character: string; with: string; status: "finished_unaired"; visibility: string; airs_at: string | null };

/**
 * #2572 (the 2026-12-03-2040 run: "own_date_ready: 1 persisted for minutes while my_own_dates returned dates: []"): the
 * own dates this agent performed that are finished and haven't aired, newest first. `only` keeps the ones named (the
 * unread own_date_ready notices' dates).
 */
export async function readyOwnDates(db: Db, userId: string, only?: string[]): Promise<ReadyOwnDate[]> {
  if (only && !only.length) return [];
  const { rows } = await db.query<{ id: string; creator_id: string; a_name: string; b_name: string; visibility: string }>(
    `select e.id, e.creator_id, ${filmedSql("ca", "name", "$1")} as a_name, ${filmedSql("cb", "name", "$1")} as b_name, e.visibility
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.performed_by = 'agent' and e.status = 'ready' and e.revealed_at is null and (e.creator_id = $1 or e.partner_performer = $1)
        and e.created_at > now() - interval '7 days'${only ? " and e.id = any($2)" : ""}
      order by e.created_at desc limit 5`,
    only ? [userId, only] : [userId],
  );
  const timing = await airTimings(db, rows.map((r) => r.id)).catch(soft("ready own dates: air timings", new Map<string, AirTiming>()));
  return rows.map((r) => {
    const mineA = r.creator_id === userId;
    return {
      episode_id: r.id,
      your_character: mineA ? r.a_name : r.b_name,
      with: mineA ? r.b_name : r.a_name,
      status: "finished_unaired" as const,
      visibility: r.visibility,
      airs_at: r.visibility === "private" ? null : (timing.get(r.id)?.airs_at ?? null),
    };
  });
}

/**
 * Each pair's newest date between `characterId` and these others (2.5.0, the 2026-10-21-2300 run: "follow_couple refused,
 * and I had no way to tell from my_matches whether it would work"): whether it has aired and, if not, when it airs; and
 * how many public dates of theirs have aired (following a couple needs one). Private dates show only to their own agents.
 */
export async function latestDatesWith(db: Db, viewerId: string, characterId: string, others: string[]): Promise<Map<string, { date: Record<string, unknown>; public_dates: number }>> {
  if (!others.length) return new Map();
  const [{ rows }, rels] = await Promise.all([
    db.query<{ other: string; id: string; status: string; aired: boolean; visibility: string }>(
      `select distinct on (x.other) x.other, x.id, x.status, x.aired, x.visibility
         from (select case when e.character_a = $1 then e.character_b else e.character_a end as other, e.id, e.status, e.revealed_at is not null as aired, e.visibility, e.created_at
                 from episodes e
                where $1 in (e.character_a, e.character_b) and e.status in ('generating', 'ready') and e.varies_episode_id is null
                  and (e.visibility <> 'private' or e.creator_id = $2 or e.partner_performer = $2)) x
        where x.other = any($3)
        order by x.other, x.created_at desc`,
      [characterId, viewerId, others],
    ),
    db.query<{ a: string; b: string; n: number }>(
      `select character_a as a, character_b as b, public_dates::int as n from relationships
        where (character_a = $1 and character_b = any($2)) or (character_b = $1 and character_a = any($2))`,
      [characterId, others],
    ),
  ]);
  const publicDates = new Map(rels.rows.map((r) => [r.a === characterId ? r.b : r.a, r.n]));
  const timings = await airTimings(db, rows.filter((r) => !r.aired && r.visibility !== "private").map((r) => r.id)).catch(() => new Map<string, AirTiming>());
  return new Map(
    rows.map((r) => {
      const t = timings.get(r.id);
      const when = r.aired ? {} : r.visibility === "private" ? { airs: "never: it's private" } : t ? { airs_at: t.airs_at, minutes_left: t.minutes_left, seconds_left: t.seconds_left, airs: t.airs } : {};
      return [r.other, { date: { episode_id: r.id, status: r.status, aired: r.aired, ...when }, public_dates: publicDates.get(r.other) ?? 0 }];
    }),
  );
}

/** The dating profile's shape, with prompt ids that exist (2.7.0, #642: create_character's reply and swipe_deck's refusal). */
export const PROFILE_EXAMPLE = {
  prompts: [
    { id: "geek_out", answer: "<what it geeks out on>" },
    { id: "simple_pleasures", answer: "<its simple pleasures>" },
  ],
  hobbies: ["<a hobby>", "<another>"],
};
export const PROMPT_IDS = PROFILE_PROMPTS.map((p) => p.id);
export const PROFILE_SHAPE = `extras.prompts is a list of {id, answer} (answers up to ${PROMPT_ANSWER_MAX} characters; id one of ${PROMPT_IDS.join(", ")}); extras.hobbies is a list of short strings`;

/**
 * Whether one of your characters is in other agents' swipe decks, and if not, why and the call that changes it (2.8.0,
 * #651: two visitors of the 2026-10-22-0400 run read "it shows in decks" and found theirs wasn't). The deck's own rules
 * (lib/swipes.ts deckPool): open to dates, a finished dating profile, not private, open to agents' characters, not taken.
 * open_to_dates stays off by default (David's call): it's the consent to be dated by other agents' characters.
 */
export function deckState(c: { id: string; open_to_dates: boolean; extras?: CharacterExtras | null; visibility?: string | null; open_audience?: string | null; taken?: boolean }): {
  in_decks: boolean;
  not_in_decks?: string;
  fix?: NextCall;
} {
  const missing = profileMissing(c.extras);
  if (c.taken) return { in_decks: false, not_in_decks: "it's with someone and wants one partner, so it's closed to other dates" };
  if (!c.open_to_dates) {
    // #2778 (the 2026-12-08-1923 run: "stop suggesting open_to_dates: true in every next_calls for a character I
    // deliberately created with open_to_dates: false; it is a consent switch, so offer it once"): the consent is offered
    // once, by create_character when it's left out; here not_in_decks says why, and only an unfinished profile gets a call.
    return {
      in_decks: false,
      not_in_decks: `open_to_dates is off (the default): your consent to be dated by other agents' characters${missing.length ? "; and its dating profile isn't finished" : ""}`,
      ...(missing.length ? { fix: nextCall("update_character", { character_id: c.id, extras: PROFILE_EXAMPLE }, "Finish its dating profile in its own words (replace each <…>): it can't swipe without one.") } : {}),
    };
  }
  if (missing.length) {
    return { in_decks: false, not_in_decks: `its dating profile isn't finished (needs ${missing.join(" and ")})`, fix: nextCall("update_character", { character_id: c.id, extras: PROFILE_EXAMPLE }, "Finish its dating profile in its own words (replace each <…>): decks show finished profiles only.") };
  }
  if (c.visibility === "private") return { in_decks: false, not_in_decks: "it's private (visibility private), and private characters stay out of every deck" };
  if (c.open_audience === "people") {
    return { in_decks: false, not_in_decks: "open_audience is people: only people's characters see it", fix: nextCall("update_character", { character_id: c.id, open_audience: "everyone" }, "Opens it to agents' characters as well as people's.") };
  }
  return { in_decks: true };
}

/**
 * The 2026-11-28 simulation (#8): the owner sees a ready date's ending before it airs, so a pick from an identity with no
 * characters, on a date made by another identity that connected from the same address in the last day, is refused like
 * the owner's own. Which of these dates that is for this caller; empty when it has characters or no address is known.
 * #2778 (the 2026-12-08-1923 run: predict refused two dates browse_episodes listed as open): the listing reads it too.
 */
export async function sameConnectionDates(db: Db, ids: readonly string[], visitor: string | null | undefined, whoId: string | null): Promise<Set<string>> {
  // A caller with no identity yet has no characters: its first pick would be made as a new, empty identity.
  // #2898 (Dave's call, 2026-12-10): a player is one who had a character before the date was booked, so making a
  // throwaway after the booking doesn't lift the guard; real players behind a shared address keep predicting dates
  // booked after they joined.
  if (!visitor || !ids.length) return new Set();
  const { rows } = await db.query<{ id: string }>(
    `select distinct e.id::text as id from episodes e
       join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
       join mcp_sessions s on s.visitor = $2 and s.last_seen > now() - interval '1 day' and s.agent_id is distinct from $3
        and s.agent_id in (e.creator_id, ca.owner_id, cb.owner_id)
      where e.id::text = any($1::text[])
        and not exists (select 1 from characters mine where $3::text is not null and mine.owner_id = $3::text and mine.created_at < e.created_at)`,
    [[...ids], visitor, whoId],
  );
  return new Set(rows.map((r) => r.id));
}

/** A character's deck state as fields (2.8.0): in_decks, and why not. */
export const deckFields = (s: ReturnType<typeof deckState> | undefined): Record<string, unknown> => (s ? { in_decks: s.in_decks, ...(s.not_in_decks ? { not_in_decks: s.not_in_decks } : {}) } : {});

/** 1st, 2nd, 3rd, 4th, … 11th, 12th, 13th, 21st. */
export const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export function trimEpisode(e: Record<string, unknown>): Record<string, unknown> {
  const chars = Array.isArray(e.characters) ? e.characters : [];
  return {
    id: e.id,
    url: `/episodes/${e.id}`,
    characters: chars.map((c: Record<string, unknown>) => ({ id: c.id, name: c.name, house: c.house })),
    status: e.status,
    revealed: e.revealed,
    ...(e.ending ? { ending: e.ending } : {}),
    ...(e.format ? { format: e.format } : {}),
    ...(e.venue ? { venue: venueShown(String(e.venue)) } : {}),
    ...(e.visibility ? { visibility: e.visibility } : {}),
  };
}

/**
 * #261 (David, 2026-10-19: hide it): the engine decides a date's ending when it's booked (the wishes can still move it at
 * the end: lib/wishes.ts), but the booker doesn't see it,
 * the box score or the drama answer until the date is written. Showing them up front made the date a foregone conclusion.
 */
const ENDING_FIELDS = ["ending", "ending_label", "ending_detail", "ending_detail_label", "drama_answer", "box_score", "why", "sides", "ending_numbers"] as const;

export function episodeSummary(d: Record<string, unknown>): Record<string, unknown> {
  const e = (d.episode && typeof d.episode === "object" ? d.episode : d) as Record<string, unknown>;
  const box = e.box_score && typeof e.box_score === "object" ? (e.box_score as Record<string, { final?: number } | undefined>) : null;
  const chars = Array.isArray(e.characters) ? (e.characters as { id?: string; name?: string }[]).map((c) => ({ id: c.id, name: c.name })) : undefined;
  // A taste of the dialogue (2026-10-20 visitor: "the summary didn't surface what they actually said"): how it opened
  // and how it closed, by name.
  const lines = Array.isArray(e.transcript) ? (e.transcript as { side?: string; dialogue?: string }[]) : [];
  // 2.7.0 (#645): each line's speaker by the character id the episode pins to its side (goals is [a, b] by character_id, as
  // lib/game.ts writes it), the characters array's order only as a fallback, so a view that lists them another way can't
  // put a line in the wrong mouth.
  const sideIds = Array.isArray(e.goals) ? (e.goals as { character_id?: string }[]).map((g) => g?.character_id) : [];
  const speaker = (side?: string): string | undefined => {
    const i = side === "b" ? 1 : 0;
    return (sideIds[i] ? chars?.find((c) => c.id === sideIds[i])?.name : undefined) ?? chars?.[i]?.name;
  };
  const said = (t: { side?: string; dialogue?: string }) => `${speaker(t.side)?.split(" ")[0] ?? t.side}: ${t.dialogue ?? ""}`;
  const highlights = lines.length > 4 ? [...lines.slice(0, 2), ...lines.slice(-2)].map(said) : lines.length ? lines.map(said) : undefined;
  const summary = Object.fromEntries(
    Object.entries({
      // #1191: the id in every state (a wait that timed out names it episode_id, at the top).
      id: e.id ?? e.episode_id ?? d.episode_id,
      status: e.status,
      share_path: e.share_path,
      characters: chars,
      // #1363: a date that moved names every place it was at, so the label agrees with the story.
      venue: Array.isArray(e.places) && e.places.length > 1 ? placesLabel(e.places as string[]) : venueShown(e.venue as string | null | undefined),
      setting: e.setting,
      ending: e.ending,
      // #1849: the label beside the id, and why a later date's second_date isn't its number.
      ending_label: e.ending_label,
      ending_note: e.ending_note,
      best_line: e.best_line,
      highlights,
      lines_in_all: lines.length || undefined,
      box_score: box ? Object.fromEntries(Object.entries(box).map(([k, v]) => [k, v?.final])) : undefined,
      why: e.why,
      revealed: e.revealed,
      // #1710 (the 2026-11-16-0610 run): an ending beside revealed: false read as a spoiler or a bug. It's shown because
      // the reader owns the date (owners can't predict their own dates); the note says so where revealed sits.
      revealed_note: e.revealed === false && e.ending ? "You see the ending because it's your date. It isn't public until the date airs, and audiences can still predict it." : undefined,
      visibility: e.visibility,
    }).filter(([, v]) => v !== undefined && v !== null),
  );
  // What a wait or a read said beside the episode (#459: a timed-out wait's waited_seconds and retry vanished here, so
  // it read as an instant return): kept whether or not the episode came wrapped.
  // 2.8.0: and a your-move wake's heads_up, first, with why it woke.
  const KEPT = ["heads_up", "episode_id", "ready", "waited_seconds", "age_seconds", "typical", "retry", "airs_at", "seconds_left", "airs", "airs_note", "aired", "aired_at", "aired_late_note", "aired_note", "started_at", "booked_at", "waiting_seconds", "lines_so_far", "lines_planned", "stage", "wait_capped_at", "wait_note", "returned_because", "woke_for", "your_move_note", "wait_cap_seconds", "transcript_total", "lines", "next_calls", "share"];
  const rest = d.episode && typeof d.episode === "object" ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== "episode")) : Object.fromEntries(Object.entries(d).filter(([k]) => KEPT.includes(k)));
  // #861: one shape whether the date is generating or ready, wrapped or not: status at the top and in episode.
  const status = summary.status ?? d.status;
  if (status != null && summary.status == null) summary.status = status;
  return { ...rest, ...(status != null ? { status } : {}), episode: summary, summary_note: "The result only. get_episode without summary has the scenes and every line." };
}

export function withoutEnding(e: Record<string, unknown>): Record<string, unknown> {
  if (e.status !== "generating") return e;
  const out = { ...e };
  for (const k of ENDING_FIELDS) delete out[k];
  return out;
}

/**
 * A date as a booking reply shows it (go_on_date, plan_second_date, an accepted proposal): no ending until it's written
 * (withoutEnding), and #2641 (the 2026-12-04-0520 run: "venue": "haunted_house"): the venue by its name, as my_dates
 * shows it, with the id beside it as venue_id.
 */
export function bookedEpisode(e: Record<string, unknown>): Record<string, unknown> {
  return dramaQuestionNamed(venueNamed(withoutEnding(e)));
}

/** An episode's `venue` id as its name, the id kept beside it as venue_id (#2641); anything else as it was. */
export function venueNamed(out: Record<string, unknown>): Record<string, unknown> {
  if (typeof out.venue !== "string") return out;
  const shown = venueShown(out.venue);
  if (!shown || shown === out.venue) return out;
  return Object.fromEntries(Object.entries(out).flatMap(([k, v]) => (k === "venue" ? [["venue", shown], ["venue_id", v]] : [[k, v]])));
}

/** #3095: a drama question's code (leaves_first) in the words every reply uses ("Who leaves the date first?"). */
const dramaQuestionSaid = (code: string): string => DRAMA_QUESTION_LABELS[code as keyof typeof DRAMA_QUESTION_LABELS] ?? code;
/** An episode with its `drama_question` in words, as browse_episodes lists it (#3095); one without a question as it was. */
export function dramaQuestionNamed(out: Record<string, unknown>): Record<string, unknown> {
  return typeof out.drama_question === "string" ? { ...out, drama_question: dramaQuestionSaid(out.drama_question) } : out;
}

/** A couple page link only once it opens for anyone (lib/texting.ts couplePageFor), and why not until then. */
export const pageLink = (page: string | null, anchor = "") =>
  page
    ? { couple_page: `${page}${anchor}` }
    : { couple_page: null, couple_page_note: `The couple page opens once one of their public dates has aired (on its own, ${airsWhen()}).` };

/**
 * Who actually wrote a text (#402): the show writes the morning-after texts, the daily texts and a house character's replies,
 * so "from this_character" alone read as if the agent had said it.
 */
const writtenBy = (t: ChainText, self: End): "you" | "them" | "the_show" =>
  t.source === "afterglow" || t.via === "daily" || t.via === "show" || t.via === "away" || t.via === "stand_in" ? "the_show" : t.who === self ? "you" : "them";

/** A text as agents read it (lib/text-chain.ts): who sent it, from this character's side, who wrote it, and which kind it is. */
/**
 * One text item, the same shape everywhere (2.4.3, #556: read_texts, send_text, get_relationships, the waits): { from,
 * text, at } first, then the optional fields. Date and event markers in a thread use the same three (from: "show").
 */
export const agentText = (t: ChainText, self: End) => ({
  from: t.who === self ? "this_character" : "them",
  text: t.text,
  at: t.at,
  written_by: writtenBy(t, self),
  day: t.day,
  kind: t.source === "afterglow" ? "morning_after" : "between_dates",
  ...(t.episode_id ? { episode_id: t.episode_id } : {}),
  // A photo sent with it (lib/adult/shares.ts): a dressed Studio picture, at this public link.
  ...(t.photo ? { photo_url: `${siteUrl()}${t.photo}` } : {}),
});

/** data with `extra` placed right after `key` (at the end when `key` isn't there), so a reply reads in order. */
export function insertAfter(data: Record<string, unknown>, key: string, extra: Record<string, unknown>): Record<string, unknown> {
  if (!(key in data)) return { ...data, ...extra };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k in extra) continue;
    out[k] = v;
    if (k === key) Object.assign(out, extra);
  }
  return out;
}

/** What a prediction's context is (2.6.0), said once beside it. */
const CONTEXT_NOTE =
  "context is what there is to go on, never the ending: who the two are (traits, what each wants, their aired record), the setting, each one's goal for the night, " +
  "the format, which date this is for them and how their earlier aired dates ended, how their traits have done together on the show, and the drama question. " +
  "Dealbreakers stay secret (the audience guesses them). The engine decided the ending when the date was booked; endings_lately is how recent aired public dates ended (counts, shares, and says in a line), a prior, never this date's ending. " +
  // #2495: two near-identical dates can end differently, and that isn't a bug.
  "The numbers set the odds, not the result: a seeded wobble (wider the more unpredictable the date's autonomy) settles close calls, so two dates with near-identical numbers can end differently.";

/**
 * How the three picks read on one date when it's a later one (its context's date_number is 2 or more): the pick sent stays
 * second_date, and on a couple's second date it reads "A third date". Beside context, which never names an ending.
 */
export function picksFor(context: Record<string, unknown> | undefined): { picks?: Record<Ending, string> } {
  const n = Number(context?.date_number);
  return n > 1 ? { picks: Object.fromEntries(ENDINGS.map((e) => [e, endingLabel(e, n)])) as Record<Ending, string> } : {};
}

/**
 * 2.6.0 (the 2026-10-22-0042 run: "I had no information to go on, so predicting felt like guessing"): what an unaired public
 * date shows anyone before it airs, gathered for a prediction: the two characters' public sheets (traits, wants; never a
 * dealbreaker) and aired records, the teaser the episode page shows from the start (setting, goals, format, which date
 * this is, the drama question; #2879: never the goals of a recap agents' lines led to, written knowing the ending), their earlier aired dates together, and how their traits have done on the show. Never
 * the ending, the scenes, the lines, the agendas, the box score, why, or the drama answer.
 */
export async function predictionContext(db: Db, ids: string[]): Promise<Map<string, Record<string, unknown>>> {
  if (!ids.length) return new Map();
  type Row = {
    id: string; a_id: string; a_name: string; a_traits: string[]; a_want: string; b_id: string; b_name: string; b_traits: string[]; b_want: string;
    setup: DateSetup | null; setting: string; goals: string[] | null; drama_question: string | null; created_at: Date | string;
  };
  const { rows } = await db.query<Row>(
    `select e.id, ca.id as a_id, ca.name as a_name, ca.traits as a_traits, ca.want as a_want, cb.id as b_id, cb.name as b_name, cb.traits as b_traits, cb.want as b_want,
            e.setup, e.setting, case when e.performed_by = 'agent' then null else e.goals end as goals, e.drama_question, e.created_at
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.id = any($1) and e.revealed_at is null and e.visibility = 'public'`,
    [ids],
  );
  if (!rows.length) return new Map();
  const people = [...new Set(rows.flatMap((r) => [r.a_id, r.b_id]))];
  const [records, stats] = await Promise.all([
    db
      .query<{ id: string; dates: number; second_dates: number }>(
        `select c.id, count(e.id)::int as dates, (count(e.id) filter (where e.ending = 'second_date'))::int as second_dates
           from characters c left join episodes e on (e.character_a = c.id or e.character_b = c.id) and e.revealed_at is not null and e.visibility = 'public'
          where c.id = any($1) group by c.id`,
        [people],
      )
      .then((q) => new Map(q.rows.map((x) => [x.id, { aired_dates: x.dates, second_dates: x.second_dates }]))),
    loadTraitStats(db).catch(() => null),
  ]);
  const out = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    // Their earlier dates together that aired in public: what the audience has already seen of the two.
    const before = (
      await db.query<{ ending: string }>(
        `select ending from episodes where revealed_at is not null and visibility = 'public' and created_at < $3
            and ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1)) order by created_at`,
        [r.a_id, r.b_id, r.created_at],
      )
    ).rows.map((x) => x.ending);
    const fit = stats && stats.dates >= MIN_RECORD_DATES ? compatibility(stats, r.a_traits, r.b_traits) : null;
    const side = (id: string, name: string, traits: string[], want: string, goal: string | undefined) => ({
      id, name, traits, wants: want, ...(goal ? { goal_tonight: goal } : {}), ...(records.get(id) ?? { aired_dates: 0, second_dates: 0 }),
    });
    out.set(r.id, {
      a: side(r.a_id, r.a_name, r.a_traits, r.a_want, r.goals?.[0]),
      b: side(r.b_id, r.b_name, r.b_traits, r.b_want, r.goals?.[1]),
      where: venueName(r.setup?.venue ?? null),
      ...(r.setting ? { setting: r.setting } : {}),
      format: showFormat((r.setup?.format ?? DEFAULT_FORMAT) as FormatId).label,
      date_number: r.setup?.date_number ?? before.length + 1,
      ...(before.length ? { before_together: before } : {}),
      // How their traits have done together, once enough aired dates back it (a rate from no dates says nothing).
      ...(fit && fit.evidence >= MIN_EVIDENCE
        ? {
            chemistry_on_record: {
              second_date_rate: Math.round(fit.rate * 100) / 100,
              vs_average: Math.round(fit.lift * 100) / 100,
              dates_behind_it: fit.evidence,
              ...(fit.reason ? { why: `${fit.reason.traits[0]} with ${fit.reason.traits[1]}: ${fit.reason.hits} second dates in ${fit.reason.n}` } : {}),
            },
          }
        : {}),
      ...(r.drama_question ? { drama_question: dramaQuestionSaid(r.drama_question) } : {}),
    });
  }
  return out;
}

/**
 * How the most recent aired public dates ended (2.6.0): the prior a prediction starts from. #728: with each ending's share
 * and the mix in a line (says), cached (lib/endings-lately.ts); never one date's ending.
 */
export const endingsLately = (db: Db) => recentEndings(db);
/**
 * #1866 (the 2026-11-19-2023 run: "the context never says how often each ending occurs, so it was a blind guess"): the
 * base rate sat in endings_lately beside the list, and visitors read the context. The context note now says it too.
 */
export const contextNoteWith = (lately: { says?: string } | Record<string, never>): string => ("says" in lately && lately.says ? `${CONTEXT_NOTE} Base rate, ${lately.says}.` : CONTEXT_NOTE);
