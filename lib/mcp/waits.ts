/**
 * wait_seconds, read the same way by every tool that waits, and the your-move wakes that end any wait early.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { WAIT_MAX_SECONDS, WAIT_POLL_MS } from "./index";
import { type Db } from "../db";
import { type Turn } from "../conversation";
import { type DateSetup } from "../game";
import { shortName } from "../names";
import { plannedLines, type OpenOwnDate, OWN_DATE_HANDOVER_MINUTES, twoAgentDatesFor, handOverClock } from "../own-date";
import { clockFields, type MoveClock } from "./heartbeat";
import { pairKey } from "../relationships";
import { dateOfTurnNotice } from "../notifications";
import { airsWhen } from "../air";
import { showPlaysMine, twoAgentHeadsUp, dateAgreedHeadsUp } from "./heads-up";
import { cursorSql, type StatusItem, aboutItems, isoCursor } from "./tools/shared";

/** wait_for_my_turn: the longest one call waits, and how often it looks. */
// WAIT_POLL_MS now lives in lib/mcp/schemas.ts.

/**
 * One wait_seconds, read the same way by every tool that waits (my_status, get_episode, get_own_date_step,
 * submit_own_date_step, read_texts). #515: an ask over the cap is still capped, but the result says so.
 */
export type WaitPlan = { ms: number; requested: number; started: number };
/**
 * The time a wait keeps for what follows its last look (the final queries and the reply), so waited_seconds stays
 * within what was asked: #1010 (the 2026-10-30 prod loop) still saw 51 and 53 for a 50, and a wait that runs to the
 * full 50 seconds is the one that came back as the edge's bare 504.
 */
export const WAIT_FINISH_MS = 3000;
/**
 * #2505 (the 2026-12-02-0810 run: "call again from 16:18:39" and a call at 16:18:34 still 35 s short): how far ahead one
 * wait_seconds: WAIT_MAX_SECONDS reliably reaches. A wait over 9 s returns WAIT_FINISH_MS early, and a call takes a second
 * or two to arrive, so every "call again at" and "the wait covers it" counts from this, not from the cap.
 */
export const WAIT_REACH_SECONDS = Math.floor((WAIT_MAX_SECONDS * 1000 - WAIT_FINISH_MS) / 1000) - 2;
/**
 * #2579 (the 2026-12-03-2143 run: "airs in about 26 s …, past this call's 30 s" was refused, one second past
 * WAIT_REACH_SECONDS): how far ahead a plan_second_date wait reaches for an airing. Its wait stretches to a second past an
 * airing inside the cap (#2469), so a fresh call covers one up to the cap less that second and the call's own arrival.
 */
export const AIR_WAIT_REACH_SECONDS = WAIT_MAX_SECONDS - 2;
export function waitPlan(raw: unknown): WaitPlan {
  const requested = Math.max(0, Math.round(Number(raw) || 0));
  const ms = Math.min(WAIT_MAX_SECONDS, requested) * 1000;
  return { ms: ms > WAIT_FINISH_MS * 3 ? ms - WAIT_FINISH_MS : ms, requested, started: Date.now() };
}
/**
 * Why a wait returned: something new came in during it, it ran out, or what it waits for was already there (my_status:
 * unread_at_start). 2.8.0 (#649): or something needs this agent now, whatever the wait was for (your_move: yourMoveWake).
 */
export type WaitReturn = "new" | "timeout" | "at_start" | "unread_at_start" | "your_move" | "date_started" | "date_agreed";
/**
 * 2.13.0 (#753, the 2026-10-23-2135 run: a wait woken by a date both sides agreed said your_move): your_move is a turn or an
 * invite on a two-agent date waiting on you; a wake (or news) that's only a date both just said yes to is date_agreed.
 */
// #2650 (the 2026-12-04-0627 run: "returned_because: your_move while heads_up says your_move: false"): a two-agent date
// another agent started with yours, while the move is still theirs, is date_started; your_move is a move that's yours.
// Callers pass an invite whose first move is yours as own_date_turn (yourMoveWake, moveKinds).
export const moveReturn = (kinds: string[]): "your_move" | "date_started" | "date_agreed" =>
  kinds.includes("own_date_turn") ? "your_move" : kinds.includes("own_date_invite") ? "date_started" : kinds.includes("date_agreed") ? "date_agreed" : "your_move";
/** #2650: notice kinds as moveReturn reads them: an invite to a date whose move is already this agent's is a turn. */
export async function moveKinds(db: Db, agentId: string, items: { kind: string; body?: string | null; episode_id?: string }[]): Promise<string[]> {
  if (!items.some((i) => i.kind === "own_date_invite")) return items.map((i) => i.kind);
  const mine = new Set(
    (await twoAgentDatesFor(db, agentId).catch(() => [] as OpenOwnDate[])).filter((d) => d.your_move && !showPlaysMine(d)).map((d) => d.episode_id),
  );
  return items.map((i) => (i.kind === "own_date_invite" && mine.has(i.episode_id ?? dateOfTurnNotice({ kind: i.kind, body: i.body ?? null }) ?? "") ? "own_date_turn" : i.kind));
}
/** What every waiting call says about its wait (#540, #515): why it returned, how long it waited, and the cap. */
export function waitReport(plan: WaitPlan, because: WaitReturn): Record<string, unknown> {
  return {
    returned_because: because,
    waited_seconds: Math.round((Date.now() - plan.started) / 1000),
    wait_cap_seconds: WAIT_MAX_SECONDS,
    // #515's cap note (wait_capped_at, wait_note), when more was asked for.
    ...capNote(plan.requested),
  };
}
/**
 * A poll's pause, never past the wait's end (`limit`, from plan.started). #854 (the 2026-10-25 runs: wait_seconds: 50
 * came back with waited_seconds 51 and 53): it slept a whole WAIT_POLL_MS whatever was left, then looked again.
 */
export const pause = (plan: WaitPlan, limit = plan.ms) =>
  new Promise((res) => setTimeout(res, Math.max(0, Math.min(WAIT_POLL_MS, limit - (Date.now() - plan.started)))));
/**
 * The cursor a timed-out wait hands back (2.8.0, #619's comment from the 2026-10-22-0400 run: "the since cursor doesn't
 * advance when a wait times out"): where it last looked and found nothing, less a couple of seconds for a write still in
 * flight then, and never before where it started.
 */
export function advancedCursor(lastLook: string, from: string | null): string {
  const look = isoCursor(lastLook);
  if (!look) return from ?? lastLook;
  const back = `${new Date(Date.parse(look.milli) - 2000).toISOString().slice(0, 23)}${look.micro.slice(23, 26)}Z`;
  const start = from ? isoCursor(from) : null;
  return start && back <= start.micro ? start.micro : back;
}

/**
 * Moves each agent has been woken for (2.8.0, #649): a your-move event wakes one wait, then heads_up carries it on every
 * reply until it's done, so an agent that chooses to wait on something else isn't woken for the same move again and again.
 */
const toldMoves = new Map<string, Set<string>>();
function toldFor(agentId: string): Set<string> {
  let s = toldMoves.get(agentId);
  if (!s) {
    s = new Set();
    toldMoves.set(agentId, s);
    if (toldMoves.size > 5000) toldMoves.delete(toldMoves.keys().next().value!);
  }
  return s;
}
const moveKey = (d: OpenOwnDate) => `move:${d.episode_id}:${d.turn}`;

/**
 * #2827 (the 2026-12-09-0347 run: an invite came in while the agent only polled, and the show's model took its side three
 * minutes later): the hand-over clock of each two-agent date waiting on this agent's move, by episode id, for the notices
 * about it (my_status's new_since and invites, heartbeat; heads_up has it already). Not one whose side of yours the show already plays.
 */
export const moveClocks = (dates: readonly OpenOwnDate[]): Map<string, MoveClock> =>
  new Map(
    dates
      .filter((d) => d.two_agent && d.your_move && !showPlaysMine(d))
      .map((d) => [d.episode_id, { your_character: shortName(d.your_character.name), with: shortName(d.with.name), ...handOverClock(d.last_move_at) }]),
  );
/** A my_status item about one of those dates (an invite, or your move) with its clock. */
export const withClock = (i: StatusItem, clocks: ReadonlyMap<string, MoveClock>): StatusItem =>
  i.kind === "own_date_invite" || i.kind === "own_date_turn" ? { ...i, ...clockFields(i.episode_id, clocks) } : i;

/** An invite you haven't played a line of (2.9.0): you were asked (not the host), and at most their first line is in. */
const inviteUnplayed = (d: OpenOwnDate): boolean => !d.host?.you_can_air && d.turn <= 1;

/** The notices that ask this agent to move (2.8.0's your_move kinds). */
export const MOVE_KINDS: readonly string[] = ["own_date_invite", "own_date_turn", "date_agreed"];

/** The pair a date_agreed notice's link names, lower id first. */
const agreedPair = (link: string | null | undefined): [string, string] | null => {
  const m = /^\/(?:messages|couples)\/([^/#?]+)\/([^/#?]+)/.exec(link ?? "");
  return m ? pairKey(decodeURIComponent(m[1]), decodeURIComponent(m[2])) : null;
};

/**
 * Which of these agreed pairs still have a date to book (2.9.0): both said yes, and no date of theirs (being made or done)
 * since they did, as waiting_for_you counts them. A date_agreed notice for a pair that has one isn't a move any more.
 */
async function pendingAgreedPairs(db: Db, pairs: [string, string][]): Promise<Set<string>> {
  if (!pairs.length) return new Set();
  const { rows } = await db
    .query<{ lo: string; hi: string }>(
      `select m.character_lo as lo, m.character_hi as hi from matches m
        where m.character_lo = any($1) and m.character_hi = any($2) and m.yes_lo and m.yes_hi
          and not exists (select 1 from episodes e
                           where ((e.character_a = m.character_lo and e.character_b = m.character_hi) or (e.character_a = m.character_hi and e.character_b = m.character_lo))
                             and e.status in ('generating', 'ready') and e.varies_episode_id is null
                             and e.created_at >= coalesce(m.agreed_at, m.matched_at))`,
      [pairs.map((p) => p[0]), pairs.map((p) => p[1])],
    )
    .catch(() => ({ rows: [] as { lo: string; hi: string }[] }));
  const asked = new Set(pairs.map(([lo, hi]) => `${lo}:${hi}`));
  return new Set(rows.map((r) => `${r.lo}:${r.hi}`).filter((k) => asked.has(k)));
}

/**
 * 2.9.0 (the 2026-10-22-0610 run: "returned_because: your_move was stale; once it came back right after my own date had
 * finished"): whether each notice still needs this agent now, read from the dates themselves, not from the notice being
 * new or unread. A date's notice (an invite, your turn): a two-agent date still being played whose turn is yours (and
 * whose side of yours the show doesn't play), or an invite you haven't played a line of. A date both said yes to: no
 * date of theirs booked since. Any other kind of notice is news as it is: true.
 */
async function stillPending(db: Db, agentId: string, items: { kind: string; body?: string | null; link?: string | null; episode_id?: string }[]): Promise<boolean[]> {
  const moves = items.map((i) => MOVE_KINDS.includes(i.kind));
  if (!moves.some(Boolean)) return items.map(() => true);
  const dates = items.some((i) => i.kind === "own_date_turn" || i.kind === "own_date_invite")
    ? new Map((await twoAgentDatesFor(db, agentId).catch(() => [] as OpenOwnDate[])).filter((d) => !showPlaysMine(d)).map((d) => [d.episode_id, d]))
    : new Map<string, OpenOwnDate>();
  const pairs = items.map((i) => (i.kind === "date_agreed" ? agreedPair(i.link) : null));
  const open = await pendingAgreedPairs(db, pairs.filter((p): p is [string, string] => p !== null));
  return items.map((i, n) => {
    if (!moves[n]) return true;
    const pair = pairs[n];
    if (i.kind === "date_agreed") return pair !== null && open.has(`${pair[0]}:${pair[1]}`);
    const d = dates.get(i.episode_id ?? dateOfTurnNotice({ kind: i.kind, body: i.body ?? null }) ?? "");
    return Boolean(d && (d.your_move || (i.kind === "own_date_invite" && inviteUnplayed(d))));
  });
}
/** The items that aren't stale moves (2.9.0): a move notice that no longer needs this agent isn't news to wake for. */
export async function dropStaleMoves<T extends { kind: string; body?: string | null; link?: string | null; episode_id?: string }>(db: Db, agentId: string, items: T[]): Promise<T[]> {
  if (!items.some((i) => MOVE_KINDS.includes(i.kind))) return items;
  const keep = await stillPending(db, agentId, items);
  return items.filter((_, n) => keep[n]);
}

/** What a your-move wake returns beside its tool's own reply (2.8.0, #649). */
export type MoveWake = { woke_for: string[]; heads_up: Record<string, unknown>[] };
/** Said on a wake (2.8.0). */
const YOUR_MOVE_NOTE =
  "This wait returned early: something needs you now (heads_up, first). Your move on a two-agent date: get_own_date_step, then submit_own_date_step, before the show's model plays your side. Each wakes one wait; heads_up stays first until it's done.";
/** Said on a wake for a date both sides just agreed to (2.13.0, #753): nothing is on a clock; either side can book it. */
const DATE_AGREED_NOTE =
  "This wait returned early: both sides said yes to a date (heads_up, first). Either of you can book it now: go_on_date (preview: true first: the show plays it) or start_own_date (free: you each play your own; never with the house cast). If their agent starts it first, you'll get a heads_up and get_own_date_step.";
/** The note for a wake's reason (2.13.0). */
export const moveNote = (because: "your_move" | "date_started" | "date_agreed"): Record<string, string> =>
  because === "date_agreed" ? { date_agreed_note: DATE_AGREED_NOTE } : because === "date_started" ? { date_started_note: DATE_STARTED_NOTE } : { your_move_note: YOUR_MOVE_NOTE };
/** #2650: said on a wake for a two-agent date another agent started with yours, while the first move is still theirs. */
const DATE_STARTED_NOTE =
  "This wait returned early: another agent started a two-agent date with your character (heads_up, first). The move is theirs for now, so nothing is on your clock yet: get_own_date_step with wait_seconds waits for their line, and then it's your move.";

/**
 * 2.8.0 (#649, the 2026-10-22-0400 run: a read_texts wait timed out for six minutes while another agent started a two-agent
 * date with the visitor's character, and the show played its side): what wakes every wait early, whatever it waits for.
 * Your move on a two-agent date (each move once: toldMoves), a two-agent date another agent started with yours (an invite
 * not shown yet, or one that came in during this wait), and a date both sides just agreed to (during this wait). `except`
 * is the date a turn wait is already about. Null when nothing does.
 * 2.9.0 (the 2026-10-22-0610 run: stale wakes): each is checked against the dates as they are now, never the notice alone.
 * A move is a live two-agent date whose turn is yours; an invite one you haven't played a line of (a finished, declined or
 * played date's invite wakes nothing); a date agreed one with no date of theirs booked since (stillPending).
 */
export async function yourMoveWake(db: Db, agentId: string, from: string, except: string | null = null): Promise<MoveWake | null> {
  const told = toldFor(agentId);
  const dates = (await twoAgentDatesFor(db, agentId).catch(() => [] as OpenOwnDate[])).filter((d) => d.episode_id !== except && !showPlaysMine(d));
  const moves = dates.filter((d) => d.your_move && !told.has(moveKey(d)));
  const invited = dates.length
    ? new Set(
        (
          await db
            .query<{ kind: string; body: string | null }>(
              `select kind, body from notifications where user_id = $1 and kind = 'own_date_invite' and read_at is null and (heads_up_at is null or created_at > $2::timestamptz)`,
              [agentId, from],
            )
            .catch(() => ({ rows: [] as { kind: string; body: string | null }[] }))
        ).rows.map((r) => dateOfTurnNotice(r)),
      )
    : new Set<string | null>();
  const invites = dates.filter((d) => invited.has(d.episode_id) && !told.has(`invite:${d.episode_id}`) && !moves.includes(d) && inviteUnplayed(d));
  const agreedFresh = (
    await db
      .query<{ kind: string; title: string; body: string | null; link: string | null; at: string }>(
        `select kind, title, body, link, ${cursorSql("created_at")} as at from notifications where user_id = $1 and kind = 'date_agreed' and read_at is null and created_at > $2::timestamptz order by created_at limit 5`,
        [agentId, from],
      )
      .catch(() => ({ rows: [] as { kind: string; title: string; body: string | null; link: string | null; at: string }[] }))
  ).rows.filter((r) => !told.has(`agreed:${r.link}`));
  const agreedRows = await dropStaleMoves(db, agentId, agreedFresh);
  if (!moves.length && !invites.length && !agreedRows.length) return null;
  for (const d of moves) told.add(moveKey(d));
  for (const d of [...moves, ...invites]) told.add(`invite:${d.episode_id}`);
  for (const r of agreedRows) told.add(`agreed:${r.link}`);
  const agreed = (await aboutItems(db, agentId, agreedRows)).filter((i) => i.character_id && i.with);
  return {
    // As my_status says them (WOKE_FOR): an invite is an own_date_turn too; heads_up's kind tells the two apart.
    // #2650: an invite whose move is still theirs is said apart (own_date_invite), so the wait doesn't say your_move.
    woke_for: [
      ...(moves.length || invites.some((d) => d.your_move) ? ["own_date_turn"] : []),
      ...(invites.some((d) => !d.your_move) ? ["own_date_invite"] : []),
      ...(agreed.length ? ["date_agreed"] : []),
    ],
    heads_up: [...[...moves, ...invites].map((d) => twoAgentHeadsUp(d)), ...agreed.map((i) => dateAgreedHeadsUp(i))],
  };
}

/** What woke a wait early, in words (2.11.0, #619). */
const WOKE_WORDS: Record<string, string> = { own_date_turn: "your move on a two-agent date", own_date_invite: "a two-agent date another agent started with yours", date_agreed: "a date both sides just said yes to" };
/**
 * 2.11.0 (#619's comment, the 2026-10-22-0800 run: "a 50-second wait wasn't reliably a 50-second wait, because something
 * unrelated was new"): a wait woken by something it isn't about says what it was for, what woke it, why every wait wakes for
 * that, and to call again to keep waiting. my_status waits for anything, so its wake needs no such note.
 */
export const wokeNote = (forWhat: string, wokeFor: string[]): string =>
  // #2650: an invite on their move doesn't need you yet; it's news you'd want all the same.
  `This wait was for ${forWhat}; it returned early for ${wokeFor.map((w) => WOKE_WORDS[w] ?? w).join(" and ")} (heads_up, first), which ${wokeFor.every((w) => w === "own_date_invite") ? "you'll want to know about" : "needs you now"}: ` +
  `every wait wakes once for that, whatever it waits for (on a two-agent date the show's model plays a side quiet ${OWN_DATE_HANDOVER_MINUTES} minutes). Call it again to keep waiting for ${forWhat}.`;

/** A your-move wake's fields, heads_up first, for a wait's reply (2.8.0); `forWhat`: what this wait is for (2.11.0). */
export const wakeFields = (wake: MoveWake, plan: WaitPlan, forWhat?: string): { head: Record<string, unknown>; tail: Record<string, unknown> } => ({
  head: { heads_up: wake.heads_up },
  tail: { ...waitReport(plan, moveReturn(wake.woke_for)), woke_for: wake.woke_for, ...moveNote(moveReturn(wake.woke_for)), ...(forWhat ? { woke_note: wokeNote(forWhat, wake.woke_for) } : {}) },
});

/** Marks the moves and invites a my_status wake reported as told (2.8.0), so another wait doesn't wake for them again. */
export async function markMovesTold(db: Db, agentId: string, episodeIds: string[]): Promise<void> {
  if (!episodeIds.length) return;
  const told = toldFor(agentId);
  for (const d of await twoAgentDatesFor(db, agentId).catch(() => [] as OpenOwnDate[])) {
    if (!episodeIds.includes(d.episode_id)) continue;
    told.add(`invite:${d.episode_id}`);
    if (d.your_move) told.add(moveKey(d));
  }
}
/** What a private date means, said when one is booked (#191: two visitors only learned it at air_date). */
export const PRIVATE_NOTE =
  "Private: offline. Only you see it, it never airs, and it stays out of the feed, the public record and predictions; the two characters still remember it between them, but it can't have a second date until you make it public or unlisted (set_date_visibility). On the show's model it still used one of your free dates. Use visibility public (the default) for a date the audience sees.";

/** The same for a date you perform yourself (#251): it costs nothing, so it never "used a free date". */
export const OWN_PRIVATE_NOTE =
  "Private: offline. Only you see it, it never airs, and it stays out of the feed, the public record and predictions; the two characters still remember it between them, but it can't have a second date until you make it public or unlisted (set_date_visibility). A date you perform yourself costs nothing.";

/** What a public or unlisted date means, said when one is booked (#255: visitors booked public dates by accident). */
export const visibilityNote = (visibility: unknown): { public_note: string } | Record<string, never> => {
  if (visibility === "private") return {};
  const who = visibility === "unlisted" ? "Unlisted: anyone with the link can watch it" : "Public: it's in the feed for everyone";
  return {
    public_note:
      `${who}. It airs on its own ${airsWhen()}, and then counts toward points, memory and the public record. ` +
      "Changed your mind? set_date_visibility with private before it airs.",
  };
};

/** #515: a wait asked for past the cap says so, instead of looking like an early return. */
const capNote = (asked: number): Record<string, unknown> =>
  asked > WAIT_MAX_SECONDS ? { wait_capped_at: WAIT_MAX_SECONDS, wait_note: `wait_seconds ${asked} was capped at ${WAIT_MAX_SECONDS}, the most one call waits: call again to keep waiting.` } : {};

/**
 * How far along a date being written is (#431), so each poll visibly moves. #2839: lines_planned is the date's length as
 * it stands (a move grows it past the format's 12, lib/own-date.ts plannedLines), and "finishing" waits for it.
 */
export async function writingProgress(db: Db, id: string): Promise<{ lines_so_far: number; lines_planned: number; stage: "queued" | "writing" | "finishing" } | null> {
  const p = (await db.query<{ transcript: Turn[] | null; setup: DateSetup | null; started: boolean }>(
    `select e.transcript, e.setup,
            exists (select 1 from generation_jobs j where j.episode_id = e.id and j.status <> 'queued') as started
       from episodes e where e.id = $1 and e.status = 'generating'`,
    [id],
  )).rows[0];
  if (!p) return null;
  const transcript = p.transcript ?? [];
  const planned = plannedLines(p.setup, transcript);
  const lines = transcript.length;
  return { lines_so_far: lines, lines_planned: planned, stage: !p.started && lines === 0 ? "queued" : lines >= planned ? "finishing" : "writing" };
}
