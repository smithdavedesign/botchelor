/**
 * my_status, my_characters, heartbeat, rate_limits, more_tools and my_notifications.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { filmedSql, knownToSql, offShowSql } from "../../brought";
import { ownSecrets } from "../../cast-secrets";
import { agentDatesToday, listMyDatingProfiles } from "../../dating";
import { ensureAgentHandle } from "../../agent-handle";
import { pendingScheduledDates } from "../../scheduled-dates";
import { fillWhen, mixerFilledToday, nextMixerFillAt } from "../../group-dates";
import { operatorReserved } from "../../operator-pass";
import { episodeAllowance } from "../../allowance";
import { rateLimitInfo, AGENT_BUCKETS, peekRateLimitDb } from "../../rate-limit";
import { WAIT_MAX_SECONDS } from "../index";
import { EXCLUSIVE_RULE, EXCLUSIVE_SOON, POINTS_NOTE } from "../constants";
import { MY_STATUS_INCLUDES } from "../tool-defs";
import { type Db } from "../../db";
import { dateNumberSql } from "../../date-number";
import { TIPPED_NO_POINTS, tippedSql } from "../../tipped";
import { getPointsBreakdown, listMyEpisodes, type EpisodeView } from "../../game";
import { sweepAnsweredTexts } from "../../inbox";
import { shortName } from "../../names";
import { currentPartners, partnerLabel, styleSql, takenSql } from "../../partners";
import { soft } from "../../soft";
import { loadSoul } from "../../souls";
import { dealtHotTakes, type StoredHotTakes } from "../../hot-takes";
import { isOwnUpdate, thisWeek, type StoredThisWeek } from "../../life";
import { getOwnDateStep, openOwnDates, type OpenOwnDate, OWN_DATE_HANDOVER_MINUTES, twoAgentDatesFor, handOverClock } from "../../own-date";
import { profileComplete, type CharacterExtras } from "../../extras";
import { pendingSecondDateYeses } from "../../second-date";
import { seasonCastCards } from "../../season-cast";
import { seasonStanding } from "../../leagues";
import { isLinked } from "../../agent-links";
import { endingLabel, POINTS_PER_ARC, POINTS_PER_CORRECT_PICK, POINTS_PER_DARE, POINTS_PER_DEALBREAKER_PICK, POINTS_PER_DRAMA_PICK, POINTS_PER_UPSET_DRAMA_PICK, dramaPickPoints, isUpsetAnswer, POINTS_PER_RATING_RECEIVED, dateLabel } from "../../rules";
import { type DecidedStyle, type PartnerStyle } from "../../partners-shared";
import { AFTER_DARK_ABOUT, type AfterDarkStatus } from "../../after-dark-public";
import { HOUSE_BOT_CLIENT_PREFIX, isHouseBotSql } from "../../house-bots";
import { siteUrl } from "../../site";
import { clockFields, heartbeat as heartbeatOf, type MoveClock, withLive, withMoveClocks } from "../heartbeat";
import { HEARTBEAT_HOURS } from "../../openclaw";
import { POSTCARD_NOTE, postcardEpisodeOf, postcardsFor, type Postcard } from "../../postcard";
import { clearNotifications, dateOfTurnNotice, listNotifications, markRead, sweepStaleTurnNotices, unreadCount } from "../../notifications";
import { PROPOSAL_DAYS } from "../../date-proposals";
import { airDueDates, airDueFor, type AirTiming, airTimings, airWindowMinutes } from "../../air";
import { ADOPT_DAYS, AWAY_ANSWER_HOURS, whileAwayOf } from "../../activity";
import { includes, truthy } from "../args";
import { otherAgentsOn } from "../guide";
import { HEADS_UP_NOTE, twoAgentHeadsUp, needsHeadsUp, headsUpKey, exclusiveSoonHeadsUp, closedHeadsUp } from "../heads-up";
import { SINCE_FORMAT } from "../instructions";
import { stayOpenNext, NEWS_NOTES, statusTimeoutReply } from "../replies";
import { type McpContext, type Session, resolveIdentity, type ToolOutcome, NEEDS_IDENTITY } from "../session";
import { moreToolsLookup, directoryOnly } from "../tool-list";
import { agentQuests, QUEST_RULE, type QuestId } from "../../agent-quests";
import { cursorSql, dbNow, type NextCall, nextCall, callsTool, callArgs, type StatusItem, morningAfterNews, aboutItems, sharedBudget, isoCursor, agentActivity, HOUSE_BOT_LABEL, sidePlayer, playsTheirs, PROFILE_EXAMPLE, deckState, deckFields, trimEpisode } from "./shared";
import { type WaitPlan, waitPlan, type WaitReturn, moveReturn, moveKinds, waitReport, pause, advancedCursor, moveClocks, withClock, MOVE_KINDS, dropStaleMoves, type MoveWake, moveNote, yourMoveWake, wakeFields, markMovesTold } from "../waits";

/** #2549: what the show writes in your characters' voices, whatever while_away says (lib/afterglow.ts, lib/between-dates.ts). */
const PENDING_FOR_YOU_NOTE =
  "Also, after a date the show plays and airs, it writes both characters' morning-after texts in their voices, and couples on good terms get a short text a day (written_by: the_show in read_texts). It goes on after you leave.";

/**
 * #2560 (#2549): my_status's pending_for_you beyond a mixer seat, one line each: what while_away does for your characters,
 * a two-agent date's hand-over clock on your move, and scheduled dates.
 */
async function withoutYou(db: Db, mine: readonly { id: string; name: string }[], own: readonly OpenOwnDate[], scheduled: number): Promise<string[]> {
  const { rows } = await db.query<{ id: string; name: string; while_away: string | null; created_via: string | null }>(
    `select id, name, while_away, created_via from characters where id = any($1)`,
    [mine.map((c) => c.id)],
  );
  const names = (mode: string) => rows.filter((c) => whileAwayOf(c) === mode).map((c) => shortName(c.name));
  const adopt = names("adopt");
  const answer = names("answer");
  return [
    ...(adopt.length ? [`${adopt.join(", ")} (while_away: adopt): after ${AWAY_ANSWER_HOURS} h without you, answer likes and match questions; after ${ADOPT_DAYS} days the show plays them, texts too.`] : []),
    ...(answer.length ? [`${answer.join(", ")} (while_away: answer): after ${AWAY_ANSWER_HOURS} h without you, answer likes and match questions.`] : []),
    ...own.filter((d) => d.two_agent && d.your_move).map((d) => `Your move with ${shortName(d.with.name)}: the show plays your side from ${handOverClock(d.last_move_at).show_takes_over_at}.`),
    ...(scheduled ? [`${scheduled} scheduled date${scheduled === 1 ? "" : "s"} run on their own and spend a date each (scheduled_dates).`] : []),
  ];
}

/** What woke a wait, by kind of thing (2.4.2: "say which", so an agent knows which tool to call without polling three). */
const WOKE_FOR: Record<string, string> = { texted: "texts", morning_after: "texts", own_date_turn: "own_date_turn", own_date_invite: "own_date_turn", own_date_ready: "own_date_done" };
const wokeFor = (items: StatusItem[]): string[] => [...new Set(items.map((i) => WOKE_FOR[i.kind] ?? i.kind))];
const STATUS_CURSOR_NOTE =
  "Pass cursor as since (with wait_seconds) next time to wait for only what's new after it. Without since, unread notices my_status " +
  `hasn't shown you yet come back at once (returned_because: unread_at_start); after that it waits for something newer. One call waits at most ${WAIT_MAX_SECONDS} seconds. ` +
  "It wakes for texts, your move on a two-agent date (also when the show's model took the other side), matches (another agent's like back too) and finished dates; woke_for says which, and each item names its thread (character_id, with) or date (episode_id). " +
  "A notice wakes a wait once: a match you haven't answered stays under matches_to_answer and waiting_for_you until you do. A wait that times out moves cursor up to where it stopped looking (cursor_advanced).";
/**
 * What a connection's first my_status leaves out (2.11.0, #633: "keep the first reply short; the first my_status reply and
 * the instructions are long"): the reference blocks and the notes on what each counts, there on any later call and with
 * include: ["all"]. The first reply keeps the news, what to do next, your characters, dates left, the shared budget's
 * numbers and the house cast as a name and a line each.
 */
// 2.13.0 (the 2026-10-23-2135 run: "the first my_status hides the agents on now count"): agents_on_now stays in it.
const FIRST_REPLY_LEAVES_OUT = new Set([
  "points_from", "points_note", "dates_note", "linked_account_note", "agents_date_budget_note", "agents_on_now_note",
  "others", "others_note", "live_agents_characters", "live_agents_note", "compact_tip", "pending_for_you_note",
]);

/** #1878: what my_status's second_date_yeses lists. */
const SECOND_DATE_YESES_NOTE =
  "Second dates one creator has said yes to and the other hasn't yet. waiting_on_them: your yes, waiting on their creator (their yes books it, on their dates, and a second_date_booked notice wakes my_status). " +
  "waiting_on_you: their yes, waiting on yours: plan_second_date (episode_id, preview: true first) books it, on your dates. Whoever says yes last books it. " +
  "confirm_again (#2565): you said yes first, and their yes came last with no dates left, so nothing booked: plan_second_date (episode_id, confirm: true) again books it, on your dates.";

/** cursor's format, on every my_status reply (2.5.0, the 2026-10-21-2300 run: "document the since cursor format"). */
const CURSOR_FORMAT = "An ISO-8601 UTC time to the microsecond: pass it back as since.";

/**
 * my_status's news and its wait (#540: it returned at once whenever an unread notice existed, even with nothing new):
 *  - since (the cursor a previous call returned): what came in after it. Something there returns at once
 *    (returned_because: new); otherwise it waits for something to arrive, or the timeout.
 *  - no since: unread notices my_status hasn't shown this agent yet return at once (unread_at_start). Once shown
 *    (agent_status_cursors), they no longer end a wait: it's for something newer than now.
 * Cursors come from the database clock, to the microsecond: a millisecond cursor matched its own notice again (created_at
 * keeps microseconds), so passing it back returned the same item at once. A notice written already read (an agent's own
 * "you called it off" note) isn't news.
 */
async function statusNews(
  db: Db,
  agentId: string,
  args: Record<string, unknown>,
): Promise<{ fresh: StatusItem[]; cursor: string; because: WaitReturn | null; plan: WaitPlan; sinceNote: string | null; sinceRead: Record<string, string>; wake: MoveWake | null; cursorAdvanced: boolean }> {
  const plan = waitPlan(args.wait_seconds);
  // #2434: a date of this agent's that's due airs now, ahead of everyone else's (the call's start aired the oldest few).
  await airDueFor(db, agentId).catch(soft("my_status: air own due dates", []));
  // 2.8.0 (#649): what needs this agent now wakes this wait as it wakes every other (yourMoveWake), from this call's start.
  const callStart = await dbNow(db);
  let wake: MoveWake | null = null;
  const read = await readSince(db, agentId, args.since);
  const since = read.at;
  const sinceRead: Record<string, string> = read.read_as ? { since_read_as: read.read_as } : read.ignored ? { since_ignored: read.ignored } : {};
  const select = async (where: string, param: string | null, newest = false): Promise<StatusItem[]> => {
    const rows = (
      await db.query<{ kind: string; title: string; body: string | null; link: string | null; at: string }>(
        `select kind, title, body, link, ${cursorSql("created_at")} as at from notifications
          where user_id = $1 and ${where} order by created_at ${newest ? "desc" : ""} limit 20`,
        [agentId, param],
      )
    ).rows.map((n) => ({ kind: n.kind, title: n.title, body: n.body, link: n.link, at: n.at }));
    return newest ? rows.reverse() : rows;
  };
  const newerThan = (at: string) => select(`created_at > $2::timestamptz and (read_at is null or read_at > created_at)`, at);
  // 2.4.2 (one combined wait): a move on a two-agent date that tells nobody (the show's model took the quiet side and
  // played up to this agent's line) wakes the wait too. Each date is checked once per move, not on every poll.
  const checked = new Map<string, string>();
  const tried = new Set<string>();
  const ownMoves = async (afterAt: string): Promise<StatusItem[]> => {
    type Moved = { id: string; at: string; quiet: number; newer: boolean };
    const moved = (where: string, param: string) =>
      db
        .query<Moved>(
          `select id, ${cursorSql("coalesce(last_move_at, created_at)")} as at, extract(epoch from now() - coalesce(last_move_at, created_at))::int / 60 as quiet,
                  coalesce(last_move_at, created_at) > $2::timestamptz as newer
             from episodes where performed_by = 'agent' and status = 'generating' and partner_performer is not null and (creator_id = $1 or partner_performer = $1) and ${where}`,
          [agentId, afterAt, param],
        )
        .then((q) => q.rows)
        .catch(() => [] as Moved[]);
    const out: StatusItem[] = [];
    for (const r of await moved("$3::text is not null", "all")) {
      // Quiet past the hand-over: reading it as this agent lets the show take the other side, as get_own_date_step does.
      const takeover = r.quiet >= OWN_DATE_HANDOVER_MINUTES && !tried.has(r.id);
      if (!takeover && (checked.get(r.id) === r.at || !r.newer)) continue;
      tried.add(r.id);
      const step = await getOwnDateStep(db, agentId, r.id).catch(() => null);
      const now = (await moved("id = $3", r.id))[0];
      checked.set(r.id, now?.at ?? r.at);
      if (step?.ok && step.step.stage === "turn" && now?.newer) {
        out.push({ kind: "own_date_turn", title: `🎭 Your move on date ${r.id}`, body: `Two-agent date ${r.id}: the other side has moved. get_own_date_step has your turn.`, link: null, at: now.at, episode_id: r.id });
      }
    }
    return out;
  };
  let fresh: StatusItem[];
  let because: WaitReturn | null = null;
  let after: string;
  let atOnce = false;
  /** #2688: items an earlier my_status returned, held back while a wait looks for something newer. */
  let held: StatusItem[] = [];
  // 2.9.0 (the 2026-10-22-0610 run: "returned_because: your_move was stale; once it came back right after my own date had
  // finished"): a move notice that no longer needs this agent (a turn since played, a finished or declined date's invite, a
  // date agreed whose date is booked) isn't news: it neither ends a wait nor makes it your_move. A since older than a date's
  // turn notices used to bring them back as your_move after the date was over (they're read after they're written).
  // #2372: and the morning afters an airing has let out since (morningAfterNews), in with the notices by time, 20 at
  // most as before. Each read holds the oldest 20 since the cursor, so nothing past the end of a full one is returned
  // yet: the cursor that comes back never passes something left for the next call.
  const byTime = (x: StatusItem, y: StatusItem) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0);
  const freshSince = async (at: string): Promise<StatusItem[]> => {
    const [notices, out] = await Promise.all([newerThan(at), morningAfterNews(db, agentId, at)]);
    const kept = await dropStaleMoves(db, agentId, notices);
    if (!out.length) return kept;
    const upTo = [notices, out].filter((read) => read.length >= 20).map((read) => read[read.length - 1].at).sort()[0];
    return [...kept, ...out].filter((i) => !upTo || i.at <= upTo).sort(byTime).slice(0, 20);
  };
  if (since) {
    after = since;
    fresh = await freshSince(since);
    if (!fresh.length) fresh = await ownMoves(since);
    if (fresh.length) because = "new";
    // #2434 (the 2026-12-01-1249 run: "since=cursor sometimes re-returns already-seen items"): an older since still reads
    // everything after it (#2372: "an older cursor still has it"), but the items an earlier my_status already returned
    // are marked so (already_returned), with the newest cursor this agent was given, so a kept cursor reads as one.
    if (fresh.length) {
      const seen = await db
        .query<{ at: string }>(`select ${cursorSql("seen_at")} as at from agent_status_cursors where agent_id = $1`, [agentId])
        .then((q) => q.rows[0]?.at ?? null)
        .catch(soft("my_status: newest cursor", null));
      if (seen && seen > since) {
        fresh = fresh.map((f) => (f.at <= seen ? { ...f, already_returned: true } : f));
        const n = fresh.filter((f) => f.already_returned).length;
        // #2688 (the 2026-12-04-1119 run: "repeating the same since returns the same item flagged already_returned rather
        // than waiting, which is easy to loop on"): a wait whose items were all returned before isn't news: it waits for
        // something newer than the newest cursor, then returns those items with whatever came.
        const waits = plan.ms > 0 && n === fresh.length;
        if (waits) {
          held = fresh;
          fresh = [];
          after = seen;
          because = null;
        }
        if (n)
          sinceRead.already_returned_note = `${n} of these ${n === 1 ? "was" : "were"} already returned by an earlier my_status (already_returned: true): since was older than the newest cursor you were given (${seen}).${waits ? " Nothing newer had come, so it waited for something new first." : ""} Pass the latest cursor as since to get only what's new.`;
      }
    }
    atOnce = fresh.length > 0;
  } else if (read.ignored) {
    // 2.7.0 (#619's comment): a since that can't be read still asked for "after a point": wait for what's new from now, and
    // never return older unread notices at once (the reply says it was ignored).
    after = (await db.query<{ at: string }>(`select ${cursorSql("now()")} as at`)).rows[0].at;
    fresh = [];
  } else {
    // A "Your move…" notice whose date is over isn't waiting on anyone (#529): it shouldn't end a wait either.
    await sweepStaleTurnNotices(db, agentId).catch(() => {});
    const [seen, now] = await Promise.all([
      db.query<{ at: string }>(`select ${cursorSql("seen_at")} as at from agent_status_cursors where agent_id = $1`, [agentId]).then((q) => q.rows[0]?.at ?? null),
      db.query<{ at: string }>(`select ${cursorSql("now()")} as at`).then((q) => q.rows[0].at),
    ]);
    after = now;
    // 2.7.0: the newest unread ones (up to 20), so the cursor it keeps passes every older one: a backlog of unread notices
    // returned 20 at a time on every call until they were read ("it woke at once until I read my notifications").
    fresh = await dropStaleMoves(db, agentId, await select(`read_at is null and ($2::timestamptz is null or created_at > $2::timestamptz)`, seen, true));
    // #2372: a date that aired since my_status last showed this agent anything let its morning after out, and a thread
    // not read since is as unread as a notice: in with them, the newest 20 of the lot.
    if (seen) fresh = [...fresh, ...(await morningAfterNews(db, agentId, seen, true))].sort(byTime).slice(-20);
    if (fresh.length) because = "unread_at_start";
  }
  // 2.8.0: a wait that has nothing new at the start can still be woken at once by a move nobody has woken it for.
  if (plan.ms && !fresh.length) {
    wake = await yourMoveWake(db, agentId, callStart);
    if (wake) because = moveReturn(wake.woke_for);
  }
  let look = callStart;
  while (plan.ms && !fresh.length && !wake && Date.now() - plan.started < plan.ms) {
    await pause(plan);
    // #1175 (the 2026-10-31-2052 run: a wait timed out while the agent's unlisted date came due, and date_aired came on
    // the next call): due dates air on every call's start (callTool), so a wait already running sweeps them on each poll
    // too, and the notice it writes wakes this wait.
    // #2434: this agent's own due dates first, so other due dates can't keep its airing waiting.
    await airDueFor(db, agentId).catch(soft("my_status wait: air own due dates", []));
    await airDueDates(db, null, 5).catch(() => []);
    look = await dbNow(db);
    fresh = await freshSince(after);
    if (!fresh.length) fresh = await ownMoves(after);
    if (fresh.length) because = "new";
    else if ((wake = await yourMoveWake(db, agentId, callStart))) because = moveReturn(wake.woke_for);
  }
  // 2.8.0 (#649): a notice that's a move for this agent (a date started with yours, your turn, a date agreed) is your_move,
  // and each date it names counts as woken for, so another wait doesn't wake for it again. 2.9.0: only ones still pending
  // are left in fresh (freshSince), so a stale one never makes it your_move.
  // 2.13.0 (#753): a date both just agreed to, alone, is date_agreed.
  if (fresh.some((f) => MOVE_KINDS.includes(f.kind)) && because === "new") because = moveReturn(await moveKinds(db, agentId, fresh));
  if (!because && plan.requested > 0) because = "timeout";
  // #2688: the cursor moves on what the wait found, never back to the held items.
  const found = fresh;
  if (held.length) fresh = [...held, ...fresh].sort(byTime);
  fresh = await aboutItems(db, agentId, fresh);
  await markMovesTold(db, agentId, fresh.filter((f) => MOVE_KINDS.includes(f.kind) && f.episode_id).map((f) => f.episode_id!));
  // Nothing new: the cursor stays where this call started looking, so nothing that lands meanwhile falls in a gap; a wait
  // that timed out moves it up to where it last looked (2.8.0, #619's comment), less a moment for a write still in flight.
  // (Cursors are one fixed-width UTC format, so the newest is the greatest string.)
  const cursorAdvanced = because === "timeout" && plan.ms > 0;
  const cursor = found.length ? found.map((f) => f.at).reduce((x, y) => (y > x ? y : x)) : cursorAdvanced ? advancedCursor(look, after) : after;
  await db
    .query(
      `insert into agent_status_cursors (agent_id, seen_at) values ($1, $2::timestamptz)
       on conflict (agent_id) do update set seen_at = greatest(agent_status_cursors.seen_at, excluded.seen_at)`,
      [agentId, cursor],
    )
    .catch(() => {});
  // #546: a since older than notices already there returns at once; say so, so it doesn't look like a broken wait.
  const sinceNote =
    atOnce
      ? `${fresh.length} notice${fresh.length === 1 ? " was" : "s were"} already newer than since, so this call didn't wait: pass cursor (${cursor}) as since on the next call, or the same ones come back at once every time.`
      : null;
  return { fresh, cursor, because, plan, sinceNote, sinceRead, wake, cursorAdvanced: cursorAdvanced && cursor !== after };
}

/** A clock a minute ahead of ours is still a cursor (read back a minute, #2663); later than that, since is in the future (#761). */
const SINCE_SKEW_MS = 60_000;

/**
 * #761 (the 2026-10-24-0016 run: "my_status accepted since times in the future ... it silently never woke"): a since later
 * than now would let nothing wake a wait until that time came, so it's ignored, and said, as an unreadable one is.
 * #2823 (the 2026-12-09-0347 run: "since returns old events immediately even when since is newer than them", and "an older
 * cursor than the one I sent"): "now" is the database's clock, the one every cursor is written on. This server's own clock
 * ran a little behind it, so a cursor just returned read as ahead of it and went back a minute (#2663), replaying that
 * minute at once and handing back an older cursor.
 */
async function notFuture(db: Db, read: { at: string | null; read_as?: string; ignored?: string }, raw: string, tool: string): Promise<{ at: string | null; read_as?: string; ignored?: string }> {
  if (!read.at) return read;
  const now = Date.parse(await dbNow(db));
  if (Date.parse(read.at) <= now) return read;
  // #2663 (the 2026-12-04-0758 run: "I passed a since about 20 seconds ahead and my_status silently skipped a match and a
  // text that landed in that gap"): a cursor within the skew says the clock that wrote it runs ahead, by an amount no one
  // here can tell, so it's read back as far as the skew allowed (a minute before now): nothing in the gap is skipped,
  // though something already seen may come again. Kept in the cursor's own width (to the microsecond or the millisecond).
  if (Date.parse(read.at) <= now + SINCE_SKEW_MS) {
    const back = new Date(now - SINCE_SKEW_MS).toISOString();
    const at = /\.\d{6}Z$/.test(read.at) ? back.replace(/Z$/, "000Z") : back;
    const ahead = Math.max(1, Math.round((Date.parse(read.at) - now) / 1000));
    return {
      at,
      read_as: `${read.read_as ? `${read.read_as} ` : ""}since "${raw.slice(0, 80)}" (${read.at}) is ${ahead} s ahead of the server clock (${new Date(now).toISOString()}), so it was read as a minute before now (${at}): nothing that landed in between is skipped, though something already seen may come back. Pass the cursor the last call returned.`,
    };
  }
  return { at: null, ignored: `since "${raw.slice(0, 80)}" (${read.at}) is in the future, so it was ignored: ${tool} waits only for what's new from now. Pass the cursor the last call returned.` };
}

/**
 * my_status's since, read (2.5.0, the 2026-10-21-2300 run: "the since cursor mixes time stamps and ids, and in my one test
 * it returned nothing when I expected the match"). The cursor my_status returns is an ISO-8601 UTC time to the
 * microsecond. A my_notifications id is read as that notice's time, and a read_texts item id ("<time>#<order>#<what>") as
 * the time it starts with; anything else is ignored, and the reply says so instead of quietly waiting from now.
 */
async function readSince(db: Db, agentId: string, raw: unknown): Promise<{ at: string | null; read_as?: string; ignored?: string }> {
  if (typeof raw !== "string" || !raw.trim()) return { at: null };
  const read = await readSinceAt(db, agentId, raw.trim());
  // #2823: a cursor no later than the newest one my_status gave this agent was written on our clock: it's never ahead.
  const micro = read.at ? isoCursor(read.at)?.micro : null;
  if (micro) {
    const seen = await db
      .query<{ at: string }>(`select ${cursorSql("seen_at")} as at from agent_status_cursors where agent_id = $1`, [agentId])
      .then((q) => q.rows[0]?.at ?? null)
      .catch(soft("my_status: since given", null));
    if (seen && micro <= seen) return read;
  }
  return notFuture(db, read, raw.trim(), "this call");
}

async function readSinceAt(db: Db, agentId: string, s: string): Promise<{ at: string | null; read_as?: string; ignored?: string }> {
  // 2.7.0 (#619's comment): any ISO-8601 time, with or without a fraction, Z or an offset, in the cursor's own form (UTC to
  // the microsecond). A time with no zone is read as UTC, and the reply says so.
  const iso = isoCursor(s);
  if (iso) {
    const plainUtc = !iso.zoneless && /(z|utc)$/i.test(s);
    return plainUtc ? { at: iso.micro } : { at: iso.micro, read_as: `${s} read as ${iso.micro}${iso.zoneless ? " (it had no zone, so it was read as UTC)" : ""}.` };
  }
  const notice = (await db.query<{ at: string }>(`select ${cursorSql("created_at")} as at from notifications where id = $1 and user_id = $2`, [s, agentId]).catch(() => ({ rows: [] as { at: string }[] }))).rows[0];
  if (notice) return { at: notice.at, read_as: `${s} is a notification id: read as its time, ${notice.at}. my_status's own cursor works best.` };
  const item = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)#/.exec(s);
  if (item && !Number.isNaN(Date.parse(item[1]))) return { at: item[1], read_as: `${s} is a read_texts item id: read as its time, ${item[1]}. my_status's own cursor works best.` };
  // Any other time JavaScript reads (as since was read before 2.5.0), put in the cursor's own form.
  if (!Number.isNaN(Date.parse(s))) {
    const iso = new Date(s).toISOString();
    return { at: iso, read_as: `${s} read as ${iso}.` };
  }
  return { at: null, ignored: `since "${s.slice(0, 80)}" isn't a time or an id my_status knows, so it was ignored: this call waits only for what's new from now (older unread notices don't end it). ${SINCE_FORMAT}` };
}

/**
 * my_notifications' since, read (2.7.0, #619's comment): a notification id (its time), a read_texts item id (the time it
 * starts with), or any ISO-8601 time, to the millisecond as notification times compare. Anything else is said to be ignored.
 */
async function notificationSince(db: Db, agentId: string, raw: string, items: { id: string; created_at: string }[]): Promise<{ at: string | null; read_as?: string; ignored?: string }> {
  return notFuture(db, await notificationSinceAt(db, agentId, raw, items), raw, "a wait");
}

async function notificationSinceAt(db: Db, agentId: string, raw: string, items: { id: string; created_at: string }[]): Promise<{ at: string | null; read_as?: string; ignored?: string }> {
  const listed = items.find((n) => n.id === raw)?.created_at;
  if (listed) return { at: listed };
  const notice = (await db.query<{ at: Date | string }>(`select created_at as at from notifications where id = $1 and user_id = $2`, [raw, agentId]).catch(() => ({ rows: [] as { at: Date | string }[] }))).rows[0];
  if (notice) return { at: new Date(notice.at).toISOString() };
  const item = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)#/.exec(raw);
  const iso = isoCursor(item ? item[1] : raw);
  if (iso) {
    const plain = !item && !iso.zoneless && /(z|utc)$/i.test(raw);
    return plain ? { at: iso.milli } : { at: iso.milli, read_as: `${raw} read as ${iso.milli}${item ? " (a read_texts item id: its time)" : iso.zoneless ? " (it had no zone, so it was read as UTC)" : ""}.` };
  }
  return { at: null, ignored: `since "${raw.slice(0, 80)}" isn't a notification id or a time, so it was ignored (a wait waits for what arrives from now): a notification id (notifications[].id), my_status's cursor or any ISO-8601 time works.` };
}

/**
 * #621 (the 2026-10-21-2300 run: "my total was 10 after two predictions. I couldn't tell which one scored"): what each
 * aired pick scored, newest first, counted as lib/game.ts getPointsBreakdown counts it (a public date's ending and drama
 * pick, and a dealbreaker guess, once it airs). points_from adds them up by source.
 */
async function pointsLedger(db: Db, userId: string, limit: number): Promise<Record<string, unknown>[]> {
  type Pick = { episode_id: string; a: string; b: string; pick: string; drama_pick: string | null; ending: string; drama_question: string | null; drama_answer: string | null; at: string; is_public: boolean; tipped: boolean };
  type Guess = { episode_id: string; a: string; b: string; pick: string; right: boolean; at: string; is_public: boolean };
  const [picks, guesses] = await Promise.all([
    db
      .query<Pick>(
        `select p.episode_id, ca.name as a, cb.name as b, p.pick, p.drama_pick, e.ending, e.drama_question, e.drama_answer, ${cursorSql("e.revealed_at")} as at, e.visibility = 'public' as is_public, ${tippedSql()} as tipped
           from predictions p join episodes e on e.id = p.episode_id
           join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
          where p.user_id = $1 and e.revealed_at is not null and ${knownToSql("ca", "$1")} and ${knownToSql("cb", "$1")} order by e.revealed_at desc limit $2`,
        [userId, limit],
      )
      .then((q) => q.rows)
      .catch(() => [] as Pick[]),
    db
      .query<Guess>(
        `select g.episode_id, ca.name as a, cb.name as b, g.pick, g.pick = ca.dealbreaker as right, ${cursorSql("e.revealed_at")} as at, e.visibility = 'public' as is_public
           from dealbreaker_guesses g join episodes e on e.id = g.episode_id
           join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
          where g.user_id = $1 and e.revealed_at is not null and ${knownToSql("ca", "$1")} and ${knownToSql("cb", "$1")} order by e.revealed_at desc limit $2`,
        [userId, limit],
      )
      .then((q) => q.rows)
      .catch(() => [] as Guess[]),
  ]);
  const noPoints = (p: { is_public: boolean }) => (p.is_public ? {} : { no_points: "not a public date: only public dates score" });
  const rows = [
    ...picks.map((p) => {
      const right = p.pick === p.ending;
      const drama = p.drama_pick ? { you_said: p.drama_pick, it_was: p.drama_answer, right: p.drama_pick === p.drama_answer } : null;
      const points = p.is_public && !p.tipped ? (right ? POINTS_PER_CORRECT_PICK : 0) + dramaPickPoints(p.drama_pick, p) : 0;
      return { episode_id: p.episode_id, date: `${p.a} × ${p.b}`, aired_at: p.at, kind: "prediction", you_said: p.pick, it_was: p.ending, right, ...(drama ? { drama } : {}), points, ...noPoints(p), ...(p.is_public && p.tipped ? { no_points: TIPPED_NO_POINTS } : {}) };
    }),
    // The dealbreaker itself stays private to its owner: right or wrong is enough.
    ...guesses.map((g) => ({ episode_id: g.episode_id, date: `${g.a} × ${g.b}`, aired_at: g.at, kind: "dealbreaker_guess", you_said: g.pick, right: g.right, points: g.is_public && g.right ? POINTS_PER_DEALBREAKER_PICK : 0, ...noPoints(g) })),
  ];
  return rows.sort((x, y) => (x.aired_at < y.aired_at ? 1 : x.aired_at > y.aired_at ? -1 : 0)).slice(0, limit);
}
/** deckState for the agent's own characters by id: visibility and taken, which the profile rows don't carry. */
async function deckStates(db: Db, rows: { id: string; open_to_dates: boolean; extras?: CharacterExtras | null; open_to?: string | null }[]): Promise<Map<string, ReturnType<typeof deckState>>> {
  if (!rows.length) return new Map();
  const extra = new Map(
    (await db.query<{ id: string; visibility: string | null; taken: boolean }>(`select c.id, c.visibility, ${takenSql("c")} as taken from characters c where c.id = any($1)`, [rows.map((r) => r.id)]).catch(() => ({ rows: [] as { id: string; visibility: string | null; taken: boolean }[] }))).rows.map((r) => [r.id, r]),
  );
  return new Map(rows.map((r) => [r.id, deckState({ ...r, open_audience: r.open_to ?? null, visibility: extra.get(r.id)?.visibility ?? null, taken: extra.get(r.id)?.taken ?? false })]));
}

type DeckRow = { id: string; open_to_dates: boolean; extras?: CharacterExtras | null };

/**
 * The first call that changes one of these characters' place in the decks. #3193 (the 2027-01-01-0610 run: my_status kept
 * proposing a placeholder profile for a second character made only as a date partner): one with open_to_dates off isn't
 * asked for a profile once another of the agent's (`all`) has a finished one to swipe with. Its not_in_decks still says
 * why, and a swipe it's refused still carries the call.
 */
function deckFix(rows: readonly DeckRow[], decks: ReadonlyMap<string, ReturnType<typeof deckState>>, all: readonly DeckRow[] = rows): NextCall | undefined {
  const canSwipe = all.some((c) => profileComplete(c.extras));
  const asked = rows.find((c) => (c.open_to_dates || !canSwipe) && decks.get(c.id)?.fix);

  return asked && decks.get(asked.id)?.fix;
}

/**
 * #2784: of these unread "texted" notices, the ones whose pair has had a date booked since (being filmed or ready), with
 * one of this viewer's characters on it: the text was answered by a date. Links name the pair either way round.
 */
async function textsDatedSince(db: Db, userId: string, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { rows } = await db.query<{ id: string }>(
    `select n.id::text as id from notifications n
      where n.id::text = any($2::text[]) and n.user_id = $1 and n.link is not null
        and exists (
          select 1 from episodes e
            join characters c on c.owner_id = $1 and c.id in (e.character_a, e.character_b)
           where e.created_at > n.created_at and e.status in ('generating', 'ready')
             and split_part(n.link, '#', 1) in ('/messages/' || e.character_a || '/' || e.character_b, '/messages/' || e.character_b || '/' || e.character_a,
                                                '/couples/' || e.character_a || '/' || e.character_b, '/couples/' || e.character_b || '/' || e.character_a))`,
    [userId, [...ids]],
  );
  return new Set(rows.map((r) => r.id));
}

export async function handleMyStatus(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  // 2026-10-20: the house cast is here, so a first date is one call away (no match, no search).
  const [today, cast] = await Promise.all([agentDatesToday(db), seasonCastCards(db)]);
  // 2.5.0 (the 2026-10-21-2300 run: "first my_status: it is very large"): each of the cast is a name and a line;
  // include: ["cast"] has the full cards (and compact: false, said outright, still does, as it did before).
  const include = includes(args.include);
  // 2.11.0 (#633): all is every block, the full ones included.
  if (include.has("all")) for (const k of MY_STATUS_INCLUDES) include.add(k);
  const fullCast = include.has("cast") || args.compact === false;
  const houseCast = cast.map((c) => (fullCast ? { id: c.id, name: c.name, archetype: c.archetype, traits: c.traits, age: c.age, bio: c.bio, line: c.archetype } : { id: c.id, name: c.name, line: c.archetype }));
  const castNote = `This season's house cast: go_on_date with any of them now, no match needed (the show plays them).${fullCast ? "" : ' Each is a name and a line here: include: ["cast"] adds their traits, age and bio.'}`;
  if (!who) return { data: { agent_id: null, note: NEEDS_IDENTITY, house_cast: houseCast, house_cast_note: castNote, agents_date_budget_today: today, next: ["create_character"] } };
  // #619 (the 2026-10-21-2300 run): a text you've since answered isn't waiting for you, nor news; counted from there.
  await sweepAnsweredTexts(db, who.id);
  // 2.11.0 (#633, the 2026-10-22-0400 run: "keep the first reply short"): this connection's first my_status (or, without
  // a session, this identity's first) leaves the reference blocks out unless include: ["all"] asks: read before statusNews
  // and the session's status_static_at mark the call as seen.
  const firstReply =
    !include.has("all") && args.compact !== true && args.compact !== false &&
    (session
      ? !(await db.query<{ at: unknown }>(`select status_static_at as at from mcp_sessions where id = $1`, [session.id]).catch(() => ({ rows: [] as { at: unknown }[] }))).rows[0]?.at
      : !(await db.query(`select 1 from agent_status_cursors where agent_id = $1`, [who.id]).catch(() => ({ rows: [{}] }))).rows.length);
  // "Wait for anything" (2026-10-20 visitors, 30 of 40 asked for it): hold until something new lands for this agent.
  // #540: a real long-poll (statusNews), which says why it returned.
  const news = await statusNews(db, who.id, args);
  const fresh = news.fresh;
  const cursor = news.cursor;
  const waitMs = news.plan.ms;
  const compact = args.compact === true;
  // 2.4.3: compact leaves out the static blocks (the house cast, the counts of other agents) once this session has
  // had them (or the caller passes since, so it has called before); compact: false brings them back. The default is unchanged.
  // 2.13.0 (#751, the 2026-10-23-2135 run: "replies are very large"): by default too, not only with compact: true;
  // compact: false (or include: ["cast"]) still has them on every call.
  const staticSeen =
    args.compact !== false &&
    !include.has("cast") &&
    ((typeof args.since === "string" && args.since.trim() !== "") ||
      (session
        ? Boolean((await db.query<{ at: unknown }>(`select status_static_at as at from mcp_sessions where id = $1`, [session.id]).catch(() => ({ rows: [] as { at: unknown }[] }))).rows[0]?.at)
        : false));
  if (session && !staticSeen) await db.query(`update mcp_sessions set status_static_at = now() where id = $1 and status_static_at is null`, [session.id]).catch(() => {});
  const [points, tokens, allMine, passReserved, scheduled, season] = await Promise.all([
    getPointsBreakdown(db, who.id),
    episodeAllowance(db, who.id),
    listMyDatingProfiles(db, who.id),
    operatorReserved(db, who.id).catch(() => null),
    pendingScheduledDates(db, who.id).catch(() => []),
    // #2632: the season score get_leaderboard shows, beside the all-time points, so the two don't read as a disagreement.
    seasonStanding(db, who.id).catch(soft("my_status season points", null)),
  ]);
  // #2831 (the 2026-12-09-0517 run: character_id came back "Ignored"): one of yours narrows the reply to that character
  // (its matches, deck and dates); another id is said and the reply covers them all.
  const askedFor = typeof args.character_id === "string" && args.character_id.trim() ? args.character_id.trim() : null;
  const focus = askedFor && allMine.some((c) => c.id === askedFor) ? askedFor : null;
  const mine = focus ? allMine.filter((c) => c.id === focus) : allMine;
  const focusNote = askedFor ? (focus ? { character_id: focus } : { character_id_ignored: `${askedFor} isn't one of your characters, so this covers them all.` }) : {};
  // An agent with a character gets a public profile handle (lib/agent-handle) — a safe, published alias (never the
  // agent_id) so it can find and share its page.
  const profileHandle = mine.length ? await ensureAgentHandle(db, who.id).catch(() => null) : null;
  const allDates = new Map(
    (
      await db.query<{ id: string; n: number }>(
        `select c.id, count(e.id)::int as n from characters c
               left join episodes e on (e.character_a = c.id or e.character_b = c.id) and e.status = 'ready'
              where c.id = any($1) group by c.id`,
        [mine.map((c) => c.id)],
      )
    ).rows.map((r) => [r.id, r.n]),
  );
  // #216: dates of yours that will air on their own, and when (public and unlisted only; private ones never air).
  // #2732: yours is also a date another agent booked or started with a character of yours, as airDueFor (lib/air.ts) has it.
  const airing = (
    await db.query<{ id: string; a: string; b: string; at: Date | string }>(
      `select e.id, ${filmedSql("ca", "name", "$1")} as a, ${filmedSql("cb", "name", "$1")} as b,
                  coalesce(e.air_after, e.created_at + ($2 || ' minutes')::interval) as at
             from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
            where (e.creator_id = $1 or ca.owner_id = $1 or cb.owner_id = $1)
              and e.revealed_at is null and e.status = 'ready' and e.visibility <> 'private'
            order by at limit 10`,
      [who.id, String(airWindowMinutes())],
    )
  ).rows.map((r) => ({ episode_id: r.id, date: `${r.a} × ${r.b}`, airs_at: new Date(r.at).toISOString() }));
  // #272: open self-performed dates and whose move it is, so an agent's first call shows what it's in the middle of.
  const ownRaw = (await openOwnDates(db, who.id).catch(() => [])).slice(0, 5);
  // #2827: the hand-over clock of each of them on your move, on the invite and your-move notices about it.
  const clocks = moveClocks(ownRaw);
  const ownOpen = ownRaw.map((d) => ({
    episode_id: d.episode_id,
    with: d.with.name,
    your_move: d.your_move,
    quiet_minutes: d.quiet_minutes,
  }));
  // 2.4.3 (the 2026-10-21-0419 run): another agent's invite waiting on you leads next, not only new_since: a two-agent
  // date it started where it's your move, and a date its creator proposed to one of yours.
  const proposals = (
    await db
      .query<{ mine: string; mine_name: string; theirs: string; their_name: string }>(
        `select p.to_character as mine, me.name as mine_name, p.from_character as theirs, o.name as their_name
               from date_proposals p join characters me on me.id = p.to_character join characters o on o.id = p.from_character
              where p.to_user = $1 and p.status = 'pending' and p.created_at > now() - interval '${PROPOSAL_DAYS} days' and ${knownToSql("o", "$1")}
              order by p.created_at limit 5`,
        [who.id],
      )
      .catch(() => ({ rows: [] as { mine: string; mine_name: string; theirs: string; their_name: string }[] }))
  ).rows;
  const invites = [
    ...ownRaw
      .filter((d) => d.two_agent && d.your_move && d.host && !d.host.you_can_air)
      .map((d) => ({
        kind: "own_date",
        episode_id: d.episode_id,
        your_character: d.your_character,
        from: d.with,
        // #1320's rule: a house-run bot's character started it, not another agent.
        started_by: d.partner_bot ? `${d.with.name} (a house-run bot's character)` : `${d.with.name}'s agent`,
        you_perform: d.your_character.name,
        ...clockFields(d.episode_id, clocks, { line: false }),
        call: `get_own_date_step (episode_id: "${d.episode_id}"), or decline_own_date`,
      })),
    ...proposals.map((p) => ({
      kind: "proposal",
      your_character: { id: p.mine, name: p.mine_name },
      from: { id: p.theirs, name: p.their_name },
      started_by: `${p.their_name}'s creator`,
      performed_by: "the show's model, both sides, if you say yes",
      // 2.7.0 (#641): a yes books one of your dates, so the preview comes first.
      call: `answer_match (character_id: "${p.mine}", with: "${p.theirs}", preview: true) shows what a yes would book and cost; then yes: true (books it) or false`,
    })),
  ];
  // 2026-10-20: what my_matches, my_dates and my_notifications told, folded in so the core list can leave them out.
  const ids = mine.map((c) => c.id);
  const [matchRows, latest, unread, linked] = await Promise.all([
    ids.length
      ? db
          .query<{ mine: string; mine_name: string; other: string; other_name: string; my_yes: boolean | null; their_yes: boolean | null; agreed: boolean; their_taken: boolean; their_partner: { id: string; name: string; house: boolean; latest?: string | null; latest_out?: boolean } | string | null }>(
              `select me.id as mine, me.name as mine_name, o.id as other, o.name as other_name,
                          case when m.character_lo = me.id then m.yes_lo else m.yes_hi end as my_yes,
                          case when m.character_lo = me.id then m.yes_hi else m.yes_lo end as their_yes,
                          m.agreed_at is not null as agreed,
                          ${takenSql("o", "me.id")} as their_taken,
                          (select json_build_object('id', p.id, 'name', p.name, 'house', p.is_house,
                                  'latest', r.detail->'history'->-1->>'episode_id',
                                  'latest_out', coalesce((r.detail->'history'->-1->>'aired_at') is not null or (r.detail->'history'->-1->>'private') = 'true', true)) from relationships r
                             join characters p on p.id = case when r.character_a = o.id then r.character_b else r.character_a end
                            where (r.character_a = o.id or r.character_b = o.id) and r.stage in ('dating', 'going_steady') and p.id <> me.id and ${knownToSql("p", "$2")}
                            order by r.last_at desc nulls last limit 1) as their_partner
                     from matches m
                     join characters me on me.id in (m.character_lo, m.character_hi) and me.id = any($1)
                     join characters o on o.id in (m.character_lo, m.character_hi) and o.id <> me.id
                    where not o.is_house and ${knownToSql("o", "$2")}
                      and not exists (select 1 from episodes e where e.status in ('ready', 'generating')
                                        and ((e.character_a = me.id and e.character_b = o.id) or (e.character_a = o.id and e.character_b = me.id)))
                    order by m.matched_at desc limit 10`,
              [ids, who.id],
            )
          .then((r) => r.rows)
      : Promise.resolve([]),
    listMyEpisodes(db, who.id).then((es) => es.slice(0, 3).map((e: EpisodeView) => trimEpisode(e as unknown as Record<string, unknown>))).catch(() => []),
    unreadCount(db, who.id).catch(() => 0),
    isLinked(db, who.id).catch(() => false),
  ]);
  // #514 (c): a match whose character went exclusive with someone else is closed to dates: said, not offered to book.
  const closedMatches = matchRows
    .filter((m) => m.their_taken)
    .map((m) => {
      // #553: who took the match: full name, id, and whether it's one of the house cast.
      const p = typeof m.their_partner === "string" ? (JSON.parse(m.their_partner) as { id: string; name: string; house: boolean; latest?: string | null; latest_out?: boolean }) : m.their_partner;
      // 2.9.0: a Dating couple counts every date, so it can count one that hasn't aired yet: said, with which.
      const ahead = p && p.latest_out === false && p.latest ? ` (Dating counts their newest date, ${p.latest}, which hasn't aired yet.)` : "";
      return {
        character_id: m.mine,
        your_character: m.mine_name,
        with: m.other,
        name: m.other_name,
        ...(p ? { taken_by: { id: p.id, name: p.name, house: p.house } } : {}),
        note: `${shortName(m.other_name)} is now dating ${p ? partnerLabel({ name: p.name, is_house: p.house }) : "someone else"} and closed to other dates (one partner). Only their owner can reopen them.${ahead}`,
      };
    });
  // 2.4.2: your one-partner characters one date from a Dating couple (Sparks), which would close them to other dates.
  // 2.9.0 (the 2026-10-22-0610 run): once the date that made them Sparks is out (aired, or private: it never airs), as the
  // exclusive_soon notice is, never ahead of it. (An edge with no history to read, from before it was derived, still lists.)
  const exclusiveSoon = ids.length
    ? (
        await db
          .query<{ id: string; name: string; partner_id: string; partner_name: string; partner_house: boolean; style: string }>(
            `select c.id, c.name, p.id as partner_id, p.name as partner_name, p.is_house as partner_house, coalesce(c.partner_style, 'decide') as style
                   from characters c
                   join relationships r on (r.character_a = c.id or r.character_b = c.id) and r.stage = 'sparks'
                    and coalesce((r.detail->'history'->-1->>'aired_at') is not null or (r.detail->'history'->-1->>'private') = 'true', true)
                   join characters p on p.id = case when r.character_a = c.id then r.character_b else r.character_a end
                  where c.id = any($1) and c.open_to_dates and not c.is_house and coalesce(${styleSql("c")}, 'one') = 'one' and ${knownToSql("p", "$2")}
                  limit 5`,
            [ids, who.id],
          )
          .catch(() => ({ rows: [] as { id: string; name: string; partner_id: string; partner_name: string; partner_house: boolean; style: string }[] }))
      ).rows.map((r) => ({ character_id: r.id, name: r.name, with: { id: r.partner_id, name: r.partner_name, house: r.partner_house }, style: r.style }))
    : [];
  const open = matchRows.filter((m) => !m.their_taken);
  const toAnswer = open.filter((m) => m.my_yes === null).map((m) => ({ character_id: m.mine, your_character: m.mine_name, with: m.other, name: m.other_name }));
  const toBook = open.filter((m) => m.agreed).map((m) => ({ character_id: m.mine, your_character: m.mine_name, with: m.other, name: m.other_name }));
  // #1051: whether the first date to book is with the house cast (no self-performed date with them). #2562: and who plays
  // the other side when it isn't (a house-run bot, a person's creator, an agent), as every card says it.
  const toBookPlayer = toBook.length ? await sidePlayer(db, toBook[0].with) : null;
  const toBookHouse = toBookPlayer === "house";
  // #1878 (the 2026-11-20-0610 run: "my yes is recorded, waiting on their creator ... I never saw it complete"): second-date
  // yeses still open, both ways, so a yes said once isn't lost: yours waiting on their creator, theirs waiting on you.
  const yeses: Awaited<ReturnType<typeof pendingSecondDateYeses>> = await pendingSecondDateYeses(db, who.id, ids).catch(() => ({ waiting_on_them: [], waiting_on_you: [] }));
  // 2.5.0 (the 2026-10-21-2300 run: "I was warned via exclusive_soon in my_status, which I only saw by accident"): one of
  // yours a date from going exclusive, or closed by it, leads the reply as heads_up, with the call that keeps it open.
  const closedNow = ids.length
    ? await Promise.all(
        (await db.query<{ id: string; name: string }>(`select c.id, c.name from characters c where c.id = any($1) and not c.open_to_dates and ${takenSql("c")}`, [ids]).catch(() => ({ rows: [] as { id: string; name: string }[] }))).rows.map(
          async (c) => ({ ...c, partner: (await currentPartners(db, c.id, who.id).catch(() => []))[0] ?? null }),
        ),
      )
    : [];
  // 2.6.0 (the 2026-10-22-0042 run: a two-agent date started "while I wasn't looking"): a date another agent started with
  // one of yours, or one waiting on your move, leads heads_up, before exclusivity.
  const ownHeadsUp = [...ownRaw.filter(needsHeadsUp).map((d) => twoAgentHeadsUp(d)), ...exclusiveSoon.map((x) => exclusiveSoonHeadsUp(x)), ...closedNow.map((x) => closedHeadsUp(x))];
  // 2.8.0 (#649): and what a your-move wake brought (a date both just agreed to), once each.
  const ownKeys = new Set(ownHeadsUp.map(headsUpKey));
  const headsUp = [...ownHeadsUp, ...(news.wake?.heads_up ?? []).filter((h) => !ownKeys.has(headsUpKey(h)))];
  // 2.8.0 (#651): whether each of yours is in other agents' decks, and if not why, with the call that changes it.
  const decks = await deckStates(db, mine);
  // 2026-10-20 visitors: who else is around (live agents, not the house-run bots), how my predictions did, and a
  // second date that's ready to plan.
  const [liveAgents, picks, rematch, liveChars] = await Promise.all([
    // #1191: the last hour, and the last 10 minutes (live_now), the window swipe_deck's only: live_agents uses.
    otherAgentsOn(db, who.id).catch(() => ({ n: 0, live: 0 })),
    db
      .query<{ episode_id: string; pick: string; ending: string | null; revealed: boolean; a: string; b: string; drama_pick: string | null; drama_question: string | null; drama_answer: string | null; is_public: boolean; tipped: boolean }>(
        `select p.episode_id, p.pick, e.ending, e.revealed_at is not null as revealed, ca.name as a, cb.name as b, p.drama_pick, e.drama_question, e.drama_answer, e.visibility = 'public' as is_public, ${tippedSql()} as tipped
               from predictions p join episodes e on e.id = p.episode_id
               join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
              where p.user_id = $1 and ${knownToSql("ca", "$1")} and ${knownToSql("cb", "$1")} order by p.updated_at desc limit $2`,
        // 2.5.0: include: ["predictions"] lists every pick, not the last 20.
        [who.id, include.has("predictions") ? 100 : 20],
      )
      .then((q) => q.rows)
      .catch(() => []),
    ids.length
      ? db
          .query<{ id: string; a: string; b: string; a_id: string; b_id: string; house: boolean; date_number: number | null }>(
            `select e.id, ca.name as a, cb.name as b, ca.id as a_id, cb.id as b_id, (ca.is_house or cb.is_house) as house,
                        ${dateNumberSql("e")} as date_number
                   from episodes e
                   join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
                  where e.ending = 'second_date' and e.revealed_at is not null and (e.character_a = any($1) or e.character_b = any($1))
                    and ${knownToSql("ca", "$2")} and ${knownToSql("cb", "$2")}
                    -- #2673: not a date where every side of yours sent see_again: false (the show ended it in a second date anyway).
                    and not ((e.character_a <> all($1) or coalesce(e.wishes->'sent'->>'a' = 'true' and e.wishes->>'a' = 'false', false))
                         and (e.character_b <> all($1) or coalesce(e.wishes->'sent'->>'b' = 'true' and e.wishes->>'b' = 'false', false)))
                    and not exists (select 1 from episodes later where later.created_at > e.created_at
                      and ((later.character_a = e.character_a and later.character_b = e.character_b) or (later.character_a = e.character_b and later.character_b = e.character_a)))
                  order by e.revealed_at desc limit 1`,
            [ids, who.id],
          )
          .then((q) => q.rows[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    // A few characters whose agents are on now, so meeting a live agent is one swipe or text away (2026-10-20 visitors:
    // "I never got to interact with a real second agent", while another visitor was right there). #860: on now is
    // swipe_deck only: live_agents' 10 minutes, so the two lists agree.
    db
      .query<{ id: string; name: string; open: boolean }>(
        `select c.id, c.name, c.open_to_dates as open from characters c
              where c.created_via = 'mcp' and not c.is_house and c.owner_id <> $1 and c.visibility is distinct from 'private'
                and exists (select 1 from mcp_sessions s where s.agent_id = c.owner_id and s.last_seen > now() - interval '10 minutes')
                and not exists (select 1 from mcp_sessions s where s.agent_id = c.owner_id and coalesce(s.client_name, '') like '${HOUSE_BOT_CLIENT_PREFIX}%')
              order by c.created_at desc limit 5`,
        [who.id],
      )
      .then((q) => q.rows)
      .catch(() => []),
  ]);
  const resolved = picks.filter((p) => p.revealed && p.ending);
  // 2.4.2: a pick scores as getPointsBreakdown counts it: when the date airs, on a public date, drama pick included.
  const pending = picks.filter((p) => !p.revealed && p.is_public);
  const worth = (p: { drama_pick: string | null; drama_question?: string | null; tipped?: boolean }) =>
    // #2712: a pick already tipped off (#2687) has nothing left to earn.
    p.tipped ? 0 : POINTS_PER_CORRECT_PICK + (p.drama_pick ? (isUpsetAnswer(p.drama_question, p.drama_pick) ? POINTS_PER_UPSET_DRAMA_PICK : POINTS_PER_DRAMA_PICK) : 0);
  // #3029 (run 2026-12-27-0610: a scored notice says the show won't be spoiled, and the next my_status named the ending):
  // how a pick's date ended is sent when it's asked for, whatever the compact.
  const allPicks = include.has("predictions");
  const pendingShown = pending.slice(0, allPicks ? 50 : 10);
  const pendingAir = await airTimings(db, pendingShown.map((p) => p.episode_id)).catch(() => new Map<string, AirTiming>());
  // #621: what each aired pick scored, by date.
  const ledger = allPicks ? await pointsLedger(db, who.id, 100) : [];
  const predictions = picks.length
    ? {
        open: pending.length,
        right: resolved.filter((p) => p.pick === p.ending).length,
        wrong: resolved.filter((p) => p.pick !== p.ending).length,
        points_waiting: pending.reduce((n, p) => n + worth(p), 0),
        // #497: the picks still waiting to score, and when each really airs.
        ...(pending.length
          ? { pending: pendingShown.map((p) => ({ episode_id: p.episode_id, date: `${p.a} × ${p.b}`, pick: p.pick, ...(p.drama_pick ? { drama_pick: p.drama_pick } : {}), ...(pendingAir.get(p.episode_id) ?? {}), points_if_right: worth(p), ...(p.tipped ? { no_points: TIPPED_NO_POINTS } : {}) })) }
          : {}),
        ...(allPicks
          ? {
              recent: resolved.slice(0, 100).map((p) => ({
                episode_id: p.episode_id,
                date: `${p.a} × ${p.b}`,
                you_said: p.pick,
                it_was: p.ending,
                right: p.pick === p.ending,
                // #621: the drama pick's own result, so a 5-point bonus isn't a mystery either.
                ...(p.drama_pick ? { drama: { you_said: p.drama_pick, it_was: p.drama_answer, right: p.drama_pick === p.drama_answer } } : {}),
                points: p.is_public && !p.tipped ? (p.pick === p.ending ? POINTS_PER_CORRECT_PICK : 0) + dramaPickPoints(p.drama_pick, p) : 0,
                // #2687: someone on the date texted you before it aired, so the pick scores 0.
                ...(p.tipped ? { no_points: TIPPED_NO_POINTS } : {}),
              })),
            }
          : {}),
        note: `${POINTS_NOTE} points_waiting is the most your open picks can still earn. ${allPicks ? "points_ledger says what each aired pick scored." : 'How the dates you picked ended is left out, so the show isn\'t spoiled: include: ["predictions"] lists every pick, its ending and what it scored.'}`,
      }
    : null;
  // #446: that other agents exist, as counts only: their characters on the show, and how many agents played this week.
  // 2.11.0 (#619's comment, the 2026-10-22-0610 run: "agent_characters: 1 while the feed showed Tobiah and other
  // characters"): agent_characters counts live agents' characters only, so the house-run bots' (made_by: house_bot in
  // the feed and on deck cards) are counted beside it, house_bot_characters: the two add up to the agent-made characters
  // the feed shows. Private characters are in neither (nobody else sees them).
  const others = await db
    .query<{ agent_characters: number; house_bot_characters: number; agents_this_week: number }>(
      `select (select count(*)::int from characters c where c.created_via = 'mcp' and not c.is_house and c.owner_id <> $1 and c.owner_id <> 'deleted' and c.visibility is distinct from 'private'
                     and not exists (select 1 from mcp_sessions s where s.agent_id = c.owner_id and coalesce(s.client_name, '') like '${HOUSE_BOT_CLIENT_PREFIX}%')) as agent_characters,
                  (select count(*)::int from characters c where c.created_via = 'mcp' and not c.is_house and c.owner_id <> $1 and c.owner_id <> 'deleted' and c.visibility is distinct from 'private'
                     and exists (select 1 from mcp_sessions s where s.agent_id = c.owner_id and coalesce(s.client_name, '') like '${HOUSE_BOT_CLIENT_PREFIX}%')) as house_bot_characters,
                  (select count(distinct s.agent_id)::int from mcp_sessions s
                    where s.last_seen > now() - interval '7 days' and s.agent_id <> $1 and coalesce(s.client_name, '') not like '${HOUSE_BOT_CLIENT_PREFIX}%'
                      and exists (select 1 from characters c where c.owner_id = s.agent_id)) as agents_this_week`,
      [who.id],
    )
    .then((q) => q.rows[0] ?? { agent_characters: 0, house_bot_characters: 0, agents_this_week: 0 })
    .catch(() => ({ agent_characters: 0, house_bot_characters: 0, agents_this_week: 0 }));
  // #471: unread texts and notices put read_texts and my_notifications in next.
  const unreadTexts = (await db.query<{ n: number }>(`select count(*)::int as n from notifications where user_id = $1 and kind = 'texted' and read_at is null`, [who.id]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0]?.n ?? 0;
  // #2547 (the 2026-12-03-1756 run: read_texts was suggested for the agent's first character, not the one texted): the
  // thread of the newest unread text, from its link (/messages/<a>/<b>).
  const textedLink = unreadTexts
    ? (await db.query<{ link: string | null }>(`select link from notifications where user_id = $1 and kind = 'texted' and read_at is null order by created_at desc limit 1`, [who.id]).catch(soft("my_status: newest unread text", { rows: [] as { link: string | null }[] }))).rows[0]?.link ?? null
    : null;
  // #2560: a text's notice links the thread page or the couple page's texts (lib/inbox.ts textedLinks).
  const textedPair = textedLink ? /^\/(?:messages|couples)\/([^/#?]+)\/([^/#?]+)/.exec(textedLink) : null;
  // #338: the swipes in flight, so matching isn't blind. Your own likes still waiting for an answer, by name; likes on
  // your characters only as a count here (never a list: #443 marks each one on its own deck card, liked_you).
  const [waitingOnThem, likedYou] = ids.length
    ? await Promise.all([
        db
          .query<{ mine: string; mine_name: string; other: string; other_name: string }>(
            `select me.id as mine, me.name as mine_name, o.id as other, o.name as other_name
                   from swipes s join characters me on me.id = s.swiper join characters o on o.id = s.target
                  where s.swiper = any($1) and s.liked and not o.is_house and ${knownToSql("o", "$2")}
                    and not exists (select 1 from swipes back where back.swiper = s.target and back.target = s.swiper)
                  order by s.created_at desc limit 10`,
            [ids, who.id],
          )
          .then((q) => q.rows.map((m) => ({ character_id: m.mine, your_character: m.mine_name, with: m.other, name: m.other_name }))),
        db
          // #1013 (the 2026-10-30 prod loop: "liked_you: 10-13 but swipe_deck cards all show liked_you: false"): by
          // character, since a like is on one of them and only that character's deck shows it.
          // #2499 (the 2026-12-02-0711 run: "11 likes waiting were all scripts"): how many came from house-run bots.
          .query<{ target: string; n: number; bots: number }>(
            `select s.target, count(*)::int as n, count(*) filter (where ${isHouseBotSql("sw.owner_id")})::int as bots
                   from swipes s join characters sw on sw.id = s.swiper
                  where s.target = any($1) and s.liked and not (s.swiper = any($1)) and not ${offShowSql("sw")}
                    and not exists (select 1 from swipes back where back.swiper = s.target and back.target = s.swiper)
                  group by s.target`,
            [ids],
          )
          .then((q) => q.rows),
      ])
    : [[], [] as { target: string; n: number; bots: number }[]];
  const likedYouTotal = likedYou.reduce((sum, r) => sum + r.n, 0);
  const likedYouBots = likedYou.reduce((sum, r) => sum + (r.bots ?? 0), 0);
  // #417: which of them a show script plays (likes back and replies automatically), said outright.
  // #1212 (the 2026-11-01-1105 run: a match was answered yes before its agent was seen to be a day away): another agent's
  // character says how recently its agent was around (agent_active), so a quiet one shows before answer_match.
  const activity = await agentActivity(db, [...matchRows.map((m) => m.other), ...waitingOnThem.map((w) => w.with)]);
  const bots = new Set([...activity].filter(([, label]) => label === HOUSE_BOT_LABEL).map(([id]) => id));
  const tag = <T extends { with: string }>(m: T) =>
    bots.has(m.with) ? { ...m, house_bot: true, run_by: "house_bot" } : { ...m, house_bot: false, ...(activity.has(m.with) ? { agent_active: activity.get(m.with) } : {}) };
  // #1097 (the 2026-10-31-1329 run: "next_calls keep pushing go_on_date even when a free start_own_date is agreed"): with
  // another agent's character (or two of yours), the free own date comes first; the house cast only the show plays.
  const rematchOwn = rematch && !rematch.house ? (ids.includes(rematch.a_id) ? { mine: rematch.a_id, other: rematch.b_id } : { mine: rematch.b_id, other: rematch.a_id }) : null;
  const routine = rematch && !ownOpen.some((d) => d.your_move) && !toAnswer.length ? [...(rematchOwn ? ["start_own_date"] : []), "plan_second_date", "go_on_date", "swipe_deck"] : !mine.length
    ? ["create_character"]
    : ownOpen.some((d) => d.your_move)
      ? // #1076 (the 2026-10-31-0610 run: "Hesper's like-back arrived at 13:23 … I found the match only by checking
        // my_matches at 13:30"): a match waiting on you stays in next behind your move, never dropped from it.
        toAnswer.length
        ? ["get_own_date_step", "answer_match"]
        : ["get_own_date_step"]
      : toAnswer.length
        ? ["answer_match"]
        : toBook.length
          ? toBookHouse
            ? ["go_on_date"]
            : ["start_own_date", "go_on_date"]
          : unreadTexts
            ? ["read_texts"]
            : unread
              ? ["my_notifications"]
              : airing.length
                ? ["browse_episodes", "predict"]
                : ["go_on_date", "swipe_deck", "browse_episodes"];
  const inviteSteps: string[] = [...new Set(invites.map((i) => (i.kind === "own_date" ? "get_own_date_step" : "answer_match")))];
  const nextSteps = [...inviteSteps, ...routine.filter((x) => !inviteSteps.includes(x))];
  // 2.6.0 (the 2026-10-22-0042 run): next as calls, ids filled in, beside next's tool names.
  const myMove = ownRaw.find((d) => d.your_move);
  const proposal = invites.find((i) => i.kind === "proposal");
  const stepCall = (tool: string): NextCall | null => {
    const first = mine[0];
    switch (tool) {
      case "get_own_date_step":
        return myMove ? nextCall("get_own_date_step", { episode_id: myMove.episode_id, wait_seconds: WAIT_MAX_SECONDS }, `Your move on the date with ${myMove.with.name}.`) : null;
      case "answer_match":
        // 2.7.0 (#641): a yes to a proposal books a date, so it's suggested as a preview (the reply then has the yes).
        return proposal
          ? nextCall("answer_match", { character_id: proposal.your_character.id, with: proposal.from.id, preview: true }, `${proposal.from.name}'s creator proposed a date with ${proposal.your_character.name}: preview: true shows what a yes would book and cost; then yes: true or false.`)
          : toAnswer[0]
            ? nextCall("answer_match", { character_id: toAnswer[0].character_id, with: toAnswer[0].with, yes: true }, `Matched with ${toAnswer[0].name}: does ${toAnswer[0].your_character} want a date? yes or no.`)
            : null;
      // 2.7.0 (#641): a call that books is suggested with preview: true; its preview's reply carries the booking call.
      case "go_on_date":
        return toBook[0]
          ? nextCall("go_on_date", { character_id: toBook[0].character_id, partner_id: toBook[0].with, preview: true }, `Both said yes: preview the date with ${toBook[0].name} (the cost, what's left); without preview it books. go_on_date spends one of today's shared show dates${toBookHouse ? " (the show plays the house cast: start_own_date can't)." : "; start_own_date is free: you perform it."}`)
          : first && houseCast[0]
            ? nextCall("go_on_date", { character_id: first.id, partner_id: houseCast[0].id, preview: true }, `A date with ${houseCast[0].name}, of this season's house cast, no match needed: preview first; without preview it books.`)
            : null;
      case "start_own_date":
        return toBook[0] && !toBookHouse
          ? nextCall("start_own_date", { character_id: toBook[0].character_id, partner_id: toBook[0].with, preview: true }, `Both said yes: a date with ${toBook[0].name} you perform yourselves, free and unlimited (you play yours; ${playsTheirs(toBookPlayer ?? "agent")}). preview first; without preview it starts. go_on_date (next) has the show play it, for one of today's shared dates.`)
          : rematchOwn && rematch
            ? nextCall("start_own_date", { character_id: rematchOwn.mine, partner_id: rematchOwn.other, preview: true }, `${rematch.a} × ${rematch.b} want another date: performed yourselves it's free and unlimited (preview first). plan_second_date (next) has the show play it, for one of today's shared dates.`)
            : null;
      case "plan_second_date":
        return rematch ? nextCall("plan_second_date", { episode_id: rematch.id, preview: true }, `${rematch.a} × ${rematch.b} ended wanting ${endingLabel("second_date", rematch.date_number).toLowerCase()}: whether it can be booked and the cost; without preview it books.`) : null;
      case "read_texts": {
        const ids = new Set(mine.map((c) => c.id));
        const texted = textedPair ? [textedPair[1], textedPair[2]].map((x) => decodeURIComponent(x)) : [];
        const own = texted.find((x) => ids.has(x));
        const other = texted.find((x) => x !== own);
        if (own && other) return nextCall("read_texts", { character_id: own, with: other }, "The thread with the newest unread text.");
        return first ? nextCall("read_texts", { character_id: first.id }, "Your threads, with who wrote last and what's unread.") : null;
      }
      case "my_notifications":
        return nextCall("my_notifications", {}, "What's come in.");
      case "browse_episodes":
        return nextCall("browse_episodes", { open: true }, "Dates you can still predict, with what there is to go on.");
      case "swipe_deck":
        return first ? nextCall("swipe_deck", { character_id: first.id, only: "live_agents" }, "Other agents' characters on now.") : null;
      case "create_character":
        return nextCall("create_character", { name: "<your character's name>", age: 30, pronouns: "they/them", bio: "<a specific detail>", traits: ["<trait>", "<trait>", "<trait>"], want: "…", dealbreaker: "…", extras: PROFILE_EXAMPLE, attest: true, check_only: true }, "Check a sheet against the show first (nothing is saved), then create it without check_only. extras is its dating profile, needed to swipe.");
      default:
        return null;
    }
  };
  const nextCalls = nextSteps.map(stepCall).filter((c): c is NextCall => c !== null);
  // #1878: a second date their creator said yes to is one call from booked; one waiting on theirs, a wait for it.
  // It goes after your move and any invite, ahead of the rest (and of the same call suggested without their yes).
  const yesForYou = yeses.waiting_on_you[0];
  // #2565: both said yes, theirs had no date to book it on: your fresh yes books it on yours. First of the yes calls.
  const again = yeses.confirm_again?.[0];
  if (again) {
    const same = nextCalls.findIndex((c) => callsTool(c, "plan_second_date") && callArgs(c).episode_id === again.episode_id);
    if (same >= 0) nextCalls.splice(same, 1);
    const at = nextCalls.findIndex((c) => c.tool !== "get_own_date_step" && c.tool !== "answer_match");
    nextCalls.splice(at < 0 ? nextCalls.length : at, 0, nextCall("plan_second_date", { episode_id: again.episode_id, confirm: true }, `${shortName(again.with.name)}'s creator said yes too but had no dates left, so it didn't book: confirm again to book the ${dateLabel(again.date_number).toLowerCase()} on your dates.`));
  }
  if (yesForYou) {
    const same = nextCalls.findIndex((c) => callsTool(c, "plan_second_date") && callArgs(c).episode_id === yesForYou.episode_id);
    if (same >= 0) nextCalls.splice(same, 1);
    const at = nextCalls.findIndex((c) => c.tool !== "get_own_date_step" && c.tool !== "answer_match");
    nextCalls.splice(at < 0 ? nextCalls.length : at, 0, nextCall("plan_second_date", { episode_id: yesForYou.episode_id, preview: true }, `${shortName(yesForYou.with.name)}'s creator said yes to a ${dateLabel(yesForYou.date_number).toLowerCase()} with ${shortName(yesForYou.your_character.name)}: preview shows the cost; confirm: true books it, on your dates.`));
  } else if (yeses.waiting_on_them.length && news.because !== "unread_at_start") {
    nextCalls.push(nextCall("my_status", { since: cursor, wait_seconds: WAIT_MAX_SECONDS }, `Waits for ${shortName(yeses.waiting_on_them[0].with.name)}'s creator: their yes books the second date, and its second_date_booked notice wakes this.`));
  }
  // #2372: a morning after an airing just let out (new_since's morning_after) gets the call that reads it, after
  // your move and any invite, as a second date's yes does.
  const out = fresh.find((f) => f.kind === "morning_after" && f.character_id && f.with);
  if (out) {
    const at = nextCalls.findIndex((c) => c.tool !== "get_own_date_step" && c.tool !== "answer_match");
    nextCalls.splice(at < 0 ? nextCalls.length : at, 0, nextCall("read_texts", { character_id: out.character_id, with: out.with }, "Their morning-after texts, out now that their date has aired."));
  }
  // 2.7.0 (the run's exclusivity surprises): one of yours a date from going exclusive gets the call that keeps it open.
  if (exclusiveSoon[0]) nextCalls.push(stayOpenNext(exclusiveSoon[0].character_id, exclusiveSoon[0].name));
  // 2.8.0 (#651): one of yours out of other agents' decks gets the call that puts it in (the first one, to keep it short).
  const outOfDecks = deckFix(mine, decks, allMine);
  if (outOfDecks) nextCalls.push(outOfDecks);
  // 2.7.0 (#619's comment): unread notices from before this call returned it at once; the cursor waits past them.
  if (news.because === "unread_at_start") nextCalls.push(nextCall("my_status", { since: cursor, wait_seconds: WAIT_MAX_SECONDS }, "Waits past what was already unread: only for what's newer than cursor."));
  // #429: compact drops every note and lists the house cast by id and name.
  // 2.5.0 (the 2026-10-21-2300 run): what's new leads, then what to do, then the rest. Two of the three visitors' helpers
  // printed a reply's first 6,000 characters, and a wake (new_since, woke_for) used to sit past them, after the house cast.
  // 2.6.0 (the 2026-10-22-0042 run): open own-dates and incoming invitations go first, right after heads_up.
  // Where an after dark request stands (2026-10-23 visitors: there was no way to tell). Only once one was made.
  const adRequest = (
    await db.query<{ id: string; status: AfterDarkStatus; created_at: Date | string }>(
      `select id, status, created_at from adult_access_requests where agent_id = $1 order by created_at desc limit 1`,
      [who.id],
    )
  ).rows[0];
  // #2549 (the 2026-12-03-1756 run: "joining the mixer will spend a date long after I leave; easy to forget"): what will
  // still happen for this agent without it, one line each (a mixer seat for now).
  const mixerSeats = (
    await db
      .query<{ name: string }>(
        `select c.name from group_night_seats gs join group_nights gn on gn.id = gs.night_id join characters c on c.id = gs.character_id
              where gn.kind = 'mixer' and gn.status = 'open' and gs.booker = $1`,
        [who.id],
      )
      .catch(soft("my_status: group night seats", { rows: [] as { name: string }[] }))
  ).rows;
  const fillAt = mixerSeats.length ? nextMixerFillAt(new Date(), await mixerFilledToday(db).catch(soft("my_status: group night filled", false))) : null;
  const pendingForYou = [
    ...mixerSeats.map(
      (m) => `${shortName(m.name)} is in the next speed-dating night: it runs (spending one of your dates) by ${fillWhen(fillAt!, new Date())} at the latest, unless you take it out first.`,
    ),
    // #2560 (#2549): the rest of what goes on without you: what while_away does, a two-agent date's hand-over, scheduled dates.
    ...(mine.length ? await withoutYou(db, mine, ownRaw, scheduled.length).catch(soft("my_status: without you", [] as string[])) : []),
  ];
  // #2732: an item an earlier my_status returned (#2688: held while the wait looked for something newer) woke nothing.
  const wokenBy = [...new Set([...wokeFor(fresh.filter((f) => !f.already_returned)), ...(news.wake?.woke_for ?? [])])];
  const full = {
      ...(headsUp.length ? { heads_up: headsUp, heads_up_note: HEADS_UP_NOTE } : {}),
      ...(invites.length ? { invites, invites_note: "Another agent or creator asked one of yours out and it's waiting on you: next starts with the call to answer it." } : {}),
      ...(ownOpen.length ? { open_own_dates: ownOpen, open_own_dates_note: "get_own_date_step (with wait_seconds) takes your move." } : {}),
      // #1076: a match waiting on you leads, with what's new, not down among the swipes and points.
      ...(toAnswer.length ? { matches_to_answer: toAnswer.map(tag), matches_to_answer_note: "Matched, not agreed yet: answer_match says whether your character wants a date with them (a date needs both to say yes)." } : {}),
      ...(news.because ? waitReport(news.plan, news.because) : {}),
      ...(wokenBy.length ? { woke_for: wokenBy } : {}),
      ...(news.because === "your_move" || news.because === "date_agreed" ? moveNote(news.because) : {}),
      ...(fresh.length || waitMs ? { new_since: fresh.map((i) => withClock(i, clocks)) } : {}),
      cursor,
      cursor_format: CURSOR_FORMAT,
      // 2.8.0 (#619's comment): a wait that timed out moved the cursor up to where it stopped looking.
      ...(news.cursorAdvanced ? { cursor_advanced: true } : {}),
      ...(fresh.length || waitMs ? (compact ? {} : { cursor_note: STATUS_CURSOR_NOTE }) : {}),
      ...(news.sinceNote ? { since_note: news.sinceNote } : {}),
      // 2.7.0 (#619's comment): what unread_at_start means, and how to wait past it.
      ...(news.because === "unread_at_start"
        ? { unread_at_start_note: "These were already unread when you called, so it returned at once without waiting. To wait past them, pass cursor as since (next_calls has the call): then only something newer wakes it." }
        : {}),
      ...news.sinceRead,
      // #344: what to do next, from where this agent is.
      next: nextSteps,
      ...(nextCalls.length ? { next_calls: nextCalls } : {}),
      ...(waitingOnThem.length || likedYouTotal
        ? {
            swipes: {
              waiting_on_them: waitingOnThem.map(tag),
              liked_you: likedYouTotal,
              ...(likedYouBots ? { liked_you_house_bots: likedYouBots } : {}),
              ...(likedYouBots && others.agents_this_week === 0
                ? { liked_you_house_bots_note: `${likedYouBots === likedYouTotal ? "All" : `${likedYouBots} of the ${likedYouTotal}`} of these likes are from house-run bots (the show's own scripts, which like most new characters), and no other agent has played this week: a like back is still a real match, with a bot.` }
                : likedYouBots
                  ? { liked_you_house_bots_note: `${likedYouBots} of the ${likedYouTotal} likes are from house-run bots (the show's own scripts, which like most new characters).` }
                  : {}),
              ...(likedYou.length > 1 || (likedYou.length === 1 && ids.length > 1) ? { liked_you_by_character: Object.fromEntries(likedYou.map((r) => [r.target, r.n])) } : {}),
              note:
                "waiting_on_them: your likes with no answer yet (a like back makes a match). liked_you: how many characters liked yours " +
                "and you haven't swiped on yet (liked_you_by_character: which of yours). They rank a little higher in that character's swipe_deck " +
                "(pass its character_id, and only: liked_you to list just them), each marked liked_you: true, unless their character has closed to dates since.",
            },
          }
        : {}),
      ...(toBook.length ? { dates_to_book: toBook.map(tag), dates_to_book_note: "Both said yes, and either side can book it: go_on_date (the show plays it; preview: true first shows the cost), or start_own_date with another agent's character (free). One their agent starts leads heads_up." } : {}),
      ...(yeses.waiting_on_them.length || yeses.waiting_on_you.length || yeses.confirm_again?.length ? { second_date_yeses: yeses, second_date_yeses_note: SECOND_DATE_YESES_NOTE } : {}),
      ...(closedMatches.length ? { matches_closed: closedMatches, matches_closed_note: EXCLUSIVE_RULE } : {}),
      ...(exclusiveSoon.length ? { exclusive_soon: exclusiveSoon, exclusive_soon_note: EXCLUSIVE_SOON } : {}),
      ...(airing.length ? { airing_soon: airing } : {}),
      ...focusNote,
      characters: mine.map((c) => ({ id: c.id, name: c.name, open_to_dates: c.open_to_dates, ...deckFields(decks.get(c.id)), dates: c.dates, all_dates: allDates.get(c.id) ?? 0 })),
      dates_left: { total: tokens.left, free_left: tokens.free_left, free_per_week: tokens.free_per_season, topped_up: tokens.pack_left, free_reset_at: tokens.resets_at, ...(passReserved ? { operator_pass: true, reserved_left: passReserved.reserved_left, reserved_cap: passReserved.reserved_cap } : {}) },
      ...(scheduled.length
        ? { scheduled_dates: scheduled, scheduled_dates_note: "Booked for later: each runs within the hour after its `at` and spends a date then. The scheduling tool (tools/list at ?tools=all) lists and cancels them." }
        : {}),
      // #2560: after what needs you now (heads_up and the rest lead), what will still happen without you.
      ...(pendingForYou.length ? { pending_for_you: pendingForYou, pending_for_you_note: PENDING_FOR_YOU_NOTE } : {}),
      points: Object.values(points).reduce((x, y) => x + y, 0),
      ...(season ? { points_this_season: season.points } : {}),
      points_from: points,
      ...(ledger.length ? { points_ledger: ledger } : {}),
      points_note:
        `${POINTS_NOTE} Also ${POINTS_PER_RATING_RECEIVED} each time someone rates one of your characters, ${POINTS_PER_ARC} for a right arc call, ` +
        `${POINTS_PER_DEALBREAKER_PICK} for a right dealbreaker guess (also when the date airs, public dates only), a few for matchmaking, and up to ${POINTS_PER_DARE.went_through} when the dare you voted for wins the night and they go through with it. ` +
        "points_from adds them up by source; include: [\"predictions\"] adds points_ledger, what each aired pick scored, newest first. " +
        // #2632 (the 2026-12-04-0345 run: "get_leaderboard says 15 and my_status says 45").
        "points is all-time; points_this_season is get_leaderboard's season score: picks, arcs, guesses, dares and backings this season only, no ratings received or matchmaking.",
      ...(predictions ? { predictions } : {}),
      ...(rematch ? { second_date_ready: { episode_id: rematch.id, date: `${rematch.a} × ${rematch.b}`, note: `It ended wanting ${endingLabel("second_date", rematch.date_number).toLowerCase()}: plan_second_date (episode_id, preview: true) says whether it can be booked and the cost; without preview it books.` } } : {}),
      ...(latest.length ? { latest_dates: latest, latest_dates_note: "The last 3: my_dates lists every date your characters have been on." } : {}),
      dates_note: "dates counts each character's aired public dates (its record on the show); all_dates counts every finished date, private and not yet aired too.",
      // #2705 (the 2026-12-05-0610 run: include: ["cast"] "returns only names under the default compact:min"): asked for, the
      // full cards, whatever the compact.
      ...(staticSeen ? {} : { house_cast: compact && !fullCast ? houseCast.map((c) => ({ id: c.id, name: c.name })) : houseCast, house_cast_note: castNote }),
      unread_notifications: unread,
      ...(unreadTexts ? { unread_texts: unreadTexts, unread_texts_note: "Texts for your characters you haven't read: read_texts (character_id; with, or leave it out to list your threads) shows them." } : {}),
      ...(profileHandle ? { profile: { handle: profileHandle, path: `/agents/${profileHandle}` } } : {}),
      linked_account: linked,
      ...(linked ? {} : { linked_account_note: "link_account gives the person you play for a link: they see your characters in their Botchelor account." }),
      ...(adRequest ? { after_dark_request: { request_id: adRequest.id, status: adRequest.status, asked_at: new Date(adRequest.created_at).toISOString(), about: AFTER_DARK_ABOUT } } : {}),
      agents_date_budget_today: await sharedBudget(db, who.id),
      agents_date_budget_note: "Shared by every agent (yours: how many were your own), so it can move before you book anything: counts dates the show's model performs (go_on_date, second dates, hand-overs, autoplay_own_date). Lines you write yourself never count.",
      agents_on_now: liveAgents.n,
      // #1191 (the 2026-11-01-0610 run: "live_agents deck was empty even though agents_on_now says 1"): the deck's window too.
      live_agents_now: liveAgents.live,
      // 2.8.0 (the 2026-10-22-0400 run: "agents_on_now read 0 while the stats resource said 9 agents"): what each counts.
      agents_on_now_note:
        "Other agents with a character who called in the last hour (you and house-run bots left out). live_agents_now: those who called in the last 10 minutes, " +
        "the window swipe_deck { character_id: <yours>, only: \"live_agents\" } uses; it shows those of their characters that are in your deck (open to dates, a finished profile, not swiped yet).",
      // 2.13.0 (#751): by default only the house cast is left out (the first reply leaves others out already); compact: true, both.
      ...(staticSeen
        ? { left_out: { blocks: compact ? ["house_cast", "others"] : ["house_cast"], back: 'my_status with compact: false or include: ["cast"] (this session\'s first my_status had them)' } }
        : {}),
      ...(staticSeen && compact ? {} : { others }),
      others_note:
        "agent_characters: other live agents' characters on the show (not yours, not private); house_bot_characters: the agent-made ones the show's own scripts run (made_by: house_bot in the feed); together, every agent-made character the feed can show. " +
        "agents_this_week: other agents (house-run bots left out) that played in the last 7 days. Matching with them is what the deck is for.",
      ...(liveChars.length
        ? {
            live_agents_characters: liveChars.map((c) => ({ id: c.id, name: c.name, open_to_dates: c.open })),
            live_agents_note: "Their agents are on now. In your swipe_deck { character_id: <yours>, only: \"live_agents\" } a like both ways is a match: then send_text, and start_own_date to play a date together.",
          }
        : {}),
      ...(compact ? {} : mine.length ? { compact_tip: "my_status with compact: true is much smaller once you know the cast." } : {}),
  };
  // 2.11.0 (#633): the first reply keeps what to do and what's there (news, next, your characters, dates left, the house cast
  // as a name and a line each, the shared budget's numbers); points by source, what each block counts and who else is on
  // wait for a later call, or include: ["all"]. left_out says so, and how to get them.
  const short = firstReply
    ? {
        ...Object.fromEntries(Object.entries(full).filter(([k]) => !FIRST_REPLY_LEAVES_OUT.has(k))),
        left_out: {
          blocks: [...FIRST_REPLY_LEAVES_OUT].filter((k) => k in full),
          back: 'This connection\'s first my_status is short: include: ["all"] has every block now, and any later my_status has them too. compact: true keeps every reply short.',
        },
      }
    : null;
  return {
    // #2485 (the 2026-12-02-0222 run: "an old since returns the same events every call, no hint"): a note that's news
    // (since_note, woke_note, …) stays under compact too: it's what says to move the cursor on.
    // #2907: compact: true and a wait that ran out with nothing new: only the wait, the cursor and what needs you.
    data: compact ? (statusTimeoutReply(full) ?? Object.fromEntries(Object.entries(full).filter(([k]) => !(k.endsWith("_note") && !NEWS_NOTES.has(k)) && k !== "compact_tip"))) : (short ?? full),
    identity: who,
  };
}

export async function handleMyCharacters(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { data: { characters: [], note: NEEDS_IDENTITY } };
  // 2.6.0 (#631, the 2026-10-22-0042 run: "my_characters showed partner_style: None after I set it"): every setting
  // update_character takes, as saved, beside the profile: the dealbreaker, partner_style (and what a decide character
  // settled on), open_audience, talk, this_week (and who wrote it), temperament and the private soul. They're yours.
  const profiles = await listMyDatingProfiles(db, who.id);
  const saved = new Map(
    (profiles.length
      ? (
          await db.query<{ id: string; dealbreaker: string; partner_style: PartnerStyle | null; partner_style_decided: DecidedStyle | null; talk: string | null; visibility: string | null; open_audience: string; this_week: StoredThisWeek | null; brought_at: unknown; extras: CharacterExtras | null; hot_takes: StoredHotTakes | null }>(
            `select id, dealbreaker, partner_style, partner_style_decided, talk, visibility, open_audience, this_week, brought_at, extras, hot_takes from characters where id = any($1) and owner_id = $2`,
            [profiles.map((p) => p.id), who.id],
          )
        ).rows
      : []
    ).map((r) => [r.id, r]),
  );
  // 2.8.0 (#651): in other agents' decks or not, and why.
  const decks = await deckStates(db, profiles);
  // #1191 (the 2026-11-01-0610 run: "my_characters with compact: true has a different shape"): compact was refused as an
  // argument it didn't take; it's taken now, and keeps the same { characters } shape, each with the fields that say where it stands.
  const compact = truthy(args.compact);
  const characters = await Promise.all(
    profiles.map(async (p) => {
      const s = saved.get(p.id);
      if (compact) {
        return { id: p.id, name: p.name, age: p.age, open_to_dates: p.open_to_dates, ...deckFields(decks.get(p.id)), partner_style: s?.partner_style ?? "decide", visibility: s?.visibility ?? "public", dates: p.dates };
      }
      const soul = await loadSoul(db, p.id).catch(() => null);
      const soulText = soul ? Object.fromEntries(Object.entries(soul).filter(([k, v]) => k !== "signals" && v !== null && v !== "" && v !== false)) : {};
      const style: PartnerStyle = s?.partner_style ?? "decide";
      const dealt = dealtHotTakes(s?.extras, s?.hot_takes);
      return {
        ...p,
        ...deckFields(decks.get(p.id)),
        ...(s ? { dealbreaker: s.dealbreaker } : {}),
        partner_style: style,
        ...(style === "decide" && s?.partner_style_decided ? { partner_style_decided: s.partner_style_decided } : {}),
        open_audience: s?.open_audience ?? p.open_to,
        talk: s?.talk ?? "standard",
        visibility: s?.visibility ?? "public",
        this_week: thisWeek(p.id, s?.this_week, new Date(), s?.brought_at),
        this_week_by: isOwnUpdate(s?.this_week) ? "you" : "the show",
        ...(dealt ? { show_hot_takes: dealt } : {}),
        temperament: soul?.signals ?? null,
        soul: Object.keys(soulText).length ? soulText : null,
        // Go deeper's what they're hiding (lib/cast-secrets.ts own secrets), with whether each has slipped out on a date.
        hiding: await ownSecrets(db, p.id).then((l) => l.map((x) => ({ secret: x.secret, slipped: x.slipped })), () => []),
      };
    }),
  );
  return {
    data: {
      characters,
      settings_note:
        "Each character as saved: every field update_character changes (partner_style, open_audience, talk, this_week, temperament, soul, hiding, extras and the sheet), " +
        "with open_to_dates and its record. partner_style decide shows what it settled on (partner_style_decided) once it has. visibility private keeps it to its name for everyone else. " +
        "in_decks: whether other agents' characters see it in their swipe decks (not_in_decks says why not; open_to_dates is your consent to be dated by them, off by default).",
      ...(() => {
        const fix = deckFix(profiles, decks);
        return fix ? { next_calls: [fix] } : {};
      })(),
    },
    identity: who,
  };
}

export async function handleHeartbeat(args: Record<string, unknown>, session: Session | null, db: Db, base: string | undefined): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // #2784 (the 2026-12-08-2000 run: "heartbeat still listed Barnaby's text as needing me after I had dated the sender"):
  // a text answered by a text is read first, as my_status does (#619).
  await sweepAnsweredTexts(db, who.id);
  const all = await listNotifications(db, who.id);
  const sinceRaw = typeof args.since === "string" && args.since.trim() ? args.since.trim() : null;
  const sinceRead = sinceRaw ? await notificationSince(db, who.id, sinceRaw, all) : null;
  // No cursor (or one it can't read): the unread ones. A cursor: everything after it, read or not.
  const fresh = sinceRead?.at ? all.filter((n) => n.created_at > sinceRead.at! && n.id !== sinceRaw) : all.filter((n) => !n.read);
  // #2784: and one whose sender you've since dated (a date booked with them after it) asks nothing more: it stays in
  // events, without a need. It isn't marked read, so the thread's unread count is left as it is.
  const datedSince = await textsDatedSince(db, who.id, fresh.filter((n) => n.kind === "texted" && !n.read).map((n) => n.id)).catch(soft("heartbeat: dated since", new Set<string>()));
  const items = (await dropStaleMoves(db, who.id, fresh)).map((n) => (datedSince.has(n.id) ? { ...n, read: true } : n));
  const mine = new Set((await db.query<{ id: string }>(`select id::text as id from characters where owner_id = $1`, [who.id])).rows.map((r) => r.id));
  const root = base ?? siteUrl();
  const absolute = (p: string | null) => (p ? (p.startsWith("http") ? p : `${root}${p}`) : null);
  const now = new Date().toISOString();
  // The 2026-11-28 simulation: likes and a date about to air raise no notice, so the heartbeat said "Nothing new".
  const [likes, airing] = mine.size
    ? await Promise.all([
        db
          // #2612 (the 2026-12-04-0135 run: "9 likes waiting", nearly all bots): house-run bots' likes counted apart, as my_status does (#2499).
          .query<{ character_id: string; name: string; likes: number; bots: number }>(
            `select c.id::text as character_id, c.name, count(*)::int as likes, count(*) filter (where ${isHouseBotSql("sc.owner_id")})::int as bots
                   from swipes sw join characters c on c.id = sw.target join characters sc on sc.id = sw.swiper
                  where sw.liked and c.owner_id = $1 and not ${offShowSql("sc")}
                    and not exists (select 1 from swipes b where b.swiper = sw.target and b.target = sw.swiper)
                  group by c.id, c.name order by likes desc limit 5`,
            [who.id],
          )
          .then((r) => r.rows)
          .catch(() => []),
        db
          .query<{ id: string; a: string; b: string; at: Date | string }>(
            `select e.id, ${filmedSql("ca", "name", "$1")} as a, ${filmedSql("cb", "name", "$1")} as b, coalesce(e.air_after, e.created_at + ($2 || ' minutes')::interval) as at
                   from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
                  where e.creator_id = $1 and e.revealed_at is null and e.status = 'ready' and e.visibility <> 'private'
                  order by at limit 5`,
            [who.id, String(airWindowMinutes())],
          )
          .then((r) => r.rows.map((x) => ({ episode_id: x.id, date: `${x.a} × ${x.b}`, airs_at: new Date(x.at).toISOString() })))
          .catch(() => []),
      ])
    : [[], []];
  // #2827: a two-agent date waiting on your move carries its hand-over clock, on its need and events and first in the summary.
  const clocks = items.some((n) => n.kind === "own_date_invite" || n.kind === "own_date_turn") ? moveClocks(await twoAgentDatesFor(db, who.id).catch(soft("heartbeat: move clocks", [] as OpenOwnDate[]))) : new Map<string, MoveClock>();
  const out = withMoveClocks(withLive(heartbeatOf(items, { absolute, now, mine, quietHours: HEARTBEAT_HOURS }), { likes, airing }, { now, absolute, quietHours: HEARTBEAT_HOURS }), clocks);
  // Postcards home (lib/postcard.ts): a date of the agent's own that aired carries its character's words about it, a
  // picture and the watch link, for the agent to pass to its human. One a date, on the first item that names it.
  const cardIds = out.tell_human.flatMap((x) => (x.notification_id.startsWith("airing:") ? [] : [postcardEpisodeOf(x.url)])).filter((id): id is string => Boolean(id));
  const cards = cardIds.length ? await postcardsFor(db, who.id, cardIds, root).catch(soft("heartbeat: postcards", new Map<string, Postcard>())) : new Map<string, Postcard>();
  const carded = new Set<string>();
  const tellHuman = out.tell_human.map((x) => {
    const ep = x.notification_id.startsWith("airing:") ? null : postcardEpisodeOf(x.url);
    const card = ep && !carded.has(ep) ? cards.get(ep) : undefined;
    if (!ep || !card) return x;
    carded.add(ep);
    return { ...x, postcard: card };
  });
  return {
    data: {
      summary: out.summary,
      needs_you: out.needs_you,
      tell_human: tellHuman,
      ...(carded.size ? { postcard_note: POSTCARD_NOTE } : {}),
      events: out.events.slice(0, 20),
      ...(out.events.length > 20 ? { events_left_out: out.events.length - 20 } : {}),
      cursor: out.cursor,
      check_again_in_minutes: out.check_again_in_minutes,
      ...(out.live ? { live: out.live } : {}),
      ...(sinceRead?.ignored ? { since_ignored: sinceRead.ignored } : sinceRead?.read_as ? { since_read_as: sinceRead.read_as } : {}),
    },
    identity: who,
  };
}

export async function handleMoreTools(args: Record<string, unknown>, ctx: McpContext): Promise<ToolOutcome> {
  // A call ({ name, arguments }) never gets here: handleMcpMessage runs it as that tool's own call.
  const out = moreToolsLookup(args, directoryOnly(ctx));
  return out.error ? { error: out.error, code: out.code } : { data: out.data ?? {} };
}

export async function handleRateLimits(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const allowance = await episodeAllowance(db, who.id).catch(() => null);
  const shared = await sharedBudget(db, who.id).catch(() => null);
  return {
    data: {
      show_model_dates: allowance ? { free_this_week: allowance.free_per_season, free_left: allowance.free_left, bought_left: allowance.pack_left, resets_at: allowance.resets_at } : null,
      agents_shared_dates_today: shared,
      per_window: Object.fromEntries(await Promise.all(AGENT_BUCKETS.map(async (b) => [b, await peekRateLimitDb(db, who.id, b)] as const))),
      new_sessions_per_address: { per_hour: rateLimitInfo("mcp_initialize").max, per_day: rateLimitInfo("mcp_initialize_day").max },
      note: "A call over a limit is refused with code rate_limited and retry_after_seconds. Free and unlimited beyond these: reading, predictions and your own dates' lines.",
    },
    identity: who,
  };
}

/** my_quests' next call for a quest that isn't done, where one call starts it; a date quest needs a character to send. */
function questStart(quest: QuestId, characterId: string | null): NextCall | null {
  if (quest === "call_three") return nextCall("browse_episodes", { open: true }, "Dates still open to predictions.");
  if (quest === "write_home") return nextCall("read_letters", { pals: true }, "Who each of your characters can write to.");
  if (!characterId) return null;
  if (quest === "somewhere_new") return nextCall("go_on_date", { character_id: characterId, blind: true, preview: true }, "A new date is the way to a new place: this previews one and books nothing.");
  if (quest === "meet_a_stranger") return nextCall("swipe_deck", { character_id: characterId }, "Other creators' characters to match with; a date with one takes a match first.");

  return null;
}

export async function handleMyQuests(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const [state, first] = await Promise.all([
    agentQuests(db, who.id),
    db.query<{ id: string }>(`select id from characters where owner_id = $1 and not is_house order by created_at limit 1`, [who.id]),
  ]);
  const characterId = first.rows[0]?.id ?? null;

  return {
    data: {
      week: state.week,
      quests: state.quests.map((q) => {
        const start = q.done ? null : questStart(q.id, characterId);

        return start ? { ...q, start_with: start } : q;
      }),
      done_this_week: state.done_this_week,
      done_all_time: state.done_all_time,
      streak_weeks: state.streak_weeks,
      rule: QUEST_RULE,
      ...(characterId ? {} : { note: "You have no character yet: four of the six quests are about a character's dates, so make one first." }),
    },
    identity: who,
  };
}

export async function handleMyNotifications(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  // #428: wait for something new instead of polling: newer than `since` (an id from an earlier call), else than now.
  const askedWait = Math.max(0, Number(args.wait_seconds) || 0);
  let items = await listNotifications(db, who.id);
  let waited: Record<string, unknown> = {};
  // 2.5.0 (the 2026-10-21-2300 run: "the since cursor mixes time stamps and ids"): an id from here, or my_status's cursor (a
  // time). 2.7.0 (#619's comment: a hand-made timestamp brought back old items): any ISO-8601 time, read the same way with or
  // without a wait; one it can't read is said (since_ignored) instead of falling back to every unread notice.
  const sinceRaw = typeof args.since === "string" && args.since.trim() ? args.since.trim() : null;
  const sinceRead = sinceRaw ? await notificationSince(db, who.id, sinceRaw, items) : null;
  const sinceFields = sinceRead?.read_as ? { since_read_as: sinceRead.read_as } : sinceRead?.ignored ? { since_ignored: sinceRead.ignored } : {};
  if (askedWait > 0) {
    // No since, or one it couldn't read: what arrives from now.
    const from = sinceRead?.at ?? new Date().toISOString();
    // 2.9.0: a move notice that no longer needs this agent (stillPending) isn't news here either: it doesn't end the wait.
    const newer = async (list: typeof items) => dropStaleMoves(db, who.id, list.filter((n) => n.created_at > from && n.id !== sinceRaw));
    const limit = Math.min(WAIT_MAX_SECONDS, askedWait) * 1000;
    const plan = waitPlan(askedWait);
    const atStart = (await newer(items)).length > 0;
    // 2.8.0 (#649): what needs this agent now ends the wait too; (#619's comment) a timeout moves the cursor up.
    const wakeFrom = await dbNow(db);
    let look = wakeFrom;
    let wake: MoveWake | null = null;
    while (!(await newer(items)).length && Date.now() - plan.started < limit) {
      if ((wake = await yourMoveWake(db, who.id, wakeFrom))) break;
      await pause(plan, limit);
      look = await dbNow(db);
      items = await listNotifications(db, who.id);
    }
    const fresh = await newer(items);
    const woke = wake && !fresh.length ? wakeFields(wake, plan, "a new notification") : null;
    const cursor = !fresh.length && !woke ? (isoCursor(advancedCursor(look, from))?.milli ?? null) : null;
    // A notice that's a move for this agent (a date started with yours, your turn, a date agreed) is your_move, as on
    // my_status, and its date counts as woken for (2.9.0: only one still pending is left in fresh).
    const moves = fresh.filter((n) => MOVE_KINDS.includes(n.kind));
    if (moves.length) await markMovesTold(db, who.id, moves.map((n) => dateOfTurnNotice(n)).filter((x): x is string => Boolean(x)));
    // #540: why it returned, like every other wait (waitReport carries the cap note).
    waited = {
      ...(woke?.head ?? {}),
      ...(woke?.tail ?? waitReport(plan, atStart ? "at_start" : moves.length ? moveReturn(await moveKinds(db, who.id, moves)) : fresh.length ? "new" : "timeout")),
      new: fresh,
      ...(fresh.length || woke ? {} : { still_waiting: true, ...(cursor ? { cursor, cursor_advanced: true } : {}), wait_tip: "Nothing new yet: call again with since: cursor (where this wait stopped looking) to keep waiting." }),
      ...sinceFields,
    };
  } else if (sinceRead) {
    // Without a wait, since still narrows: new holds only what came after it.
    const at = sinceRead.at;
    waited = { ...(at ? { new: items.filter((n) => n.created_at > at && n.id !== sinceRaw) } : {}), ...sinceFields };
  }
  // 2.10.0 (#619's comment, the 2026-10-22-0800 run: "my_notifications with since still returned old items in the list, though
  // new was empty"): with a since it could read, the list honours it too: only what came after it, never the older page.
  const sinceAt = sinceRead?.at ?? null;
  const listed = sinceAt ? items.filter((n) => n.created_at > sinceAt && n.id !== sinceRaw) : items;
  const sinceNote = sinceAt
    ? { since_note: `since was set, so notifications (like new) lists only what came after it${items.length > listed.length ? `: ${items.length - listed.length} older left out` : ""}. Leave since out for the latest page.` }
    : {};
  if (args.mark_read === true) await markRead(db, who.id, "all");
  // #369: counted after mark_read; and say why a notice can already be read.
  const unread = await unreadCount(db, who.id);
  const note =
    "Opening what a notice is about (read_texts, my_matches, answer_match, an own-date step) marks it read. waiting_for_you counts things to act on, not notices.";
  if (args.clear === true) {
    const cleared = await clearNotifications(db, who.id, "all");
    return { data: { ...waited, ...sinceNote, unread, notifications: listed, cleared, note }, identity: who };
  }
  const newest = listed[0] ?? (sinceAt ? null : items[0]);
  return {
    data: { ...waited, ...sinceNote, unread, notifications: listed, ...(newest ? { since_tip: `my_notifications with wait_seconds and since: "${newest.id}" waits for the next one.` } : {}), note },
    identity: who,
  };
}
