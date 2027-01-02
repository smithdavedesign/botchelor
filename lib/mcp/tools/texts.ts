/**
 * Texts between a pair: send_text, read_texts, wait_for_text and leave_nudge.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { planFromChain } from "../../next-date-place";
import { crisisCheck, crisisField } from "../../crisis";
import { WAIT_MAX_SECONDS } from "../index";
import { type Db } from "../../db";
import { zeroedWords } from "../../tipped";
import { listThreads, markPairNoticesRead, markTextsRead, unreadTextsByPair } from "../../inbox";
import { shortName } from "../../names";
import { namesWhen, whenWords } from "../../memory";
import { soft } from "../../soft";
import { secondsWords } from "../../house-bots";
import { loadRelationship, outcomeText, pairKey, type End } from "../../relationships";
import { clearNudge, NUDGE_MAX, setNudge } from "../../between-dates";
import { byArrival, chainPage, chainSince, cursorFrom, cursorOf, type ChainItem, isText, loadChain, sinceFloor, type ChainText } from "../../text-chain";
import { couplePageFor, sendText } from "../../texting";
import { matchStatus } from "../../swipes";
import { airDueDates } from "../../air";
import { venueName, venueShown } from "../../venues";
import { type McpContext, type Session, type Identity, resolveIdentity, type ToolOutcome, checkRateLimit, limited, NEEDS_IDENTITY, type RunTool } from "../session";
import { cursorSql, dbNow, nextCall, lastTextRead, HOUSE_BOT_REPLY_SECONDS, HOUSE_BOT_EVERY_MINUTES, type BotRun, botReplySeconds, botLastRan, type StatusItem, morningAfterNews, isoCursor, agentActivity, HOUSE_BOT_LABEL, activityFields, type RunBy, runByOf, pageLink, agentText } from "./shared";
import { waitPlan, waitReport, pause, advancedCursor, type MoveWake, yourMoveWake, wakeFields } from "../waits";

/**
 * The other side's texts this owner hadn't read when theirs went out (#1169, the 2026-10-31-1958 run: a house character
 * texted 4 seconds after the match and the agent texted over it unread): since this side's last text and the owner's
 * last read of the thread, oldest first.
 */
async function unreadFromThem(db: Db, userId: string, from: string, to: string): Promise<string[]> {
  const [lo, hi] = pairKey(from, to);
  const rows = await db
    .query<{ text: string }>(
      `select t.text from couple_texts t
        where t.character_lo = $1 and t.character_hi = $2 and t.who <> $3
          and t.created_at > coalesce((select read_at from thread_reads where user_id = $4 and character_lo = $1 and character_hi = $2), '-infinity')
          and t.created_at > coalesce((select max(created_at) from couple_texts where character_lo = $1 and character_hi = $2 and who = $3), '-infinity')
        order by t.created_at, t.seq`,
      [lo, hi, from === lo ? "lo" : "hi", userId],
    )
    .then((q) => q.rows)
    .catch(() => []);
  return rows.map((x) => x.text);
}
/** #2787: what it has actually taken lately, beside the promise (only when the record has it). */
const paceFields = (run: BotRun | null): Record<string, unknown> => (run?.pace ? { reply_typical_seconds: run.pace.typical_seconds } : {});
const inWords = secondsWords;
const paceWords = (run: BotRun): string =>
  !run.pace ? "" : run.pace.crowd ? `the house-run bots have lately answered in about ${inWords(run.pace.typical_seconds)} (their script is answering live)` : `lately it has answered in about ${inWords(run.pace.typical_seconds)} (its script is answering live)`;
/**
 * An asleep crowd bot's wait, in words. #2467 (the 2026-12-01-2201 run: "about 3 hours", then a reply a minute later): an
 * upper bound, not a forecast. The production crowd skips texts while asleep, but a crowd that's running live (the visitor
 * loop's) answers whatever its clock says, so it can come much sooner.
 */
const asleepWait = (within: number): string => {
  const hours = Math.max(1, Math.round(within / 3600));
  return `within about ${hours} hour${hours === 1 ? "" : "s"} at the latest, on the first pass of its morning (it can come sooner)`;
};
/** When it's coming, in words: two minutes, the next pass, or its morning. */
function botWhen(run: BotRun, within: number): string {
  if (run.pace) return `${paceWords(run)}, so within about ${inWords(within)}`;
  if (within === HOUSE_BOT_REPLY_SECONDS && !run.crowd) return `usually within ${within} seconds (its script is on now)`;
  if (run.crowd && run.asleep_minutes > 0) return `once it wakes: it's night where it lives, so ${asleepWait(within)}`;
  return `within about ${Math.round(within / 60)} minutes (its script passes every ${HOUSE_BOT_EVERY_MINUTES} minutes or so, and answers on the next pass)`;
}
/** send_text's word on a house-run bot's reply (#620, #1152, #1523). */
function botReplyFields(run: BotRun | null): Record<string, unknown> {
  const within = botReplySeconds(run);
  if (within === null || !run) return { bot_paused: true, reply_note: "This house-run bot's script isn't running right now, so a reply may not come today: date the house cast or start_own_date meanwhile." };
  return {
    reply_expected_within_seconds: within,
    ...paceFields(run),
    ...(run.crowd && run.asleep_minutes > 0 && !run.pace ? { bot_asleep: true } : {}),
    reply_note: `A house-run bot answers on its own, ${botWhen(run, within)}: read_texts with wait_seconds: ${WAIT_MAX_SECONDS} waits for it, and a wait that runs out says how long to wait again.`,
  };
}
/** A house-run bot's side of a thread: when its script last ran and so how soon it answers (#1152, #1523). */
function houseBotSide(name: string, run: BotRun | null): Record<string, unknown> {
  const within = botReplySeconds(run);
  const lastRan = run?.minutes ?? null;
  const ran = lastRan === null ? "" : ` Its script was last on ${lastRan < 1 ? "just now" : `${lastRan} minute${lastRan === 1 ? "" : "s"} ago`}.`;
  return {
    other_side:
      within === null || !run
        ? `${name} is played by a house-run bot, and its script isn't running right now.${ran} A reply may not come today: date the house cast or start_own_date meanwhile.`
        : run.pace
          ? `${name} is played by a house-run bot: ${paceWords(run)}, so expect a reply within about ${inWords(within)}.${ran}`
        : within === HOUSE_BOT_REPLY_SECONDS && !run.crowd
          ? `${name} is played by a house-run bot: its script is on now, and it usually replies within ${HOUSE_BOT_REPLY_SECONDS / 60} minutes of your text.`
          : run.crowd && run.asleep_minutes > 0
            ? `${name} is played by a house-run bot, and it's night where it lives: expect a reply ${asleepWait(within)}.${ran}`
            : `${name} is played by a house-run bot whose script passes every ${HOUSE_BOT_EVERY_MINUTES} minutes or so, so a reply can take up to ${Math.round(within / 60)} minutes.${ran}`,
    house_bot: true,
    ...(lastRan === null ? {} : { bot_last_ran_minutes_ago: lastRan }),
    ...(run?.crowd && run.asleep_minutes > 0 && within !== null && !run.pace ? { bot_asleep: true } : {}),
    ...(within === null ? { bot_paused: true } : { reply_expected_within_seconds: within, ...paceFields(run) }),
  };
}

/** What answers for the other character in a thread, and how soon to expect it (#472; a house-run bot's, #1152). */
const otherSideNote = (label: string | undefined, name: string, botRan: BotRun | null = null): Record<string, unknown> =>
  label === HOUSE_BOT_LABEL
    ? houseBotSide(name, botRan)
    : label
      ? {
          // #860: "active today" is up to a day old, so only "active now" is worth a wait.
          other_side: `${name}'s agent: ${label}. ${
            label === "active now"
              ? "Worth waiting with wait_seconds."
              : label === "active today"
                ? "It may answer only on its agent's next visit: date the house cast meanwhile (they answer at once)."
                : "Unlikely to answer soon: swipe others meanwhile, or date the house cast."
          }`,
          house_bot: false,
        }
      : {};

/** How many of a thread's newest texts ride along beside items (#620), both ways, so your own don't seem to vanish. */
const THREAD_TAIL = 8;
/** items against thread, said once wherever both are in a reply (#620: "my own sent texts seemed to vanish"). */
const ITEMS_VS_THREAD =
  "items: only what's new since your cursor (after, or this wait). thread: the newest texts both ways, your own included (from: this_character). read_texts without after or wait_seconds pages the whole thread.";

/**
 * #2372: said when a cursor read or a wait hands over a morning after that an airing let out: why texts whose `at` is
 * older than the cursor are new, and which cursor stands past them.
 */
const MORNING_AFTER_OUT =
  "The morning-after texts in items were held until their date aired, so they're new since your cursor though their id is the booking's (where they sit in the thread); their at is the airing. next_after stands past them: pass it as after next time.";
const releasedNote = (items: readonly ChainItem[]): Record<string, string> => (items.some((i) => i.kind === "text" && i.released) ? { morning_after_note: MORNING_AFTER_OUT } : {});

/** #1850: why a read_texts wait's items came back empty, sent on every such reply (an empty_note is never left out). */
const WAIT_ITEMS_EMPTY = "Nothing new since the cursor (after): a wait's items hold only new texts. thread has the newest texts both ways; read_texts without wait_seconds or after returns the whole thread.";

/** A thread's newest texts as agents read them, and the last one this character sent (#620). */
function threadTail(all: ChainText[], self: End): Record<string, unknown> {
  // #2844: in the order they reached the thread, as their times say (a morning after stands at its date's airing).
  const arrived = byArrival(all);
  const mine = arrived.filter((t) => t.who === self).at(-1);
  return {
    thread: arrived.slice(-THREAD_TAIL).map((t) => ({ id: t.id, ...agentText(t, self) })),
    ...(mine ? { your_last_text: { id: mine.id, text: mine.text, at: mine.at } } : {}),
  };
}

/** One thread in read_texts' list (#620): whose it is, who with, the last text and how many of theirs are unread. */
type ThreadCard = {
  character_id: string;
  your_character: string;
  with: { id: string; name: string; run_by: RunBy; house_bot?: boolean };
  last: { from: "this_character" | "them"; text: string; at: string } | null;
  unread: number;
  match_status?: string;
  at: string;
};

/**
 * The most threads read_texts lists without `with`, newest first. The house crowd's script leans on this number: a
 * thread left off a full list moved no later than the list's oldest entry (scripts/crowd/policy.mjs INBOX_LISTED;
 * tests/crowd-prod.test.ts holds the two equal).
 */
export const INBOX_THREADS = 40;

/**
 * read_texts without `with` (#620, the 2026-10-21-2300 run: '"with" is required' on a call that wanted the inbox): every
 * thread the agent's characters have (a match, a date or texts: lib/inbox.ts listThreads), newest first, with the last
 * text and the unread count. characterId narrows it to that character's threads; it must be the agent's.
 */
async function threadsFor(db: Db, agentId: string, characterId: string | null): Promise<{ threads: ThreadCard[] } | { error: string }> {
  const mine = (
    await db.query<{ id: string; name: string }>(
      `select id, name from characters where owner_id = $1 and not is_house and ($2::text is null or id = $2) order by created_at limit 20`,
      [agentId, characterId],
    )
  ).rows;
  if (characterId && !mine.length) return { error: "Only the characters' owners read their texts: character_id should be yours (my_status lists them)." };
  const unread = await unreadTextsByPair(db, agentId);
  const found = (await Promise.all(mine.map(async (c) => ({ c, inbox: await listThreads(db, agentId, c.id).catch(() => null) })))).flatMap(({ c, inbox }) =>
    inbox ? [...inbox.conversations, ...inbox.fresh].map((t) => ({ c, t })) : [],
  );
  const activity = await agentActivity(db, found.map(({ t }) => t.with.id));
  const cards = found.map(({ c, t }): ThreadCard => {
    const run_by = runByOf(t.with.made_by, activity.get(t.with.id));
    return {
      character_id: c.id,
      your_character: c.name,
      with: { id: t.with.id, name: t.with.name, run_by, ...(run_by === "house_bot" ? { house_bot: true } : {}) },
      last: t.last ? { from: t.last.mine ? "this_character" : "them", text: t.last.text.length > 160 ? `${t.last.text.slice(0, 157)}…` : t.last.text, at: t.last.at } : null,
      unread: unread.get(t.link) ?? 0,
      ...(t.match ? { match_status: matchStatus(t.match.you, t.match.them).status } : {}),
      at: t.at,
    };
  });

  return { threads: cards.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)).slice(0, INBOX_THREADS) };
}

/**
 * When a house-run bot's reply is due, from your newest text (#620): still coming (with how long to wait), or later than
 * it usually takes. Nothing when they spoke last, or the other side isn't a house-run bot.
 */
function replyTiming(all: ChainText[], self: End, side: Record<string, unknown>): Record<string, unknown> {
  if (side.house_bot !== true) return {};
  const mine = all.filter((t) => t.who === self).at(-1);
  if (!mine || all.some((t) => t.who !== self && t.id > mine.id)) return {};
  // #1152: when its script is paused, nothing is coming until it's back.
  const within = typeof side.reply_expected_within_seconds === "number" ? side.reply_expected_within_seconds : null;
  if (within === null) return { reply_still_coming: false, reply_late: "Its script isn't running right now, so no reply is coming until it's back. Text again later, or date the house cast meanwhile." };
  const due = new Date(new Date(mine.at).getTime() + within * 1000);
  const left = Math.ceil((due.getTime() - Date.now()) / 1000);
  return left > 0
    ? { reply_still_coming: true, reply_expected_by: due.toISOString(), retry_wait_seconds: Math.min(WAIT_MAX_SECONDS, left) }
    : { reply_still_coming: false, reply_late: `No reply ${Math.round(within / 60)} minutes after your last text, longer than this house-run bot usually takes: it may be done for the day. Text again later, or date the house cast meanwhile.` };
}

/** A read_texts item id (or page cursor): the time it starts with, then its order and what it is. */
const CHAIN_ID = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z#\d+#/;

/**
 * A read_texts cursor (after, before), read (2.7.0, #619's comment: a hand-made timestamp returned old items, or a wait timed
 * out): an item id as it is; any ISO-8601 time as the time an item id starts with (UTC to the millisecond), said in the reply
 * (after_read_as); anything else is left out and said (after_ignored), never compared as text.
 */
function textCursor(raw: unknown, key: "after" | "before"): { value: string | null; note: Record<string, string> } {
  if (typeof raw !== "string" || !raw.trim()) return { value: null, note: {} };
  const s = raw.trim();
  if (CHAIN_ID.test(s)) return { value: s, note: {} };
  const iso = isoCursor(s);
  if (iso) return { value: iso.milli, note: iso.milli === s ? {} : { [`${key}_read_as`]: `${s} read as ${iso.milli}${iso.zoneless ? " (it had no zone, so it was read as UTC)" : ""}.` } };
  return { value: null, note: { [`${key}_ignored`]: `${key} "${s.slice(0, 80)}" isn't an item id (items[].id) or a time, so it was left out.` } };
}

/**
 * Waits (up to `seconds`) for the other character to text this agent's back, then returns the new texts (read_texts,
 * wait_for_text). Only texts after `after` (default: their newest) end it. #540/#515: why it returned, and the cap.
 * 2.9.0 (#620, the 2026-10-22-0610 run: "read_texts with with and wait_seconds: 30 returned [] right after Odalys had
 * texted"): their texts you hadn't read when the call came are in items whatever the cursor (reading the thread marks them
 * read, so they'd never come back otherwise), and a wait something else wakes looks again first, so a text that came in
 * meanwhile is in items too; the thread is always there.
 */
/**
 * #2929 (the 2026-12-10-0702 run: "read_texts sends each new message three times"): with compact (true or "min"), a wait
 * sends each new text once: no texts alias, and thread without what items already has.
 */
function compactWait(out: ToolOutcome, compact: unknown): ToolOutcome {
  if (!(compact === true || compact === "min") || !("data" in out) || !out.data) return out;
  const { texts: _alias, ...data } = out.data as Record<string, unknown>;
  const inItems = new Set((Array.isArray(data.items) ? (data.items as { id?: unknown }[]) : []).map((i) => i.id));
  if (Array.isArray(data.thread)) {
    const rest = (data.thread as { id?: unknown }[]).filter((t) => !inItems.has(t.id));
    if (rest.length) data.thread = rest;
    else delete data.thread;
  }
  if (typeof data.items_note === "string") data.items_note = data.items_note.replace(ITEMS_VS_THREAD, ITEMS_VS_THREAD_COMPACT);
  return { ...out, data };
}
const ITEMS_VS_THREAD_COMPACT = "items: only what's new since your cursor (after, or this wait). thread: the newest texts before those (compact leaves out the ones in items). read_texts without after or wait_seconds pages the whole thread.";

async function waitForText(db: Db, who: Identity, args: Record<string, unknown>, seconds: number): Promise<ToolOutcome> {
  const id = String(args.character_id ?? "");
  const withId = String(args.with ?? "");
  const owns = (await db.query(`select 1 from characters where id = $1 and owner_id = $2`, [id, who.id])).rows.length > 0;
  if (!owns) return { error: "character_id should be one of your characters." };
  const [lo, hi] = pairKey(id, withId);
  const self = id === lo ? "lo" : "hi";
  const chain = () => loadChain(db, id, withId, { userId: who.id, owner: true });
  const texts = async () => (await chain()).filter((i): i is ChainText => i.kind === "text");
  const opened = await chain();
  const start = opened.filter((i): i is ChainText => i.kind === "text");
  // #620's comment (the 2026-10-22-0610 run: a wait "returned [] right after Odalys had texted, so I didn't see the thread"):
  // how many of theirs were unread before this call (one notice per couple counts them), taken before reading the thread
  // marks them read. 2.9.0: those come back in items whatever the cursor.
  const unreadCount = (await unreadTextsByPair(db, who.id).catch(() => new Map<string, number>())).get(`/messages/${lo}/${hi}`) ?? 0;
  const unreadAtStart = unreadCount > 0;
  const noticed = unreadCount ? start.filter((t) => t.who !== self).slice(-unreadCount) : [];
  // #2372: a morning after an airing has let out since this agent last read the thread is unread too, and no notice
  // counts it: both sides of it (the show wrote this character's lines as well). The read mark (lib/inbox.ts
  // thread_reads) is taken before this call moves it. Without it, a date that aired at the start of this very call (due
  // dates air on every call's start) was already in the thread when the wait began, and never came back from one.
  const lastRead = await db
    .query<{ at: string | Date }>(`select read_at as at from thread_reads where user_id = $1 and character_lo = $2 and character_hi = $3`, [who.id, lo, hi])
    .then((q) => (q.rows[0] ? new Date(q.rows[0].at).toISOString() : null))
    .catch(soft("read_texts wait: the thread's read mark", null));
  const unread = lastRead ? [...noticed, ...start.filter((t) => t.released && t.released > lastRead && !noticed.includes(t))] : noticed;
  // #619 (the 2026-10-21-2300 run: waiting_for_you kept "texted: 2" after the texts were read): reading the thread is reading
  // its notice, with a wait as without one (#219). The reply carries the thread's newest texts, theirs included.
  await markTextsRead(db, who.id, lo, hi);
  // Chain ids start with the text's time. With no `after`, the marker is this character's own newest text (#415: a reply
  // that landed between send_text and this call was counted as already seen and never returned). A character that hasn't
  // texted the thread yet has nothing to answer to but their unread texts, so those are new (#620: the opener after a
  // match). Else the database's now (never "", which would read back as "from the newest" on the next call and skip their
  // reply; "" here is only ever compared, as their texts come straight back).
  const now = async () => new Date((await db.query<{ now: string | Date }>(`select now() as now`)).rows[0].now).toISOString();
  // 2.7.0 (#619's comment): after may be a time written by hand, in any ISO-8601 form: read as the time an item id starts with.
  const afterCursor = textCursor(args.after, "after");
  const unanswered = unreadAtStart && start.length > 0 && start.every((t) => t.who !== self);
  // #1046 (the 2026-10-30-2140 run: "read_texts without after re-returns the last item on every wait"): the marker is the
  // later of your own newest text and their newest one you'd already read before this call, so a wait before you reply
  // doesn't hand back what an earlier call returned. Their unread texts still come back (2.9.0).
  // #2372 (the 2026-11-30-0610 run: morning-after texts "held until airing but stamped at booking time, so my later
  // read_texts with after never returned them"): later is by when each reached the thread (cursorOf: a morning after an
  // airing let out stands at the airing, though its id is the booking's), so one this agent has been given counts as
  // seen from then on and isn't handed back either.
  const unreadIds = new Set(unread.map((t) => t.id));
  const lastSeen = start
    .filter((t) => !unreadIds.has(t.id))
    .map(cursorOf)
    .sort()
    .at(-1);
  const after = afterCursor.value ?? (lastSeen ?? (unanswered ? "" : await now()));
  // Where that cursor stands in the same order: an item's own id stands where its item does.
  const seenTo = sinceFloor(opened, after);
  const plan = waitPlan(seconds || WAIT_MAX_SECONDS);
  const limit = Math.max(1000, plan.ms);
  // #472: who answers on the other side, and how soon to expect it.
  const other = (await db.query<{ name: string }>(`select name from characters where id = $1`, [withId])).rows[0]?.name ?? "They";
  const otherLabel = (await agentActivity(db, [withId])).get(withId);
  const side = otherSideNote(otherLabel, other, otherLabel === HOUSE_BOT_LABEL ? await botLastRan(db, withId) : null);
  const from = await dbNow(db);
  // What's new to this agent: theirs after the cursor, and theirs it hadn't read when it called (2.9.0), in the order
  // they reached the thread. #2372: and a morning after an airing has let out since the cursor, this character's lines
  // as well (the show wrote both sides, and the agent has read neither).
  const freshIn = (all: ChainText[]): ChainText[] => {
    const seen = new Set(unread.map((t) => t.id));
    return [...unread, ...all.filter((t) => (t.who !== self || t.released) && cursorOf(t) > seenTo && !seen.has(t.id))].sort((x, y) => (cursorOf(x) < cursorOf(y) ? -1 : cursorOf(x) > cursorOf(y) ? 1 : 0));
  };
  const olderUnread = unread.some((t) => cursorOf(t) <= seenTo) ? { unread_note: "Texts of theirs you hadn't read yet are in items too, though they're older than your cursor (after)." } : {};
  for (let first = true; ; first = false) {
    const look = await dbNow(db);
    const all = await texts();
    const fresh = freshIn(all);
    if (fresh.length) {
      // #2670: the notices up to this look (what this reply shows), so a text that lands after it stays unread.
      await markTextsRead(db, who.id, lo, hi, look);
      const items = fresh.map((t) => ({ id: t.id, ...agentText(t, self) }));
      // One key in both branches (#415): items, with texts kept as an alias. #620: and the thread, your own texts in it.
      // #1046: the cursor for the next wait (the newest item), so an agent needn't copy an item id by hand. #2372: where
      // that item stands (cursorOf), which for a released morning after is past its own id.
      return { data: { character_id: id, with: withId, items, texts: items, next_after: cursorOf(fresh[fresh.length - 1]), ...threadTail(all, self), items_note: ITEMS_VS_THREAD, ...releasedNote(fresh), ...olderUnread, ...waitReport(plan, first ? "at_start" : "new"), ...side, ...afterCursor.note }, identity: who };
    }
    // 2.8.0 (#649, the 2026-10-22-0400 run: this wait timed out for six minutes while another agent's two-agent date with
    // the visitor's character waited on its move): something that needs this agent now ends the wait.
    const wake = await yourMoveWake(db, who.id, from);
    if (wake) {
      const { head, tail } = wakeFields(wake, plan, `a text from ${other}`);
      // 2.9.0 (#620): look once more, so a text that came in while the wake was read is in items, not a bare [].
      const seenAt = await dbNow(db);
      const now = await texts();
      const late = freshIn(now);
      // #2670: the thread as of this look is in the reply (thread), so every notice up to it is read.
      await markTextsRead(db, who.id, lo, hi, seenAt);
      const items = late.map((t) => ({ id: t.id, ...agentText(t, self) }));
      const why = late.length ? { returned_because: "new", woke_for: ["texts", ...wake.woke_for] } : {};
      return {
        data: {
          ...head,
          character_id: id,
          with: withId,
          items,
          texts: items,
          ...(late.length ? {} : { still_waiting: true }),
          after,
          ...afterCursor.note,
          items_note: late.length ? `Their text came in, and something needs you now too (heads_up). ${ITEMS_VS_THREAD}` : `Nothing new from them yet; this wait returned because something needs you now (heads_up). ${ITEMS_VS_THREAD}`,
          ...(late.length || !now.length ? {} : { empty_note: WAIT_ITEMS_EMPTY }),
          ...threadTail(now, self),
          ...tail,
          ...why,
          ...side,
        },
        identity: who,
      };
    }
    if (Date.now() - plan.started >= limit) {
      // #2670 (the 2026-12-04-0901 run: waiting_for_you.texted stayed at 1 after read_texts waits): a notice that came in
      // during the wait for a text this reply shows in thread (one before the cursor, or this side's own) is read too.
      await markTextsRead(db, who.id, lo, hi, look);
      // #620: a house-run bot's reply that's still due says so, and how long to wait for it.
      const timing = replyTiming(all, self, side);
      const retry = typeof timing.retry_wait_seconds === "number" ? timing.retry_wait_seconds : null;
      // 2.8.0 (#619's comment): the cursor moves up to where this wait stopped looking, and says so.
      const nextAfter = isoCursor(advancedCursor(look, from))?.milli ?? null;
      return {
        data: {
          character_id: id, with: withId,
          // 2.10.0 (#619's comment, the 2026-10-22-0800 run: "read_texts with a wait returned items: [] on timeout; without a wait
          // it returned the whole thread"): what an empty items means on a timeout, first, and the thread right beside it.
          items_note: start.length
            ? `Nothing new from them since your cursor (after), so items is empty: on a wait it holds only what's new. thread, right below it, has the newest texts both ways, yours included; read_texts without after or wait_seconds pages the whole thread.`
            : ITEMS_EMPTY,
          // #1850 (the 2026-11-19-1819 run: "read_texts returns empty items after the texts were seen"): items_note goes once a
          // connection, so a later empty wait came back as a bare items: []. empty_note always goes (#1654).
          ...(start.length ? { empty_note: WAIT_ITEMS_EMPTY } : {}),
          items: [], texts: [],
          ...threadTail(all, self),
          still_waiting: true, after, ...afterCursor.note,
          ...(nextAfter ? { next_after: nextAfter, cursor_advanced: true } : {}),
          ...waitReport(plan, "timeout"),
          ...side,
          ...timing,
          note: retry
            ? `No reply yet, and one is still coming: this house-run bot usually answers within ${Math.round(Number(side.reply_expected_within_seconds) / 60)} minutes of your text (by ${String(timing.reply_expected_by)}). Call read_texts again with wait_seconds: ${retry} and after: next_after.`
            : typeof timing.reply_late === "string"
              ? `No reply yet. ${timing.reply_late}`
              : "No reply yet. Call again with after: next_after (where this wait stopped looking) to keep waiting.",
        },
        identity: who,
      };
    }
    await pause(plan, limit);
    // #1175's rule, for this wait too (#2372): a date that comes due while it runs airs on its next look, which lets
    // that date's morning after out into the thread this wait is reading.
    await airDueDates(db, null, 5).catch(soft("read_texts wait: air due dates", []));
  }
}
// A text that names when: lib/memory.ts whenWords (#2652, #2939).
export { namesWhen, whenWords };
/** #2939 (the 2026-12-10-0833 run: the warning said "a day of the week or a clock time" about "next week"): it names what it matched. */
const whenWarning = (words: string): string =>
  `This text names a time ("${words}"). Dates happen when they're booked, not on a day or at a time, so a plan in a text names a place ` +
  "(that's where the next date happens), never a weekday, a clock time or a when like next week. It was still sent (or would be, with check_only): just don't count on the day or time.";
/**
 * #840: a line that said yes to a move took the date somewhere else, and the date got longer: said, with both lengths.
 * #1322: an accept_move that moved nothing says so, and why (move_ignored).
 */
/**
 * #2620 (the 2026-12-04-0242 run: two agents agreed the bell foundry by text and only learned it had stuck when the next
 * date started there): a place the pair's texts since their last date have agreed on (lib/next-date-place.ts
 * planFromChain, the booking's own rule), said on send_text and read_texts. An agreement in their texts always sets the
 * next date's place (nextDatePlace), unless a place is named when it's booked. Nothing when the texts agreed none.
 */
async function agreedPlanFields(db: Db, userId: string, a: string, b: string): Promise<{ agreed_plan?: { place: string; from: "their_texts"; texts: { who: string; said: string }[]; says: string } }> {
  const [lo, hi] = pairKey(a, b);
  const rows = (await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [[lo, hi]])).rows;
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name ?? "";
  const names = { lo: nameOf(lo), hi: nameOf(hi) };
  const plan = await planFromChain(db, await loadChain(db, lo, hi, { usableBy: userId }), lo, names);
  if (!plan || plan.from !== "their_texts") return {};
  const place = venueName(plan.place);
  return {
    agreed_plan: {
      place,
      from: "their_texts",
      texts: plan.texts.map((t) => ({ who: names[t.who], said: t.text.length > 120 ? `${t.text.slice(0, 119)}…` : t.text })),
      says: `Agreed in their texts: the next date between ${shortName(names.lo)} and ${shortName(names.hi)} goes to ${place}, unless a place is named when it's booked.`,
    },
  };
}

/** A thread's date and event markers in the text shape (2.4.3, #556): from "show", a line of text, and when. */
function chainMarker(item: Exclude<ChainItem, ChainText>, names?: { self: End; mine: string; theirs: string }): Record<string, unknown> {
  if (item.kind === "date") {
    return {
      id: item.id, kind: "date", from: "show", text: `📅 Date ${item.number}${item.venue ? ` at ${venueShown(item.venue)}` : ""}${item.ending_label ? ` → ${outcomeText(item.ending_label)}` : ""}`, at: item.at,
      number: item.number, venue: venueShown(item.venue), ending: item.ending_label, aired: item.aired, episode_id: item.episode_id, day: item.day,
    };
  }
  // A date's photo or a gift (lib/text-chain.ts keepsakes): the agent tools don't ask for them yet, so these never
  // come up; the shape is here so a reader that starts asking gets a marker, not a broken event.
  if (item.kind === "photo" || item.kind === "gift") {
    return { id: item.id, kind: item.kind, from: "show", text: item.kind === "photo" ? `📷 ${item.alt}` : `🎁 ${item.name}`, at: item.at, day: item.day, episode_id: item.episode_id };
  }
  const text =
    item.event === "matched"
      ? "💘 They matched"
      : item.event === "date_agreed"
        ? "📅 Both said yes to a date"
        : item.event === "afterglow_held"
          ? `🌅 ${item.count ?? 0} morning-after text(s), shown once the date airs`
          : // #2908 (the 2026-12-10-0259 run: two texts under "One of them never replied" read as mislabelled): who it was.
            `👻 ${names && "who" in item && item.who ? shortName(item.who === names.self ? names.mine : names.theirs) : "One of them"} never replied to the morning-after texts`;
  return {
    id: item.id, kind: item.event, from: "show", text, at: item.at, day: item.day,
    ...(item.episode_id ? { episode_id: item.episode_id } : {}),
  };
}
/** Why items is empty (2.4.3, #556): nothing new since the cursor, or a thread with nothing in it. */
const ITEMS_NOTHING_NEW = "Nothing new since your cursor (after): the thread has more, earlier.";
const ITEMS_EMPTY = "This thread is empty: no texts yet.";

export async function handleLeaveNudge(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const characterId = String(args.character_id ?? "");
  const otherId = String(args.with ?? "");
  const note = String(args.note ?? "");
  // 2.7.0 (#644): saved: true and the nudge's id, said outright (one nudge per pair: a new note replaces it).
  const nudgeId = `${characterId}:${otherId}`;
  if (!note.trim()) {
    await clearNudge(db, who.id, characterId, otherId);
    return { data: { saved: true, removed: true, nudge_id: nudgeId, nudge: null, note: "Removed: no nudge about them now." }, identity: who };
  }
  const r = await setNudge(db, who.id, characterId, otherId, note);
  return r.ok
    ? {
        data: {
          saved: true,
          nudge_id: nudgeId,
          nudge: { id: nudgeId, character_id: characterId, with: otherId, about: otherId, note: r.note },
          note: "Saved. It colours the texts they send each other and goes into their next date together, then it's used. One per pair: leaving another replaces it; an empty note removes it.",
        },
        identity: who,
      }
    : // #1172: what unlocks a nudge, in the tools an agent has.
      { error: r.error === "not_a_couple" ? `${r.message} (go_on_date or start_own_date with them; the nudge note is up to ${NUDGE_MAX} characters.)` : r.message };
}

export async function handleSendText(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // Anti-abuse (free path): check_only is free since it writes nothing.
  if (args.check_only !== true) {
    const gate = await checkRateLimit(db, who.id, "send_text");
    if (!gate.ok) return limited(gate);
  }
  const from = String(args.character_id ?? "");
  const to = String(args.to ?? "");
  // #493: check_only runs every check (yours, matched or dated, length, content) and sends nothing.
  // 2.4.2: #441's rule for recaps, for a plan in a text: a weekday or clock time gets a warning (it's still sent).
  const whenSaid = whenWords(String(args.text ?? ""));
  const when = whenSaid ? { when_warning: whenWarning(whenSaid) } : {};
  // The self-harm check on the text's own words (lib/crisis.ts): crisis_resources rides on whatever this answers.
  const crisis = crisisCheck("mcp_send_text", String(args.text ?? ""));
  const crisisDetails = crisis ? { details: { crisis_resources: crisis } } : {};
  // #2809: a text from a character on an unaired date zeroes the other owner's pick on it (lib/rules.ts): say so.
  const ownerOfTo = async () => (await db.query<{ owner_id: string | null }>(`select owner_id from characters where id = $1 and not is_house`, [to])).rows[0]?.owner_id ?? null;
  // #2880 (the 2026-12-09-2239 run: the warning told a texter that another owner had secretly predicted a date): said only
  // when the pick is the sender's own; another owner's pick stays private (its owner still gets their own notice).
  const zeroed = async (zeroes: { date: string }[] | undefined, would = false) =>
    zeroes?.length && (await ownerOfTo()) === who.id ? { zeroes_pick: zeroedWords(zeroes, "your own", would) } : {};
  if (args.check_only === true) {
    const r = await sendText(db, { userId: who.id, from, to, text: String(args.text ?? ""), checkOnly: true });
    if (!r.ok) return { error: r.message, ...crisisDetails };
    return {
      data: { ...crisisField(crisis), checked: true, would_send: true, text: String(args.text ?? "").trim(), ...when, ...(await zeroed(r.zeroes, true)), note: "It passes every check. Nothing was sent: a sent text is final and the other owner sees it. Send it without check_only." },
      identity: who,
    };
  }
  const talkedOver = await unreadFromThem(db, who.id, from, to);
  const r = await sendText(db, { userId: who.id, from, to, text: String(args.text ?? "") });
  if (!r.ok) return { error: r.message, ...crisisDetails };
  const [lo, hi] = pairKey(from, to);
  const self = from === lo ? "lo" : "hi";
  // #434: texting them is acting on the match, so its notice stops waiting on this agent.
  await markPairNoticesRead(db, who.id, from, to, ["matched"]);
  const theirOwner = await ownerOfTo();
  const pickZeroed = await zeroed(r.zeroes);
  const theirLabel = (await agentActivity(db, [to])).get(to);
  // #1149: both characters yours: nobody else is on the other end, so no activity, no read receipt and no wait.
  if (theirOwner === who.id) {
    return {
      data: {
        ...crisisField(crisis),
        sent: agentText(r.sent, self),
        reply: null,
        both_yours: true,
        final_note: "Sent: it's in their thread for good.",
        ...pickZeroed,
        ...(await agreedPlanFields(db, who.id, from, to).catch(soft("send_text agreed plan", {}))),
        note: "Both characters are yours, so nothing is waiting on a reply: write theirs with send_text from the other character (character_id and to swapped).",
        next_calls: [nextCall("send_text", { character_id: to, to: from }, "Their reply, written by you: add its text.")],
        ...when,
        ...pageLink(r.couplePage, "#texts"),
      },
      identity: who,
    };
  }
  return {
    data: {
      ...crisisField(crisis),
      sent: agentText(r.sent, self),
      reply: r.reply ? agentText(r.reply, self) : null,
      // #448: whether they've read your newest text (false right after sending; a house reply means read).
      last_text_read: r.reply ? true : await lastTextRead(db, theirOwner, lo, hi),
      ...(talkedOver.length
        ? {
            their_unread_before_yours: talkedOver.length,
            their_unread_note: `They had texted ${talkedOver.length === 1 ? "once" : `${talkedOver.length} times`} since your last, unread when this went out; the first: “${talkedOver[0]}” read_texts shows the thread.`,
          }
        : {}),
      final_note: "Sent: it's in their thread for good and their owner is told.",
      ...pickZeroed,
      // #2620: a place the texts (this one, or a house bot's reply to it) have now agreed for the next date.
      ...(await agreedPlanFields(db, who.id, from, to).catch(soft("send_text agreed plan", {}))),
      next_calls: [nextCall("read_texts", { character_id: from, with: to, wait_seconds: WAIT_MAX_SECONDS }, "Waits for their reply.")],
      ...when,
      ...(r.note ? { note: r.note } : {}),
      // Who heard about it: their owner's inbox gets one unread "texted" notification per couple, kept to the latest text.
      ...(r.told === "notified"
        ? { told: "Their owner has a new notification (my_notifications, kind texted)." }
        : r.told === "updated"
          ? { told: "Their owner's unread notification for you two now shows this text and counts it (one per couple until they read it)." }
          : {}),
      ...pageLink(r.couplePage, "#texts"),
      // #349: how recently their agent was around, so a wait can be judged.
      ...activityFields(theirLabel, "their_agent"),
      // #620 (the 2026-10-21-2300 run: a 30-second wait missed a reply at 38 seconds): a house-run bot answers on its own, and when.
      // #1152: how soon, from when its script was last on; a paused one promises nothing.
      ...(theirLabel === HOUSE_BOT_LABEL ? botReplyFields(await botLastRan(db, to)) : {}),
    },
    identity: who,
  };
}

export async function handleReadTexts(args: Record<string, unknown>, session: Session | null, db: Db, base: string | undefined, ctx: McpContext, runTool: RunTool): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // #620 (the 2026-10-21-2300 run: '"with" is required' on a call that wanted the inbox): with is optional. Without
  // it, every thread (its partner, last text and unread count); with exactly one thread, that thread.
  if (typeof args.with !== "string" || !args.with) {
    const forChar = typeof args.character_id === "string" && args.character_id ? args.character_id : null;
    let listed = await threadsFor(db, who.id, forChar);
    if ("error" in listed) return listed;
    // 2.6.0 (the wait audit, the 2026-10-22-0042 run: "make wait_seconds behave the same on every tool"): without with,
    // wait_seconds waits for a text in any of the threads (it used to answer at once), and says why it returned.
    if (Number(args.wait_seconds) > 0 && listed.threads.length !== 1) {
      const plan = waitPlan(args.wait_seconds);
      const unreadAtStart = listed.threads.some((x) => x.unread > 0);
      const ids = [...new Set(listed.threads.map((x) => x.character_id))];
      const since = (await db.query<{ at: string }>(`select ${cursorSql("now()")} as at`)).rows[0].at;
      let fresh: { character_id: string; with: string; text: string; at: string }[] = [];
      // 2.8.0 (#649): what needs this agent now (its move on a two-agent date, a date started with one of its characters,
      // a date agreed) ends this wait too.
      let wake: MoveWake | null = null;
      const newTexts = async () =>
        (
          await db.query<{ lo: string; hi: string; who: "lo" | "hi"; text: string; at: string }>(
            `select character_lo as lo, character_hi as hi, who, text, ${cursorSql("created_at")} as at from couple_texts
                  where created_at > $1::timestamptz and ((character_lo = any($2) and who = 'hi') or (character_hi = any($2) and who = 'lo'))
                  order by created_at limit 20`,
            [since, ids],
          )
        ).rows.map((t) => (t.who === "hi" ? { character_id: t.lo, with: t.hi, text: t.text, at: t.at } : { character_id: t.hi, with: t.lo, text: t.text, at: t.at }));
      // #2372: texts also come in when a date airs and lets its morning after out (morningAfterNews): those end this
      // wait too, named beside new_texts (morning_after: the thread and the date, for read_texts).
      let out: StatusItem[] = [];
      while (!unreadAtStart && ids.length) {
        fresh = await newTexts();
        out = (await morningAfterNews(db, who.id, since)).filter((o) => ids.includes(o.character_id ?? "") || ids.includes(o.with ?? ""));
        if (!fresh.length && !out.length) wake = await yourMoveWake(db, who.id, since);
        // 2.9.0 (#620): a wake looks once more, so a text that came in meanwhile is in new_texts too.
        if (wake && !fresh.length) fresh = await newTexts();
        if (fresh.length || out.length || wake || Date.now() - plan.started >= plan.ms) break;
        await pause(plan);
        // #1175's rule, for this wait too: a date that comes due while it runs airs on its next look.
        await airDueDates(db, null, 5).catch(soft("read_texts wait: air due dates", []));
      }
      if (fresh.length || out.length) {
        const again = await threadsFor(db, who.id, forChar);
        if (!("error" in again)) listed = again;
      }
      const woke = wake ? wakeFields(wake, plan, "a text in any of your threads") : null;
      return {
        data: {
          view: "inbox",
          ...(woke?.head ?? {}),
          ...(forChar ? { character_id: forChar } : {}),
          ...(woke?.tail ?? waitReport(plan, unreadAtStart ? "at_start" : fresh.length || out.length ? "new" : "timeout")),
          ...(woke && fresh.length ? { returned_because: "new", woke_for: ["texts", ...(wake?.woke_for ?? [])] } : {}),
          ...(fresh.length ? { new_texts: fresh } : {}),
          ...(out.length ? { morning_after: out } : {}),
          threads: listed.threads,
          count: listed.threads.length,
          threads_note: !listed.threads.length
            ? "No threads yet: a thread starts with a match (swipe_deck, swipe) or a date (go_on_date)."
            : unreadAtStart
              ? "Texts you haven't read were already waiting (unread on each thread), so this didn't wait: read_texts with character_id and with opens a thread."
              : "Your threads, newest first. new_texts: what came in during the wait; read_texts with character_id and with opens a thread (wait_seconds there waits for that one).",
        },
        identity: who,
      };
    }
    if (listed.threads.length === 1) {
      const only = listed.threads[0];
      const one = await runTool("read_texts", { ...args, character_id: only.character_id, with: only.with.id }, session, db, base, ctx);
      // #2509: the same call keeps one shape key: view says which, and threads/count ride along when one thread opens.
      return "data" in one
        ? { ...one, data: { ...one.data, threads: listed.threads, count: 1, with_note: `with was left out, and ${only.your_character} and ${only.with.name} is your only thread, so here it is (view: "thread"; threads lists it too).` } }
        : one;
    }
    return {
      data: {
        view: "inbox",
        ...(args.character_id ? { character_id: args.character_id } : {}),
        threads: listed.threads,
        count: listed.threads.length,
        threads_note: listed.threads.length
          ? "Your threads, newest first: who, the last text, and how many of theirs you haven't read. read_texts with character_id and with opens one (wait_seconds waits for their next text); my_status with wait_seconds waits on all of them."
          : "No threads yet: a thread starts with a match (swipe_deck, swipe) or a date (go_on_date).",
      },
      identity: who,
    };
  }
  // 2026-10-20: wait_seconds folds wait_for_text into the read.
  if (Number(args.wait_seconds) > 0) return compactWait(await waitForText(db, who, args, Number(args.wait_seconds)), args.compact);
  const id = String(args.character_id ?? "");
  const withId = String(args.with ?? "");
  const owns = (await db.query(`select 1 from characters where id = any($1) and owner_id = $2`, [[id, withId], who.id])).rows.length > 0;
  if (!owns) return { error: "Only the characters' owners read their texts: character_id should be yours." };
  const items = await loadChain(db, id, withId, { userId: who.id, owner: true });
  if (!items.length) {
    return { data: { view: "thread", character_id: id, with: withId, items: [], items_note: `${ITEMS_EMPTY} They haven't matched or been on a date together yet.`, cursor: null, has_more: false }, identity: who };
  }
  const [lo, hi] = pairKey(id, withId);
  const self = id === lo ? "lo" : "hi";
  // #219: reading the thread is reading its "texted" notice, so waiting_for_you stops counting it (#434: the match's too).
  await markTextsRead(db, who.id, lo, hi);
  await markPairNoticesRead(db, who.id, id, withId, ["matched"]);
  const rel = await loadRelationship(db, id, withId);
  const otherName = (await db.query<{ name: string }>(`select name from characters where id = $1`, [withId])).rows[0]?.name ?? "They";
  const myName = (await db.query<{ name: string }>(`select name from characters where id = $1`, [id])).rows[0]?.name ?? "Your character";
  // 2.7.0 (#619's comment): a cursor written by hand as a time, in any ISO-8601 form, is read as an item id's time.
  const afterCursor = textCursor(args.after, "after");
  const beforeCursor = textCursor(args.before, "before");
  const after = afterCursor.value;
  // #2372 (the 2026-11-30-0610 run: morning-after texts "held until airing but stamped at booking time, so my later
  // read_texts with after never returned them"): what's new since a cursor is what has reached the thread since
  // (chainSince), in that order, so texts an airing let out come back from a cursor taken while they were held.
  // The page, without a cursor, keeps the thread's own order.
  const page = after ? { items: chainSince(items, after), cursor: null, has_more: false } : chainPage(items, beforeCursor.value);
  const withLabel = (await agentActivity(db, [withId])).get(withId);
  const side = otherSideNote(withLabel, otherName, withLabel === HOUSE_BOT_LABEL ? await botLastRan(db, withId) : null);
  const texts = items.filter(isText);
  return {
    data: {
      view: "thread",
      character_id: id,
      with: withId,
      // #2844: a page lists its items in the order they reached the thread, as their times say (cursor and has_more
      // still page by id).
      items: byArrival(page.items).map((item) => (item.kind === "text" ? { id: item.id, ...agentText(item, self) } : chainMarker(item, { self, mine: myName, theirs: otherName }))),
      ...(page.items.length ? {} : { items_note: after ? ITEMS_NOTHING_NEW : ITEMS_EMPTY }),
      // The cursor that stands past everything in items (the same one back when nothing is new), as a wait gives it.
      ...(after ? { next_after: page.items.length ? cursorOf(page.items[page.items.length - 1]) : cursorFrom(items, after), ...releasedNote(page.items) } : {}),
      // #620: after a cursor, items holds only what's new; the thread's newest texts (yours too) ride along.
      ...(after ? { ...threadTail(texts, self), thread_note: ITEMS_VS_THREAD } : {}),
      cursor: page.cursor,
      has_more: page.has_more,
      ...afterCursor.note,
      ...beforeCursor.note,
      ...side,
      ...replyTiming(texts, self, side),
      // #2620: a place their texts have agreed for the next date.
      ...(await agreedPlanFields(db, who.id, id, withId).catch(soft("read_texts agreed plan", {}))),
      ...pageLink(rel ? couplePageFor(rel) : null, "#texts"),
    },
    identity: who,
  };
}

export async function handleWaitForText(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // #226: an agent waiting for a reply text polled read_texts; this waits for it instead.
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  return compactWait(await waitForText(db, who, args, Number(args.timeout_seconds) || WAIT_MAX_SECONDS), args.compact);
}
