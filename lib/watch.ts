/**
 * Watch parties (M8): a synchronized "date room" over one pre-generated episode.
 *
 * The feature brief's Model A — "spectator mode". The audience reacts with emojis, chats, predicts the
 * ending and votes on a chemistry verdict, but it NEVER steers the characters: the deterministic engine
 * (lib/engine.ts) already decided the outcome when the episode was built. This file owns the room's
 * clock, its content gating by phase, the live tallies and the chat moderation. There is no realtime
 * server: the phase is a pure function of the shared clock, so every viewer sees the same beat, and the
 * client just polls `syncRoom` for presence and fresh tallies.
 *
 * Two kinds of room (lib/rules.ts WATCH_PARTY_KINDS):
 *  - premiere: a creator airs their own OC's date at a set time (host_id set, starts_at the premiere).
 *  - template: an always-on house-vs-house date; starts_at is null until the first viewer joins, then it
 *    plays on one shared clock — "join and the date starts" — so there is always something to drop into.
 */
import { fileDates, seasonAtSql, seasonKeysOn } from "./show-seasons";
import { isInsider, showCrowd } from "./crowd-threshold";
import { filmedSql, offShowDateSql, savedVisibilitySql } from "./brought";
import { dateKeptToOwner, refuseIf } from "./brought-gate";
import type { Db } from "./db";
import { mayOpenDateSql } from "./date-access";
import { dateNumberSql } from "./date-number";
import { unmarked } from "./date-turn";
import { decideTraced, seedFrom } from "./engine";
import { introductionFor, type Introduction } from "./social/introductions";
import { trackDateQuality } from "./analytics";
import { trackEpisodeCostKept, trackKept } from "./ops-log";
import { failureReason } from "./jobs";
import { houseRoomTextsOn, isAfterglowEnabled } from "./afterglow";
import { firstPickOn, leadAndSuitors, showCastIds, suitorInTurn } from "./season-cast";
import type { BoxScore, CharacterRef, DateSetup } from "./game";
import { SHOW_ID } from "./show-id";
import { portraitForSql, portraitPathSql } from "./portrait-sql";
import { shotsJsonSql, shotUrlsOf } from "./show-shots-sql";
import { claimPaidDate } from "./limits";
import { getDirectorModel, getModel, paidDefaultOn } from "./model";
import { marqueeNarrationOn, showNarrationOn } from "./marquee-narration-switch";
import { soft } from "./soft";
import { suitorDue } from "./suitor-due";
import { narrateForSave, showNarrator, type NarrationRecord } from "./narrate-date";
import { generateDate } from "./pipeline";
import { claimNightPlan, datePlanAtNightOn, lobbyPlanOn, planIfFits } from "./night-plans";
import { lopsidedEnding, producerSwayOn, recentHouseDates, swayAvoidVenues, swayPick, SWAY_CANDIDATES, type Previewed } from "./casting-sway";
import { beatFor } from "./producer";
import { arcDate, arcsOn } from "./story-arcs";
import type { BuiltDate } from "./simulation";
import type { EngineTrace, Outcome } from "./engine";
import { ensureHotTakes } from "./hot-takes";
import { recordSlips } from "./cast-secrets";
import { DEFAULT_FORMAT, formatContextOf, type FormatId } from "./formats";
import { twistOf, type SeasonFormatDef } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { seasonIdOf, seasonWindow } from "./season-window";
import { getProfileName } from "./people";
import {
  DATE_ACTS,
  DRAMA_QUESTION_LABELS,
  dramaAnswerLabel,
  endingLabel,
  REPORT_HIDE_THRESHOLD,
  WATCH_AUDIENCE_PROMPTS,
  WATCH_CHAOS_OPTIONS,
  WATCH_CHEMISTRY_OPTIONS,
  WATCH_CHAT_LIMIT,
  chaosChange,
  WATCH_DECISION_INDEX,
  WATCH_FIRST_LINE_AT,
  WATCH_MESSAGE_MAX,
  WATCH_PHASE_INDEX,
  WATCH_PHASES,
  WATCH_POLL_SECONDS,
  WATCH_PRESENCE_WINDOW_SECONDS,
  WATCH_RATE_MAX,
  WATCH_RATE_WINDOW_SECONDS,
  WATCH_REACTIONS,
  WATCH_SCENE_AT_PHASE,
  WATCH_SLOW_MODE_SECONDS,
  producerEvent,
  type DramaAnswer,
  type DramaQuestion,
  type Ending,
  type ProducerId,
  type WatchPhaseId,
  type WatchPoll,
} from "./rules";
import { PUBLIC_ONLY } from "./relationships";
import { forgetEndingsLately } from "./endings-lately";
import { overnightClose, overnightDatesOn } from "./overnight-shared";
import { refreshAndAnnounce } from "./relationship-events";
import { buildDate, chaosReplay, DEFAULT_DATE_REQUEST, rememberDate, type CharacterForDate, type DateRequest } from "./simulation";
import { updateCharacterMemory } from "./memory";
import { afterAired } from "./story-state";
import { titleEpisodeOnAir } from "./episode-title";
import { mixerQuietUsers, notifyNightAired, siblingCharacters } from "./group-dates";
import { notifyOwnersAired, notifyPredictors } from "./air";
import { settleDareForEpisode } from "./dare-points";
import { ShowrunnerError, type CharacterSheet } from "./showrunner";
import { isConversationEnabled, type Turn } from "./conversation";
import type { DateRoleplay } from "./roleplays";
import { generationPaused, PAUSED_MESSAGE } from "./compute";
import { placeAt, venueName, type PlaceId, type VenueId } from "./venues";
import { soundsOf } from "./voice-side";

/** House-vs-house template episodes have no human creator: this fixed id never matches a real user's. */
export const SYSTEM_CREATOR_ID = "system";
/** SQL: an episode `e` that no second show made (lib/show-dates.ts). */
const OURS = `coalesce(e.made_for, '') in ('', '${SHOW_ID}')`;

/**
 * The genuineness index (lib/quality.ts) a template date must reach before it airs in the lobby without a
 * second take. The v1 prompts averaged 68 on today's metrics and the v2 pipeline about 86, so 75 catches the
 * dates that slipped back to the old tells.
 */
export const SHOWCASE_MIN_INDEX = 75;

const ACT2_INDEX = WATCH_PHASE_INDEX.act2;
const LAST_AT = WATCH_PHASES[WATCH_PHASES.length - 1].at;

/**
 * The window on the clock (seconds) in which each act's conversation plays out: act 0 during first
 * impressions, act 1 during the challenge, act 2 from the decision to the aftermath. The final-act turns
 * (steered to the ending) therefore only ever appear with the ending, never as a spoiler.
 */
const AT = (id: WatchPhaseId) => WATCH_PHASES[WATCH_PHASE_INDEX[id]].at;

/**
 * Each audience poll's voting window: it opens with a phase and stays open WATCH_POLL_SECONDS (rules.ts), and its
 * results show from `reveal` (a phase, or "close": the moment voting ends). The polls take turns, one per beat (the
 * question as the challenge starts, the curveball at the twist, chemistry at the verdict), so a viewer never has two
 * to answer at once and the floating vote card (WatchRoom.tsx VoteToast) shows one at a time. One source of truth for
 * the server gate (pollOpenAt) and the room state, so a poll is never "open" while the room already shows its results.
 */
const POLL_WINDOWS: Record<WatchPoll, { opens: WatchPhaseId; reveal: WatchPhaseId | "close" }> = {
  question: { opens: "act2", reveal: "close" },
  chaos: { opens: "twist", reveal: "decision" },
  chemistry: { opens: "verdict", reveal: "decision" },
};

/** Whether a poll is open, whether its results show, and (while open) the seconds left to vote. */
function pollWindow(poll: WatchPoll, clock: WatchClock): { open: boolean; show_results: boolean; closes_in: number | null } {
  const w = POLL_WINDOWS[poll];
  const opensAt = AT(w.opens);
  const closesAt = opensAt + WATCH_POLL_SECONDS;
  const open = clock.started && !clock.ended && clock.elapsed >= opensAt && clock.elapsed < closesAt;
  const revealAt = w.reveal === "close" ? closesAt : AT(w.reveal);
  return {
    open,
    show_results: clock.started && clock.elapsed >= revealAt,
    closes_in: open ? Math.max(0, closesAt - clock.elapsed) : null,
  };
}
const ACT_WINDOWS: [number, number][] = [
  [AT("act1"), AT("act2")],
  [AT("act2"), AT("twist")],
  [AT("decision"), AT("wrap")],
];

/**
 * When each turn goes live, in seconds from the start. Within its act the lines are spread evenly across the
 * act's window (the first lands as the act opens), so the room watches the date unfold line by line — the
 * way a live date reads — rather than a whole act appearing at once. A pure function of the transcript, so
 * every viewer sees the same line at the same moment with no realtime server.
 */
export function turnSchedule(transcript: Turn[]): number[] {
  const perAct = new Map<number, number[]>();
  transcript.forEach((t, i) => perAct.set(t.act, [...(perAct.get(t.act) ?? []), i]));
  const at: number[] = new Array(transcript.length).fill(Infinity);
  for (const [act, indices] of perAct) {
    const window = ACT_WINDOWS[act];
    if (!window) continue; // an act the room has no window for never airs
    const [start, end] = window;
    // A move in the final act (lib/moves.ts) can add a dozen lines: they run on past the aftermath's start, a few
    // seconds apart, rather than crowd its 45 seconds.
    const step = act === ACT_WINDOWS.length - 1 ? Math.max(FINAL_ACT_MIN_GAP, (end - start) / indices.length) : (end - start) / indices.length;
    indices.forEach((turnIndex, k) => (at[turnIndex] = Math.floor(start + k * step)));
  }
  // Never out of order: a line goes live no earlier than the one before it.
  for (let i = 1; i < at.length; i++) if (at[i] < at[i - 1]) at[i] = at[i - 1];
  return at;
}

/** The fewest seconds between two final-act lines in a watch room. */
const FINAL_ACT_MIN_GAP = 3;

/* ----------------------------------------- the clock ----------------------------------------- */

export type WatchClock = {
  started: boolean;
  /** Seconds since the start, clamped at 0; 0 while not started. */
  elapsed: number;
  phase: WatchPhaseId;
  phase_index: number;
  phase_label: string;
  /** True once the clock has run past the final phase: the room is a replay from here on. */
  ended: boolean;
  /**
   * Seconds until the first lines play, while the room is in its pre-show (a premiere set for later counts down
   * to its start plus the pre-show); null once the date is under way or before the clock has started. The room
   * ticks it down locally between syncs ("Starts in 0:23").
   */
  preshow_left: number | null;
};

/** Which phase a room is in at `now`, from when it started. A pure function of the clock. */
export function watchClock(startsAt: Date | string | null, now: Date = new Date()): WatchClock {
  if (!startsAt) {
    const first = WATCH_PHASES[0];
    return { started: false, elapsed: 0, phase: first.id, phase_index: 0, phase_label: first.label, ended: false, preshow_left: null };
  }
  const start = typeof startsAt === "string" ? new Date(startsAt) : startsAt;
  const elapsed = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 1000));
  let index = 0;
  for (let i = 0; i < WATCH_PHASES.length; i++) {
    if (elapsed >= WATCH_PHASES[i].at) index = i;
  }
  const phase = WATCH_PHASES[index];
  const firstLineIn = Math.ceil((start.getTime() + WATCH_FIRST_LINE_AT * 1000 - now.getTime()) / 1000);
  return {
    started: true,
    elapsed,
    phase: phase.id,
    phase_index: index,
    phase_label: phase.label,
    ended: elapsed >= LAST_AT,
    preshow_left: index === 0 ? Math.max(0, firstLineIn) : null,
  };
}

/* --------------------------------- deterministic guest handles --------------------------------- */

const HANDLE_ADJECTIVES = ["cosy", "chaotic", "hopeful", "feral", "soft", "sly", "giddy", "stoic", "tipsy", "earnest", "smug", "weepy"];
const HANDLE_NOUNS = ["shipper", "romantic", "skeptic", "gremlin", "oracle", "lurker", "critic", "softie", "menace", "sage", "goblin", "pigeon"];

/** A stable, friendly handle for an anonymous viewer, derived from their id (never the raw id). */
export function guestHandle(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  const adj = HANDLE_ADJECTIVES[h % HANDLE_ADJECTIVES.length];
  const noun = HANDLE_NOUNS[(h >> 5) % HANDLE_NOUNS.length];
  return `${adj}_${noun}${(h >> 9) % 100}`;
}

async function handleFor(db: Db, userId: string): Promise<string> {
  return (await getProfileName(db, userId)) ?? guestHandle(userId);
}

/* ------------------------------------- the room state shape ------------------------------------- */

export type WatchReactionTally = { emoji: string; label: string; count: number; mine: boolean };
export type WatchPollTally = {
  open: boolean;
  show_results: boolean;
  /** Seconds left to vote while the poll is open (for a live countdown); null otherwise. */
  closes_in: number | null;
  my_choice: string | null;
  total: number;
  options: { id: string; label: string; count: number }[];
  /** The option id with the most votes, once results show (ties resolve to the first listed option). */
  leading: string | null;
};
export type WatchMessage = { id: string; handle: string; body: string; at: string; mine: boolean };

export type RoomState = {
  id: string;
  kind: "premiere" | "template";
  episode_id: string;
  room_path: string;
  share_path: string;
  is_host: boolean;
  clock: WatchClock;
  watching: number;
  /** Whether to say "N watching" to this viewer (lib/crowd-threshold.ts: insiders from 1, strangers from CROWD_MIN). */
  show_watching: boolean;
  characters: [CharacterRef, CharacterRef];
  setting: string;
  /** Which date this is for the couple (lib/rules dateNumberOf), or null: on a third date the happy ending is "A fourth date". */
  date_number: number | null;
  venue: PlaceId | null;
  venue_name: string | null;
  /** Where the date is as of the lines shown so far: the venue, or where they've moved to (lib/moves.ts). */
  place: PlaceId | null;
  place_name: string | null;
  goals: { character_id: string; goal: string }[];
  /** The producer's act-2 situation, in the room's own words; shown from the challenge on (never a spoiler). */
  challenge: string | null;
  /** The act scenes unlocked so far: act1 → 1 scene, act2 → 2, decision → all 3. */
  acts: { act: string; scene: string }[];
  /** M9: the turn-by-turn conversation turns unlocked so far (empty for pre-M9 / template-less dates). */
  turns: Turn[];
  /**
   * Who speaks next while an act is still playing out, for a "typing…" bubble; null between acts and once
   * the date is over. Only the side (the turns strictly alternate), never the line, so it spoils nothing.
   */
  next_speaker: "a" | "b" | null;
  show_twist: boolean;
  twist: string | null;
  /** The ending, finale and best line are shown at the decision (and the episode is aired then). */
  show_ending: boolean;
  ending: Ending | null;
  ending_label: string | null;
  /** An overnight date's closing card (lib/overnight-shared.ts overnightClose), shown with the ending; null on any other date. */
  overnight_close: string | null;
  finale: string | null;
  best_line: string | null;
  drama_question: string | null;
  drama_answer: string | null;
  reactions: WatchReactionTally[];
  chemistry: WatchPollTally;
  question: WatchPollTally & { prompt: string | null };
  /**
   * The chaos button (fair interactive theatre): the audience votes a curveball at the twist. At
   * the decision, `timeline` is the deterministic, clearly-non-canon alternate the winning curveball would
   * have produced. Predictions resolve on the real `ending` above, so this never touches fairness.
   */
  chaos: WatchPollTally & {
    timeline: { label: string; ending: Ending; ending_label: string; box_score: BoxScore } | null;
  };
  predictions_open: boolean;
  my_prediction: Ending | null;
  revealed: boolean;
  messages: WatchMessage[];
  /** How many people this viewer has blocked in the chat (blockChatter): theirs to undo. */
  chat_blocked: number;
};

type RoomRow = {
  kind: "premiere" | "template";
  host_id: string | null;
  starts_at: Date | string | null;
  episode_id: string;
  setting: string;
  goals: string[];
  scenes: string[];
  twist: string;
  finale: string;
  ending: Ending;
  drama_question: DramaQuestion | null;
  drama_answer: DramaAnswer | null;
  best_line: string | null;
  setup: DateSetup | null;
  transcript: Turn[];
  revealed: boolean;
  a_id: string;
  a_name: string;
  a_house: boolean;
  a_hue: number | null;
  a_portrait: string | null;
  /** For the voice their lines are read aloud in (lib/voice-side.ts). */
  a_pronouns: string | null;
  a_look_gender: string | null;
  a_appearance: string | null;
  b_id: string;
  b_name: string;
  b_house: boolean;
  b_hue: number | null;
  b_portrait: string | null;
  /** For the voice their lines are read aloud in (lib/voice-side.ts). */
  b_pronouns: string | null;
  b_look_gender: string | null;
  b_appearance: string | null;
  a_private: boolean;
  b_private: boolean;
  /** Each one's show-kit faces as {shot: id} (lib/show-shots.ts), or null. */
  a_shots: Record<string, string> | null;
  b_shots: Record<string, string> | null;
  is_creator: boolean;
  /** Which date it is for the couple (lib/date-number.ts), or null for a first date. */
  date_number: number | null;
};

const ROOM_SELECT = `
  select w.kind, w.host_id, w.starts_at, e.id as episode_id, e.setting, e.goals, e.scenes, e.twist,
         e.finale, e.ending, e.drama_question, e.drama_answer, e.best_line, e.setup, e.transcript,
         e.revealed_at is not null as revealed,
         a.id as a_id, ${filmedSql("a", "name", "$2::text")} as a_name, a.is_house as a_house, a.avatar_hue as a_hue, ${portraitForSql("a", "$2::text")} as a_portrait,
         ${filmedSql("a", "pronouns", "$2::text")} as a_pronouns, a.extras #>> '{looks,gender}' as a_look_gender, a.appearance as a_appearance,
         b.id as b_id, ${filmedSql("b", "name", "$2::text")} as b_name, b.is_house as b_house, b.avatar_hue as b_hue, ${portraitForSql("b", "$2::text")} as b_portrait,
         ${filmedSql("b", "pronouns", "$2::text")} as b_pronouns, b.extras #>> '{looks,gender}' as b_look_gender, b.appearance as b_appearance,
         coalesce($2::text in (a.owner_id, b.owner_id), false) as is_creator,
         ${dateNumberSql("e")} as date_number,
         (a.visibility = 'private' and a.owner_id is distinct from $2::text) as a_private,
         (b.visibility = 'private' and b.owner_id is distinct from $2::text) as b_private,
         ${shotsJsonSql("a.id", "$2::text")} as a_shots, ${shotsJsonSql("b.id", "$2::text")} as b_shots
    from watch_parties w
    join episodes e on e.id = w.episode_id
    join characters a on a.id = e.character_a
    join characters b on b.id = e.character_b
   where w.id = $1`;

async function pollTally(
  db: Db,
  partyId: string,
  viewerId: string | null,
  poll: WatchPoll,
  options: readonly { id: string; label: string }[],
  window: { open: boolean; show_results: boolean; closes_in: number | null },
): Promise<WatchPollTally> {
  const { open, show_results: showResults, closes_in } = window;
  const { rows } = await db.query<{ choice: string; count: number }>(
    `select choice, count(*)::int as count from watch_poll_votes where party_id = $1 and poll = $2 group by choice`,
    [partyId, poll],
  );
  const counts = new Map(rows.map((r) => [r.choice, r.count]));
  const mine = viewerId
    ? (
        await db.query<{ choice: string }>(
          `select choice from watch_poll_votes where party_id = $1 and poll = $2 and user_id = $3`,
          [partyId, poll, viewerId],
        )
      ).rows[0]?.choice ?? null
    : null;
  const real = options.map((o) => ({ id: o.id, label: o.label, count: counts.get(o.id) ?? 0 }));
  const total = real.reduce((n, o) => n + o.count, 0);
  const leading = showResults && total > 0 ? real.reduce((a, b) => (b.count > a.count ? b : a)).id : null;
  // The split stays hidden until the results window (brief: "percentages are intentionally not shown"):
  // viewers see how many have voted, never how it's trending, so the decision can still surprise them.
  const visible = showResults ? real : real.map((o) => ({ ...o, count: 0 }));
  return { open, show_results: showResults, closes_in, my_choice: mine, total, options: visible, leading };
}

/** The read-only room state at `now`: the content unlocked so far, the live tallies and recent chat. */
export async function getRoomState(
  db: Db,
  partyId: string,
  viewerId: string | null,
  now: Date = new Date(),
): Promise<RoomState | null> {
  const row = (await db.query<RoomRow>(ROOM_SELECT, [partyId, viewerId])).rows[0];
  if (!row) return null;
  const clock = watchClock(row.starts_at, now);
  const idx = clock.phase_index;

  const [watching, insider] = await Promise.all([
    db
      .query<{ n: number }>(
        `select count(*)::int as n from watch_presence
          where party_id = $1 and last_seen > now() - ($2::int * interval '1 second')`,
        [partyId, WATCH_PRESENCE_WINDOW_SECONDS],
      )
      .then((r) => r.rows[0].n),
    isInsider(db, viewerId),
  ]);

  const reactionRows = (
    await db.query<{ emoji: string; count: number; mine: boolean }>(
      `select emoji, count(*)::int as count, bool_or(user_id = $2) as mine
         from watch_reactions where party_id = $1 group by emoji`,
      [partyId, viewerId],
    )
  ).rows;
  const reactionMap = new Map(reactionRows.map((r) => [r.emoji, r]));
  const reactions: WatchReactionTally[] = WATCH_REACTIONS.map((r) => ({
    emoji: r.emoji,
    label: r.label,
    count: reactionMap.get(r.emoji)?.count ?? 0,
    mine: reactionMap.get(r.emoji)?.mine ?? false,
  }));

  const chemistry = await pollTally(
    db,
    partyId,
    viewerId,
    "chemistry",
    WATCH_CHEMISTRY_OPTIONS,
    pollWindow("chemistry", clock),
  );
  const questionTally = await pollTally(
    db,
    partyId,
    viewerId,
    "question",
    WATCH_AUDIENCE_PROMPTS,
    pollWindow("question", clock),
  );
  const leadingPrompt = questionTally.leading
    ? WATCH_AUDIENCE_PROMPTS.find((p) => p.id === questionTally.leading)?.label ?? null
    : null;

  // The chaos button: votes open at the twist, the winner + its (non-canon) timeline reveal at the decision.
  const chaosTally = await pollTally(
    db,
    partyId,
    viewerId,
    "chaos",
    WATCH_CHAOS_OPTIONS,
    pollWindow("chaos", clock),
  );
  let chaosTimeline: RoomState["chaos"]["timeline"] = null;
  if (idx >= WATCH_DECISION_INDEX && chaosTally.leading) {
    const change = chaosChange(chaosTally.leading);
    const replay = change ? await chaosReplay(db, row.episode_id, change) : null;
    if (replay) {
      chaosTimeline = {
        label: WATCH_CHAOS_OPTIONS.find((o) => o.id === chaosTally.leading)?.label ?? "",
        ending: replay.alternate.ending,
        ending_label: endingLabel(replay.alternate.ending, row.date_number),
        box_score: replay.alternate.box_score,
      };
    }
  }

  const myPrediction = viewerId
    ? (
        await db.query<{ pick: Ending }>(`select pick from predictions where episode_id = $1 and user_id = $2`, [
          row.episode_id,
          viewerId,
        ])
      ).rows[0]?.pick ?? null
    : null;

  const [messageRows, chatBlocked] = await Promise.all([
    db
      .query<{ id: string; handle: string; body: string; created_at: Date | string; mine: boolean }>(
        `select id, handle, body, created_at, user_id = $2 as mine
           from watch_messages where party_id = $1 and not hidden
             and not exists (select 1 from watch_chat_blocks b where b.blocker_id = $2 and b.blocked_id = watch_messages.user_id)
           order by created_at desc, id desc limit $3`,
        [partyId, viewerId, WATCH_CHAT_LIMIT],
      )
      .then((r) => r.rows),
    viewerId
      ? db.query<{ n: number }>(`select count(*)::int as n from watch_chat_blocks where blocker_id = $1`, [viewerId]).then((r) => r.rows[0].n)
      : 0,
  ]);
  const messages: WatchMessage[] = messageRows
    .map((m) => ({ id: m.id, handle: m.handle, body: m.body, at: new Date(m.created_at).toISOString(), mine: m.mine }))
    .reverse();

  const showEnding = idx >= WATCH_DECISION_INDEX;
  const showTwist = idx >= WATCH_PHASE_INDEX.twist;
  // The act scenes unlocked so far (act1 → scene 0, act2 → scene 1, decision → scene 2).
  const acts: { act: string; scene: string }[] = [];
  for (const [phaseId, sceneIndex] of Object.entries(WATCH_SCENE_AT_PHASE) as [WatchPhaseId, number][]) {
    if (idx >= WATCH_PHASE_INDEX[phaseId] && row.scenes[sceneIndex]) {
      acts.push({ act: DATE_ACTS[sceneIndex] ?? `Act ${sceneIndex + 1}`, scene: row.scenes[sceneIndex] });
    }
  }
  // M9: the turn-by-turn conversation, unlocked on the same clock as the scenes (act 2 only at the decision).
  const transcript = (row.transcript ?? []) as Turn[];
  const schedule = turnSchedule(transcript);
  // Once the clock has run out the room is a replay: every line is in (a long final act may run past the aftermath).
  const shown = clock.ended ? transcript : transcript.filter((_, i) => clock.started && clock.elapsed >= schedule[i]);
  // Until it airs, no line is marked as the answer to the date's dealbreaker quiz.
  const turns = row.revealed ? shown : unmarked(shown, "a");
  // The next line is "being typed" only while its act's window is open (so a pause between acts stays quiet).
  const nextIndex = turns.length < transcript.length ? turns.length : -1;
  const nextWindow = nextIndex >= 0 ? ACT_WINDOWS[transcript[nextIndex].act] : undefined;
  const next_speaker =
    clock.started && !clock.ended && nextWindow && clock.elapsed >= nextWindow[0] && clock.elapsed < Math.max(nextWindow[1], schedule[nextIndex])
      ? transcript[nextIndex].side
      : null;

  const venue = row.setup?.venue ?? null;
  // Where they are now, from the lines shown so far only: a move later in the date isn't given away early.
  const place = placeAt(turns, venue);
  const challenge =
    idx >= ACT2_INDEX && row.setup ? capitalize(producerEvent(row.setup.producer).prompt) + "." : null;

  // Each one's show-kit faces (lib/show-shots.ts): the stage and the thread show the expression of the line.
  const shotsA = shotUrlsOf(row.a_shots);
  const shotsB = shotUrlsOf(row.b_shots);
  const characters: [CharacterRef, CharacterRef] = [
    { id: row.a_id, name: row.a_name, house: row.a_house, hue: row.a_hue, portrait: row.a_portrait, pronouns: row.a_pronouns ?? null, ...soundsOf(row.a_pronouns, row.a_look_gender, row.a_appearance), ...(row.a_private ? { private: true } : {}), ...(shotsA ? { shots: shotsA } : {}) },
    { id: row.b_id, name: row.b_name, house: row.b_house, hue: row.b_hue, portrait: row.b_portrait, pronouns: row.b_pronouns ?? null, ...soundsOf(row.b_pronouns, row.b_look_gender, row.b_appearance), ...(row.b_private ? { private: true } : {}), ...(shotsB ? { shots: shotsB } : {}) },
  ];
  const names: [string, string] = [row.a_name, row.b_name];

  return {
    id: partyId,
    kind: row.kind,
    episode_id: row.episode_id,
    room_path: `/watch/${partyId}`,
    share_path: `/watch/${partyId}`,
    is_host: viewerId !== null && row.host_id === viewerId,
    clock,
    watching,
    show_watching: showCrowd(watching, { insider }),
    characters,
    setting: row.setting,
    date_number: row.date_number,
    venue,
    venue_name: venue ? venueName(venue) : null,
    place,
    place_name: place ? venueName(place) : null,
    goals: [
      { character_id: row.a_id, goal: row.goals[0] },
      { character_id: row.b_id, goal: row.goals[1] },
    ],
    challenge,
    acts,
    turns,
    next_speaker,
    show_twist: showTwist,
    twist: showTwist ? row.twist : null,
    show_ending: showEnding,
    ending: showEnding ? row.ending : null,
    ending_label: showEnding ? endingLabel(row.ending, row.date_number) : null,
    overnight_close: showEnding && row.setup?.overnight === true && overnightDatesOn() ? overnightClose(row.ending) : null,
    finale: showEnding ? row.finale : null,
    best_line: showEnding ? row.best_line : null,
    drama_question: row.drama_question ? DRAMA_QUESTION_LABELS[row.drama_question] : null,
    drama_answer:
      showEnding && row.drama_question && row.drama_answer
        ? dramaAnswerLabel(row.drama_question, row.drama_answer, names)
        : null,
    reactions,
    chemistry,
    question: { ...questionTally, prompt: leadingPrompt },
    chaos: { ...chaosTally, timeline: chaosTimeline },
    predictions_open: clock.started && idx < WATCH_DECISION_INDEX && !row.revealed && !row.is_creator,
    my_prediction: myPrediction,
    revealed: row.revealed,
    messages,
    chat_blocked: chatBlocked,
  };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ---------------------------------------- the heartbeat ---------------------------------------- */

/**
 * The polling heartbeat: records the viewer as present, starts a template room on the first join that asks for it
 * ("join and the date starts"), and airs the finale the moment the clock passes the decision — so predictions
 * resolve into points at the room's climax, with no manual step and no cron. Returns the fresh room state. The
 * read path (getRoomState) never writes; every side effect lives here.
 *
 * `start` (default true, as every library caller expects): whether this join may start a waiting template room.
 * The room's page sends false for a cold visitor until they tap Start (the audit, 2026-11-11, 2.7: a page load by any
 * browser-looking crawler was starting house dates), and true from the lobby's Start button, for a viewer with
 * characters of their own, and after the tap.
 */
export async function syncRoom(
  db: Db,
  partyId: string,
  viewerId: string,
  now: Date = new Date(),
  { start = true }: { start?: boolean } = {},
): Promise<RoomState | null> {
  const exists = (await db.query<{ starts_at: Date | string | null; kind: string; episode_id: string }>(
    `select starts_at, kind, episode_id from watch_parties where id = $1`,
    [partyId],
  )).rows[0];
  if (!exists) return null;

  await db.query(
    `insert into watch_presence (party_id, user_id, last_seen) values ($1, $2, now())
     on conflict (party_id, user_id) do update set last_seen = now()`,
    [partyId, viewerId],
  );
  // A template starts the moment the first viewer who asks for it arrives.
  if (start && exists.kind === "template" && !exists.starts_at) {
    await db.query(
      `update watch_parties set starts_at = now() where id = $1 and kind = 'template' and starts_at is null`,
      [partyId],
    );
  }
  // Re-read the (possibly just-set) start, then air the finale if the clock has reached the decision.
  const startsAt = (await db.query<{ starts_at: Date | string | null }>(
    `select starts_at from watch_parties where id = $1`,
    [partyId],
  )).rows[0].starts_at;
  if (watchClock(startsAt, now).phase_index >= WATCH_DECISION_INDEX) {
    const aired = (
      await db.query<{ character_a: string; character_b: string }>(
        `update episodes set revealed_at = now()${seasonKeysOn() ? `, season_id = coalesce(episodes.season_id, ${seasonAtSql("now()", "episodes.show_id")})` : ""}
          where id = $1 and revealed_at is null
            and (select count(*) from reports r where r.episode_id = episodes.id) < $2
         returning character_a, character_b`,
        [exists.episode_id, REPORT_HIDE_THRESHOLD],
      )
    ).rows[0];
    // M14: the date just aired — recompute both characters' learned memory from their aired dates ($0).
    if (aired) {
      // Which show it was made for, if any (lib/show-seasons.ts). The hourly job files one this misses.
      if (seasonKeysOn()) await fileDates(db, { id: exists.episode_id }).catch(soft("watch: file date", 0));
      // #2600: the endings mix (lib/endings-lately.ts) counts it from the next read.
      forgetEndingsLately();
      // Its episode title (docs/show-style.md), best-effort and fire-and-forget (lib/episode-title.ts).
      void titleEpisodeOnAir(db, exists.episode_id).catch(() => {});
      await updateCharacterMemory(db, aired.character_a).catch(() => {});
      await updateCharacterMemory(db, aired.character_b).catch(() => {});
      // A double date's other table (lib/group-dates.ts): they met this couple too.
      for (const across of await siblingCharacters(db, exists.episode_id).catch(() => [])) await updateCharacterMemory(db, across).catch(() => {});
      // The story state (lib/story-state.ts): what each now thinks of the other, and what the cast saw air.
      await afterAired(db, exists.episode_id).catch(() => null);
      // The night's last date aired: ask its people who they liked (once a night).
      await notifyNightAired(db, exists.episode_id).catch(() => 0);
      // A mixer's house fillers (lib/mixer-fill.ts) hear nothing of the night: no step up, no aired.
      const quiet = await mixerQuietUsers(db, exists.episode_id).catch(() => [] as string[]);
      const toldStage = await refreshAndAnnounce(db, aired.character_a, aired.character_b, { episodeId: exists.episode_id, quiet }).catch(() => new Set<string>());
      await notifyPredictors(db, exists.episode_id).catch(() => {});
      // The night's dare, if one rode this date (lib/dare-points.ts): its winning voters score by the verdict, once.
      await settleDareForEpisode(db, exists.episode_id).catch(() => null);
      // #1032: its host and owners hear it premiered (not the viewer whose arrival aired it: they're watching it).
      await notifyOwnersAired(db, exists.episode_id, [viewerId, ...toldStage, ...quiet]).catch(() => {});
    }
  }
  return getRoomState(db, partyId, viewerId, now);
}

/* ------------------------------------------ the lobby ------------------------------------------ */

export type LobbyEntry = {
  id: string;
  kind: "premiere" | "template";
  room_path: string;
  title: string;
  characters: [CharacterRef, CharacterRef];
  phase_label: string;
  started: boolean;
  ended: boolean;
  watching: number;
  /**
   * What a visitor can do with the room right now: "live" (playing; join in), "ready" (an open room nobody has started:
   * the first one in starts it for everyone), "upcoming" (a premiere with a set start) or "replay" (it has ended).
   */
  status: "live" | "ready" | "upcoming" | "replay";
  /** When a premiere starts (or a started room started), ISO; null for an open room nobody has started. */
  starts_at: string | null;
  /** A second date: the first date it follows (lib/second-date.ts). */
  followup_of: string | null;
  /** Which date it is for the couple (2, 3, ...) when it follows another. */
  date_number: number | null;
  /** Where the date is (a venue id, lib/venues.ts): the picture across the top of a room still to start. */
  venue?: string | null;
};

/** Joinable rooms for the lobby: always-on templates first, then live and upcoming premieres. */
export async function listLobby(db: Db, now: Date = new Date(), limit = 24): Promise<LobbyEntry[]> {
  const { rows } = await db.query<{
    id: string;
    kind: "premiere" | "template";
    starts_at: Date | string | null;
    a_id: string;
    a_name: string;
    a_house: boolean;
    a_hue: number | null;
    a_portrait: string | null;
    b_id: string;
    b_name: string;
    b_house: boolean;
    b_hue: number | null;
    b_portrait: string | null;
    watching: number;
    followup_of: string | null;
    date_number: number | null;
    venue: string | null;
  }>(
    `select w.id, w.kind, w.starts_at, e.followup_of, (e.setup->>'date_number')::int as date_number, e.setup->>'venue' as venue,
            a.id as a_id, a.name as a_name, a.is_house as a_house, a.avatar_hue as a_hue, ${portraitPathSql("a")} as a_portrait,
            b.id as b_id, b.name as b_name, b.is_house as b_house, b.avatar_hue as b_hue, ${portraitPathSql("b")} as b_portrait,
            (select count(*) from watch_presence p
              where p.party_id = w.id and p.last_seen > now() - ($1::int * interval '1 second'))::int as watching
       from watch_parties w
       join episodes e on e.id = w.episode_id
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where (select count(*) from reports r where r.episode_id = e.id) < $2 and not ${offShowDateSql("e")}
        -- An always-on room is only worth opening if its date plays line by line; one whose conversation
        -- couldn't be produced stays reachable by link but isn't offered (the daily job backfills it).
        and (w.kind <> 'template' or jsonb_array_length(e.transcript) > 0)
        -- A second show's rooms are its own pages' to list (lib/show-dates.ts).
        and ${OURS}
        -- A house room nobody started before this season began is last season's: it isn't offered in this one.
        and not (w.kind = 'template' and w.starts_at is null and w.created_at < $6::timestamptz)
        -- A Botchelor season (lib/ceremony.ts): the house's rooms are the lead's dates, and no other pair's.
        and ($7::text is null or w.kind <> 'template' or $7::text in (e.character_a, e.character_b))
        -- Nor a date with a suitor already sent home that nobody has started (2026-12-08: Teo × Juniper was still on
        -- offer after she left at the first ceremony): their week is over.
        and not (w.kind = 'template' and w.starts_at is null and exists (
          select 1 from season_casts sc where sc.season_id = $8 and sc.source = 'suitor' and sc.withdrawn_at is not null
            and sc.character_id in (e.character_a, e.character_b)))
      -- A premiere still to come or playing (the Sunday premiere, lib/sunday-premiere.ts, or a creator's) first, so the
      -- always-on rooms never push it off the list.
      order by (w.kind = 'premiere' and w.starts_at is not null and w.starts_at > $4::timestamptz - ($5::int * interval '1 second')) desc,
               (w.kind = 'template') desc, w.created_at desc
      limit $3`,
    [WATCH_PRESENCE_WINDOW_SECONDS, REPORT_HIDE_THRESHOLD, limit, now.toISOString(), LAST_AT, seasonWindow(now).start.toISOString(), leadAndSuitors(now)?.lead ?? null, seasonIdOf(now)],
  );
  return rows.map((r) => {
    // A premiere whose start is still ahead is coming up, not playing: it starts for everyone at once.
    const ahead = r.kind === "premiere" && r.starts_at !== null && new Date(r.starts_at).getTime() > now.getTime() + 1000;
    const clock = ahead ? watchClock(null, now) : watchClock(r.starts_at, now);
    return {
      id: r.id,
      kind: r.kind,
      room_path: `/watch/${r.id}`,
      title: `${r.a_name} × ${r.b_name}`,
      characters: [
        { id: r.a_id, name: r.a_name, house: r.a_house, hue: r.a_hue, portrait: r.a_portrait },
        { id: r.b_id, name: r.b_name, house: r.b_house, hue: r.b_hue, portrait: r.b_portrait },
      ] as [CharacterRef, CharacterRef],
      phase_label: ahead ? "Coming up" : clock.started ? (clock.ended ? "Aftermath" : clock.phase_label) : "Tap in to start",
      started: clock.started,
      ended: clock.ended,
      watching: r.watching,
      status: !clock.started ? (r.kind === "template" ? "ready" : "upcoming") : clock.ended ? "replay" : "live",
      starts_at: r.starts_at ? new Date(r.starts_at).toISOString() : null,
      followup_of: r.followup_of,
      date_number: r.followup_of ? (r.date_number ?? 2) : null,
      venue: r.venue ?? null,
    };
  });
}

/**
 * How many private dates have been sent in the last week — a real, privacy-respecting aggregate (a bare
 * count, never a who or a what). Shown on the watch lobby as an honest "something you can't see is going on"
 * teaser: private dates never air publicly (lib/game.ts gates them), so this is the only trace they leave.
 * The PRD forbids fake counters, so this counts actual rows and the lobby hides the line when it's zero.
 */
export async function countRecentPrivateDates(db: Db, now: Date = new Date()): Promise<number> {
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from episodes e
      where e.visibility = 'private' and e.created_at >= $1 and e.creator_id <> $2 and not ${offShowDateSql("e")}`,
    [since, SYSTEM_CREATOR_ID],
  );
  return rows[0]?.n ?? 0;
}

/* --------------------------------------- creating rooms --------------------------------------- */

export type CreatePartyResult =
  | { ok: true; id: string; room_path: string }
  | { ok: false; status: number; error: string; message: string };

/**
 * A creator schedules a premiere of their own date. Host-only (the creator who asked for the date), one
 * room per episode. `startsAt` defaults to now, so "premiere" can mean "start it right away".
 */
export async function createPremiereParty(
  db: Db,
  episodeId: string,
  userId: string,
  startsAt: Date = new Date(),
): Promise<CreatePartyResult> {
  const episode = (
    await db.query<{ is_host: boolean; visibility: string }>(
      `select e.creator_id = $2 as is_host, e.visibility from episodes e where e.id = $1 and ${mayOpenDateSql("e", "$2")}`,
      [episodeId, userId],
    )
  ).rows[0];
  if (!episode) return { ok: false, status: 404, error: "episode_not_found", message: "No such episode." };
  if (!episode.is_host) {
    return {
      ok: false,
      status: 403,
      error: "not_host",
      message: "Only the creator who asked for this date can host its premiere.",
    };
  }
  // A watch party is a public viewing, so a private date can't host one; make it public or unlisted first.
  if (episode.visibility === "private") {
    return {
      ok: false,
      status: 409,
      error: "episode_private",
      message: "This date is private. Make it public or unlisted before hosting a watch party.",
    };
  }
  refuseIf(await dateKeptToOwner(db, episodeId, userId));
  const existing = (await db.query<{ id: string }>(`select id from watch_parties where episode_id = $1`, [episodeId]))
    .rows[0];
  if (existing) return { ok: true, id: existing.id, room_path: `/watch/${existing.id}` };

  const id = crypto.randomUUID();
  await db.query(
    `insert into watch_parties (id, episode_id, kind, host_id, starts_at) values ($1, $2, 'premiere', $3, $4)`,
    [id, episodeId, userId, startsAt.toISOString()],
  );
  return { ok: true, id, room_path: `/watch/${id}` };
}

type HouseRow = {
  id: string;
  name: string;
  age: number;
  bio: string;
  traits: string[];
  want: string;
  dealbreaker: string;
  is_house: boolean;
  appearance: string | null;
  avatar_hue: number | null;
  pronouns: string | null;
  voice: string | null;
};

const houseSheet = (c: HouseRow): CharacterSheet => ({
  name: c.name,
  age: c.age,
  bio: c.bio,
  traits: c.traits,
  want: c.want,
  dealbreaker: c.dealbreaker,
  house: c.is_house,
  appearance: c.appearance ?? undefined,
  pronouns: c.pronouns ?? undefined,
  voice: c.voice ?? undefined,
});

/**
 * Builds a house-vs-house episode and an always-on template room over it, using the normal engine +
 * one-model-call pipeline. No creator, no allowance (it is system content), no spectator gating: the
 * room's clock reveals it. Returns the new room's id, or null if either character is missing.
 *
 * Meant for the seed/demo path (scripts/seed.mjs) and tests; in production David pre-generates a handful
 * so the lobby is never empty. Refreshing them on a schedule is a deferred, spend-free follow-up.
 */
// The situation the viewers voted for (lib/situations.ts): the date plays it as a roleplay the show agreed to.
// `dare` (lib/dares.ts): the producers' note slipped to side A ONLY — it rides that side's private note
// (lib/simulation.ts), so the other side never sees it, and the engine's note_followed says if they went through.
// The season format's thumbs (lib/season-format.ts): this week's twist format and producer event, and the format's
// venue pool. Passed by refreshLobby only; left out, the date is built exactly as before.
export type TemplateOpts = {
  roleplay?: DateRoleplay | null;
  dare?: string | null;
  format?: FormatId;
  producer?: ProducerId;
  venuePool?: readonly VenueId[];
  /** A friend of both set it up (lib/social/introductions.ts, lobbyDeal): the date says so, and both actors know who. */
  introduction?: Introduction | null;
  /**
   * The producer's casting sway (lib/casting-sway.ts): venues a show-dealt venue skips (the latest house disasters'),
   * on top of the characters' own last two. Never read when the venue was chosen, agreed or is a one-venue pool.
   */
  avoidVenues?: readonly PlaceId[];
  /**
   * createTemplateParty only: the id the date is stored under when no plan written at night claims one (the casting
   * sway previewed the date under it, so the preview is the date). Left out, a fresh id.
   */
  episodeId?: string;
  /**
   * createTemplateParty only: a marquee date, the show's big night (the Sunday premiere's: pilot, weekly, finale;
   * lib/sunday-premiere.ts). While MARQUEE_NARRATION is on its lines are narrated for everyone who watches (between-lines
   * subtext, never the thoughts its 💭 already shows) and its story is written, both on the date's own model budget.
   */
  marquee?: boolean;
  /** createTemplateParty only: the second show it's made for (lib/show-dates.ts): filed as that show's, on the free models. */
  show?: string;
};

/**
 * A house date, built and decided, from its episode id: the two characters, the setup dealt from the id's seed and the
 * engine's decision. createTemplateParty's first half, on its own so the producer can build tomorrow's house date the
 * night before under a reserved id and write its plan (lib/night-plans.ts): the same id gives the same date. Null when
 * either character is missing. Writes nothing but a character's missing hot takes.
 */
export async function buildTemplateDate(
  db: Db,
  episodeId: string,
  aId: string,
  bId: string,
  opts: TemplateOpts = {},
): Promise<{ a: HouseRow; b: HouseRow; built: BuiltDate; decided: Outcome; trace: EngineTrace | null } | null> {
  return templateDate(db, episodeId, aId, bId, opts, true);
}

/**
 * The engine's decision for a house date before it is made (the casting sway, lib/casting-sway.ts): buildTemplateDate
 * under the same id with the same options, minus deriving missing hot takes (flavour the engine never reads, and the
 * only thing it writes), so the outcome is the one the real date will be decided with. Reads only; no model call.
 */
export async function previewTemplateDate(db: Db, episodeId: string, aId: string, bId: string, opts: TemplateOpts = {}): Promise<{ decided: Outcome; trace: EngineTrace | null; version: number | null } | null> {
  const date = await templateDate(db, episodeId, aId, bId, opts, false);
  return date ? { decided: date.decided, trace: date.trace, version: date.built.setup.engine_version ?? null } : null;
}

async function templateDate(
  db: Db,
  episodeId: string,
  aId: string,
  bId: string,
  opts: TemplateOpts,
  hotTakes: boolean,
): Promise<{ a: HouseRow; b: HouseRow; built: BuiltDate; decided: Outcome; trace: EngineTrace | null } | null> {
  const rows = (
    await db.query<HouseRow>(
      `select id, name, age, bio, traits, want, dealbreaker, is_house, appearance, avatar_hue, pronouns, voice
         from characters where id = any($1)`,
      [[aId, bId]],
    )
  ).rows;
  const a = rows.find((r) => r.id === aId);
  const b = rows.find((r) => r.id === bId);
  if (!a || !b) return null;
  const forDate = (c: HouseRow): CharacterForDate => ({ id: c.id, sheet: houseSheet(c) });
  // Hot takes for a character with none yet, derived once on the free model (lib/hot-takes.ts). Never fails the room.
  if (hotTakes) await ensureHotTakes(db, [a.id, b.id], getModel("minimal", false)).catch(() => {});
  // A house room has no owner: its characters bring in only their public history together.
  // The season format's thumbs are cosmetic framing like any format (lib/formats.ts): the engine never reads them.
  // The dare (lib/dares.ts) rides side A's private note; both can apply to one night.
  const req: DateRequest = {
    ...DEFAULT_DATE_REQUEST,
    ...(opts.format ? { format: opts.format } : {}),
    ...(opts.dare ? { note: opts.dare } : {}),
  };
  const built = await buildDate(db, episodeId, forDate(a), forDate(b), req, undefined, undefined, {
    creatorId: PUBLIC_ONLY,
    roleplay: opts.roleplay ?? null,
    venuePool: opts.venuePool ?? null,
    crossings: "deal",
    ...(opts.avoidVenues?.length ? { alsoAvoidVenues: opts.avoidVenues } : {}),
    producerPick: opts.producer ?? null,
    introduction: opts.introduction ? { ...(opts.introduction.a === aId ? opts.introduction.lines : { a: opts.introduction.lines.b, b: opts.introduction.lines.a }), by: opts.introduction.byName } : null,
  });
  // How it came about (data plan Tier 2): the show set it up for the lobby, or a friend of both did.
  built.setup.met_via = opts.introduction ? "introduced" : "show";
  if (opts.introduction) built.setup.introduced_by = opts.introduction.by;
  const { outcome: decided, trace } = decideTraced(built.input, built.seed, built.setup.engine_version);
  return { a, b, built, decided, trace };
}

export async function createTemplateParty(db: Db, aId: string, bId: string, opts: TemplateOpts = {}): Promise<CreatePartyResult | null> {
  if (generationPaused()) return { ok: false, status: 503, error: "generation_paused", message: PAUSED_MESSAGE };
  // The plan written at night (lib/night-plans.ts): when the producer planned this pair's house date for today, the
  // date takes the id reserved for it, so it is the date the plan was written for. Its fit is checked once it's decided.
  const night = opts.show ? null : await claimNightPlan(db, aId, bId).catch(() => null);
  const episodeId = night?.episode_id ?? opts.episodeId ?? crypto.randomUUID();
  const date = await buildTemplateDate(db, episodeId, aId, bId, opts);
  if (!date) return null;
  const { a, b, built, decided, trace } = date;
  // No format calls the director in front of line 1 (DATE_PLAN_AT_NIGHT): the stored plan if it fits, else the rules.
  const plan = datePlanAtNightOn() ? ((await planIfFits(db, night, built, decided).catch(() => null)) ?? ("rules" as const)) : undefined;
  // The shared pipeline (lib/pipeline.ts): the recap, plus the turn-by-turn conversation so template rooms
  // play the date line by line too. Pre-generated system content; the conversation is best-effort and gated
  // off in tests. The morning-after texts too (HOUSE_ROOM_TEXTS): a house couple's are for anyone once the date airs.
  const t0 = Date.now();
  // Template rooms share the paid default's daily cap with everyone's dates (lib/limits.ts).
  const paid = paidDefaultOn() && !opts.show ? await claimPaidDate(db) : false;
  const take = () =>
    generateDate({ actor: getModel(undefined, paid), director: getDirectorModel(process.env, undefined, paid) }, built, decided, {
      formatId: built.setup.format ?? DEFAULT_FORMAT,
      formatCtx: formatContextOf(built),
      conversation: isConversationEnabled(),
      afterglow: isAfterglowEnabled() && houseRoomTextsOn(),
      // Template rooms have no owner, so a reflection would never be shown; skip it to spare the lobby's quota.
      reflection: false,
      ...(plan ? { plan } : {}),
    });
  let gen;
  try {
    gen = await take();
  } catch (err) {
    if (err instanceof ShowrunnerError) return { ok: false, status: 502, error: "showrunner_unavailable", message: "No model produced a valid template date." };
    throw err;
  }
  if (gen.conversationError) {
    trackKept("conversation_failed", { episode_id: episodeId, where: "template", reason: failureReason(gen.conversationError) });
  }
  // The lobby is the show's shop window: a conversation that scores under the showcase bar gets one more take
  // (the same engine outcome, so nothing that's predicted changes) and the better take airs. Free metrics only.
  let retaken = false;
  if (gen.quality && gen.quality.index < SHOWCASE_MIN_INDEX) {
    const retake = await take().catch(() => null);
    if (retake?.quality && retake.quality.index > gen.quality.index) {
      gen = retake;
      retaken = true;
    }
  }
  if (gen.quality) trackDateQuality(episodeId, retaken ? "template_retake" : "template", gen.plan?.source ?? null, gen.quality);
  trackEpisodeCostKept({
    episode_id: episodeId,
    where: retaken ? "template_retake" : "template",
    model: "free",
    model_calls: gen.modelCalls,
    ms: Date.now() - t0,
    transcript_turns: gen.transcript.length,
    usage: gen.usage,
  });
  const { draft } = gen;
  let transcript = gen.transcript;
  // The take that airs is narrated before it's saved (David, 2026-12-10: "Why is our main show not have narrator
  // text?"): a marquee date (opts.marquee, MARQUEE_NARRATION) on the frontier with its thinking off when this date had a
  // paid slot (no second slot is claimed), and every other show date (SHOW_NARRATION) on the free director, so the
  // show's daily dates cost nothing more. The prose stays outside their heads when the lines carry thoughts (each shows
  // as a 💭). Never fails the date: a line without prose is a script line.
  const marquee = opts.marquee === true;
  const narrateIt = transcript.length > 0 && (marquee ? marqueeNarrationOn() : showNarrationOn());
  const narrator = narrateIt ? (marquee && paid ? showNarrator() : getDirectorModel(process.env, undefined, false)) : null;
  let narration: NarrationRecord | null = null;
  if (narrator) {
    const done = await narrateForSave(narrator, transcript, built.characters, built.setup.venue, marquee ? "marquee date: narration" : "show date: narration", { outside: Boolean(gen.inner) });
    transcript = done.turns;
    narration = done.record;
    if ("beats" in narration && narration.beats > 0) built.setup.style = "narrated";
  }
  // turn_meta (episodes.turn_meta), line for line with the transcript: a template room's lines are all the show's.
  const at = new Date().toISOString();

  await db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending,
                           drama_question, drama_answer, seed, box_score, sides, best_line, confessionals, setup, transcript, generated_with, engine_trace,
                           turn_meta, inner_life, afterglow, made_for, visibility)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb, $16, $17::jsonb, $18::jsonb, $19::jsonb, $20::jsonb, $21::jsonb,
             $22::jsonb, $23::jsonb, $24::jsonb, $25, ${savedVisibilitySql("'public'", "$3", "$4")})`,
    [
      episodeId,
      SYSTEM_CREATOR_ID,
      a.id,
      b.id,
      draft.setting,
      JSON.stringify(draft.goals),
      JSON.stringify(draft.scenes),
      draft.twist,
      draft.finale,
      decided.ending,
      decided.drama_question,
      decided.drama_answer,
      built.seed,
      JSON.stringify(decided.variables),
      JSON.stringify(decided.sides),
      draft.best_line,
      JSON.stringify(draft.confessionals),
      JSON.stringify(built.setup),
      JSON.stringify(transcript),
      // Which plan it played from, like a booked date's (lib/jobs.ts): "producer" | "rules", or "director" with the switch off.
      // A marquee date's narration, as a booked narrated date keeps it (docs/writing-styles.md reads its cost there).
      JSON.stringify({ ...gen.generatedWith, plan: gen.plan?.source ?? null, turn: gen.plan?.turn?.kind ?? null, ...(gen.plan?.interruption ? { interruption: gen.plan.interruption.kind } : {}), ...(gen.plan?.errands ? { errands: [gen.plan.errands.a?.id ?? null, gen.plan.errands.b?.id ?? null] } : {}), ...(opts.marquee ? { marquee: true } : {}), ...(narration ? { narration } : {}) }),
      trace ? JSON.stringify(trace) : null,
      JSON.stringify(transcript.map(() => ({ at, by: "show" }))),
      // Living dates: the lines' private thoughts, shown once the room airs it (lib/inner-life.ts).
      gen.inner ? JSON.stringify(gen.inner) : null,
      // The morning after (lib/afterglow.ts), held like any date's until the room airs it. Empty with the switch off.
      JSON.stringify(gen.afterglow),
      opts.show ?? null,
    ],
  );
  if (gen.afterglowError) console.warn("[watch] morning-after texts cut short for", episodeId, `(kept ${gen.afterglow.length}):`, failureReason(gen.afterglowError));
  if (gen.slips.length) await recordSlips(db, episodeId, gen.slips).catch(() => {});
  await rememberDate(db, a.id, b.id).catch(() => {});
  // A marquee date's story, told once from its narrated lines and kept for everyone (lib/stories.ts houseStory): it
  // reads on the date's page once the lines are out. Best effort; the date is the same date without it.
  if (narrator && marquee) {
    const { houseStory } = await import("./stories");
    await houseStory(db, episodeId, { names: { a: a.name, b: b.name }, venue: built.setup.venue, setting: draft.setting || null, turns: transcript }, narrator).catch(soft("marquee date: story", false));
  }
  // M14: learned memory is recomputed when the room airs the date (below), not now — a template date is
  // unrevealed until its clock reaches the decision, and its arc is public, so counting it early would spoil.

  const id = crypto.randomUUID();
  await db.query(
    `insert into watch_parties (id, episode_id, kind, host_id, starts_at) values ($1, $2, 'template', null, null)`,
    [id, episodeId],
  );
  return { ok: true, id, room_path: `/watch/${id}` };
}

/* ---------------------------------- reactions, votes, chat ---------------------------------- */

/** Who the season's format owes a date (lib/show-week.ts weekOwed), best effort. Imported here: it reads modules that read this one. */
async function owedBy(db: Db, now: Date, def?: SeasonFormatDef) {
  return import("./show-week").then(async (m) => m.weekOwed(db, def ?? (await seasonFormatNow(db, now)), now)).catch(soft("the week's owed dates", null));
}

/** Open rooms the hourly job may add in one UTC day (each is one date on the model: about 5¢ on the paid default). */
export const FRESH_ROOMS_PER_DAY = 6;

/**
 * The daily lobby refresh (the "always-on" promise): once per UTC day, add a fresh house-vs-house room whose
 * date has a full conversation, so the lobby always has something to tap into and watch live. The pairing
 * is dealt from the day (two distinct free house characters), it is idempotent per day (a retried cron is a
 * no-op), and a pairing whose conversation fails gets one other try. Free model only, so $0 marginal cost.
 */
export async function refreshLobby(
  db: Db,
  now: Date = new Date(),
  // ensureFresh (the hourly job): keep one open room nobody has started yet, up to maxPerDay a UTC day, so the lobby
  // always has something to start live instead of only replays (an open room's clock starts with its first viewer).
  opts: { ensureFresh?: boolean; maxPerDay?: number } = {},
): Promise<{ created: string | null; reason?: string }> {
  if (generationPaused()) return { created: null, reason: "paused" };
  const day = now.toISOString().slice(0, 10);
  const today = await db.query<{ id: string; started: boolean }>(
    `select w.id, w.starts_at is not null as started from watch_parties w join episodes e on e.id = w.episode_id
      where w.kind = 'template' and w.created_at >= $1::timestamptz and jsonb_array_length(e.transcript) > 0 and ${OURS}`,
    // An explicit UTC midnight: a bare 'YYYY-MM-DD'::date is read in the database session's time zone, which
    // would make "today" depend on where the database runs.
    [`${day}T00:00:00Z`],
  );
  if (opts.ensureFresh) {
    // Only a room the lobby would offer counts (listLobby): not last season's, and on a Botchelor season the lead's.
    const fresh = await db.query(
      `select 1 from watch_parties w join episodes e on e.id = w.episode_id
        where w.kind = 'template' and w.starts_at is null and jsonb_array_length(e.transcript) > 0 and ${OURS}
          -- One whose date already aired on its own (lib/air.ts HOUSE_ROOM_AIR_HOURS) isn't a premiere any more.
          and e.revealed_at is null
          and (select count(*) from reports r where r.episode_id = e.id) < $1
          and w.created_at >= $2::timestamptz
          and ($3::text is null or $3::text in (e.character_a, e.character_b))
          -- A room with a suitor already sent home isn't offered (listLobby), so it doesn't count as ready either.
          and not exists (select 1 from season_casts sc where sc.season_id = $4 and sc.source = 'suitor' and sc.withdrawn_at is not null
            and sc.character_id in (e.character_a, e.character_b))
        limit 1`,
      [REPORT_HIDE_THRESHOLD, seasonWindow(now).start.toISOString(), leadAndSuitors(now)?.lead ?? null, seasonIdOf(now)],
    );
    // A room nobody has opened usually holds the next one back, but not with the show's night close and people still
    // owed a date before it (lib/show-week.ts): theirs are made anyway, within the day's limit.
    if (fresh.rows.length && !(await owedBy(db, now))?.pressing) return { created: null, reason: "fresh_room_ready" };
    if (today.rows.length >= (opts.maxPerDay ?? FRESH_ROOMS_PER_DAY)) return { created: null, reason: "daily_limit" };
  } else if (today.rows.length) {
    return { created: null, reason: "already_today" };
  }
  // Today's later rooms deal a different pairing from the first one.
  const round = today.rows.length;
  for (let attempt = 0; attempt < 2; attempt++) {
    const n = attempt + 2 * round;
    // The casting sway (lib/casting-sway.ts) previews the date under the id it will be stored under: the id the plan
    // written at night reserved, when that plan is for the pair the sway picks now; otherwise a fresh one, re-dealt.
    const planned = await lobbyPlanOn(db, day).catch(() => null);
    let episodeId = planned?.episode_id ?? crypto.randomUUID();
    let deal = await lobbyDeal(db, now, n, { episodeId });
    if (deal && planned && (deal.a !== planned.a_id || deal.b !== planned.b_id)) {
      episodeId = crypto.randomUUID();
      deal = await lobbyDeal(db, now, n, { episodeId });
    }
    if (!deal) continue;
    const result = await createTemplateParty(db, deal.a, deal.b, { ...deal.thumbs, episodeId });
    if (!result || !result.ok) continue;
    const { rows } = await db.query<{ n: number }>(
      `select jsonb_array_length(e.transcript)::int as n from watch_parties w join episodes e on e.id = w.episode_id where w.id = $1`,
      [result.id],
    );
    if ((rows[0]?.n ?? 0) > 0) return { created: result.id };
  }
  return { created: null, reason: "no_conversation" };
}

/** How many template rooms with a conversation were made on a UTC day: the round the day's next lobby room is dealt as. */
export async function templateRoomsOn(db: Db, day: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from watch_parties w join episodes e on e.id = w.episode_id
      where w.kind = 'template' and w.created_at >= $1::timestamptz and w.created_at < $1::timestamptz + interval '1 day' and jsonb_array_length(e.transcript) > 0 and ${OURS}`,
    [`${day}T00:00:00Z`],
  );
  return rows[0]?.n ?? 0;
}

/**
 * Who the lobby's room is for and with which thumbs, dealt from the day and the deal's number (attempt + 2 x the day's
 * round): refreshLobby's own deal, on its own so the producer can know tomorrow's house date the night before
 * (lib/night-plans.ts). Null when the cast is too small to deal from.
 */
export async function lobbyDeal(
  db: Db,
  now: Date,
  n: number,
  /**
   * The casting sway (lib/casting-sway.ts): the id the date will be stored under, so the plainly dealt pair can be swayed
   * by previewing each candidate's ending under it. Left out (or PRODUCER_SWAY=0), the dealt pair stands.
   */
  sway?: { episodeId: string; env?: Record<string, string | undefined> },
): Promise<{ a: string; b: string; thumbs: TemplateOpts } | null> {
  const day = now.toISOString().slice(0, 10);
  // Paired from this season's cast (lib/season-cast.ts): the house cast and the fan picks; the rest of the roster sits
  // the season out.
  const cast = showCastIds(now);
  // The season's format and this week's twist (lib/season-format.ts): a thumb on the house's own dates — the twist's
  // show format or producer event, the format's venue pool, and on newcomer week one side who joined this season.
  // A classic week with no twist passes nothing, and the date is built exactly as before.
  const def = await seasonFormatNow(db, now).catch(() => null);
  const twist = def ? twistOf(def, now) : null;
  // The casting sway's venue heuristic: a venue the show deals skips the latest house disasters' (made before the day).
  const avoid = await swayAvoidVenues(db, day, sway?.env).catch(() => []);
  const thumbs: TemplateOpts = {
    ...(twist?.format ? { format: twist.format } : {}),
    ...(twist?.producer ? { producer: twist.producer } : {}),
    ...(def?.venues ? { venuePool: def.venues } : {}),
    ...(avoid.length ? { avoidVenues: avoid } : {}),
  };
  // A Botchelor season (lib/ceremony.ts): the lead with the suitor whose turn it is, a later room the next suitor.
  // The suitor with the fewest dates with the lead this week (lib/suitor-due.ts), so every suitor dates the lead before
  // Sunday; the rotation (suitorInTurn) breaks ties, and its prize day stands.
  const courting = def?.lead ? await suitorDue(db, now, n).catch(soft("lobby: the suitor due", null)) ?? suitorInTurn(now, n) : null;
  if (courting) return { a: courting[0], b: courting[1], thumbs };
  // A Botchelor season whose lead and suitors aren't loaded yet (the season's first read), or with no suitor left: no
  // house date at all. Dealing from the classic cast here put two suitors on a date with each other (2026-12-01).
  if (def?.lead) return null;
  // Any other format: the day's first house date goes to the week's challenge winner and their pick, when there is
  // one (lib/season-cast.ts firstPickOn). The same number of dates as any day; only who is on the first changes.
  const prize = !def?.lead ? firstPickOn(day, cast) : null;
  if (prize && n === 0) return { a: prize[0], b: prize[1], thumbs };
  // A story arc's step (lib/story-arcs.ts) the producer staged for the day: the day's first house date after the prize is
  // the linked pair's, playing a roleplay of their setup. Its retry (an odd deal) is dealt like any other.
  if (!def?.lead && n === (prize ? 2 : 0) && arcsOn()) {
    const beat = await beatFor(db, day).catch(() => null);
    const date = beat?.arc ? arcDate(beat.arc, beat.who, cast) : null;
    if (date) return { a: date.a, b: date.b, thumbs: { ...thumbs, roleplay: date.roleplay } };
  }
  if (cast.length < 2) return null;
  // The show's night is close and somebody on the cast has had no date (lib/show-week.ts): this one is theirs, with
  // another who's owed one when there is.
  const week = def ? await owedBy(db, now, def) : null;
  if (week?.pressing) {
    const a = week.owed[(n % 2) % week.owed.length];
    const b = week.order.find((id) => id !== a && cast.includes(id));
    if (cast.includes(a) && b) return { a, b, thumbs };
  }
  const fresh =
    twist?.pairing === "newcomer"
      ? (await db.query<{ character_id: string }>(`select character_id from season_casts where season_id = $1 and source in ('new', 'fan')`, [seasonIdOf(now)])).rows
          .map((r) => r.character_id)
          .filter((id) => cast.includes(id))
      : [];
  // Some deals the show sets up two of the cast who share a friend (lib/social/introductions.ts); not on newcomer week,
  // whose pairing is its own. Without such a pair, or on the other deals, it's dealt as before.
  const intro = fresh.length ? null : await introductionFor(db, cast, day, n).catch(() => null);
  if (intro) return { a: intro.a, b: intro.b, thumbs: { ...thumbs, introduction: intro } };
  // The plain deal. Candidate 0 is the deal as ever; the casting sway may prefer one of the others dealt the same way.
  const dealtAt = (k: number): [string, string] => {
    const extra = k ? ["sway", k] : [];
    const dealt = seedFrom("lobby-a", day, n, ...extra);
    const i = fresh.length ? cast.indexOf(fresh[dealt % fresh.length]) : dealt % cast.length;
    const j = (i + 1 + (seedFrom("lobby-b", day, n, ...extra) % (cast.length - 1))) % cast.length;
    return [cast[i], cast[j]];
  };
  const [a, b] = dealtAt(0);
  if (!sway || !producerSwayOn(sway.env)) return { a, b, thumbs };
  const pairs: [string, string][] = [];
  for (let k = 0; k < SWAY_CANDIDATES; k++) {
    const p = dealtAt(k);
    if (!pairs.some((q) => q[0] === p[0] && q[1] === p[1])) pairs.push(p);
  }
  const picked = await swayPair(db, now, sway.episodeId, pairs, thumbs).catch(() => 0);
  return { a: pairs[picked][0], b: pairs[picked][1], thumbs };
}

/**
 * The casting sway's pick among the plainly dealt pairs (lib/casting-sway.ts swayPick): each previewed under the date's
 * own id. 0 (the dealt pair) when the recent house endings are varied, so nothing is built at all then.
 */
async function swayPair(db: Db, now: Date, episodeId: string, pairs: readonly [string, string][], thumbs: TemplateOpts): Promise<number> {
  if (pairs.length < 2) return 0;
  const recent = (await recentHouseDates(db, now)).map((r) => r.ending);
  if (!lopsidedEnding(recent)) return 0;
  const previewed: Previewed[] = [];
  for (const [a, b] of pairs) {
    const p = await previewTemplateDate(db, episodeId, a, b, thumbs);
    // A pair that can't be built can't be picked: it previews as the very ending the mix leans on.
    previewed.push(p ? { ending: p.decided.ending, margin: p.decided.margin, version: p.version } : { ending: lopsidedEnding(recent)!, version: null });
  }
  return swayPick(previewed, recent);
}

/** Toggles one of a viewer's emoji reactions on. Returns the new count and whether it is now theirs. */
export async function toggleReaction(
  db: Db,
  partyId: string,
  viewerId: string,
  emoji: string,
): Promise<{ ok: true; emoji: string; count: number; mine: boolean } | { ok: false; status: number; error: string }> {
  const party = (await db.query<{ n: number }>(`select 1 as n from watch_parties where id = $1`, [partyId])).rows[0];
  if (!party) return { ok: false, status: 404, error: "party_not_found" };
  const had = (
    await db.query<{ n: number }>(
      `select count(*)::int as n from watch_reactions where party_id = $1 and user_id = $2 and emoji = $3`,
      [partyId, viewerId, emoji],
    )
  ).rows[0].n;
  if (had) {
    await db.query(`delete from watch_reactions where party_id = $1 and user_id = $2 and emoji = $3`, [partyId, viewerId, emoji]);
  } else {
    await db.query(
      `insert into watch_reactions (party_id, user_id, emoji) values ($1, $2, $3) on conflict do nothing`,
      [partyId, viewerId, emoji],
    );
  }
  const count = (
    await db.query<{ n: number }>(`select count(*)::int as n from watch_reactions where party_id = $1 and emoji = $2`, [partyId, emoji])
  ).rows[0].n;
  return { ok: true, emoji, count, mine: !had };
}

/** Whether a poll is open to vote at `now`, from the room's clock. Enforced here, not only in the UI. */
export function pollOpenAt(poll: WatchPoll, startsAt: Date | string | null, now: Date): boolean {
  return pollWindow(poll, watchClock(startsAt, now)).open;
}

export async function castVote(
  db: Db,
  partyId: string,
  viewerId: string,
  poll: WatchPoll,
  choice: string,
  now: Date = new Date(),
): Promise<{ ok: true } | { ok: false; status: number; error: string; message: string }> {
  const party = (await db.query<{ starts_at: Date | string | null }>(`select starts_at from watch_parties where id = $1`, [partyId])).rows[0];
  if (!party) return { ok: false, status: 404, error: "party_not_found", message: "No such room." };
  if (!pollOpenAt(poll, party.starts_at, now)) {
    return { ok: false, status: 409, error: "poll_closed", message: "That poll isn't open right now." };
  }
  await db.query(
    `insert into watch_poll_votes (party_id, user_id, poll, choice) values ($1, $2, $3, $4)
     on conflict (party_id, user_id, poll) do update set choice = excluded.choice, updated_at = now()`,
    [partyId, viewerId, poll, choice],
  );
  return { ok: true };
}

export type PostMessageResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; message: string };

/**
 * Posts a chat message, after moderation (feature brief, "you need moderation controls before thousands
 * of viewers"): the content filter (lib/safety.ts, reused via the caller), a length cap, slow mode and a
 * rolling rate limit. The caller does the content check so safety.ts stays the one source of truth.
 */
export async function postMessage(
  db: Db,
  partyId: string,
  viewerId: string,
  body: string,
  now: Date = new Date(),
): Promise<PostMessageResult> {
  const text = body.trim();
  if (!text) return { ok: false, status: 422, error: "empty_message", message: "Say something first." };
  if (text.length > WATCH_MESSAGE_MAX) {
    return { ok: false, status: 422, error: "message_too_long", message: `Keep it under ${WATCH_MESSAGE_MAX} characters.` };
  }
  const party = (await db.query<{ n: number }>(`select 1 as n from watch_parties where id = $1`, [partyId])).rows[0];
  if (!party) return { ok: false, status: 404, error: "party_not_found", message: "No such room." };

  // The clock is injectable (so tests are deterministic): the window boundary and the stored time both
  // come from `now`, never SQL now(). In production `now` is the real clock, so behaviour is unchanged.
  const windowStart = new Date(now.getTime() - WATCH_RATE_WINDOW_SECONDS * 1000).toISOString();
  const recent = (
    await db.query<{ created_at: Date | string }>(
      `select created_at from watch_messages
        where party_id = $1 and user_id = $2 and created_at > $3 order by created_at desc`,
      [partyId, viewerId, windowStart],
    )
  ).rows;
  const lastAt = recent[0] ? new Date(recent[0].created_at).getTime() : null;
  if (lastAt !== null && now.getTime() - lastAt < WATCH_SLOW_MODE_SECONDS * 1000) {
    return { ok: false, status: 429, error: "slow_mode", message: `Slow mode: wait ${WATCH_SLOW_MODE_SECONDS}s between messages.` };
  }
  if (recent.length >= WATCH_RATE_MAX) {
    return { ok: false, status: 429, error: "rate_limited", message: "You're sending messages too fast. Take a breather." };
  }

  const id = crypto.randomUUID();
  const handle = await handleFor(db, viewerId);
  await db.query(
    `insert into watch_messages (id, party_id, user_id, handle, body, created_at) values ($1, $2, $3, $4, $5, $6)`,
    [id, partyId, viewerId, handle, text, now.toISOString()],
  );
  return { ok: true, id };
}

/**
 * Reports a chat message; it is hidden once REPORT_HIDE_THRESHOLD distinct viewers have reported it. A report that
 * doesn't count (lib/report-trust.ts: a brand-new identity) is taken and left out of that count.
 */
export async function reportMessage(
  db: Db,
  partyId: string,
  messageId: string,
  reporterId: string,
  opts: { counts?: boolean } = {},
): Promise<{ ok: true; hidden: boolean } | { ok: false; status: number; error: string }> {
  const message = (
    await db.query<{ hidden: boolean }>(`select hidden from watch_messages where id = $1 and party_id = $2`, [messageId, partyId])
  ).rows[0];
  if (!message) return { ok: false, status: 404, error: "message_not_found" };
  if (opts.counts === false) return { ok: true, hidden: Boolean(message.hidden) };
  await db.query(
    `insert into watch_message_reports (message_id, reporter_id) values ($1, $2) on conflict do nothing`,
    [messageId, reporterId],
  );
  const hidden = (
    await db.query<{ hidden: boolean }>(
      `update watch_messages set hidden = true
        where id = $1 and (select count(*) from watch_message_reports r where r.message_id = $1) >= $2
       returning hidden`,
      [messageId, REPORT_HIDE_THRESHOLD],
    )
  ).rows[0];
  return { ok: true, hidden: Boolean(hidden) };
}

/**
 * Blocks whoever wrote a chat message, for this viewer only: their messages, before and after, aren't shown to them in any
 * room. Nobody is told, and the message itself stays for everyone else (reportMessage is the way to take it down).
 */
export async function blockChatter(db: Db, partyId: string, messageId: string, blockerId: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const message = (await db.query<{ user_id: string }>(`select user_id from watch_messages where id = $1 and party_id = $2`, [messageId, partyId])).rows[0];
  if (!message) return { ok: false, status: 404, error: "message_not_found" };
  if (message.user_id === blockerId) return { ok: false, status: 422, error: "nothing_to_block" };
  await db.query(`insert into watch_chat_blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing`, [blockerId, message.user_id]);
  return { ok: true };
}

/** Takes back every chat block this viewer made: a block hides who it was, so they go together. */
export async function unblockChatters(db: Db, blockerId: string): Promise<void> {
  await db.query(`delete from watch_chat_blocks where blocker_id = $1`, [blockerId]);
}

/** The watch party for an episode, if one has been created (the episode page links to it). */
export async function partyIdForEpisode(db: Db, episodeId: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(`select id from watch_parties where episode_id = $1`, [episodeId]);
  return rows[0]?.id ?? null;
}
