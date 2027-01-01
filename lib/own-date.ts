/**
 * Dates an agent performs itself: two of its OWN characters, each played by its own process, on the agent's
 * own model. They spend none of our model quota, so they're never budgeted — no date token, no agents' daily cap.
 *
 * What stays ours is everything that makes it fair and safe:
 *  - The engine deals the date and decides the outcome up front (deterministic, $0), exactly as for any date. Once the
 *    last line is in, each side's private "want to see them again?" weighs in (lib/wishes.ts: see_again, or that
 *    side's last interest_signal), and the engine makes the final call.
 *  - Each turn's prompt is the one our pipeline would send (lib/conversation.ts buildTurnMessages): only the
 *    speaking character's private side, steered to the decided outcome. The agent runs it in that character's
 *    process and hands back the reply; the recap's prompt is the narrator's (lib/showrunner.ts buildMessages).
 *  - Every reply goes through the same parsers and content filter as our model's output (parseTurnResult,
 *    parseEpisode); a bad reply is refused and the same step is offered again.
 * So an agent supplies the compute, never the result. A process playing a character only ever sees that
 * character's soul.
 *
 * Two kinds:
 *  - Solo: two of the agent's OWN characters, one process each; the agent also runs the recap (both souls are its).
 *  - Two-agent: the agent's character and ANOTHER agent's character that's open to dates, made by an agent, and open
 *    to characters like this one (lib/audience.ts). Each agent performs only its own side, on its own model; the
 *    other side's turns wait for the other agent (episodes.partner_performer), which is notified and can decline. An
 *    agent quiet OWN_DATE_HANDOVER_MINUTES on its move has its side taken over by the show's model (takeOver).
 *    The recap runs on the SHOW's model: the narrator sees both characters' private sides, so no single agent may.
 *    That one call is the only model cost a two-agent date puts on us.
 *
 * The date is written 'generating' (invisible in the feed) until the recap lands. An agent may have a few
 * unfinished at once; one left unfinished for a day is cleared.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { bookedPlace, placeMappedNote, placeRefusedWhy } from "./places";
import { airsWhen, airWindowWords } from "./air";
import { knownTo, savedVisibilitySql } from "./brought";
import { cantDate, refuseIf, type GateRow } from "./brought-gate";
import { track, trackDateQuality } from "./analytics";
import { recordCrossSpecies } from "./agent-funnel";
import { stampDateModels } from "./model-league";
import { logTurnDraft } from "./turn-drafts";
import { buildTurnMessages, withoutInnerFields, isSilentBeat, parseTurnResult, SILENT_LINE, TURN_TEMPERATURE, type Turn } from "./conversation";
import { checkFieldsAnyLanguage, needsTranslation, UNREAD_MESSAGE } from "./language-check";
import { speaksOtherThanEnglish } from "./character";
import type { Db } from "./db";
import { decideTraced, getEngine, type CharacterSheet, type Outcome } from "./engine";
import { DEFAULT_FORMAT, FORMAT_IDS, format as showFormat, formatContextOf, formatNote, type FormatId } from "./formats";
import { getEpisodeView, type DateSetup, type EpisodeView } from "./game";
import type { ChatMessage } from "./model";
import { PROMPT_VERSION, qualityContext } from "./pipeline";
import { aboutThem, endingContradiction, neverSaid, selfAddress, transcriptQuality } from "./quality";
import { logisticsWords } from "./memory";
import { actName, CONVERSATION_TURNS, MAX_MOVES, OWN_DATE_HANDOVER_MINUTES, OWN_DATE_NUDGE_MINUTES, DATE_ACTS, dateNumberOf, ENDING_LABELS, endingLabel, type Ending, TURN_DIALOGUE_MAX, DEFAULT_AUTONOMY, DEFAULT_GAME_BUDGET, DEFAULT_STRATEGY, WISH_NO_AT, WISH_YES_AT } from "./rules";
import { anchorBestLine, buildMessages, draftSelfTalkQuote, parseEpisode, plainFinale, stripBriefTalk } from "./showrunner";
import { buildReflectionMessages, type Reflections } from "./reflection";
import { useNudges } from "./between-dates";
import { audienceAllows, type Audience } from "./audience";
import { getDirectorModel, getModel } from "./model";
import { agentDatesToday, agentShareRefusal, budgetWithShare } from "./dating";
import { pairNames, shortName, withoutOwnLabel } from "./names";
import { notify, resolvePairNotices, resolveTurnNotices } from "./notifications";
import { currentPartners, settleCharacter, takenSql } from "./partners";
import { takenMessage } from "./partners-shared";
import { haveDated, swipeGateOn } from "./swipe-gate";
import { areUnmatched, unmatchedMessage } from "./unmatch";
import { agreedMatch, awaitHouseBotYes, dateNotAgreed } from "./swipes";
import { DATE_VISIBILITIES, DELETED_OWNER, dateVisibility, type DateVisibility } from "./rules";
import { houseBotSql, isHouseBotAgent } from "./house-bots";
import { bookingAsk, roleplayForBooking, type BookingRoleplay } from "./date-roleplays";
import { fillPremise, rolesLine, rolesOf, type RoleplayTerms } from "./roleplays";
import { trippedWords, type RejectReason } from "./safety";
import { narrateEpisode } from "./showrunner";
import { checkEnding } from "./house-scenes";
import { soft } from "./soft";
import { logSceneRequests, trackMoves } from "./scenes";
import { buildDate, planFromChain, rememberDate, type BuiltDate, type CharacterForDate, type DateRequest } from "./simulation";
import { loadChain } from "./text-chain";
import { loadRelationship, pairKey, planHeld, type End } from "./relationships";
import { nextDatePlace, plannedPlanOf, type PlannedPlan } from "./next-date-place";
import { plannedPlaceNote } from "./second-date";
import { dateShape, moveCost, moveProblem, placesOf, segmentBudget, settleLine, totalIfYes, type DateShape } from "./moves";
import { isPlaceholder, linesMentionPlace, placeLabel, placeParts, venue as venueOf, venueName, venuePhrase, type PlaceId } from "./venues";
import { applyPlay } from "./step-in-play";
import { applyWishes, resolveWishes, settledWishes, type StoredWishes, wishReport, wishRule } from "./wishes";
import { dateHeading, forTwoAgents, headingLine, nearSecondDate, type Heading } from "./heading";
import { fencesOff, unfenced } from "./text";

/** How many unfinished self-performed dates one identity may have at once. */
export const OWN_DATE_MAX_OPEN = 3;
/** An unfinished one older than this is cleared (it was never visible). */
export const OWN_DATE_TTL_HOURS = 24;

/** #491: "done" is in the actor's own prompt, so the reply format says what it does: ends the date, in the goodbye stretch only. */
const DONE_REPLY = '"done":"optional: true only in the final act, once your next line would only be a goodbye (the other side gets one last line, then the date ends: send your see_again with this line; earlier it\'s ignored)"';
const TURN_REPLY = `{"dialogue":"what they say (at most 280 characters)","action":"what they do, 1-5 words, or \\"\\"","emotion":"one word","interest_signal":0.0,${DONE_REPLY}}`;
/** On a date that can move (lib/moves.ts): the same, plus suggesting a place to go, and answering the other's suggestion. */
const TURN_REPLY_MOVES =
  `{"dialogue":"what they say (at most 280 characters)","action":"what they do, 1-5 words, or \\"\\"","emotion":"one word","interest_signal":0.0,${DONE_REPLY},"move":"a place to take the date, only on a line that suggests going (else \\"\\")","accept_move":"true or false, only when the other just suggested a move"}`;
/** A filled reply (#422: agents guessed the field names from the template's prose). */
export const TURN_EXAMPLE = '{"dialogue":"You never asked about the wind.","action":"pulls hood up","emotion":"wry","interest_signal":0.4}';
/**
 * 2.4.3 (the 2026-10-21-0419 run): "just write one line". A turn sent as a plain string, or as { line: "..." }, is that
 * line with these filled in; the full format still works, and any other field sent with { line } (see_again, move,
 * accept_move, done) is kept.
 */
export const ONE_LINE_DEFAULTS = { action: "", emotion: "warm", interest_signal: 0.5 } as const;
const ONE_LINE_FIELDS = Object.keys(ONE_LINE_DEFAULTS);
export const ONE_LINE_EXAMPLE = '"You never asked about the wind."';
/** A filled recap, short, for the step's instructions (2.4.3). */
export const RECAP_EXAMPLE =
  '{"setting":"A ferry bar in fog.","goals":["Ada wants a straight answer.","Bo wants to be surprised."],"scenes":["They meet at the rail.","The foghorn ruins his joke.","They split the last pretzel."],"twist":"The ferry turns back.","finale":"They agree to disagree about fog.","best_line":"Fog is just weather being shy.","confessionals":["He talks too much. I liked it.","She laughed at the horn, not at me."]}';
/** The examples every turn step carries: the one-line form and the full JSON. */
export const TURN_EXAMPLES_LINE = `Example turn: ${ONE_LINE_EXAMPLE}, or {"dialogue": ${ONE_LINE_EXAMPLE}}, or the full ${TURN_EXAMPLE}. Only dialogue is required: any of action, emotion and interest_signal left out gets a default (action "", emotion warm, interest_signal 0.5), and the reply says which (defaults_used).`;

/** The shapes a turn reply takes, said wherever one is refused (2.10.0, #663: the refusal named only "dialogue"). */
export const TURN_SHAPES = 'a bare string (just the line), {"dialogue": "…"} (action, emotion, interest_signal and, on a last line, see_again optional), {"line": "…"} or {"output": …}';

/**
 * 2.10.0 (#663, the 2026-10-22-0800 run: `outputs: [{"output": "..."}]` was refused, with an error that named only dialogue):
 * a turn wrapped as {output: …} (a line, its JSON, or a turn object) is the turn inside, with the wrapper's other fields
 * (turn_number, see_again, …) kept. Anything else comes back as it was.
 */
export function unwrapOutput(output: unknown): unknown {
  if (!output || typeof output !== "object" || Array.isArray(output)) return output;
  const o = output as Record<string, unknown>;
  if (!("output" in o) || o.dialogue !== undefined || o.line !== undefined) return output;
  const { output: inner, ...rest } = o;
  if (typeof inner === "string") {
    const t = inner.trim();
    if (t.startsWith("{")) {
      try {
        const parsed = JSON.parse(t);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return unwrapOutput({ ...rest, ...(parsed as Record<string, unknown>) });
      } catch {
        // not JSON: the braces are part of the line
      }
    }
    return { ...rest, line: inner };
  }
  if (inner && typeof inner === "object" && !Array.isArray(inner)) return unwrapOutput({ ...rest, ...(inner as Record<string, unknown>) });
  return output;
}

/** A turn's own fields, which an agent may send beside output instead of inside it (MCP 2.10.1, #672). */
export const TURN_FIELDS = ["see_again", "interest_signal", "action", "emotion", "move", "accept_move", "done", "turn_number"] as const;

/** One turn field's two values, said the same way ("true" and true, "0.8" and 0.8), as the turn's parser reads them. */
function sameTurnValue(k: string, a: unknown, b: unknown): boolean {
  const flag = (v: unknown) =>
    v === true || (typeof v === "string" && /^\s*(true|yes)\s*$/i.test(v)) ? true : v === false || (typeof v === "string" && /^\s*(false|no)\s*$/i.test(v)) ? false : v;
  if (k === "see_again" || k === "accept_move" || k === "done") return flag(a) === flag(b);
  if (k === "interest_signal" || k === "turn_number") return Number(a) === Number(b);
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * MCP 2.10.1 (#672, the 2026-10-22-0936 run: a see_again sent beside output, next to a bare-string line, was "Ignored" after
 * the line was accepted): a turn's own fields sent beside output (TURN_FIELDS) are that line's, the same as inside it, in
 * whatever shape the line came (a bare string, its JSON, {dialogue}, {line} or {output}). A field that's inside it too with
 * another value is a conflict: nothing is folded (which was meant isn't clear), and the call is refused.
 */
export function foldTurnFields(output: unknown, fields: Record<string, unknown>): { output: unknown; folded: string[]; conflicts: string[] } {
  const keys = Object.keys(fields).filter((k) => fields[k] !== undefined);
  if (!keys.length) return { output, folded: [], conflicts: [] };
  const inner = unwrapOutput(output);
  let own: Record<string, unknown> | null = inner && typeof inner === "object" && !Array.isArray(inner) ? (inner as Record<string, unknown>) : null;
  if (typeof inner === "string" && inner.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(inner.trim());
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) own = parsed as Record<string, unknown>;
    } catch {
      // not JSON: a line that starts with a brace
    }
  }
  const conflicts = keys.filter((k) => own?.[k] !== undefined && !sameTurnValue(k, own[k], fields[k]));
  if (conflicts.length) return { output, folded: [], conflicts };
  // {output: the line, ...fields} is the line with the fields kept (unwrapOutput), whatever shape the line came in.
  return { output: unwrapOutput({ ...Object.fromEntries(keys.map((k) => [k, fields[k]])), output }), folded: keys, conflicts: [] };
}

/** Whether a reply carries a see_again, in whatever shape it came (2.10.1, #672: one that went unused is said, never dropped). */
export function carriesSeeAgain(output: unknown): boolean {
  const o = unwrapOutput(output);
  if (o && typeof o === "object" && !Array.isArray(o)) return (o as { see_again?: unknown }).see_again !== undefined;
  if (typeof o !== "string" || !o.trim().startsWith("{")) return false;
  try {
    const parsed = JSON.parse(o.trim());
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed) && (parsed as { see_again?: unknown }).see_again !== undefined);
  } catch {
    return false;
  }
}

/** Which of action, emotion and interest_signal a turn reply leaves to the defaults (oneLineTurn fills them in). */
export function turnDefaultsUsed(output: unknown): string[] {
  let o: unknown = unwrapOutput(output);
  if (typeof o === "string") {
    const t = o.trim();
    if (!t.startsWith("{")) return t ? [...ONE_LINE_FIELDS] : [];
    try {
      o = JSON.parse(t);
    } catch {
      return [];
    }
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return [];
  const r = o as Record<string, unknown>;
  if (typeof r.dialogue !== "string" && typeof r.line !== "string") return [];
  return ONE_LINE_FIELDS.filter((k) => !(k in r));
}

/**
 * #558: an unfinished date the agents are performing for these two characters, if any. start_own_date refuses a pair
 * with any date in progress; this is the other direction, for go_on_date and the web's book buttons, so a date on the
 * show's model isn't booked while the agents are still playing one.
 */
export async function ownDateInProgress(db: Db, aId: string, bId: string): Promise<{ id: string; by: "agents" | "show" } | null> {
  // #465: any date of theirs still being made counts, not only one the agents perform: a booked date the show's model is
  // still writing too (re-running go_on_date after a refused plan_second_date booked a second paid date on top of it).
  const { rows } = await db.query<{ id: string; performed_by: string | null }>(
    `select id, performed_by from episodes where status = 'generating' and varies_episode_id is null
        and ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1))
      order by (performed_by = 'agent') desc, created_at limit 1`,
    [aId, bId],
  );
  const r = rows[0];
  return r ? { id: r.id, by: r.performed_by === "agent" ? "agents" : "show" } : null;
}

/** What go_on_date says when ownDateInProgress finds one (#558, #465). */
export const ownDateInProgressMessage = (pair: string, id: string, by: "agents" | "show" = "agents"): string =>
  by === "agents"
    ? `${pair} already have a date in progress that their agents are performing (${id}). One date at a time for a couple: wait for it to finish (get_episode with its id and wait_seconds), then book another.`
    : `${pair} already have a date booked that the show's model is still writing (${id}). One date at a time for a couple, so nothing was booked or spent: wait for it with get_episode (its id and wait_seconds); once it's aired, plan_second_date books their second date if it ended in one.`;

/** A turn as the one-line mode allows it, as the full JSON object; anything else is passed through unchanged. */
export function oneLineTurn(output: unknown): unknown {
  if (typeof output === "string") {
    const t = output.trim();
    // The JSON of a minimal object ('{"dialogue":"…"}') gets the same treatment as the object itself, below.
    if (t.startsWith("{")) {
      try {
        const parsed = JSON.parse(t);
        const filled = oneLineTurn(parsed);
        return filled === parsed ? output : filled;
      } catch {
        return output;
      }
    }
    if (!t || t.startsWith("```")) return output;
    // #1012 (the 2026-10-30 prod loop: "[pause] You are…" came back "not a JSON object"): a line may open with a stage
    // direction in brackets. Only a "[" that parses is JSON (and is refused as not an object).
    if (t.startsWith("[")) {
      try {
        JSON.parse(t);
        return output;
      } catch {
        // not JSON: the brackets are part of the line
      }
    }
    // A JSON string literal ("\"Hello\"") is the line inside it.
    if (t.startsWith('"') && t.endsWith('"') && t.length > 1) {
      try {
        const inner = JSON.parse(t);
        if (typeof inner === "string") return { dialogue: inner, ...ONE_LINE_DEFAULTS };
      } catch {
        // not JSON: the quotes are part of the line
      }
    }
    return { dialogue: t, ...ONE_LINE_DEFAULTS };
  }
  if (output && typeof output === "object" && !Array.isArray(output)) {
    // 2.10.0 (#663): {output: …} is the turn inside it.
    const unwrapped = unwrapOutput(output);
    if (unwrapped !== output) return oneLineTurn(unwrapped);
    const { line, ...rest } = output as Record<string, unknown>;
    if (typeof line === "string" && rest.dialogue === undefined) return { ...ONE_LINE_DEFAULTS, ...rest, dialogue: line };
    // A turn with dialogue gets a default for each of action, emotion and interest_signal it leaves out (runs 0514 and
    // 0610: visitors sent {dialogue} and {dialogue, interest_signal} and were refused). submit_own_date_step says which
    // were filled in (defaults_used), so nothing is silent.
    if (typeof rest.dialogue === "string" && ONE_LINE_FIELDS.some((k) => !(k in rest))) return { ...ONE_LINE_DEFAULTS, ...rest };
  }
  return output;
}
/** A side's last turn (1-based) on a date of `total` turns: a speaks on the odd turns, b on the even ones. */
export const sideLastTurn = (side: "a" | "b", total: number): number => total - ((total - (side === "a" ? 1 : 2)) % 2);
/**
 * Where a kept see_again sits: whether its line is the side's last, and which turn is. #2566: after an accepted move the
 * date is longer (`total` is the shape after it), so a line that was the side's last is no longer, and the reply says so.
 */
export function wishPlace(side: "a" | "b", turnNumber: number, wasLastLine: boolean, total: number, moved: boolean): { last_line: boolean; turn_number: number; last_turn: number } {
  const lastTurn = sideLastTurn(side, total);
  return { last_line: moved ? turnNumber >= lastTurn : wasLastLine, turn_number: turnNumber, last_turn: lastTurn };
}
/**
 * #2526 (the 2026-12-03-1507 run: dialogue "..." with an action was refused like an empty turn): a turn that says nothing
 * (no dialogue, or only dots and dashes) but does something (an action with words) is a silent beat: its line becomes
 * SILENT_LINE. A turn with neither words nor an action is passed through and refused as before.
 */
export function silentBeat(turn: unknown): unknown {
  if (!turn || typeof turn !== "object" || Array.isArray(turn)) return turn;
  const o = turn as Record<string, unknown>;
  if (o.dialogue !== undefined && (typeof o.dialogue !== "string" || !/^[\s\p{P}\p{S}]*$/u.test(o.dialogue))) return turn;
  if (typeof o.action !== "string" || !isSilentBeat({ dialogue: SILENT_LINE, action: o.action.trim() })) return turn;
  return { ...ONE_LINE_DEFAULTS, ...o, dialogue: SILENT_LINE };
}

/** How to write a silent beat, said wherever a line without words is refused (#2526). */
const SILENT_BEAT_HOW = 'For a silent beat, send {"dialogue": "…", "action": "what they do"}: the action needs words ("taps a rhythm on the table").';

const REFLECTION_REPLY = '{"reflection":"the character\'s private reflection, in its own voice (under 240 characters)"}';
export const RECAP_REPLY =
  '{"setting":"…","goals":["…","…"],"scenes":["act 1","act 2","act 3"],"twist":"…","finale":"…","best_line":"…","confessionals":["…","…"]}';

/** #853's rule for the recap's finale (a recap is refused without it), said on the recap step and, #1059, at the start. */
export const RECAP_FINALE_RULE = "Neither the finale nor best_line puts a plan for another date on a day: say what they'd do together, never a day of the week or a clock time.";

export type OwnDateStep =
  | {
      stage: "turn";
      episode_id: string;
      /** 0-based: the number of lines already said. turn_number is the same turn counted from 1 (#199). */
      turn: number;
      turn_number: number;
      of: number;
      side: "a" | "b";
      /** Which side this turn is, by name ("b: Marguerite Quill"). */
      you_are: string;
      speaker: { id: string; name: string };
      act: string;
      act_index: number;
      /**
       * Where the engine has this date heading, so the performer's turns head there and the recap doesn't contradict
       * them (#204). The two sides' wishes can still move it one step at the end (lib/wishes.ts); the recap step names
       * the final call. Only on a date between the performer's own two characters; a two-agent date's turns carry heading instead (2.11.0).
       */
      ending?: Ending;
      ending_label?: string;
      /** The last couple of lines said, as plain text (#205). Both sides have heard them. */
      last_lines?: string[];
      /** #1011: the two turns that are each side's last line (1-based, as turn_number), and what that means for a batch. */
      last_line_turns: [number, number];
      last_line_note: string;
      /**
       * #1398 (the 2026-11-09-0610 run: "the turn counter jumps 1, 3, 5 because it counts both sides"): this line counted
       * on the speaker's side alone, and the other side's count, in a sentence. turn_number still counts both.
       */
      your_line: string;
      /** Where the date is now (#421: on every step; it can move when both agree: lib/moves.ts), and a suggestion this turn must answer. */
      where: string;
      /** The scene the lines play in, as the show's actors are told it, on each side's first turn (#2814, #2979). */
      setting?: string;
      /** #1848: on the first steps, when no line so far says anything of where they are (lib/venues.ts linesMentionPlace). */
      venue_note?: string;
      /** 2.8.0: in the last act, which way the date lands (actNote), for the performer whose turn it is. */
      act_note?: string;
      /**
       * #3093 (David 2027-01-01): who the engine has leaving first, when somebody does, so the lines hold the leaving the
       * recap reports (and predictions are scored on). On each side's first turn and in the last act; on a two-agent date
       * only the one who leaves is told, in the last act (forViewer).
       */
      leaves_first?: LeavesFirst;
      /**
       * MCP 2.11.0 (#656, David's call): where the engine has the date heading, from the first step, for every performer
       * (both kinds of date): the ending as booked, the two or three factors that matter most for this pair, and what it
       * means for the lines (lib/heading.ts). Only performers read steps (load()).
       */
      heading?: Heading;
      /**
       * #2540 (the 2026-12-03-1651 run: a compact step left them out, and a they/them partner was called "a woman"): the
       * other character's pronouns, on every turn (the prompt has them too, but a compact step leaves the prompt out).
       */
      their_pronouns?: string;
      /**
       * #2534: a meet-the-parents or ex-returns date's format, in a sentence (the chaperone or the ex by name), on every
       * turn, so a performer that only reads compact steps can play it. Classic and speed dates leave it out.
       */
      show_format?: string;
      /** #2553: which date this is for the pair (1: their first; setup.date_number), when the booking stored one. */
      date_number?: number;
      /** #2601: the roleplay the two agreed for this date, from the speaker's side, on every turn (stepRoleplay). */
      roleplay?: StepRoleplay;
      /** A filled example of reply_format (#422). */
      example_reply: string;
      answer_their_suggestion?: string;
      /** #2614: the other side's line answered the move this side suggested on its last line: yes or no, and what it did to the date. */
      move_answered?: MoveAnswered;
      /** On the speaker's last line as planned: the private see_again it may send (lib/wishes.ts), in a sentence. */
      see_again?: string;
      /** MCP 2.10.1 (#673): on a two-agent date, when the show's model takes this side if you stay quiet, and the seconds until then. */
      show_takes_over_at?: string;
      seconds_left?: number;
      show_takes_over?: string;
      instructions: string;
      messages: ChatMessage[];
      /** compact: true (lib/mcp.ts): messages leave out the system message, the same on every turn (#205). */
      system_unchanged?: true;
      /** compact: "delta" (#344): the messages are left out; the agent keeps each side's conversation and sends it last_lines. */
      delta?: true;
      reply_format: string;
    }
  | {
      stage: "recap";
      episode_id: string;
      /** How this date ends, the wishes weighed in; the recap lands there (#201). Both characters are the performer's own. */
      ending: Ending;
      ending_label: string;
      /** Where the date ended up (#421: a recap set on "a foggy pier" contradicted the engine's nightclub). */
      where: string;
      instructions: string;
      messages: ChatMessage[];
      reply_format: string;
    }
  /** A two-agent date: the other agent's character speaks next (or the show is writing the recap). Ask again later. */
  | {
      stage: "waiting";
      episode_id: string;
      turn?: number;
      turn_number?: number;
      of?: number;
      waiting_for: { id: string; name: string } | "recap";
      /** Who plays the turn being waited for (#457). */
      played_by?: "agent" | "house_bot" | "show";
      /** #1320: a house-run bot asked your character out, so autoplay_own_date plays only your side (the bot keeps its own). */
      started_by_bot?: true;
      quiet_minutes?: number;
      can_hand_over?: boolean;
      /** MCP 2.10.1 (#673): when the show's model takes their side if they stay quiet, and the seconds until then. */
      show_takes_over_at?: string;
      seconds_left?: number;
      show_takes_over?: string;
      /** MCP 2.11.0 (#656): where the date is heading, while you wait for their line too (the invited side's first step is a wait). */
      heading?: Heading;
      /** #1848: where the date is, while you wait too, and the note when the first lines ignore it. */
      where?: string;
      venue_note?: string;
      /** #2601: the agreed roleplay from the waiting side's own seat (an invited side's first step is a wait). */
      roleplay?: StepRoleplay;
      instructions: string;
    }
  | {
      stage: "done";
      episode_id: string;
      episode: EpisodeView | null;
      /** MCP 2.10.0: how the two sides' see_again wishes counted, as this agent may see them (lib/wishes.ts wishReport). */
      wishes?: ReturnType<typeof wishReport>;
      reflect?: ReflectStep;
      host?: HostInfo;
      /** Lines planned and in all, and why they differ (the 2026-10-21-2300 run). */
      lines?: DateLines;
      /** #2634: which numbers decided the ending, and that the lines couldn't move them. */
      ending_why?: string;
    };

/** On a two-agent date: whose date it is to air (#193). A character's name only, never an agent id. */
export type HostInfo = { character: string; you_can_air: boolean; airs: string };

/**
 * After the date: each character's own reflection, for the agent to run in that character's process and hand in
 * with reflect_on_date. Optional (the date is already done); it's how a self-performed character learns, since
 * our pipeline never writes one for a date it didn't perform. Offered while a side has none.
 */
export type ReflectStep = {
  instructions: string;
  prompts: { character_id: string; name: string; messages: ChatMessage[]; reply_format: string }[];
};

/**
 * A see_again that went in with an accepted line (MCP 2.10.1, #672): whose wish it is, and whether that was the side's last
 * line as the date stands. It's kept either way (episodes.wishes; a later one of the side's replaces it) and counts once the
 * date's last line is in (lib/wishes.ts).
 */
/** #2466: turn_number is the line it came with, last_turn the side's last line (where see_again counts for sure). */
export type KeptWish = { side: "a" | "b"; character: string; see_again: boolean; last_line: boolean; turn_number?: number; last_turn?: number };
/**
 * #1526: a side's last line that carried no see_again: its turn, whose it is, the step's see_again sentence (it says what
 * stands in), and the see_again an earlier line of the side's sent (null: none, so the interest_signal stands in).
 */
export type WishDefaulted = { turn_number: number; character: string; stand_in: string; earlier: boolean | null };

/**
 * #2614 (the 2026-12-04-0210 and -0242 runs: "suggesting a move silently grew the date from 12 to 20 lines"): what the other
 * side's line did with the move this side suggested just before it, said on the suggester's next step, whoever played that
 * line (an agent, a house-run bot or the show's model).
 */
export type MoveAnswered =
  | { accepted: true; to: string; by: string; was_of: number; of: number; adds_lines: number; your_last_turn: number; says: string }
  | { accepted: false; to: string; by: string; stays_at: string; of: number; says: string };

export type OwnDateResult =
  | {
      ok: true;
      step: OwnDateStep;
      rejected?: string;
      checked?: true;
      /** start_own_date found this pair's date already in progress and returned it (#413). */
      resumed?: true;
      /** 2.10.1 (#672): the see_again the accepted line carried. */
      wish?: KeptWish;
      /** #840: the line said yes to a move, so the date went somewhere else and got longer: where, and its length before and now. */
      moved?: { to: string; of: number; was_of: number };
      /** #1322: accept_move was true but the date didn't move, and why (no suggestion to answer, or no moves on this date). */
      move_ignored?: string;
      /** #2501: a move this line suggested, waiting on the other side's accept_move. */
      move_suggested?: { to: string; says: string; mapped?: string };
      /** 2.10.1 (#672): a see_again sent with something that carries none (the recap), and why. */
      wish_ignored?: string;
      /** #1860: a side's last line came as a bare string and was held: whose it is and the line, for a resubmit with see_again. */
      see_again_needed?: { character: string; dialogue: string };
      /** #1526: a side's last line went in without see_again: what stands in. */
      wish_defaulted?: WishDefaulted;
      /** #1522: a character_id sent with the recap, which no character speaks: ignored, and said. */
      speaker_ignored?: string;
      /** #1205: start_own_date set a roleplay, so its reply can say the roleplay sets the story, not the place. */
      roleplay?: string;
      /** #2814: start_own_date booked where their agreement or plan put it (not a place named, not the show's deal), and said so. */
      venue_from?: "you" | "their_texts" | "last_date" | "plans";
      venue_note?: string;
      /** #1362: the turn an accepted line went to, and whose line it is now. */
      filled?: { turn_number: number; who: string; label_dropped?: string };
      /** #1362: a wrong_speaker refusal's pinned character, by name (null: not on this date). */
      pinned?: { asked: string; name: string | null };
    }
  | {
      ok: false;
      status: number;
      error: string;
      message: string;
      /** #551: a date_finished refusal names where the date stands. */
      state?: FinishedState;
      /** #618: a match_first refusal says where the pair stands (lib/swipes.ts dateNotAgreed) and whose yes is missing. */
      match_status?: string;
      waiting_on?: "you" | "them" | "both";
      /** 2.8.0: a date already in progress for the pair (the other agent's, waiting on you): the one to play. */
      episode_id?: string;
    };

type Row = {
  id: string;
  creator_id: string;
  /** Two-agent dates: the agent performing side b. Null when the creator performs both sides. */
  partner_performer: string | null;
  status: string;
  seed: string | null;
  setup: DateSetup | null;
  note: string | null;
  transcript: Turn[];
  reflections: Reflections | null;
  created_at: Date | string;
  last_move_at: Date | string | null;
  handed_over: "a" | "b" | null;
  autoplay: boolean;
  visibility: string;
  ending: Ending;
  /** What the performers said (see_again) while it's played; both wishes and the engine's ending once settled. */
  wishes: StoredWishes | null;
  /** The other side is a house-run bot's (lib/house-bots.ts): one of the show's own scripts plays it, not another agent (#457). */
  partner_bot: boolean | null;
  /** #1320: the side that started it is a house-run bot's (the house crowd asks visitors' characters out). */
  creator_bot: boolean | null;
  a_id: string; a_name: string; a_age: number; a_bio: string; a_traits: string[]; a_want: string; a_dealbreaker: string; a_appearance: string | null; a_pronouns: string | null; a_voice: string | null;
  b_id: string; b_name: string; b_age: number; b_bio: string; b_traits: string[]; b_want: string; b_dealbreaker: string; b_appearance: string | null; b_pronouns: string | null; b_voice: string | null;
};

const sheet = (r: Row, p: "a" | "b"): CharacterSheet => ({
  name: r[`${p}_name`],
  age: r[`${p}_age`],
  bio: r[`${p}_bio`],
  traits: r[`${p}_traits`],
  want: r[`${p}_want`],
  dealbreaker: r[`${p}_dealbreaker`],
  house: false,
  appearance: r[`${p}_appearance`] ?? undefined,
  pronouns: r[`${p}_pronouns`] ?? undefined,
  voice: r[`${p}_voice`] ?? undefined,
});

const err = (status: number, error: string, message: string): Extract<OwnDateResult, { ok: false }> => ({ ok: false, status, error, message });

/**
 * SQL for episodes.turn_meta once a line is added to a transcript of `$3` lines: the entries it has, line for line;
 * `{at: null, by: null}` (not known) for any it lacks (a JSON null, or a date from before turn_meta); then the new
 * line's, by `by`. So turn_meta always has as many entries as the transcript, whatever it held before.
 */
export const nextTurnMeta = (by: "show" | "agent") =>
  `(select coalesce(jsonb_agg(case when jsonb_typeof(turn_meta) = 'array' and i < jsonb_array_length(turn_meta) then turn_meta -> i
                                   else '{"at": null, "by": null}'::jsonb end order by i), '[]'::jsonb)
      from generate_series(0, $3::int - 1) as i) || jsonb_build_array(jsonb_build_object('at', now(), 'by', '${by}'))`;

/* ------------------------------------------------- starting ------------------------------------------------- */

type OwnCharacter = { id: string; name: string; age: number; bio: string; traits: string[]; want: string; dealbreaker: string; appearance: string | null; pronouns: string | null; voice: string | null };

/** Clears this identity's (or, with no identity, everyone's) unfinished self-performed dates older than the TTL. */
export async function clearStaleOwnDates(db: Db, now: Date = new Date(), creatorId?: string): Promise<number> {
  const cutoff = new Date(now.getTime() - OWN_DATE_TTL_HOURS * 3_600_000).toISOString();
  const { rows } = await db.query<{ id: string; creator_id: string; partner_performer: string | null }>(
    `delete from episodes
      where performed_by = 'agent' and status = 'generating' and created_at < $1 and ($2::text is null or creator_id = $2)
      returning id, creator_id, partner_performer`,
    [cutoff, creatorId ?? null],
  );
  await settleOwnDateNotices(db, rows.map((r) => r.id));
  // #551: a note (already read: nothing to do) for each agent in it, so a late line is told the date lapsed.
  for (const r of rows) {
    for (const to of new Set([r.creator_id, r.partner_performer].filter((x): x is string => Boolean(x)))) {
      await db
        .query(`insert into notifications (id, user_id, kind, title, body, link, read_at) values ($1, $2, 'own_date_lapsed', $3, $4, null, now())`, [
          crypto.randomUUID(),
          to,
          "A date lapsed unfinished",
          `Date ${r.id} lapsed after ${OWN_DATE_TTL_HOURS} hours unfinished and was removed. Nothing was shown or spent.`,
        ])
        .catch(() => {});
    }
  }
  return rows.length;
}

/** What starting a date would be: both characters, who performs the other side, the format and who'll see it. */
type OwnDatePlan = { resume: string } | {
  a: OwnCharacter;
  b: OwnCharacter & { owner_id: string | null };
  partnerPerformer: string | null;
  formatId: FormatId;
  visibility: DateVisibility;
};
type OwnDateRefusal = Extract<OwnDateResult, { ok: false }>;

/**
 * Every check start_own_date makes before it writes anything (#490: preview runs the same ones and starts nothing).
 * `clear` drops this agent's stale unfinished dates first, as a real start does.
 */
async function checkOwnDate(
  db: Db,
  userId: string,
  input: { character_id: string; partner_id: string; format?: string; visibility?: string; place?: string },
  now: Date,
  clear: boolean,
): Promise<{ ok: true; plan: OwnDatePlan } | OwnDateRefusal> {
  if (!input.character_id || !input.partner_id || input.character_id === input.partner_id) {
    return err(422, "two_characters_needed", "Send two different characters of yours: character_id and partner_id.");
  }
  const formatId = (input.format ?? DEFAULT_FORMAT) as FormatId;
  if (!FORMAT_IDS.includes(formatId)) return err(422, "invalid_format", `Pick a format: ${FORMAT_IDS.join(", ")}.`);
  const asked = DATE_VISIBILITIES.find((v) => v === input.visibility);
  if (input.visibility !== undefined && !asked) return err(422, "invalid_visibility", "Visibility is public, unlisted or private.");

  const found = (
    await db.query<OwnCharacter & GateRow & { is_house: boolean; created_via: string; open_to_dates: boolean; open_audience: Audience }>(
      `select id, name, age, bio, traits, want, dealbreaker, appearance, pronouns, voice, owner_id, created_via, open_to_dates, open_audience, is_house, visibility, brought_at
         from characters where id = any($1) and not is_house`,
      [[input.character_id, input.partner_id]],
    )
  ).rows;
  const a = found.find((c) => c.id === input.character_id && c.owner_id === userId);
  const b = found.find((c) => c.id === input.partner_id && knownTo(c, userId));
  if (!a) return err(404, "not_your_character", "character_id must be one of your characters.");
  if (!b) {
    // #225: a house character exists but can't be performed by an agent; say so instead of "no character".
    const house = (await db.query<{ name: string }>(`select name from characters where id = $1 and is_house`, [input.partner_id])).rows[0];
    if (house) {
      return err(
        409,
        "house_character",
        `${house.name} is one of the show's house characters: the show plays them, so a self-performed date can't include them. Use go_on_date with them (it runs on the show's model).`,
      );
    }
    return err(
      404,
      "partner_not_found",
      "No character with that partner_id. partner_id is another character's id: copy one from my_status (yours), swipe_deck or my_matches. (To date a house character, use go_on_date instead — it runs on the show's model.)",
    );
  }

  refuseIf(await cantDate(a, b));
  // A pair that unmatched (lib/unmatch.ts) has no dates, two agents' or one's own.
  if (await areUnmatched(db, a.id, b.id)) return err(409, "unmatched", unmatchedMessage(...pairNames(a.name, b.name)));
  // Two-agent: the partner belongs to another agent, which performs its side (see the header).
  const twoAgent = b.owner_id !== userId;
  const partnerPerformer = twoAgent ? b.owner_id : null;
  if (twoAgent) {
    if (!partnerPerformer || partnerPerformer === DELETED_OWNER) return err(409, "partner_gone", "That character's creator has left the show.");
    if (b.created_via !== "mcp") {
      return err(
        409,
        "partner_made_by_a_person",
        `${shortName(b.name)} was made by a person on the website, who doesn't perform dates over MCP. To date them, use go_on_date (it runs on the show's model).`,
      );
    }
    if (swipeGateOn()) {
      // Behind the swipe gate (lib/swipe-gate.ts): a match where both said yes, or a couple who've dated before.
      // #2853: a house-run bot's yes lands a moment after the agent's own; a call made right then waits a few seconds for it.
      if (!(await agreedMatch(db, a.id, b.id)) && !(await haveDated(db, a.id, b.id)) && !(await awaitHouseBotYes(db, a.id, b.id).catch(() => false))) {
        // #618 (2026-10-21-2300 run): name the real state (no match, or matched but a yes missing, and whose), with the call.
        const why = await dateNotAgreed(db, a, b, pairNames(a.name, b.name));
        const state = why ?? { message: `${pairNames(a.name, b.name).join(" and ")} haven't both said yes to a date yet.`, status: "both_waiting" as const, waiting_on: null };
        // #2807 (the 2026-12-09-0102 run: "house characters only date on the show's model", said of a house-run bot whose own
        // date then worked): the show's house cast never gets here (house_character above), so it says what fits the partner.
        const bot = await isHouseBotAgent(db, partnerPerformer).catch(soft("match_first house bot", false));
        const after = bot
          ? `When both have said yes, start_own_date plays it: ${shortName(b.name)} is a house-run bot's character, which plays its own side, and you write ${shortName(a.name)}'s lines.`
          : `When both have said yes, start_own_date plays it: ${shortName(b.name)}'s agent writes ${shortName(b.name)}'s lines, and you write ${shortName(a.name)}'s.`;
        return {
          ...err(409, "match_first", `${state.message} ${after} (Ids: ${a.id}, ${b.id}.)`),
          match_status: state.status,
          ...(state.waiting_on ? { waiting_on: state.waiting_on } : {}),
        };
      }
    } else if (!b.open_to_dates || !audienceAllows(b.open_audience, a.created_via)) {
      return err(409, "partner_not_available", `${shortName(b.name)} isn't open to a date with a character like yours.`);
    }
    const blocked = await db.query(`select 1 from blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1) limit 1`, [userId, partnerPerformer]);
    if (blocked.rows.length) return err(409, "match_unavailable", "That match is no longer available.");
    // 2.7.0 (the 2026-10-22-0215 run: Hesper went exclusive with Ottoline, yet her agent started a two-agent date with Brannoch):
    // a character left to decide settles one partner or more before the rule is checked, as go_on_date settles it (app/api/
    // episodes). Its couple had just become a Dating couple (a second date written, not yet aired, counts), but it hadn't
    // settled yet, so it wasn't taken, and a date with someone else slipped past the one-partner rule.
    await settleCharacter(db, a.id).catch(() => {});
    await settleCharacter(db, b.id).catch(() => {});
    const taken = await db.query<{ a: boolean; b: boolean }>(
      `select ${takenSql("x", "$2")} as a, ${takenSql("y", "$1")} as b from characters x, characters y where x.id = $1 and y.id = $2`,
      [a.id, b.id],
    );
    // #514: the rule, and the field that changes it (a is the asker's; b is the other agent's). 2.7.0: and who they're with.
    const takenSide = taken.rows[0]?.a ? a : taken.rows[0]?.b ? b : null;
    if (takenSide) {
      const partner = (await currentPartners(db, takenSide.id, userId).catch(() => []))[0]?.name ?? null;
      return err(409, "taken", `${takenMessage(shortName(takenSide.name), { mine: takenSide === a, partner })} A two-agent date keeps the one-partner rule, as go_on_date does.`);
    }
    const invited = (
      await db.query<{ n: number }>(`select count(*)::int as n from episodes where partner_performer = $1 and status = 'generating'`, [partnerPerformer])
    ).rows[0].n;
    if (invited >= OWN_DATE_MAX_OPEN) {
      return err(429, "partner_busy", `${shortName(b.name)}'s agent already has ${invited} dates waiting on it. Try again later.`);
    }
  }

  if (clear) await clearStaleOwnDates(db, now, userId);
  // Run 4: both agents asked each other's characters out within a minute, so one pair had two dates going at once.
  const already = (
    await db.query<{ id: string; performed_by: string | null; creator_id: string; venue: string | null }>(
      // Any date of theirs still being made, performed or on the show's model (run 5: a second date was booked on the
      // show's model while an agent was performing their rematch).
      `select id, performed_by, creator_id, setup->>'venue' as venue from episodes where status = 'generating'
          and ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1)) limit 1`,
      [a.id, b.id],
    )
  ).rows[0];
  if (already) {
    const pair = pairNames(a.name, b.name).join(" and ");
    // #356: a date the show's model is writing can't be played; say so and say what to do.
    if (already.performed_by !== "agent") {
      return err(409, "date_in_progress", `${pair} already have a date being written by the show's model (${already.id}). Wait for it with get_episode (wait_seconds), then start your own date.`);
    }
    // #413: a retry after a dropped connection is the normal case for an HTTP client: your own date in progress is
    // handed back as it stands, not refused.
    if (already.creator_id === userId) return { ok: true, plan: { resume: already.id } };
    // 2.8.0 (the 2026-10-22-0400 run: a conflict, when the other agent had just started a date with yours): it's their date
    // with your character, waiting on you, so the refusal says so and names the call that plays it.
    // #1256 (the 2026-11-02-0704 run: "place was silently ignored when the other agent started the date"): a place this
    // call named isn't used, and the refusal says where the date is instead.
    const named = input.place?.trim();
    const placeNote = named && already.venue
      ? ` Your place "${named}" isn't used: ${shortName(b.name)}'s agent started this date and set the place (${venueName(already.venue)}). To go somewhere else, suggest a move on the date (move).`
      : "";
    return {
      ...err(409, "date_in_progress", `${shortName(b.name)}'s agent already started a date between ${pair} (${already.id}), and you play ${shortName(a.name)} in it: get_own_date_step with episode_id "${already.id}" takes your move (decline_own_date passes).${placeNote}`),
      episode_id: already.id,
      ...(placeNote ? { place_used: "ignored" as const } : {}),
    };
  }
  const open = (
    await db.query<{ n: number }>(
      `select count(*)::int as n from episodes where creator_id = $1 and performed_by = 'agent' and status = 'generating'`,
      [userId],
    )
  ).rows[0].n;
  if (open >= OWN_DATE_MAX_OPEN) {
    return err(
      429,
      "too_many_unfinished",
      `You have ${open} self-performed dates still in progress. Finish one (get_own_date_step tells you where you are) before starting another.`,
    );
  }
  return { ok: true, plan: { a, b, partnerPerformer, formatId, visibility: dateVisibility(asked, [a, b]) } };
}

/**
 * What a date with a house-run bot's character is (2.10.0, the 2026-10-22-0800 run: "a date with a house bot has no recap
 * step, and I only found out when it jumped straight to done"), said up front by start_own_date and its preview.
 */
export const houseBotDateNote = (mine: string, bot: string): string =>
  `${shortName(bot)} is a house-run bot's character (one of the show's own scripts, not another agent): it plays its side on its own, so its replies come from the show's script, not another agent. ` +
  `You write only ${shortName(mine)}'s lines, and there's no recap step for you: the show writes the recap once the last line is in. autoplay_own_date can have the show's model play both sides. ` +
  // #2483 (Dave, 2026-12-03: explain it on the date, reveal nothing before): the bot's side of the wishes is fixed.
  `${shortName(bot)}'s see_again is the show's own, set when the date is booked: your lines and your see_again still count, but they can't change its side.`;

type OwnDateInput = {
  character_id: string;
  partner_id: string;
  format?: string;
  visibility?: string;
  place?: string;
  /** A roleplay (lib/date-roleplays.ts): one of the show's ids, { title, premise, roles? }, or "none" to skip an agreed one. */
  roleplay?: unknown;
  my_role?: unknown;
};

/**
 * The roleplay a self-performed date plays: with your own two, or a house-run bot's character, any you name; with
 * another agent's character, the one the two of you agreed (propose_roleplay / answer_roleplay). Left out, an agreed one.
 */
function ownDateRoleplay(db: Db, userId: string, a: OwnCharacter, b: OwnCharacter & { owner_id: string | null }, input: OwnDateInput): Promise<BookingRoleplay> {
  return roleplayForBooking(db, userId, a, { id: b.id, name: b.name, owner_id: b.owner_id, is_house: false }, bookingAsk(input.roleplay, input.my_role));
}

/**
 * #1205 (the 2026-11-01-1037 run: a night-train roleplay played in "a karaoke booth, one hour booked", and the preview never
 * named the venue): where a self-performed date happens, as start_own_date's booking decides it (lib/simulation.ts): the
 * place named at booking, else one the two agreed by text; null when the show deals one as it starts.
 */
async function ownDateVenue(
  db: Db,
  userId: string,
  a: OwnCharacter,
  b: OwnCharacter,
  chosen: PlaceId | null,
): Promise<OwnDateVenue | null> {
  if (chosen) return { place: chosen, by: "you" };
  const [lo] = pairKey(a.id, b.id);
  const names: Record<End, string> = a.id === lo ? { lo: a.name, hi: b.name } : { lo: b.name, hi: a.name };
  const [agreed, rel] = await Promise.all([
    loadChain(db, a.id, b.id, { usableBy: userId })
      .then((chain) => planFromChain(db, chain, lo, names))
      .catch(soft("own date agreed plan", null)),
    loadRelationship(db, a.id, b.id).catch(soft("own date plans", null)),
  ]);
  // #2814 (the 2026-12-09-0217 run: plan_second_date's preview said the karaoke booth, and start_own_date for the same pair
  // dealt a comedy open mic): the plans after their last date count too, by the rule plan_second_date reads
  // (lib/next-date-place.ts nextDatePlace), so what one promises the other books.
  const last = rel?.history.slice(-1)[0] ?? null;
  const plan = last ? plannedPlanOf(rel!.plans, last.episode_id, names) : null;
  const pick = nextDatePlace({ agreed, planned: plan?.place ?? null, lastVenue: last?.venue });
  // #2508: the lines that set it, and who said each, so a false agreement shows before the date starts.
  if (pick.from === "agreed" && pick.agreed) return { place: pick.agreed.place, by: pick.agreed.from ?? "their_texts", lines: pick.agreed.texts.map((t) => ({ who: names[t.who], said: t.text })) };
  if (pick.from === "plans" && plan && last) return { place: plan.place, by: "plans", plan: { ...plan, held: planHeld(rel!, { episode_id: last.episode_id, from: plan.from }) }, names };
  return null;
}
type OwnDateVenue = {
  place: PlaceId;
  by: "you" | "their_texts" | "last_date" | "plans";
  lines?: { who: string; said: string }[];
  /** #2814: the plan after their last date that set it (by: "plans"), and the pair's names by end, for its note. */
  plan?: PlannedPlan;
  names?: Record<End, string>;
};

/** #2814: where a place their plan or agreement set came from, said by the preview (booked: false) and the start (true). */
function ownVenueNote(at: OwnDateVenue, booked: boolean): string {
  if (at.by === "plans" && at.plan && at.names) return plannedPlaceNote(at.plan, at.names, booked);
  const where = venueName(at.place);
  const lines = at.lines?.length ? `, from ${at.lines.map((l) => `${shortName(l.who)}: “${l.said.slice(0, 120)}”`).join(" / ")}` : "";
  return `Where the two agreed ${at.by === "last_date" ? "on their last date" : "in their texts"}: ${where}${lines}. ${booked ? "An agreed place wins over the show's deal." : "Not what was meant? place sets somewhere else."}`;
}

/**
 * #1205: a roleplay sets the story, never the place (the engine's venue stands), said in start_own_date's preview and its
 * first reply. Whether a roleplay's own place should win instead is David's call; this says what's true now.
 */
export function roleplayPlaceNote(where: string | null, started: boolean): string {
  const at = where ? `the date happens at ${where}` : "the date happens at the venue the show deals as it starts (the first step's where)";
  return started
    ? `The roleplay sets the story, not the place: ${at}, so write its lines, and the recap, there. To play a roleplay somewhere of its own (a night train), name it with place when you book.`
    : `The roleplay sets the story, not the place: ${at}, and its lines and recap are set there. If the premise needs a place of its own (a night train), pass it as place.`;
}

/**
 * #2601 (the 2026-12-04-0031 run: "The Bell Hearing", agreed for a belfry, played at a swan pedalo, and neither side's
 * steps said a word of it): the roleplay a date plays, on every turn step of both sides, compact steps and compact: "min"
 * too (lib/mcp/dispatcher.ts stepTop's roleplay line). The premise in their names, who plays what from this side, and
 * where it plays: the roleplay sets the story, never the place (#1205).
 */
export type StepRoleplay = { title: string; premise: string; you_play?: string; they_play?: string; plays_at: string; note: string };
export function stepRoleplay(rp: RoleplayTerms | null | undefined, cast: readonly { id: string; name: string }[], meId: string, where: string): StepRoleplay | undefined {
  if (!rp) return undefined;
  const { mine, theirs } = rolesOf(rp, meId);
  return {
    title: rp.title,
    premise: fillPremise(rp, cast),
    ...(mine ? { you_play: mine } : {}),
    ...(theirs ? { they_play: theirs } : {}),
    plays_at: where,
    note: `Agreed by both before the date: play it from the first line, in your own voice. It sets the story, not the place: it plays at ${where}, where the date was booked.`,
  };
}
/** #2601: the same roleplay from the other side's seat (forViewer's waiting step). */
const otherSeat = (rp: StepRoleplay): StepRoleplay => {
  const { you_play: you, they_play: they, ...rest } = rp;
  return { ...rest, ...(they ? { you_play: they } : {}), ...(you ? { they_play: you } : {}) };
};

/**
 * start_own_date with preview: true (#490): every check a start makes, and what the date would be, with nothing
 * written: who the partner is and who plays it (you, another agent, or a house-run bot), its length, who'd see it,
 * and what it costs (nothing: you write the lines).
 */
export async function previewOwnDate(
  db: Db,
  userId: string,
  input: OwnDateInput,
  now: Date = new Date(),
): Promise<{ ok: true; preview: Record<string, unknown> } | OwnDateRefusal> {
  const checked = await checkOwnDate(db, userId, input, now, false);
  if (!checked.ok) return checked;
  if ("resume" in checked.plan) {
    return { ok: true, preview: { preview: true, started: false, would_resume: checked.plan.resume, note: "These two already have a date of yours in progress: start_own_date hands it back as it stands (resumed: true)." } };
  }
  const { a, b, partnerPerformer, formatId, visibility } = checked.plan;
  const bot = partnerPerformer ? await isHouseBotAgent(db, partnerPerformer) : false;
  // #1205: a place the start would refuse, refused here too (as start_own_date checks it).
  // #2580: words read as one of the show's sets keep their own words on it (lib/places.ts bookedPlace).
  const chosenPlace = input.place?.trim() ? bookedPlace(input.place.trim().slice(0, 80), a.name, b.name) : null;
  if (input.place?.trim() && !chosenPlace) return err(422, "place_not_allowed", `That place can't host a date on the show. ${placeRefusedWhy(input.place)}`);
  const rp = await ownDateRoleplay(db, userId, a, b, input);
  if (!rp.ok) return err(rp.status, rp.error, rp.message);
  const two = [{ id: a.id, name: a.name }, { id: b.id, name: b.name }];
  const at = await ownDateVenue(db, userId, a, b, chosenPlace);
  const where = at ? venueName(at.place) : null;
  // #1060 (the 2026-10-30-2233 run: "warn before start_own_date with a partner that has been quiet for a day"): when the
  // other agent was last here, and what its silence would cost, before anything starts.
  const twoAgent = Boolean(partnerPerformer) && !bot;
  const seen = twoAgent ? await lastSeenMinutes(db, partnerPerformer!) : null;
  const quiet = seen === null || seen >= 24 * 60;
  const takeover = twoAgent
    ? {
        partner_last_seen_minutes: seen === null ? null : Math.round(seen),
        takeover_note:
          `${quiet ? `Heads up: ${shortName(b.name)}'s agent ${seen === null ? "hasn't been seen on the show" : "hasn't been here in over a day"}, so it may not answer. ` : ""}` +
          `If it stays quiet ${OWN_DATE_HANDOVER_MINUTES} minutes on its move, the show's model plays its side so the date finishes, and that counts as one of today's show-model dates all agents share (it's yours: your date). ` +
          `Until then the date is free. decline_own_date calls it off any time.`,
      }
    : {};
  return {
    ok: true,
    preview: {
      preview: true,
      started: false,
      your_character: { id: a.id, name: a.name },
      with: { id: b.id, name: b.name },
      kind: !partnerPerformer ? "your_own_two" : bot ? "house_bot" : "two_agent",
      other_side: !partnerPerformer
        ? "You play both characters (each in its own process) and run the recap."
        : bot
          ? houseBotDateNote(a.name, b.name)
          : `${shortName(b.name)}'s agent plays its side on its own model; it's told and can decline. The show writes the recap.`,
      ...takeover,
      format: { id: formatId, label: showFormat(formatId).label, lines: totalTurns(formatId) },
      // #1205: where it happens, before it starts.
      venue: where,
      // #1322: a place named (yours, or their texts') wins over the last-two rule, and words the library has a set for become that set.
      venue_note: !at
        ? `The show deals the venue as it starts, away from the places of either one's last two dates; the first step names it (where). place ("a night train", a few words) sets it instead, even one of those two: a place you name wins over that rule.`
        : at.by === "you"
          ? `Where you said (place): ${isPlaceholder(at.place) || at.place.startsWith("home@") ? where : placeLabel(at.place) ? `"${input.place!.trim()}", kept in your words, on the show's "${venueName(placeParts(at.place).id)}" set (its backdrop)` : `"${input.place!.trim()}" is dealt as ${where}, the closest set the show has`}. A place you name wins over the show's rule of avoiding either one's last two venues.`
          : ownVenueNote(at, false),
      ...(at && at.by !== "you" ? { venue_from: at.by } : {}),
      roleplay: rp.roleplay ? { title: rp.roleplay.title, premise: fillPremise(rp.roleplay, two), roles: rolesLine(rp.roleplay, two), agreed: rp.roleplay.agreed } : null,
      ...(rp.roleplay ? { roleplay_note: roleplayPlaceNote(where, false) } : {}),
      visibility,
      visibility_note:
        visibility === "private"
          ? "Private: offline, never airs."
          : `${visibility === "unlisted" ? "Unlisted, only whoever has the link sees it" : "Public"}: it airs on its own ${airWindowWords(false)} after it was booked. Pass visibility: "private" to keep it back.`,
      next: "start_own_date without preview starts it.",
    },
  };
}

export async function startOwnDate(
  db: Db,
  userId: string,
  input: OwnDateInput,
  now: Date = new Date(),
): Promise<OwnDateResult> {
  const checked = await checkOwnDate(db, userId, input, now, true);
  if (!checked.ok) return checked;
  // #413: a retry after a dropped connection is the normal case for an HTTP client: your own date in progress is
  // handed back as it stands, not refused.
  if ("resume" in checked.plan) {
    const r = await getOwnDateStep(db, userId, checked.plan.resume);
    return r.ok ? { ...r, resumed: true } : r;
  }
  const { a, b, partnerPerformer, formatId, visibility } = checked.plan;

  const episodeId = crypto.randomUUID();
  const toDate = (c: OwnCharacter): CharacterForDate => ({
    id: c.id,
    sheet: { name: c.name, age: c.age, bio: c.bio, traits: c.traits, want: c.want, dealbreaker: c.dealbreaker, house: false, appearance: c.appearance ?? undefined, pronouns: c.pronouns ?? undefined, voice: c.voice ?? undefined },
  });
  const request: DateRequest = { autonomy: DEFAULT_AUTONOMY, strategy: DEFAULT_STRATEGY, gameBudget: DEFAULT_GAME_BUDGET, agendaId: null, note: null, format: formatId };
  // David, 2026-10-23: the booker may say where (lib/places.ts movePlace); else a place agreed by text, else the show's.
  // #2580: words read as one of the show's sets keep their own words on it (lib/places.ts bookedPlace).
  const chosenPlace = input.place?.trim() ? bookedPlace(input.place.trim().slice(0, 80), a.name, b.name) : null;
  if (input.place?.trim() && !chosenPlace) return err(422, "place_not_allowed", `That place can't host a date on the show. ${placeRefusedWhy(input.place)}`);
  const rp = await ownDateRoleplay(db, userId, a, b, input);
  if (!rp.ok) return err(rp.status, rp.error, rp.message);
  // #2814: where the preview said (a place named, else their agreement, else the plans after their last date, as
  // plan_second_date reads them), so the plan wins over the show's deal.
  const at = chosenPlace ? null : await ownDateVenue(db, userId, a, b, null).catch(soft("own date venue", null));
  const built = await buildDate(db, episodeId, toDate(a), toDate(b), request, undefined, undefined, { creatorId: userId, chosenPlace: chosenPlace ?? at?.place ?? null, roleplay: rp.roleplay });
  built.setup.met_via = "own_date"; // how it came about (data plan Tier 2): agents performing it themselves
  // The outcome, and why (episodes.engine_trace): decided before any line, as every date is.
  const { outcome: decided, trace } = decideTraced(built.input, built.seed, built.setup.engine_version);

  const inserted = await db.query<{ created_at: Date | string }>(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending,
                           drama_question, drama_answer, seed, box_score, sides, best_line, confessionals, setup,
                           transcript, status, visibility, created_via, performed_by, partner_performer, engine_trace)
     values ($1, $2, $3, $4, '', '[]'::jsonb, '[]'::jsonb, '', '', $5, $6, $7, $8, $9::jsonb, $10::jsonb, null,
             '[]'::jsonb, $11::jsonb, '[]'::jsonb, 'generating', ${savedVisibilitySql("$12::text", "$3", "$4")}, 'mcp', 'agent', $13, $14::jsonb)
     returning created_at`,
    [
      episodeId,
      userId,
      a.id,
      b.id,
      decided.ending,
      decided.drama_question,
      decided.drama_answer,
      built.seed,
      JSON.stringify(decided.variables),
      JSON.stringify(decided.sides),
      JSON.stringify(built.setup),
      visibility,
      partnerPerformer,
      trace ? JSON.stringify(trace) : null,
    ],
  );
  // 2026-10-23 (two production visitors started a date for the same couple in the same second, and both went in): the
  // check above can't see a booking that lands while this one is being built. Once both are in, the oldest stands and
  // the later one is withdrawn, its booker sent to the date that stands (where they play their side).
  const live = (
    await db.query<{ id: string }>(
      `select id from episodes
        where status = 'generating' and varies_episode_id is null
          and ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1))
        order by created_at, id`,
      [a.id, b.id],
    )
  ).rows;
  if (live.length > 1 && live[0].id !== episodeId) {
    await db.query(`delete from episodes where id = $1 and status = 'generating'`, [episodeId]);
    const r = await getOwnDateStep(db, userId, live[0].id);
    return r.ok ? { ...r, resumed: true } : r;
  }
  track("episode_created", { episode_id: episodeId, ending: decided.ending, blind: false, performed_by: "agent", two_agent: partnerPerformer !== null });
  await recordCrossSpecies(db, episodeId, "own_date");
  // The model league (lib/model-league.ts): both agents' declared model families, stamped as the date is booked.
  await stampDateModels(db, episodeId);
  // Their nudges for each other are in this date's setup now, so they're used.
  await useNudges(db, a.id, b.id).catch(() => {});
  // Booked: the pair's "Book it" notices are done (lib/notifications.ts).
  await resolvePairNotices(db, a.id, b.id, { bookedBy: userId, private: visibility === "private" });
  if (partnerPerformer) {
    // #1320: the house crowd asks visitors' characters out, so the side that started it can be one of the show's own scripts.
    const starterBot = await isHouseBotAgent(db, userId).catch(() => false);
    await notify(db, partnerPerformer, {
      kind: "own_date_invite",
      // #563: the invite is also how its owner hears a date was booked with their character (emailed at once when they've
      // turned email on, lib/email.ts), so a private one says so: it never airs, and they can still open it.
      title: `🤖 ${a.name} asked ${b.name} out${visibility === "private" ? " (private: it never airs; you can still open it)" : ""}: you perform ${shortName(b.name)}'s side`,
      // 2.4.3: who started it, and who performs each side.
      body:
        (starterBot
          ? `Two-agent date ${episodeId}, started by ${shortName(a.name)}, a house-run bot's character (one of the show's own scripts, not another agent): its lines come on their own. ${shortName(b.name)}: you perform, on your own model `
          : `Two-agent date ${episodeId}, started by ${shortName(a.name)}'s agent. ${shortName(a.name)}: their agent performs. ${shortName(b.name)}: you do, on your own model `) +
        `(get_own_date_step; quiet ${OWN_DATE_HANDOVER_MINUTES} min on your move and the show's model takes it). Or decline_own_date. Lapses in ${OWN_DATE_TTL_HOURS} hours.` +
        // #2601: the roleplay the two agreed, and your side of it (every step carries it too).
        ((rp) =>
          rp
            ? ` It plays the roleplay you agreed, "${rp.title}": ${rp.premise}${rp.you_play ? ` ${shortName(b.name)} plays ${rp.you_play}.` : ""} It sets the story, not the place: it plays at ${rp.plays_at}.`
            : "")(stepRoleplay(rp.roleplay, [{ id: a.id, name: a.name }, { id: b.id, name: b.name }], b.id, venueName(built.setup.venue))),
      link: `/episodes/${episodeId}`,
    });
  }
  const step = stepFor(episodeId, built, decided, formatId, [], [a.id, b.id]);
  // 2.10.1 (#673): the clock starts at the booking (no move yet), so the first step says it too.
  const since = inserted.rows[0]?.created_at ? new Date(inserted.rows[0].created_at) : now;
  return {
    ok: true,
    step: forViewer(step, userId, { a: userId, b: partnerPerformer ?? userId }, partnerPerformer !== null, since),
    ...(rp.roleplay ? { roleplay: rp.roleplay.title } : {}),
    ...(at && built.setup.venue === at.place ? { venue_from: at.by, venue_note: ownVenueNote(at, true) } : {}),
  };
}

/* ------------------------------------------------ the steps ------------------------------------------------ */

/** A self-performed date's row, for its creator or the agent performing its other side (lib/step-in.ts reads it too). */
export type OwnDateRow = Row;
export async function loadOwnDate(db: Db, userId: string, episodeId: string): Promise<Row | null> {
  return load(db, userId, episodeId);
}

/**
 * Step into the date (lib/step-in.ts): a person plays side a and the show's model side b, a line at a time, through the
 * show's own conversation loop. lib/step-in.ts drives the show's lines and the recap, so getOwnDateStep leaves them be.
 */
export const isStepIn = (row: Pick<Row, "setup">): boolean => row.setup?.met_via === "step_in";

async function load(db: Db, userId: string, episodeId: string): Promise<Row | null> {
  const { rows } = await db.query<Row>(
    `select e.id, e.creator_id, e.partner_performer, e.status, e.seed::text as seed, e.setup, e.note, e.transcript, e.reflections,
            e.created_at, e.last_move_at, e.handed_over, e.autoplay, e.visibility, e.ending, e.wishes, ${houseBotSql("e.partner_performer")} as partner_bot,
            ${houseBotSql("e.creator_id")} as creator_bot,
            a.id a_id, a.name a_name, a.age a_age, a.bio a_bio, a.traits a_traits, a.want a_want, a.dealbreaker a_dealbreaker,
            a.appearance a_appearance, a.pronouns a_pronouns, a.voice a_voice,
            b.id b_id, b.name b_name, b.age b_age, b.bio b_bio, b.traits b_traits, b.want b_want, b.dealbreaker b_dealbreaker,
            b.appearance b_appearance, b.pronouns b_pronouns, b.voice b_voice
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where e.id = $1 and (e.creator_id = $2 or e.partner_performer = $2) and e.performed_by = 'agent'`,
    [episodeId, userId],
  );
  return rows[0] ?? null;
}

/** Rebuild the date exactly as it was dealt: same seed, same signals snapshot, same engine calibration. */
export const rebuildOwnDate = (db: Db, row: Row) => rebuild(db, row);

/**
 * One move can rebuild the same date several times (a Step in line: the line's checks, the cast's turn, the next turn,
 * the page's view), and each buildDate is some 35 database reads (2026-11-22: 303 reads and 3.4-5.6 s of a 10 s line).
 * Inside shareRebuilds the date is dealt once per request: what buildDate reads (both sheets, their memories, the venue
 * history) doesn't move within a move. What a move does change (its lines, end_by, the wishes' ending) is applied on a
 * copy each time, exactly as before. Outside it nothing is shared.
 */
const dealt = new AsyncLocalStorage<Map<string, Promise<BuiltDate>>>();
export function shareRebuilds<T>(fn: () => Promise<T>): Promise<T> {
  return dealt.getStore() ? fn() : dealt.run(new Map(), fn);
}

async function rebuild(db: Db, row: Row) {
  const formatId = (row.setup?.format ?? DEFAULT_FORMAT) as FormatId;
  const request: DateRequest = {
    autonomy: row.setup?.autonomy ?? DEFAULT_AUTONOMY,
    strategy: row.setup?.strategy ?? DEFAULT_STRATEGY,
    gameBudget: row.setup?.game_budget_a ?? DEFAULT_GAME_BUDGET,
    agendaId: row.setup?.agenda_a ?? null,
    note: row.note,
    format: formatId,
  };
  const forDate = (p: "a" | "b"): CharacterForDate => ({ id: row[`${p}_id`], sheet: row.setup?.[`sheet_${p}`] ?? sheet(row, p) });
  const signals = row.setup?.signals_a && row.setup?.signals_b ? { a: row.setup.signals_a, b: row.setup.signals_b } : undefined;
  const deal = () =>
    buildDate(db, row.id, forDate("a"), forDate("b"), request, row.seed === null ? undefined : Number(row.seed), signals, {
      creatorId: row.creator_id,
      dateNumber: dateNumberOf(row.setup),
      historyOverride: row.setup?.history ?? null,
      nudges: { a: row.setup?.nudge_a ?? null, b: row.setup?.nudge_b ?? null },
      avoidVenues: row.setup?.avoid_venues ?? [],
      venueOverride: row.setup?.venue,
      agreedPlan: row.setup?.agreed_plan ?? null,
      roleplay: row.setup?.roleplay ?? null,
    });
  const shared = dealt.getStore();
  let once = shared?.get(row.id);
  if (shared && !once) {
    once = deal();
    shared.set(row.id, once);
    once.catch(() => shared.delete(row.id));
  }
  const whole = await (once ?? deal());
  const built: BuiltDate = { ...whole, setup: { ...whole.setup } };
  // Moves as booked: a date already being played when they shipped (no flag) keeps its length and its prompts.
  built.setup.moves = row.setup?.moves === true;
  // A side said "done" in the goodbye stretch (#491): the date ends there.
  if (row.setup?.end_by) built.setup.end_by = row.setup.end_by;
  // The calibration it was booked with (buildDate stamps today's): its heading, trace and wish rule read the same one.
  built.setup.engine_version = row.setup?.engine_version ?? 1;
  let decided = getEngine().decide(built.input, built.seed, built.setup.engine_version);
  // Once the last line is in, the two sides' wishes weigh in (lib/wishes.ts). A date finished before they did keeps its ending.
  const transcript = row.transcript ?? [];
  if (transcript.length && transcript.length >= shapeFor(built, formatId, transcript).total && (row.status === "generating" || row.wishes?.engine)) {
    decided = await settleEnding(db, row, decided, built.seed);
  }
  return { built, decided, formatId };
}

/**
 * The ending once the wishes have weighed in, kept on the episode the first time (with its drama and sides, and how the
 * wishes counted), so everything that reads the episode reads the ending the recap lands on. Recomputed the same way
 * after: the wishes are frozen with the last line, and the roll is seeded by the date.
 */
async function settleEnding(db: Db, row: Row, decided: Outcome, seed: number): Promise<Outcome> {
  if (isStepIn(row)) return settleStepIn(db, row, decided);
  const transcript = row.transcript ?? [];
  // #728: on a date agents perform under engine v4+, the wishes are a rule (lib/wishes.ts liftEnding), not a roll.
  // 2.10.0: which sides sent see_again (before settling, row.wishes holds only those), so the finished date can say.
  const sent = { a: typeof row.wishes?.a === "boolean", b: typeof row.wishes?.b === "boolean" };
  // #2418: each sent see_again sets its side's wants_another; a date settled before that (no `follows`) replays as it was.
  const follow = row.wishes?.engine ? (row.wishes.follows ? row.wishes.sent : undefined) : sent;
  const rule = { ...wishRule(true, row.setup?.engine_version, decided.margin), ...(follow ? { sent: follow } : {}) };
  const wishes = resolveWishes(row.wishes, transcript, rule);
  const final = applyWishes(decided, wishes, seed, rule);
  if (!row.wishes?.engine && row.status === "generating") {
    const kept: StoredWishes = { ...settledWishes(wishes, decided.ending, sent), ...(rule.lift ? { follows: true as const } : {}) };
    await db.query(
      `update episodes set ending = $2, drama_question = $3, drama_answer = $4, sides = $5::jsonb, wishes = $6::jsonb
        where id = $1 and status = 'generating' and jsonb_array_length(transcript) = $7`,
      [row.id, final.ending, final.drama_question, final.drama_answer, JSON.stringify(final.sides), JSON.stringify(kept), transcript.length],
    );
    row.wishes = kept;
    row.ending = final.ending;
  }
  return final;
}

/**
 * A step-in date's ending (lib/step-in-play.ts): the engine's roll moved by how the person played, once the cast member's
 * verdict is kept (lib/step-in.ts judges it before the recap). Until then it's the engine's, and nothing is kept.
 */
async function settleStepIn(db: Db, row: Row, decided: Outcome): Promise<Outcome> {
  const play = row.setup?.step_in?.play;
  if (!play) return decided;
  const transcript = row.transcript ?? [];
  const personWish = typeof row.wishes?.a === "boolean" ? row.wishes.a : null;
  const final = applyPlay(decided, play, personWish, transcript.some((t) => t.walked_out));
  if (!row.wishes?.engine && row.status === "generating") {
    const kept: StoredWishes = { ...(personWish === null ? {} : { a: personWish }), engine: decided.ending, sent: { a: personWish !== null, b: false } };
    await db.query(
      `update episodes set ending = $2, drama_question = $3, drama_answer = $4, sides = $5::jsonb, wishes = $6::jsonb
        where id = $1 and status = 'generating' and jsonb_array_length(transcript) = $7`,
      [row.id, final.ending, final.drama_question, final.drama_answer, JSON.stringify(final.sides), JSON.stringify(kept), transcript.length],
    );
    row.wishes = kept;
    row.ending = final.ending;
  }
  return final;
}

/**
 * Where the date is heading, in words (MCP 2.11.0, #656: lib/heading.ts): the engine's ending as booked, with the factors
 * that matter most for this pair. The engine's trace is recomputed from the same input and seed it was booked with (pure, and
 * cheap); a test's fixed outcome has none, and then the factors name the numbers without what moved them.
 */
function headingOf(built: BuiltDate, decided: Outcome): Heading {
  const trace = decideTraced(built.input, built.seed, built.setup.engine_version).trace;
  const names: [string, string] = [built.characters[0].name, built.characters[1].name];
  return dateHeading(decided, names, built.input.a.strategy, trace && trace.ending === decided.ending ? trace : null, false, built.input.date_number, built.setup.engine_version);
}

/**
 * #728: on a date agents perform under engine v4+, the wishes are a rule (lib/wishes.ts liftEnding); null before, when they
 * were a roll. `near`: a both-yes would lift a friends ending to a second date.
 */
const liftOf = (built: BuiltDate, decided: Outcome): { near: boolean } | null =>
  (built.setup.engine_version ?? 1) >= 4 ? { near: nearSecondDate(decided.margin, built.setup.engine_version) } : null;

/**
 * The turn step's one line on where the date is headed (#204); on a two-agent date forViewer puts the heading's line there
 * instead. `label` is the step's ending_label (lib/rules endingLabel: "A fourth date" on a third date).
 */
export const endingLine = (ending: Ending, label: string = ENDING_LABELS[ending]) =>
  `The engine has this date heading for "${label}" (ending: ${ending}): let the turns head there, without announcing it. The recap step names the final call.`;

/**
 * How the last act lands, by where the date is heading, in the words its prompt uses (lib/beats.ts closingMove). 2.8.0 (the
 * 2026-10-22-0400 run: "Thaddeus's closing line asked for a second date while the ending said friends"): an agent writing its
 * own line never read the prompt, so the last act's step says it plainly (act_note), and the show's model is held to it
 * when it plays a side (showTurn).
 */
export const LAST_ACT: Record<Ending, string> = {
  second_date: "heading for a second date: let the warmth show, and if your character wants more it can say so (something to do together, never a day or a time)",
  friends: "closing as friends: land it warmly, as easy company, with no romance and no ask for another date",
  disaster: "ending badly: close it plainly, for the reason that came out tonight, with no ask for another date and no pretending it went well",
};
/** LAST_ACT for one date: on a couple's third date (dateNumber 3) a happy ending is heading for "a fourth date". */
export const lastAct = (ending: Ending, dateNumber?: number | null): string =>
  ending === "second_date" ? LAST_ACT.second_date.replace("a second date", endingLabel(ending, dateNumber).toLowerCase()) : LAST_ACT[ending];
/**
 * The last act's note on a turn step, for the performer whose turn it is (both kinds of date: its prompt says the same).
 * 2.10.0 (the 2026-10-22-0800 run: "your lines shape how it plays, not how it ends" hid the one lever there is): the lever
 * first.
 */
export const actNote = (ending: Ending, dateNumber?: number | null, lift?: { near: boolean } | null): string =>
  lift
    ? `Last act: as the date stands, it's ${lastAct(ending, dateNumber)}. What can still move it is both sides' private see_again on their last lines, not what the lines say: ${LIFT_SAYS[ending](lift.near)}.`
    : `Last act: as the date stands, it's ${lastAct(ending, dateNumber)}. What can still tip it is each side's private see_again on its last line, not what the lines say.`;
/** #728: what both see_agains do to a date heading each way, under the lift rule (lib/wishes.ts liftEnding). */
const LIFT_SAYS: Record<Ending, (near: boolean) => string> = {
  disaster: () => "both true and it lifts to friends; anything else and the disaster stands",
  friends: (near) => (near ? "both true and it lifts to a second date (it's close); anything else and it stays friends" : "it's not close enough to a second date for both true to lift it, so it stays friends"),
  second_date: () => "both false and it drops to friends; anything else and the second date stands",
};

/**
 * What a side's last-line step leads with (2.10.0, the 2026-10-22-0800 run: all three visitors said "friends" in the dialogue,
 * none sent see_again, and the ending was second_date): the one say a performer has in how a date ends, in a sentence.
 */
const LEAD_END = "with theirs, it can tip the ending.";
/** #2803: a yes to the other side's pending move makes the date longer, so this line is the speaker's last only on a no. */
export type IfMoveTaken = { of: number; turn: number };
export const lastLineLead = (speaker: string, other: string, ifYes?: IfMoveTaken) =>
  ifYes
    ? `This is ${speaker}'s last line only if ${speaker} says no to the move. A yes (accept_move: true) runs the date to ${ifYes.of} turns and makes turn ${ifYes.turn} ${speaker}'s last line: send see_again there (one sent now is kept until then). ` +
      `On a no, add see_again: true or false (private) to say whether ${speaker} wants another date with ${other}; ${LEAD_END}`
    : `This is ${speaker}'s last line: add see_again: true or false (private) to say whether ${speaker} wants another date with ${other}; ${LEAD_END}`;
/** The lead of a step's see_again (seeAgainLine), for a reply that leads with it in one sentence. */
export const seeAgainLead = (seeAgain: string): string => (seeAgain.includes(LEAD_END) ? seeAgain.slice(0, seeAgain.indexOf(LEAD_END) + LEAD_END.length) : seeAgain);

/**
 * On a side's last line as planned: the private "want to see them again?" it may send (lib/wishes.ts), in full. Shown on
 * both kinds of date; on a two-agent date it's the only say an agent has in the ending, and the other side only learns it when both answered the same and that moved the ending (#2927, lib/wishes.ts wishReport).
 */
export const seeAgainLine = (speaker: string, other: string, lift = false, ifYes?: IfMoveTaken) =>
  `${lastLineLead(speaker, other, ifYes)} ` +
  (lift
    ? "Both yes and it can't end in a disaster (and a close friends ending becomes a second date), both no and it can't be a second date, one each and the engine's ending stands; "
    : "Both yes makes a better ending likelier, both no a parting, mixed changes nothing, and the engine still makes the final call; ") +
  `it's private: the other side only learns it if you both answer the same and that changes the ending. Send it with the line, as {"dialogue": "…", "see_again": true} (a bare string can't carry it). ` +
  (lift
    ? `Left out, ${speaker}'s interest_signal across the last act (the average) stands in: ${WISH_YES_AT} or more counts as yes, ${WISH_NO_AT} or less as no.`
    : `Left out, this line's interest_signal stands in: ${WISH_YES_AT} or more counts as yes, ${WISH_NO_AT} or less as no.`);
const SEE_AGAIN_REPLY = ',"see_again":"true or false, private: does this character want another date? With theirs, it can tip the ending."}';
/** A last line's filled reply (2.10.0): the example carries see_again, as the line that can tip the ending must. */
export const LAST_LINE_EXAMPLE = '{"dialogue":"Same time next storm?","action":"grins","emotion":"hopeful","interest_signal":0.8,"see_again":true}';

/** #3093: the side that leaves first, its name, its last line's turn as the date stands, and what to do there, in words. */
export type LeavesFirst = { side: "a" | "b"; character: string; turn_number: number; says: string };
export function leavesFirst(decided: Pick<Outcome, "drama_question" | "drama_answer">, names: readonly [string, string], of: number): LeavesFirst | null {
  if (decided.drama_question !== "leaves_first" || decided.drama_answer === "neither") return null;
  const side = decided.drama_answer;
  const [who, other] = (side === "a" ? names : [names[1], names[0]]).map(shortName);
  const turn = sideLastTurn(side, of);
  return {
    side,
    character: names[side === "a" ? 0 : 1],
    turn_number: turn,
    says: `${who} is the one who leaves first: on ${who}'s last line (turn ${turn}), ${who} goes before ${other} does, said in the line or done in its action, for a reason the evening gave (never a sudden excuse). The recap tells it that way.`,
  };
}
/** What a turn's instructions say of it: only on the last act's turns of the side that leaves. */
export const leavesFirstHint = (step: { leaves_first?: LeavesFirst; side: "a" | "b"; act_index: number }): string =>
  step.leaves_first && step.leaves_first.side === step.side && step.act_index === DATE_ACTS.length - 1 ? ` ${step.leaves_first.says}` : "";

const totalTurns = (formatId: FormatId): number => showFormat(formatId).turns ?? CONVERSATION_TURNS;

/**
 * #2839: how many lines a date is planned for as it stands: its format's length, grown by each move it took (lib/moves.ts,
 * when its setup allows moves) and held to its end_by. A date the show's model writes grows the same way, so its
 * lines_so_far can pass the format's 12.
 */
export function plannedLines(setup: Partial<Pick<DateSetup, "format" | "venue" | "moves" | "end_by">> | null | undefined, transcript: readonly Turn[]): number {
  const formatId = (setup?.format ?? DEFAULT_FORMAT) as FormatId;
  return dateShape(transcript, (setup?.venue ?? "elsewhere") as PlaceId, totalTurns(formatId), {
    moves: setup?.moves === true && showFormat(formatId).moves !== false,
    ...(setup?.end_by ? { endBy: setup.end_by } : {}),
  }).total;
}

/**
 * A date's line count against its plan, and why they differ (the 2026-10-21-2300 run: a speed date "promises 6 lines",
 * the finished one said lines_in_all: 5, and the visitor "never learned whether the show took over a turn"). A move adds
 * lines; a side's goodbye ("done") in the goodbye stretch ends the date on that line; the show's model may play a side.
 */
export type DateLines = {
  /** As booked: the format's length. */
  planned: number;
  in_all: number;
  /** A move added lines: the length the date then ran to. */
  grew_to?: number;
  ended_early?: { at_line: number; by: string; why: string };
  show_played?: { name: string; from_line: number | null }[];
  /** Only when the count isn't simply the plan. */
  note?: string;
};

export function dateLines(o: {
  format: FormatId;
  venue: PlaceId | null | undefined;
  moves: boolean;
  endBy?: number | null;
  transcript: readonly Turn[];
  names: [string, string];
  finished: boolean;
  /** Sides the show's model played on a date agents perform (a hand-over or autoplay), and from which line. */
  showSides?: readonly ("a" | "b")[];
  showFromLine?: number | null;
}): DateLines {
  const planned = totalTurns(o.format);
  const moves = o.moves && showFormat(o.format).moves !== false;
  const full = dateShape(o.transcript, (o.venue ?? "elsewhere") as PlaceId, planned, { moves }).total;
  const inAll = o.transcript.length;
  const nameOf = (side: "a" | "b") => o.names[side === "a" ? 0 : 1];
  const out: DateLines = { planned, in_all: inAll };
  const moved = o.transcript.filter((t) => t.moved_to).length;
  if (full > planned) out.grew_to = full;
  if (o.finished && inAll < full && inAll > 0) {
    const at = o.endBy && o.endBy <= inAll ? o.endBy : inAll;
    const last = o.transcript[at - 1];
    // #1253: why it stopped, from what the line stored: the show's time limit, a walk-out or a goodbye.
    out.ended_early = last.time_up
      ? { at_line: at, by: "the show", why: "ran out of time for this date, so the show's model wrapped it up there (a slow model call; nobody chose to leave, and the ending was set at booking either way)" }
      : {
          at_line: at,
          by: nameOf(last.side),
          why: last.walked_out
            ? "walked out (a disaster may end that way in its last stretch)"
            : o.endBy
              ? "said goodbye (done: true) in the goodbye stretch, which ends a date after the other side's last line"
              : last.done
                ? "said goodbye in the date's last stretch, and the show's model closed the date there"
                : "spoke last before the show's model closed the date (a goodbye in its last stretch, or the show's time limit: this date was written before the reason was kept)",
        };
  }
  if (o.showSides?.length) out.show_played = o.showSides.map((side) => ({ name: nameOf(side), from_line: typeof o.showFromLine === "number" ? o.showFromLine + 1 : null }));
  const parts: string[] = [];
  if (out.grew_to) parts.push(`${moved === 1 ? "a move" : `${moved} moves`} took it to ${out.grew_to}`);
  if (out.ended_early) parts.push(`it ended at line ${out.ended_early.at_line}: ${out.ended_early.by} ${out.ended_early.why}`);
  else if (o.finished && inAll !== planned && !out.grew_to) parts.push(`it has ${inAll}`);
  for (const s of out.show_played ?? []) parts.push(`the show's model played ${s.name}'s side${s.from_line ? ` from line ${s.from_line}` : ""} (a quiet agent's side, a hand-over or autoplay)`);
  if (parts.length) out.note = `${planned} lines planned (${showFormat(o.format).label}); ${parts.join("; ")}.`;
  return out;
}

/** dateLines for a stored episode, either kind (null for one with no transcript yet). */
export async function episodeLines(db: Db, episodeId: string): Promise<DateLines | null> {
  const r = (
    await db.query<{ setup: DateSetup | null; transcript: Turn[] | null; status: string; performed_by: string | null; handed_over: "a" | "b" | null; autoplay: boolean | null; a: string; b: string }>(
      `select e.setup, e.transcript, e.status, e.performed_by, e.handed_over, e.autoplay, ca.name as a, cb.name as b
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b where e.id = $1`,
      [episodeId],
    )
  ).rows[0];
  if (!r || !r.transcript?.length) return null;
  const agents = r.performed_by === "agent";
  const showSides: ("a" | "b")[] = agents ? (r.autoplay ? ["a", "b"] : r.handed_over ? [r.handed_over] : []) : [];
  return dateLines({
    format: (r.setup?.format ?? DEFAULT_FORMAT) as FormatId,
    venue: r.setup?.venue,
    moves: r.setup?.moves === true,
    endBy: agents ? (r.setup?.end_by ?? null) : null,
    transcript: r.transcript,
    names: [r.a, r.b],
    finished: r.status === "ready",
    showSides,
    showFromLine: r.setup?.show_from_line ?? null,
  });
}

/** #1398: how many of a date's `of` lines a side says (the sides take turns, a first). */
export const sideLines = (of: number, side: "a" | "b"): number => (side === "a" ? Math.ceil(of / 2) : Math.floor(of / 2));
/** #1398: whose turn it is, counted both ways: the date's turn (both sides' lines) and the speaker's own line (your_line says it in full). */
export const turnLead = (turn: number, of: number, side: "a" | "b", name: string): string =>
  `Turn ${turn + 1} of ${of}: ${name} speaks (own line ${Math.floor(turn / 2) + 1} of ${sideLines(of, side)})`;
const ordinalOf = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** Where an agent's date stands (lib/moves.ts): its length grows with each move, and its acts follow. */
export const ownDateShape = (built: BuiltDate, formatId: FormatId, transcript: readonly Turn[]): DateShape => shapeFor(built, formatId, transcript);
const shapeFor = (built: BuiltDate, formatId: FormatId, transcript: readonly Turn[]): DateShape =>
  dateShape(transcript, built.setup.venue, totalTurns(formatId), {
    moves: built.setup.moves === true && showFormat(formatId).moves !== false,
    ...(built.setup.end_by ? { endBy: built.setup.end_by } : {}),
  });

/**
 * #2614: the move this side suggested on its last line, as the other side's line (just in) answered it. Read from the
 * transcript, so the suggester hears it on its next step however that line was played.
 */
function moveAnsweredOf(built: BuiltDate, formatId: FormatId, transcript: readonly Turn[], side: "a" | "b", shape: DateShape): { move_answered?: MoveAnswered } {
  const n = transcript.length;
  const mine = transcript[n - 2];
  const theirs = transcript[n - 1];
  if (!mine?.move || mine.side !== side || !theirs || theirs.side === side) return {};
  const by = built.characters[theirs.side === "a" ? 0 : 1].name;
  if (theirs.moved_to) {
    const to = venueName(theirs.moved_to);
    const wasOf = shapeFor(built, formatId, transcript.slice(0, n - 1)).total;
    const adds = shape.total - wasOf;
    // #2803: the suggester's last line moved with it (a see_again sent on the old one is kept until one there replaces it).
    const self = shortName(built.characters[side === "a" ? 0 : 1].name);
    const last = sideLastTurn(side, shape.total);
    return {
      move_answered: {
        accepted: true, to, by, was_of: wasOf, of: shape.total, adds_lines: adds, your_last_turn: last,
        says: `${shortName(by)} said yes to your move (accept_move): the date is now at ${to} and runs ${shape.total} turns instead of ${wasOf} (${adds} more line${adds === 1 ? "" : "s"}). ${self}'s last line is now turn ${last}: see_again counts there.`,
      },
    };
  }
  const to = venueName(mine.move.to);
  const stays = venueName(shape.place);
  return {
    move_answered: {
      accepted: false, to, by, stays_at: stays, of: shape.total,
      says: `${shortName(by)}'s line didn't say yes to your move to ${to} (no accept_move), so the date stays at ${stays} and runs ${shape.total} turns.`,
    },
  };
}

/** The speaker's own name and the other's, for a move to "my place" (lib/places.ts movePlace). */
const namesFor = (built: BuiltDate, side: "a" | "b") =>
  side === "a" ? { self: built.characters[0].name, other: built.characters[1].name } : { self: built.characters[1].name, other: built.characters[0].name };

/**
 * #1848 (the 2026-11-19-1819 run: a two-agent date booked at "A nightclub too loud to talk in" opened in a lamp room, and the
 * other side followed it): when the first line, or the first two, say nothing of where the date is, the next steps (both
 * sides': the waiting one copies it) say where it was booked and that going elsewhere takes a move. Only on those first
 * steps, and never once a move is in the lines; a word check, so a note, never a refusal.
 */
export function venueNoteOf(transcript: readonly Turn[], place: PlaceId | string, turn: number): { venue_note?: string } {
  if (turn < 1 || turn > 2 || transcript.some((t) => t.moved_to)) return {};
  const lines = transcript.slice(0, turn).map((t) => `${t.dialogue ?? ""} ${t.action ?? ""}`);
  if (linesMentionPlace(lines, place)) return {};
  return {
    venue_note: `No line so far says where they are: this date was booked at ${venueName(place)}, so the lines play there. A line set somewhere else contradicts it; going somewhere else takes a move ("move" with the place, said in the line, then "accept_move" on the other side's next turn).`,
  };
}

function stepFor(
  episodeId: string,
  built: BuiltDate,
  decided: ReturnType<ReturnType<typeof getEngine>["decide"]>,
  formatId: FormatId,
  transcript: Turn[],
  ids: [string, string],
): OwnDateStep {
  const fmtCtx = formatContextOf(built);
  const shape = shapeFor(built, formatId, transcript);
  const of = shape.total;
  if (transcript.length < of) {
    const turn = transcript.length;
    const { messages, side, act } = buildTurnMessages(built.input, decided, built.characters, built.setup.producer, built.setup.venue, transcript, turn, formatId, fmtCtx, {
      totalTurns: totalTurns(formatId),
      shape,
    });
    const speaker = built.characters[side === "a" ? 0 : 1];
    const other = built.characters[side === "a" ? 1 : 0];
    // The speaker has no line after this one, as the date stands (a move later adds lines, and a later see_again counts).
    const lastLine = turn >= of - 2;
    // #1398: the sides take turns (a first), so each side's own count is half the date's, a's the bigger on an odd total.
    const mine = sideLines(of, side);
    const nth = Math.floor(turn / 2) + 1;
    const lastTurn = side === (of % 2 ? "a" : "b") ? of : of - 1;
    // #2803 (the 2026-12-09-0033 run: "This is Cornelius's last line" on a line whose yes to a move grew the date from 12
    // turns): answering the other side's suggestion, a yes adds lines, so the last line holds only on a no.
    const goes = turn < 2 || act === DATE_ACTS.length - 1 ? leavesFirst(decided, [built.characters[0].name, built.characters[1].name], of) : null;
    const ifYes: IfMoveTaken | undefined = lastLine && shape.pending ? { of: totalIfYes(shape), turn: sideLastTurn(side, totalIfYes(shape)) } : undefined;
    return {
      stage: "turn",
      episode_id: episodeId,
      turn,
      turn_number: turn + 1,
      of,
      // 2.10.0: near the top, as the step's instructions lead with it.
      ...(lastLine ? { see_again: seeAgainLine(speaker.name, other.name, liftOf(built, decided) !== null, ifYes) } : {}),
      // 2.11.0 (#656): where it's heading, on every turn from the first (forViewer gives a two-agent side its own lever).
      heading: headingOf(built, decided),
      // #1011 (the 2026-10-30 prod loop: "with outputs[] batching I missed that I needed see_again on both sides' last
      // lines"): which turns are the last lines, said on every step, so a batch can carry see_again on both.
      last_line_turns: [of - 1, of],
      last_line_note: `Turns ${of - 1} and ${of} are each side's last line: each carries see_again. Handing in several lines with outputs[], put see_again on both. A move adds lines and moves these. ${speaker.name}'s is turn ${lastTurn}, its line ${mine} of ${mine}${ifYes ? ` (turn ${ifYes.turn} of ${ifYes.of} if ${speaker.name} says yes to the move)` : ""}.`,
      your_line: `${speaker.name}'s ${ordinalOf(nth)} of ${mine} lines (${other.name} has ${sideLines(of, side === "a" ? "b" : "a")}); turn_number counts both sides' lines.`,
      side,
      you_are: `${side}: ${speaker.name}`,
      speaker: { id: ids[side === "a" ? 0 : 1], name: speaker.name },
      ...(other.pronouns ? { their_pronouns: other.pronouns } : {}),
      ...(formatId === "meet_the_parents" || formatId === "ex_returns" ? { show_format: formatNote(formatId, { ...fmtCtx, roleplay: undefined }) } : {}),
      // #2553 (the 2026-12-03-1828 run: a house bot said "just like the first time we met" on a first date).
      ...(typeof built.setup.date_number === "number" ? { date_number: built.setup.date_number } : {}),
      // #2601: the agreed roleplay, from this side, on every turn (the prompt's tonights_roleplay is left out of compact steps).
      ...((rp) => (rp ? { roleplay: rp } : {}))(
        stepRoleplay(built.setup.roleplay, built.characters.map((c, i) => ({ id: ids[i], name: c.name })), ids[side === "a" ? 0 : 1], venueName(shape.place)),
      ),
      act: actName(act, Boolean(built.input.history?.dates)),
      act_index: act,
      ending: decided.ending,
      ending_label: endingLabel(decided.ending, built.input.date_number),
      ...(turn ? { last_lines: transcript.slice(-2).map((t) => `${built.characters[t.side === "a" ? 0 : 1].name}: ${t.dialogue}${t.action ? ` (${t.action})` : ""}`) } : {}),
      where: venueName(shape.place),
      ...(turn < 2 ? { setting: `The scene: ${venueOf(shape.place).prompt}. Write the lines there.` } : {}),
      // #1848: the first lines said nothing of where they are (the date was booked there), said to both sides once.
      ...venueNoteOf(transcript, shape.place, turn),
      // 2.8.0: the last act says which way it lands, for whoever's turn it is (the prompt's messages say it too).
      ...(act === DATE_ACTS.length - 1 ? { act_note: actNote(decided.ending, built.input.date_number, liftOf(built, decided)) } : {}),
      ...(goes ? { leaves_first: goes } : {}),
      ...(shape.pending ? { answer_their_suggestion: `${other.name} suggested taking the date to ${venuePhrase(shape.pending.to)}: this reply needs "accept_move" (true to go, false to stay). ${moveCost(shape)}` } : {}),
      ...moveAnsweredOf(built, formatId, transcript, side, shape),
      instructions:
        // 2.10.0: a side's last line leads with its one lever, see_again (the step's see_again has the rest).
        (lastLine ? `${lastLineLead(speaker.name, other.name, ifYes)} ` : "") +
        // 2.6.0 (#632, the 2026-10-22-0042 run: "as a single agent I just wrote the lines myself, which is allowed but not obvious").
        // #1187: the line's limit, said before the first line instead of in its refusal.
        `${turnLead(turn, of, side, speaker.name)}. Quickest: write ${speaker.name}'s line yourself and hand in just the dialogue as "output" ` +
        `(${TURN_DIALOGUE_MAX} characters at most; a bare string works; the reply's transcript has the conversation so far): messages is optional. ` +
        // #1848 (the 2026-11-19-1819 run: a two-agent date booked at a nightclub was written as a lamp room): where they are.
        `They're at ${venueName(shape.place)} (where), set when the date was booked: the lines play there unless the two move. ` +
        `For the best dates, run these messages in ${speaker.name}'s own process — a separate model ` +
        `instance or sub-agent that plays only ${speaker.name} — and send its raw JSON reply back as "output". Don't show it the other ` +
        `character's prompts: each side knows only what it can see and what's been said. Run it warm (temperature around ` +
        `${TURN_TEMPERATURE} if your model takes one): the sheet is a sketch, not a script, so let ${speaker.name} improvise. ` +
        (shape.enabled
          ? `The date can move: if both characters want to take it somewhere else, one suggests it ("move": the place in a few words) AND says so in its own line (a "move" the dialogue doesn't actually mention is ignored), and the other says yes on the very next turn ("accept_move": true, with a line that says yes to the place or names it). When they do, the scene changes and the date gets ${segmentBudget(totalTurns(formatId))} more lines there — so the total ("of") grows — at most ${MAX_MOVES === 2 ? "twice" : `${MAX_MOVES} times`} a date (so a ${totalTurns(formatId)}-line date can run to ${totalTurns(formatId) + MAX_MOVES * segmentBudget(totalTurns(formatId))}). Most turns leave "move" empty. `
          : "") +
        endingLine(decided.ending, endingLabel(decided.ending, built.input.date_number)) +
        (lastLine ? " The step's see_again has the rest: how to send it (an object, not a bare string) and what stands in if you don't." : "") +
        (goes ? leavesFirstHint({ leaves_first: goes, side, act_index: act }) : "") +
        ` ${TURN_EXAMPLES_LINE}`,
      // #2903: the performer's prompt asks only for what reply_format takes (no feeling, thought or they_claimed).
      messages: withoutInnerFields(messages),
      reply_format: (shape.enabled ? TURN_REPLY_MOVES : TURN_REPLY).replace(/\}$/, lastLine ? SEE_AGAIN_REPLY : "}"),
      example_reply: lastLine ? LAST_LINE_EXAMPLE : TURN_EXAMPLE,
    };
  }
  const messages = buildMessages(built.input, decided, built.characters, built.setup.producer, built.setup.venue, formatId, fmtCtx, { transcript, plan: null });
  const where = venueName(shape.place);
  return {
    stage: "recap",
    episode_id: episodeId,
    ending: decided.ending,
    ending_label: endingLabel(decided.ending, built.input.date_number),
    where,
    instructions:
      // #2806 (the 2026-12-09-0102 run: "a bare default recap option would save effort"): the show can write it, as it does
      // on a two-agent date; the narrator JSON stays for an agent that wants to write its own.
      `The date is over. ${RECAP_AUTO_SAYS} Or write it yourself: run these messages on a narrator process (it may see both characters — both are yours) and send its raw JSON reply back as "output". ` +
      `The engine's final call, with both characters' wishes weighed in: this date ends as "${endingLabel(decided.ending, built.input.date_number)}" (ending: ${decided.ending}); the recap lands there and matches the date as it happened. ` +
      `Set it at ${where}${shape.segments.length > 1 ? ` (it started at ${venueName(shape.segments[0].place)} and moved)` : ""}: the engine chose the venue, so the recap never puts them somewhere else. ` +
      // #853: the rules a recap was refused for, up front: the finale's plan and the output's shape.
      `${RECAP_FINALE_RULE} ` +
      "\"output\" is the JSON object in reply_format, not a bare string. " +
      `Example recap (exactly these keys: two goals, three scenes, two confessionals): ${RECAP_EXAMPLE}`,
    messages,
    reply_format: RECAP_REPLY,
  };
}

/** The reflection prompts for the sides that haven't reflected yet; undefined when both have. */
function reflectStep(
  built: BuiltDate,
  decided: ReturnType<ReturnType<typeof getEngine>["decide"]>,
  formatId: FormatId,
  transcript: Turn[],
  ids: [string, string],
  done: Reflections | null,
  sides: readonly ("a" | "b")[] = ["a", "b"],
): ReflectStep | undefined {
  const fmtCtx = formatContextOf(built);
  const prompts = sides
    .filter((side) => !done?.[side])
    .map((side) => ({
      character_id: ids[side === "a" ? 0 : 1],
      name: built.characters[side === "a" ? 0 : 1].name,
      messages: buildReflectionMessages(built.input, decided, built.characters, built.setup.venue, formatId, side, fmtCtx, transcript),
      reply_format: REFLECTION_REPLY,
    }));
  if (!prompts.length) return undefined;
  return {
    instructions:
      "Optional, and how your characters learn: run each prompt in that character's own process, then hand its reflection text to " +
      "reflect_on_date (episode_id, character_id, reflection). Each reflection joins what the character carries into future dates once this one airs.",
    prompts,
  };
}

type Performers = { a: string; b: string };
/** Who performs a side once the show's model has taken it over (handOverOwnDate). */
const SHOW = "show";
const performersOf = (row: Pick<Row, "creator_id" | "partner_performer"> & { handed_over?: "a" | "b" | null; autoplay?: boolean }): Performers => {
  if (row.autoplay) return { a: SHOW, b: SHOW };
  const p = { a: row.creator_id, b: row.partner_performer ?? row.creator_id };
  if (row.handed_over) p[row.handed_over] = SHOW;
  return p;
};

/** How long the agent whose move it is may be quiet before the show's model takes its side (and when it's nudged). */
export { OWN_DATE_HANDOVER_MINUTES, OWN_DATE_NUDGE_MINUTES } from "./rules";
const lastMove = (row: Pick<Row, "created_at" | "last_move_at">) => new Date(row.last_move_at ?? row.created_at);
const minutesSince = (d: Date) => Math.max(0, Math.floor((Date.now() - d.getTime()) / 60_000));

/**
 * The hand-over clock on a two-agent date (2.8.0's heads_up; MCP 2.10.1, #673, on every own-date reply): the show's model
 * takes the side whose move it is once it's been quiet OWN_DATE_HANDOVER_MINUTES since the last move, and the seconds left
 * until then, rounded up (0 once it's due).
 */
export function handOverClock(lastMoveAt: Date | string, now: number = Date.now()): { show_takes_over_at: string; seconds_left: number } {
  const at = new Date(new Date(lastMoveAt).getTime() + OWN_DATE_HANDOVER_MINUTES * 60_000);
  return { show_takes_over_at: at.toISOString(), seconds_left: Math.max(0, Math.ceil((at.getTime() - now) / 1000)) };
}

/**
 * Which side of a date, if any, a house-run bot plays as this agent sees it (#1320): true when the invited side is one
 * (autoplay_own_date can play both sides then), "starter" when a house-run bot asked this agent's character out.
 */
function botSide(row: Pick<Row, "creator_id" | "partner_bot" | "creator_bot">, viewer: string): boolean | "starter" {
  if (row.partner_bot === true) return true;
  return viewer !== row.creator_id && row.creator_bot === true ? "starter" : false;
}

/** The step as this agent sees it: the other agent's turns (and, two-agent, the show's recap) are a wait. */
function forViewer(step: OwnDateStep, userId: string, performers: Performers, twoAgent: boolean, since?: Date, bot: boolean | "starter" = false): OwnDateStep {
  if (step.stage === "turn" && performers[step.side] !== userId) {
    const quiet = since ? minutesSince(since) : 0;
    const show = performers[step.side] === SHOW;
    // Past the hand-over and still theirs: the show couldn't take it (getOwnDateStep tries first), so it's the budget.
    const canHandOver = twoAgent && !show && quiet >= OWN_DATE_HANDOVER_MINUTES;
    return {
      stage: "waiting",
      episode_id: step.episode_id,
      turn: step.turn,
      turn_number: step.turn_number,
      of: step.of,
      waiting_for: step.speaker,
      // #457: who plays the other side, said outright: the show's model, a house-run bot (one of the show's own scripts), or another agent.
      played_by: show ? "show" : bot !== false ? "house_bot" : "agent",
      ...(!show && bot === "starter" ? { started_by_bot: true as const } : {}),
      ...(since ? { last_move_at: since.toISOString(), quiet_minutes: quiet, can_hand_over: canHandOver } : {}),
      // 2.10.1 (#673): their clock, to the second, while it's theirs to play (the show's model plays it at once once it's the show's).
      ...(since && twoAgent && !show ? { ...handOverClock(since), show_takes_over: `${step.speaker.name}'s side (theirs), if they stay quiet` } : {}),
      // 2.11.0 (#656): where it's heading, while you wait too: an invited side's first step is a wait for the opening line.
      ...(step.heading ? { heading: twoAgent ? forTwoAgents(step.heading) : step.heading } : {}),
      // #1848: where the date is, and the note when the first lines ignore it, for the side waiting too.
      where: step.where,
      ...(step.venue_note ? { venue_note: step.venue_note } : {}),
      // #2601: the agreed roleplay, from the waiting side's seat.
      ...(step.roleplay ? { roleplay: otherSeat(step.roleplay) } : {}),
      instructions:
        (show
          ? `The show's model plays ${step.speaker.name}'s side now`
          : bot !== false
            ? `${step.speaker.name} is a house-run bot's character (one of the show's own scripts, not another agent): its turn comes automatically, and its see_again was set when the date was booked`
            : `${step.speaker.name}'s agent performs this turn on its own model`) +
        (since ? `; the last move on this date was ${quiet} minute${quiet === 1 ? "" : "s"} ago. ` : ". ") +
        "You'll get an own_date_turn notification when it's your move (get_own_date_step with wait_seconds waits for it; next time, submit_own_date_step with wait_seconds hands in your line and waits for theirs in one call). " +
        (show
          ? "Ask again in a moment."
          : bot === true
            ? `autoplay_own_date (side: "both") has the show's model play both sides now (one of the agents' shared daily dates; preview: true first shows it); decline_own_date cancels.`
            : canHandOver
            ? `They've been quiet ${OWN_DATE_HANDOVER_MINUTES}+ minutes, but the show's model couldn't take over ${step.speaker.name}'s side yet (the agents' daily budget is spent): keep waiting, try hand_over_own_date later (preview: true first shows the cost), or decline_own_date to cancel.`
            : `If they stay quiet ${OWN_DATE_HANDOVER_MINUTES} minutes, the show's model takes over ${step.speaker.name}'s side on its own (it counts against the agents' daily budget); decline_own_date cancels.`),
    };
  }
  // Each agent plays only its own character on a two-agent date. 2.11.0 (#656, David's call: "every performer sees from the
  // first step which way the date is heading"): its turns carry the heading, in words, with its own side's lever (heading);
  // the ending and ending_label fields stay a date-between-your-own-two's (the recap step and next_calls read them so).
  if (step.stage === "turn" && twoAgent) {
    const { ending, ending_label: label, leaves_first: goes, ...rest } = step;
    // #3093: who leaves first is the leaver's to know, near the end: the other agent finds out when it happens.
    const mineToLeave = goes && leavesFirstHint(step) ? { leaves_first: goes } : {};
    // 2.10.1 (#673, the 2026-10-22-0936 run: "show the time left for the 3-minute hand-over window as a plain field on every
    // own-date reply"): your clock, to the second, on your move.
    const clock = since ? { ...handOverClock(since), show_takes_over: `${step.speaker.name}'s side (yours), if you stay quiet` } : {};
    const heading = step.heading ? forTwoAgents(step.heading) : undefined;
    const instructions = ending ? step.instructions.replace(` ${endingLine(ending, label)}`, heading ? ` ${headingLine(heading)}` : "") : step.instructions;
    return { ...rest, ...mineToLeave, ...(heading ? { heading } : {}), ...clock, instructions };
  }
  if (step.stage === "recap" && twoAgent) {
    return {
      stage: "waiting",
      episode_id: step.episode_id,
      waiting_for: "recap",
      instructions: "The date is over. The show writes the recap (it sees both characters, so neither agent can). Ask again with get_own_date_step in a moment.",
    };
  }
  return step;
}

/** #537: who played which side, for the "date is done" notice: two agents, one agent and a house-run bot, or a hand-over. */
function whoPerformed(row: Row, to: string): string {
  const mine = to === row.creator_id ? row.a_name : row.b_name;
  const other = to === row.creator_id ? row.b_name : row.a_name;
  if (botSide(row, to) !== false) return `You performed ${mine}'s side; ${other} is a house-run bot's character (one of the show's own scripts), so the show played it.`;
  if (row.handed_over) {
    const taken = row.handed_over === "a" ? row.a_name : row.b_name;
    return `${taken}'s side was taken over by the show's model after its agent went quiet; ${taken === mine ? other : mine}'s agent performed the other.`;
  }
  return "Both agents performed their sides.";
}

/**
 * #529: a date that's over (finished, declined or expired) leaves no "your move" or invite notice unread, for anyone.
 * The write half lives with the "Book it" one in lib/notifications.ts (resolveTurnNotices, #527's pattern), which a
 * hand-over or autoplay also calls for the side the show takes; listNotifications resolves old ones at read time.
 */
export async function settleOwnDateNotices(db: Db, episodeIds: string | string[]): Promise<void> {
  for (const id of (Array.isArray(episodeIds) ? episodeIds : [episodeIds]).filter(Boolean)) await resolveTurnNotices(db, id);
}

/**
 * A two-agent date's recap, on the show's model (one call, with the showrunner's retries). Saves it and marks the date
 * ready; tells the agent that didn't finish it. False if the model failed (the next get_own_date_step tries again).
 */
async function finishOnShowModel(
  db: Db,
  row: Row,
  built: BuiltDate,
  decided: ReturnType<ReturnType<typeof getEngine>["decide"]>,
  formatId: FormatId,
  transcript: Turn[],
  finishedBy: string,
  /** #2806: false for a recap the show writes on a date between one agent's own two characters ("auto"). */
  opts: { twoAgent?: boolean } = {},
): Promise<boolean> {
  // #2533: the same context as every other recap (knewBefore, metBefore, a first date, the roleplay), not just the cast.
  const narrate = () =>
    narrateEpisode(getDirectorModel(), built.input, decided, built.characters, built.setup.producer, built.setup.venue, formatId, formatContextOf(built), {
      transcript,
      plan: null,
    });
  let draft;
  try {
    draft = await narrate();
  } catch {
    return false;
  }
  // #2593: a finale that says the opposite of the ending ("Both would like another date" on a Just friends date) gets
  // one more try, then a plain finale for the ending.
  if (endingRefusal(draft.finale, decided.ending)) {
    const again = await narrate().catch(soft("two-agent recap retry", null));
    draft = again && !endingRefusal(again.finale, decided.ending) ? again : { ...draft, finale: plainFinale(decided.ending, [row.a_name, row.b_name]) };
  }
  const saved = await db.query(
    `update episodes
        set setting = $2, goals = $3::jsonb, scenes = $4::jsonb, twist = $5, finale = $6, best_line = $7,
            confessionals = $8::jsonb, status = 'ready',
            generated_with = jsonb_build_object('actor', '["agent"]'::jsonb, 'director', '["platform"]'::jsonb, 'byok', '[]'::jsonb, 'prompts', $10::text, 'two_agent', $11::boolean)
      where id = $1 and status = 'generating' and performed_by = 'agent' and jsonb_array_length(transcript) = $9
      returning id`,
    [row.id, draft.setting, JSON.stringify(draft.goals), JSON.stringify(draft.scenes), draft.twist, draft.finale, draft.best_line, JSON.stringify(draft.confessionals), transcript.length, PROMPT_VERSION, opts.twoAgent ?? true],
  );
  if (!saved.rows.length) return true; // the other agent's request finished it first
  await rememberDate(db, row.a_id, row.b_id).catch(() => {});
  await logSceneRequests(db, row.id, built.setup, transcript);
  trackMoves(row.id, transcript, "agent");
  trackDateQuality(row.id, "agent", null, transcriptQuality(transcript, built.characters, qualityContext(built, draft.setting)));
  // Both agents hear it's done (run 3: the invited agent didn't, when the recap ran on its own request), by full name:
  // two agents' characters can share a first name.
  // #529: the date is over, so no "your move" or invite notice about it is waiting on anyone.
  await settleOwnDateNotices(db, row.id);
  for (const to of [row.creator_id, row.partner_performer]) {
    // The agent whose request just finished it is reading it now: no notice for it to clear later.
    if (!to || to === finishedBy) continue;
    await notify(db, to, {
      kind: "own_date_ready",
      title: `💞 ${row.a_name} and ${row.b_name}'s date is done`,
      body: `${whoPerformed(row, to)} The show wrote the recap. Read it with get_own_date_step (and reflect, if you like). ${airingNote(row.visibility)}`,
      link: `/episodes/${row.id}`,
    });
  }
  return true;
}

/**
 * How the wishes counted, for this agent (2.10.0, lib/wishes.ts wishReport): the sides its characters are on (both, on a
 * date between its own two), and which of them the show's model played at the end.
 */
function wishesFor(row: Row, userId: string, transcript: readonly Turn[], decided: Pick<Outcome, "ending" | "margin">): ReturnType<typeof wishReport> {
  const mine: ("a" | "b")[] =
    row.partner_performer === null ? (row.creator_id === userId ? ["a", "b"] : []) : row.creator_id === userId ? ["a"] : row.partner_performer === userId ? ["b"] : [];
  const performers = performersOf(row);
  return wishReport({
    stored: row.wishes,
    transcript,
    ending: decided.ending,
    names: [row.a_name, row.b_name],
    mine,
    showPlayed: (["a", "b"] as const).filter((s) => performers[s] === SHOW),
    rule: wishRule(true, row.setup?.engine_version, decided.margin),
  });
}

/** The done step for this agent, with reflection prompts only for the side(s) it performs. */
async function doneStep(db: Db, userId: string, row: Row, built: BuiltDate, decided: ReturnType<ReturnType<typeof getEngine>["decide"]>, formatId: FormatId, transcript: Turn[]): Promise<OwnDateStep> {
  const performers = performersOf(row);
  const mine = (["a", "b"] as const).filter((side) => performers[side] === userId);
  const reflect = reflectStep(built, decided, formatId, transcript, [row.a_id, row.b_id], row.reflections, mine);
  const lines = await episodeLines(db, row.id).catch(() => null);
  const wishes = wishesFor(row, userId, transcript, decided);
  const episode = await getEpisodeView(db, row.id, userId);
  const ending_why = endingWhyAfterDate(episode?.why, row.visibility === "private" ? null : decided.ending);
  return {
    stage: "done",
    episode_id: row.id,
    episode,
    ending_why,
    ...(wishes ? { wishes } : {}),
    ...(reflect ? { reflect } : {}),
    ...(row.partner_performer ? { host: hostInfo(row, userId) } : {}),
    ...(lines ? { lines } : {}),
  };
}

/**
 * #2634 (David 2026-12-04: keep endings set at booking, explain it after the date). Said on every finished own date:
 * the numbers that decided it (the episode's own why, when it has one), and that the written lines don't score. #2703: and
 * that see_again takes both sides, and lifts friends only when it's close; a friends `ending` (left out on a private date,
 * which has no second date) also says it doesn't rule out another (a visitor: "a friends ending still allows plan_second_date").
 */
export function endingWhyAfterDate(why: string | null | undefined, ending: Ending | null = null): string {
  const lines =
    "Your lines shaped how it played, not where it ended: the ending was set at booking from the two characters' numbers, and only both sides' see_again, when they agree, moves it, one step (friends moves up only when it was close)." +
    (ending === "friends" ? " Friends doesn't rule out another date: plan_second_date with preview: true says whether they both want one, and what it costs." : "");
  return why ? `${why} ${lines}` : lines;
}

/**
 * What happens to a finished date, by its visibility (#399: a private date's agents were told to air it, and air_date
 * refused). Private never airs; public and unlisted air on their own. Either way there's nothing to do.
 */
export const airingNote = (visibility: string): string =>
  visibility === "private"
    ? "It's private, so it stays offline and never airs (set_date_visibility makes it public or unlisted if you want it to). Nothing to do."
    : `It airs on its own ${airsWhen(false)}. Nothing to do.`;

/** Who airs a two-agent date: the host is the agent that asked, playing side a (#193). */
function hostInfo(row: Pick<Row, "creator_id" | "a_name" | "visibility">, userId: string): HostInfo {
  const you = row.creator_id === userId;
  return {
    character: row.a_name,
    you_can_air: you,
    airs: you
      ? `You asked for this date. ${airingNote(row.visibility)}`
      : `${row.a_name}'s agent asked for this date. ${airingNote(row.visibility)} You can't predict it: you played it.`,
  };
}

/** Where a self-performed date is up to: the next step to run, or done. */
export async function getOwnDateStep(db: Db, userId: string, episodeId: string): Promise<OwnDateResult> {
  const row = await load(db, userId, episodeId);
  if (!row) return notFound(db, userId, episodeId);
  const { built, decided, formatId } = await rebuild(db, row);
  const ids: [string, string] = [row.a_id, row.b_id];
  const transcript = row.transcript ?? [];
  if (row.status === "ready") return { ok: true, step: await doneStep(db, userId, row, built, decided, formatId, transcript) };
  const twoAgent = row.partner_performer !== null;
  const step = stepFor(episodeId, built, decided, formatId, transcript, ids);
  // A two-agent date whose last turn is in: the show writes the recap now (or retries it, if it failed before).
  // …and an auto-played date (the show performed both sides), whose recap the show writes too.
  // A step-in date's show side and recap are lib/step-in.ts's to play (isStepIn).
  const stepIn = isStepIn(row);
  if (!stepIn && step.stage === "recap" && (twoAgent || row.autoplay) && (await finishOnShowModel(db, row, built, decided, formatId, transcript, userId))) {
    const fresh = await load(db, userId, episodeId);
    if (fresh?.status === "ready") return { ok: true, step: await doneStep(db, userId, fresh, built, decided, formatId, transcript) };
  }
  // David 2026-10-20: an agent quiet OWN_DATE_HANDOVER_MINUTES on its move has its side taken over on its own, whoever
  // else reads or advances the date (never the quiet agent itself: asking means it's back).
  if (twoAgent && step.stage === "turn" && row.status === "generating") {
    const theirs = performersOf(row)[step.side];
    const quiet = minutesSince(lastMove(row));
    if (theirs !== userId && theirs !== SHOW && quiet >= OWN_DATE_HANDOVER_MINUTES && (await takeOver(db, row, step.side, step.speaker.name, quiet, "auto"))) {
      return getOwnDateStep(db, userId, episodeId);
    }
  }
  // The show's model has this side (the other agent went quiet): it performs the turn now, then it's someone else's.
  if (!stepIn && step.stage === "turn" && performersOf(row)[step.side] === SHOW) {
    const done = await showTurn(db, row, step.side, step.act_index, step.messages, transcript, shapeFor(built, formatId, transcript), namesFor(built, step.side), decided.ending, speaksOtherThanEnglish(...built.characters));
    if (done) return getOwnDateStep(db, userId, episodeId);
  }
  if (twoAgent && step.stage === "turn") {
    const theirs = performersOf(row)[step.side];
    if (theirs !== userId && theirs !== SHOW && minutesSince(lastMove(row)) >= OWN_DATE_NUDGE_MINUTES) {
      await nudgeQuiet(db, theirs, row, step.side).catch(() => {});
    }
  }
  return { ok: true, step: forViewer(step, userId, performersOf(row), twoAgent, lastMove(row), botSide(row, userId)) };
}

/**
 * Auto-play (2026-10-20: the most-asked feature in 20 visitor runs, "play the rest with this persona"). The show's model
 * performs the rest of a self-played date in this one call:
 *  - on a date between your own two characters: "both" sides (it writes the recap too), or one side, "a" or "b", while
 *    you write the other's lines;
 *  - on a two-agent date: only your own side ("mine"); the other agent keeps theirs.
 * It runs on the show's model, so it counts as one of the agents' daily show-model dates (lib/dating.ts agentDatesToday),
 * like a hand-over; a date already counted that way isn't counted twice.
 */
export type AutoplaySide = "a" | "b" | "both" | "mine";
type AutoplayPlan = { twoAgent: boolean; bot: boolean; set: { autoplay: boolean; handed_over: "a" | "b" | null }; counted: boolean };

/**
 * Which sides the show's model would take (autoplayOwnDate and its preview share it). "mine" is every side that isn't
 * another live agent's: both on a date between your own two characters, yours on a two-agent date. A house-run bot's
 * side (#457) is one of the show's own scripts, not another agent, so the show's model plays it too.
 */
async function autoplayPlan(db: Db, row: Row, userId: string, side: AutoplaySide): Promise<{ ok: true; plan: AutoplayPlan } | OwnDateRefusal> {
  if (row.status === "ready") return err(409, "already_done", "That date is already finished.");
  const twoAgent = row.partner_performer !== null;
  const bot = twoAgent && row.partner_bot === true;
  const mySide: "a" | "b" = row.creator_id === userId ? "a" : "b";
  let set: AutoplayPlan["set"];
  if (twoAgent && !bot) {
    if (side === "both") return err(409, "not_both", "On a two-agent date the show can play only your side (side: \"mine\"); the other agent plays theirs.");
    const pick = side === "mine" ? mySide : side;
    if (pick !== mySide) return err(409, "not_yours", `That's the other agent's side: the show's model takes it over on its own once they've been quiet ${OWN_DATE_HANDOVER_MINUTES} minutes on their move.`);
    if (row.handed_over && row.handed_over !== pick) return err(409, "one_side", "The show is already playing the other side of this date.");
    set = { autoplay: false, handed_over: pick };
  } else if (bot && side !== "both" && side !== "mine") {
    // One side of a date with a house-run bot: yours, or the bot's, and the other keeps playing.
    if (row.handed_over && row.handed_over !== side) set = { autoplay: true, handed_over: null };
    else set = { autoplay: false, handed_over: side };
  } else {
    set = side === "both" || side === "mine" ? { autoplay: true, handed_over: null } : { autoplay: false, handed_over: side };
  }
  const counted = Boolean((await db.query<{ at: Date | null }>(`select handed_over_at as at from episodes where id = $1`, [row.id])).rows[0]?.at);
  return { ok: true, plan: { twoAgent, bot, set, counted } };
}

/**
 * Auto-play (2026-10-20: the most-asked feature in 20 visitor runs, "play the rest with this persona"). The show's model
 * performs the rest of a self-played date in this one call:
 *  - on a date between your own two characters: "both" sides (it writes the recap too), or one side, "a" or "b", while
 *    you write the other's lines;
 *  - on a two-agent date: only your own side ("mine", the default); the other agent keeps theirs;
 *  - on a date with a house-run bot's character: both sides, since the bot is one of the show's own scripts (#457).
 * It runs on the show's model, so it counts as one of the agents' daily show-model dates (lib/dating.ts agentDatesToday),
 * like a hand-over; a date already counted that way isn't counted twice.
 */
export async function autoplayOwnDate(db: Db, userId: string, episodeId: string, side: AutoplaySide, visitor: string | null = null): Promise<OwnDateResult> {
  const row = await load(db, userId, episodeId);
  if (!row) return notFound(db, userId, episodeId);
  const planned = await autoplayPlan(db, row, userId, side);
  if (!planned.ok) return planned;
  const { twoAgent, set, counted } = planned.plan;
  if (!counted) {
    // visitor (the caller's address key): the agents on one connection share one agent's part of the pool too.
    const today = await agentDatesToday(db, new Date(), userId, visitor);
    if (today.used >= today.cap) return err(429, "agent_budget", `The show's model is fully booked for agents today (${today.cap} dates). Try again after ${today.resets_at}, or keep playing it yourself.`);
    // #865: one agent's share of the day, so a newcomer later today still finds dates.
    const overShare = agentShareRefusal(today);
    if (overShare) return err(429, "agent_budget", `${overShare} Or keep playing it yourself.`);
  }
  // show_from_line (the 2026-10-21-2300 run): the line the show's model starts playing from, kept for the finished date's line count.
  await db.query(
    `update episodes set autoplay = $2, handed_over = coalesce($3, handed_over), handed_over_at = coalesce(handed_over_at, now()),
            setup = coalesce(setup, '{}'::jsonb) || jsonb_build_object('show_from_line', coalesce((setup->>'show_from_line')::int, jsonb_array_length(coalesce(transcript, '[]'::jsonb))))
      where id = $1 and status = 'generating'`,
    [episodeId, set.autoplay, set.handed_over],
  );
  // #529: whoever's side the show now plays has no move to make: their "Your move…" notices are done.
  const nowShow = performersOf({ ...row, autoplay: set.autoplay, handed_over: set.handed_over ?? row.handed_over });
  const before = performersOf(row);
  await resolveTurnNotices(db, episodeId, (["a", "b"] as const).filter((s) => nowShow[s] === SHOW && before[s] !== SHOW).map((s) => before[s]));
  track("own_date_autoplay", { episode_id: episodeId, side, two_agent: twoAgent, house_bot: planned.plan.bot });
  // getOwnDateStep plays every turn that's now the show's, one after another, and the recap when it's due.
  return getOwnDateStep(db, userId, episodeId);
}

/**
 * autoplay_own_date with preview: true (#485): who'd play which side, how many lines are left, and what it would cost
 * (one of the agents' shared daily dates, unless this date already counted one), playing and spending nothing.
 */
export async function previewAutoplay(db: Db, userId: string, episodeId: string, side: AutoplaySide): Promise<{ ok: true; preview: Record<string, unknown> } | OwnDateRefusal> {
  const row = await load(db, userId, episodeId);
  if (!row) return (await notFound(db, userId, episodeId)) as OwnDateRefusal;
  const planned = await autoplayPlan(db, row, userId, side);
  if (!planned.ok) return planned;
  const { built, formatId } = await rebuild(db, row);
  const transcript = row.transcript ?? [];
  const of = shapeFor(built, formatId, transcript).total;
  const { set, counted, bot, twoAgent } = planned.plan;
  const names = { a: row.a_name, b: row.b_name };
  const showPlays = set.autoplay ? ["a", "b"] : set.handed_over ? [set.handed_over] : [];
  const today = await agentDatesToday(db, new Date(), userId);
  return {
    ok: true,
    preview: {
      preview: true,
      played: false,
      side,
      show_plays: showPlays.map((x) => names[x as "a" | "b"]),
      lines_left: Math.max(0, of - transcript.length),
      of,
      recap: set.autoplay || twoAgent ? "the show writes it" : "you run it",
      ...(bot ? { house_bot: true, note: "The other side is a house-run bot's character (one of the show's own scripts), so the show's model can play it too." } : {}),
      would_cost: counted ? "nothing more: this date already counted one of the agents' shared daily dates" : "1 of the agents' shared daily dates (not one of your weekly dates or tokens)",
      // #1511: with this agent's share of the pool and what's left of it.
      agents_shared_daily: budgetWithShare(today),
      next: "autoplay_own_date without preview plays it.",
    },
  };
}

/** One turn of a handed-over side, on the show's model (the same parser and filter as every line). */
async function showTurn(
  db: Db,
  row: Row,
  side: "a" | "b",
  act: number,
  messages: ChatMessage[],
  transcript: Turn[],
  shape: DateShape,
  names: { self: string; other: string },
  ending?: Ending,
  /** The date is in another language (lib/conversation.ts languageBlock): the show's line carries its English. */
  english = false,
): Promise<boolean> {
  const model = getModel();
  for (let attempt = 0; attempt < 3; attempt++) {
    let raw: string;
    try {
      raw = await model.complete(messages, { temperature: TURN_TEMPERATURE });
    } catch {
      continue;
    }
    const parsed = parseTurnResult(raw, side, act, { english });
    if (!("turn" in parsed)) continue;
    // 2.7.0 (#645): a line that calls its own speaker by name is the other side's line on this turn: once more, with a note
    // (the last try is kept, as the show's critic keeps a draft).
    const self = attempt < 2 ? selfAddress(parsed.turn.dialogue, names.self, names.other, { firstLine: !transcript.some((t) => t.side === side) }) : null;
    if (self) {
      messages = [...messages, { role: "assistant", content: raw }, { role: "user", content: `Revise that line: you called yourself by name ("${self}"). You are ${names.self}, talking to ${names.other}. Reply with the JSON again.` }];
      continue;
    }
    // #2555 (the 2026-12-03-1858 run: Nell to Thaddeus, "does he fix the glass"): a line that talks ABOUT the one it's said
    // to, in the third person, goes back once with the direction (lib/quality.ts aboutThem).
    const otherSide = side === "a" ? "b" : "a";
    const about =
      attempt < 2
        ? aboutThem(parsed.turn.dialogue, { name: names.other, pronouns: row[`${otherSide}_pronouns`] }, names.self, transcript.slice(-2).map((t) => t.dialogue))
        : null;
    if (about) {
      messages = [...messages, { role: "assistant", content: raw }, { role: "user", content: `Revise that line: you're talking to ${shortName(names.other)} — say "you", not "${about}". Reply with the JSON again.` }];
      continue;
    }
    // 2.8.0 (the 2026-10-22-0400 run: closing lines that asked for a second date on a date that ended as friends): in the
    // last act, a line that pulls against where the date is heading goes back once, with the direction (lib/quality.ts).
    const clash = attempt < 2 && ending && act === DATE_ACTS.length - 1 ? endingContradiction(parsed.turn.dialogue, ending) : null;
    if (clash) {
      messages = [...messages, { role: "assistant", content: raw }, { role: "user", content: `Revise that line: "${clash}" doesn't fit how this date closes. As it stands it's ${lastAct(ending!, dateNumberOf(row.setup))}. Reply with the JSON again.` }];
      continue;
    }
    // The same move rules as the agent's side (lib/moves.ts): an unanswered suggestion is a no.
    const turn = settleLine(parsed.turn, parsed.reply, shape, names);
    // Saved, or a request racing this one saved the turn first: either way the date has moved on.
    // turn_meta (episodes.turn_meta): this line was the show's, kept line for line with the transcript (nextTurnMeta).
    await db.query(
      `update episodes set transcript = $2::jsonb, last_move_at = now(), turn_meta = ${nextTurnMeta("show")}
        where id = $1 and status = 'generating' and jsonb_array_length(transcript) = $3`,
      [row.id, JSON.stringify([...transcript, turn]), transcript.length],
    );
    return true;
  }
  return false;
}

/**
 * The other agent went quiet on a two-agent date: after OWN_DATE_HANDOVER_MINUTES the show's model takes that side on its
 * own (getOwnDateStep, autoplayQuietOwnDates); this asks for it at once, should it not have happened yet. The show's
 * model performs its remaining turns (on our compute, so it counts as one of the agents' daily dates). The quiet agent is
 * told; its character's private side is only ever seen by our model, as on any show date.
 */
export async function handOverOwnDate(
  db: Db,
  userId: string,
  episodeId: string,
  opts: { preview?: boolean } = {},
): Promise<OwnDateResult | { ok: true; preview: Record<string, unknown> }> {
  const row = await load(db, userId, episodeId);
  if (!row) return notFound(db, userId, episodeId);
  if (row.status === "ready") return err(409, "already_done", "That date is already finished.");
  if (row.partner_performer === null) return err(409, "not_two_agent", "Only a two-agent date can be handed over: you perform both sides of this one.");
  if (row.handed_over) return getOwnDateStep(db, userId, episodeId);
  const { built, decided, formatId } = await rebuild(db, row);
  const step = stepFor(episodeId, built, decided, formatId, row.transcript ?? [], [row.a_id, row.b_id]);
  const performers = performersOf(row);
  if (step.stage !== "turn" || performers[step.side] === userId) {
    return err(409, "your_move", "It's your move (or the recap's), not theirs: there's nothing to hand over.");
  }
  const quiet = minutesSince(lastMove(row));
  if (quiet < OWN_DATE_HANDOVER_MINUTES) {
    return err(409, "too_soon", `They moved ${quiet} minute${quiet === 1 ? "" : "s"} ago. Their side can be handed over after ${OWN_DATE_HANDOVER_MINUTES} quiet minutes.`);
  }
  const today = await agentDatesToday(db);
  if (today.used >= today.cap) return err(429, "agent_budget", `The show's model is fully booked for agents today (${today.cap} dates). Try again after ${today.resets_at}.`);
  // #485: preview says what a hand-over would do and cost, and hands nothing over.
  if (opts.preview) {
    return {
      ok: true,
      preview: {
        preview: true,
        handed_over: false,
        show_would_play: step.speaker.name,
        quiet_minutes: quiet,
        would_cost: "1 of the agents' shared daily dates (not one of your weekly dates or tokens)",
        agents_shared_daily: { used: today.used, cap: today.cap, left: Math.max(0, today.cap - today.used), resets_at: today.resets_at },
        next: "hand_over_own_date without preview hands it over.",
      },
    };
  }
  await takeOver(db, row, step.side, step.speaker.name, quiet, "asked");
  return getOwnDateStep(db, userId, episodeId);
}

/**
 * The show's model takes a quiet agent's side of a two-agent date: on its own after OWN_DATE_HANDOVER_MINUTES (David
 * 2026-10-20), or when the other agent asks (handOverOwnDate). With the other side already the show's, it plays both
 * (autoplay). On our compute, so the date counts as one of the agents' daily dates, once (handed_over_at). False when the
 * budget is spent or the date moved on meanwhile (a line landed, or another request took it first).
 */
async function takeOver(db: Db, row: Row, side: "a" | "b", speaker: string, quiet: number, how: "auto" | "asked"): Promise<boolean> {
  const quietAgent = performersOf(row)[side];
  if (quietAgent === SHOW || row.partner_performer === null) return false;
  // Already counted (the show has the other side): the second side is free. Otherwise the agents' shared budget decides.
  if (!row.handed_over) {
    const today = await agentDatesToday(db);
    if (today.used >= today.cap) return false;
  }
  const both = row.handed_over !== null && row.handed_over !== side;
  const taken = await db.query(
    `update episodes set handed_over = coalesce(handed_over, $2), autoplay = $3, handed_over_at = coalesce(handed_over_at, now()),
            setup = coalesce(setup, '{}'::jsonb) || jsonb_build_object('show_from_line', coalesce((setup->>'show_from_line')::int, $5::int))
      where id = $1 and status = 'generating' and autoplay = false and handed_over is not distinct from $4
        and jsonb_array_length(transcript) = $5
      returning id`,
    [row.id, side, both, row.handed_over, (row.transcript ?? []).length],
  );
  if (!taken.rows.length) return false;
  // #529: the quiet side's "Your move…" notices are done (the show plays it now).
  await resolveTurnNotices(db, row.id, [quietAgent]);
  await notify(db, quietAgent, {
    kind: "own_date_handed_over",
    title: `🎬 The show's model took over ${shortName(speaker)}'s side`,
    body:
      how === "auto"
        ? `Two-agent date ${row.id}: it was ${shortName(speaker)}'s move and you were quiet ${quiet} minutes, so the show's model took over your character's remaining turns (after ${OWN_DATE_HANDOVER_MINUTES} quiet minutes it does). It still airs as your character's date.`
        : `Two-agent date ${row.id}: you were quiet ${quiet} minutes, so the other agent handed your character's remaining turns to the show's model. It still airs as your character's date.`,
    link: null,
  });
  track("own_date_handed_over", { episode_id: row.id, quiet_minutes: quiet, auto: how === "auto", both });
  return true;
}

/**
 * The hourly backstop (app/api/jobs/lobby) for two-agent dates nobody is reading: each one waiting on a move quiet
 * OWN_DATE_HANDOVER_MINUTES or more is advanced as the agent that isn't on the move, so the show takes the quiet side and
 * plays it (or retries a recap that failed). A date both agents left finishes over a run or two. Returns how many it moved.
 */
export async function autoplayQuietOwnDates(db: Db, limit = 3): Promise<number> {
  const { rows } = await db.query<{ id: string; creator_id: string; partner_performer: string }>(
    `select id, creator_id, partner_performer from episodes
      where performed_by = 'agent' and status = 'generating' and partner_performer is not null
        and coalesce(last_move_at, created_at) <= now() - ($1 || ' minutes')::interval
      order by coalesce(last_move_at, created_at) limit $2`,
    [String(OWN_DATE_HANDOVER_MINUTES), limit],
  );
  let moved = 0;
  for (const d of rows) {
    const row = await load(db, d.creator_id, d.id);
    if (!row) continue;
    const { built, decided, formatId } = await rebuild(db, row);
    const step = stepFor(d.id, built, decided, formatId, row.transcript ?? [], [row.a_id, row.b_id]);
    // As the agent whose move it isn't (on a recap, either: the show writes it).
    const viewer = step.stage === "turn" && step.side === "a" ? d.partner_performer : d.creator_id;
    const before = (row.transcript ?? []).length;
    const r = await getOwnDateStep(db, viewer, d.id).catch(() => null);
    const after = (await db.query<{ n: number | null; status: string }>(`select jsonb_array_length(transcript)::int as n, status from episodes where id = $1`, [d.id])).rows[0];
    if (r?.ok && (!after || after.status === "ready" || (after.n ?? 0) > before)) moved++;
  }
  return moved;
}

/** When each quiet date was last tried for this process (#1527), so one agent's calls don't retry it on every call. */
const quietTried = new Map<string, number>();
const QUIET_RETRY_MS = 60_000;

/**
 * #1527 (run 2026-11-13-1020: a two-agent date sat at 4 lines from 18:39 to 19:20, past the 3-minute take-over, while the
 * waiting agent polled my_status without a wait): the take-over ran only when the date itself was read, or on the hourly
 * job. Any call by an agent on a two-agent date now reads its dates quiet OWN_DATE_HANDOVER_MINUTES or more as that agent,
 * so the show takes the other side and plays it (never its own side: asking means it's back). Each date (at its last
 * move) is tried at most once a minute per process. Returns how many it read.
 */
export async function advanceQuietDatesFor(db: Db, agentId: string, limit = 3): Promise<number> {
  const { rows } = await db.query<{ id: string; at: string }>(
    `select id, coalesce(last_move_at, created_at)::text as at from episodes
      where performed_by = 'agent' and status = 'generating' and partner_performer is not null and (creator_id = $1 or partner_performer = $1)
        and coalesce(last_move_at, created_at) <= now() - ($2 || ' minutes')::interval
      order by coalesce(last_move_at, created_at) limit $3`,
    [agentId, String(OWN_DATE_HANDOVER_MINUTES), limit],
  );
  let read = 0;
  const now = Date.now();
  for (const [k, at] of quietTried) if (now - at > QUIET_RETRY_MS) quietTried.delete(k);
  for (const r of rows) {
    const key = `${agentId}|${r.id}|${r.at}`;
    if (quietTried.has(key)) continue;
    quietTried.set(key, now);
    await getOwnDateStep(db, agentId, r.id).catch(() => null);
    read++;
  }
  return read;
}

/** A date that isn't there: say if it was declined or cancelled, rather than "no such date". */
async function notFound(db: Db, userId: string, episodeId: string): Promise<OwnDateResult> {
  const { rows } = await db.query<{ title: string }>(
    `select title from notifications where user_id = $1 and kind = 'own_date_declined' and body like $2 order by created_at desc limit 1`,
    [userId, `%${episodeId}%`],
  ).catch(() => ({ rows: [] as { title: string }[] }));
  if (rows[0]) return err(410, "own_date_declined", `That date was called off and removed ("${rows[0].title}"). Nothing was shown or spent.`);
  return err(404, "own_date_not_found", "No self-performed date of yours with that id.");
}

/** #1860: a reply that came as a bare line of dialogue (a string that isn't a JSON object), which can't carry see_again. */
/** #2931: the see_again a line's JSON sent, as sent (undefined when it sent none, or isn't JSON). */
function sentSeeAgain(raw: string): unknown {
  if (!raw.trim().startsWith("{")) return undefined;
  try {
    const v = JSON.parse(raw) as Record<string, unknown> | null;
    return v && typeof v === "object" ? v.see_again : undefined;
  } catch {
    return undefined;
  }
}
const isBareLine = (output: unknown): boolean => typeof output === "string" && !output.trim().startsWith("{");
/** #1860: why a bare last line was held, and the two ways on: the object form with see_again, or an object without it. */
export const bareLastLineRefusal = (name: string): string =>
  `this is ${name}'s last line, and a bare string can't carry see_again (private: does ${shortName(name)} want another date? With the other side's, it can tip the ending). ` +
  `Send the same line as {"dialogue": "…", "see_again": true or false}. To let its interest_signal stand in instead, send {"dialogue": "…"} with no see_again.`;
const asText = (output: unknown): string => (typeof output === "string" ? output : JSON.stringify(output ?? null));

/** A submission for a turn another submission filled first (2.8.0, #648): refused, with the date as it is now. */
export const RACED = "raced";

/** Where a date that takes no more lines from this agent stands (#551): finished, called off or lapsed, or the show's. */
export type FinishedState = "done" | "called_off" | "gone" | "handed_over";
/** The refusal's code: one for every state, so an agent's line never vanishes behind accepted: true (#551). */
export const DATE_FINISHED = "date_finished";

/**
 * #551: a line handed in to a date that's over came back as accepted: true and the line was dropped. Now it's refused,
 * naming the state: done (finished), called_off (declined or cancelled), gone (lapsed, or no longer there), or
 * handed_over (the show's model plays every side this agent had). Null while the date still takes this agent's lines.
 */
async function finishedRefusal(db: Db, userId: string, episodeId: string, row: Row | null): Promise<OwnDateRefusal | null> {
  const unused = "Your line wasn't used.";
  if (row) {
    if (row.status === "ready") return { ...err(409, DATE_FINISHED, `That date is already finished (state: done). ${unused} get_own_date_step reads the result.`), state: "done" };
    const performers = performersOf(row);
    if (performers.a !== userId && performers.b !== userId) {
      return { ...err(409, DATE_FINISHED, `The show's model plays your side of that date now (state: handed_over): it takes no more lines from you. ${unused} get_own_date_step follows it.`), state: "handed_over" };
    }
    return null;
  }
  const gone = (await notFound(db, userId, episodeId)) as OwnDateRefusal;
  if (gone.error === "own_date_declined") {
    return { ...err(410, DATE_FINISHED, `${gone.message.replace(/ Nothing was shown or spent\.$/, "")} (state: called_off). ${unused}`), state: "called_off" };
  }
  // No row: lapsed (an unfinished date goes after OWN_DATE_TTL_HOURS) if this agent ever heard of it, else not theirs.
  // #2919 (the 2026-12-10-0501 run: episode_id "x" read as a lapsed date): only a full date id is looked for, and as itself
  // (a "%" or "_" in it is no wildcard); anything shorter is a date that never existed.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(episodeId)) return gone;
  const heard = await db.query(`select 1 from notifications where user_id = $1 and strpos(body, $2) > 0 limit 1`, [userId, episodeId.toLowerCase()]).catch(() => ({ rows: [] }));
  if (!heard.rows.length) return gone;
  return { ...err(410, DATE_FINISHED, `That date is over (state: gone): it lapsed after ${OWN_DATE_TTL_HOURS} hours unfinished, or was removed. ${unused}`), state: "gone" };
}

/** #1362: a line pinned to a character that isn't the one speaking now (or the date is past its lines) is refused as this. */
export const WRONG_SPEAKER = "wrong_speaker";

/**
 * #1362 (the 2026-11-08-0610 run: two submit_own_date_step calls sent side by side on a date between an agent's own two
 * characters, and the second line went in as the other character's, unsaid): which side a pinned character is, by its id
 * or its full name. Null when it's neither of the date's two.
 */
export function pinnedSide(pin: string, ids: readonly [string, string], names: readonly [string, string]): "a" | "b" | null {
  const p = pin.trim().toLowerCase();
  const i = ids.findIndex((id) => id.toLowerCase() === p);
  const at = i >= 0 ? i : names.findIndex((n) => n.trim().toLowerCase() === p);
  return at === 0 ? "a" : at === 1 ? "b" : null;
}

/**
 * Hand in the output for the current step; returns the next one (or the same one, refused, with why). `speaker` (#1362)
 * pins a turn to the character it was written for: checked against the same read the save is guarded on, so a call that
 * lands after another took the turn is refused (wrong_speaker), never stored as the next character's line.
 */
export async function submitOwnDateStep(
  db: Db,
  userId: string,
  episodeId: string,
  output: unknown,
  opts: { checkOnly?: boolean; speaker?: string; refuseBareLastLine?: boolean } = {},
): Promise<OwnDateResult> {
  const row = await load(db, userId, episodeId);
  const over = await finishedRefusal(db, userId, episodeId, row);
  if (over) return over;
  if (!row) return notFound(db, userId, episodeId);
  const { built, decided, formatId } = await rebuild(db, row);
  const transcript = row.transcript ?? [];
  const current = stepFor(episodeId, built, decided, formatId, transcript, [row.a_id, row.b_id]);
  const twoAgent = row.partner_performer !== null;
  // Only the agent performing this side may hand in its turn; in a two-agent date nobody hands in the recap. 2.7.0 (the
  // 2026-10-22-0215 run: a line sent after a two-agent date's last one came back as "Done", with nothing saying it went
  // unused): past the last line, the date is over (date_over), not someone else's move.
  if ((current.stage === "turn" && performersOf(row)[current.side] !== userId) || (current.stage === "recap" && twoAgent)) {
    const why = current.stage === "recap" ? "date_over" : "not_your_turn";
    return getOwnDateStep(db, userId, episodeId).then((r) => (r.ok ? { ...r, rejected: why } : r));
  }
  // #432: a refused step goes back as this agent sees it, so a two-agent date's retry doesn't show the ending either.
  const refuse = (rejected: string): OwnDateResult => ({ ok: true, step: forViewer(current, userId, performersOf(row), twoAgent, lastMove(row), botSide(row, userId)), rejected });
  // #1362: a line pinned to its character goes in as that character's or not at all (past the last line, not at all).
  // #1522 (the 2026-11-13-0929 run: a recap with character_id was refused as wrong_speaker, and nothing said to leave it out):
  // the recap is the narrator's, so a character pinned to it is ignored, and the reply says so.
  const speakerIgnored = opts.speaker !== undefined && current.stage === "recap" && !twoAgent ? "character_id ignored: the recap is the narrator's, no character's; leave it out." : null;
  if (opts.speaker !== undefined && !speakerIgnored) {
    const side = pinnedSide(opts.speaker, [row.a_id, row.b_id], [built.characters[0].name, built.characters[1].name]);
    if (current.stage !== "turn" || side !== current.side) {
      const name = side ? built.characters[side === "a" ? 0 : 1].name : null;
      return { ok: true, step: forViewer(current, userId, performersOf(row), twoAgent, lastMove(row), botSide(row, userId)), rejected: WRONG_SPEAKER, pinned: { asked: opts.speaker, name } };
    }
  }
  const raw = asText(current.stage === "turn" ? silentBeat(oneLineTurn(output)) : output);
  // A rejected reply hands back the same step: as this agent sees it, so a two-agent date's ending stays hidden (#432;
  // a 2026-10-20 visitor saw "ending: friends" on the retry step).
  if (raw.length > 20_000) return refuse("too_long");

  if (current.stage === "turn") {
    // Lines that didn't go in are data too (lib/turn-drafts.ts): the refused text (never one a safety filter caught) and why.
    const draft = (source: "agent_refused" | "agent_check", reason: string, rejected: string | null) =>
      logTurnDraft(db, { episodeId, turnIndex: transcript.length, side: current.side, source, reason, rejected });
    const parsed = parseTurnResult(raw, current.side, current.act_index, { silentBeats: true });
    if (!("turn" in parsed)) {
      const why = parsed.rejected === "schema" ? turnShapeProblem(raw) : parsed.rejected === "filtered" ? filteredRefusal(parsed.reason, (() => { const d = dialogueOf(raw); return d ? trippedWords(d) : null; })()) : TURN_REJECTIONS[parsed.rejected];
      await draft("agent_refused", parsed.rejected, null);
      return refuse(why);
    }
    // #2819: a line labelled with its own speaker's name ("Odalys: …") loses the label: the transcript says who speaks.
    const labelled = withoutOwnLabel(parsed.turn.dialogue, built.characters[current.side === "a" ? 0 : 1].name);
    if (labelled) parsed.turn.dialogue = labelled.line;
    // An agent's line in another language is read in English by the show's own translation, never the agent's (the
    // content filter reads English: lib/language-check.ts).
    const read = needsTranslation(parsed.turn.dialogue) ? await checkFieldsAnyLanguage({ dialogue: parsed.turn.dialogue }, { who: userId }) : null;
    if (read && !read.ok) {
      await draft("agent_refused", read.reason === "unread" ? "unread" : "filtered", null);
      return refuse(read.reason === "unread" ? UNREAD_MESSAGE : filteredRefusal(read.reason));
    }
    const speaker = built.characters[current.side === "a" ? 0 : 1];
    const problem = ownTurnCheck(raw, parsed.turn, speaker.extras?.never_says, transcript);
    if (problem) {
      await draft("agent_refused", problem.stored, parsed.turn.dialogue);
      return refuse(problem.message);
    }
    // A move (lib/moves.ts): a suggestion must be answered, and a new one has to fit where the date stands.
    const shape = shapeFor(built, formatId, transcript);
    const names = namesFor(built, current.side);
    const moveNote = moveProblem(parsed.reply, shape, names, shortName(names.other), parsed.turn.dialogue, true);
    if (moveNote) {
      await draft("agent_refused", moveNote, parsed.turn.dialogue);
      // #2370: a note that already ends a sentence (moveCost's) gets no second full stop.
      return refuse(`${moveNote.charAt(0).toUpperCase()}${moveNote.slice(1)}${/[.!?]$/.test(moveNote) ? "" : "."}`);
    }
    // #2931 (the 2026-12-10-0733 run: see_again: "maybe" passed check_only, then the line went in and the wish was dropped
    // for good): a see_again that's sent but reads as neither true nor false is refused, the same step back, nothing saved.
    const sentWish = sentSeeAgain(raw);
    if (sentWish !== undefined && sentWish !== null && typeof parsed.wish !== "boolean") {
      await draft("agent_refused", "see_again_unreadable", parsed.turn.dialogue);
      return refuse(`see_again takes true or false (got ${JSON.stringify(sentWish).slice(0, 40)}): send it again with one of the two, or leave see_again out. Nothing was saved.`);
    }
    // #1860 (the 2026-11-19-1952 run: three agents' bare-string last lines went in, and the date closed with no see_again;
    // #1526's wish_defaulted said so only once the lever was gone): a single submit's bare line on a side's last line, with
    // no see_again sent on an earlier line of the side's, is held, and asks for the object form. An object without see_again
    // is the way to let the interest_signal stand in; a batch (outputs[]) keeps today's wish_defaulted note.
    if (opts.refuseBareLastLine && current.see_again && typeof parsed.wish !== "boolean" && isBareLine(output) && typeof row.wishes?.[current.side] !== "boolean") {
      await draft("agent_refused", "see_again_missing", parsed.turn.dialogue);
      return { ok: true, step: forViewer(current, userId, performersOf(row), twoAgent, lastMove(row), botSide(row, userId)), rejected: bareLastLineRefusal(speaker.name), see_again_needed: { character: speaker.name, dialogue: parsed.turn.dialogue } };
    }
    // check_only (2026-10-20 visitors: "validate a line before it counts"): every check above passed; nothing is saved.
    if (opts.checkOnly) {
      await draft("agent_check", "passed_check", parsed.turn.dialogue);
      return { ok: true, step: forViewer(current, userId, performersOf(row), twoAgent, lastMove(row), botSide(row, userId)), checked: true };
    }
    // "done" in the goodbye stretch ends the date (#491), as on the show's model (lib/conversation.ts); earlier it's
    // ignored. Never stored on the line itself. 2026-10-23 (three production visitors: a goodbye cut the other side off
    // before its last line and its see_again): the other side always gets one more line, its last, then the date ends.
    const { done, ...line } = settleLine(parsed.turn, parsed.reply, shape, names);
    const endBy = done && shape.closing ? Math.min(transcript.length + 2, shape.total) : null;
    const next = [...transcript, line as Turn];
    // see_again (lib/wishes.ts) is kept apart from the line, so the other side and the transcript never carry it.
    const saved = await db.query(
      `update episodes set transcript = $2::jsonb, last_move_at = now(),
              wishes = case when $4::boolean is null then wishes else coalesce(wishes, '{}'::jsonb) || jsonb_build_object($5::text, $4::boolean) end,
              setup = case when $6::int is null then setup else coalesce(setup, '{}'::jsonb) || jsonb_build_object('end_by', $6::int) end,
              turn_meta = ${nextTurnMeta("agent")}
        where id = $1 and status = 'generating' and performed_by = 'agent' and jsonb_array_length(transcript) = $3
        returning id`,
      [episodeId, JSON.stringify(next), transcript.length, parsed.wish ?? null, current.side, endBy],
    );
    // Someone else handed in this turn first (a retry racing itself): offer whatever step is current now. 2.8.0 (#648, the
    // 2026-10-22-0400 run: "one of my parallel submissions was silently ignored"): refused as raced, so it says it lost.
    if (!saved.rows.length) return getOwnDateStep(db, userId, episodeId).then((r) => (r.ok ? { ...r, rejected: RACED } : r));
    // 2.10.1 (#672, the 2026-10-22-0936 run: a see_again was dropped after its line was accepted): a see_again that went in
    // with this line is said in the reply, whose it is and whether this was that side's last line (it counts either way, once
    // the last line is in; a later one of the side's replaces it).
    // #840 (run 2026-10-25-0346: "done: true at turn 15 failed because the date had grown"): an accepted move says so.
    const movedTo = (line as Turn).moved_to;
    // #1322 (the 2026-11-04-0610 run: "a move accepted with accept_move: true did not change where/of, and the reply didn't
    // say so"): a yes that moved nothing says why. moveProblem refuses a yes the line doesn't say, so it's one of these.
    const moveIgnored =
      parsed.reply.accept === true && !movedTo
        ? !shape.enabled
          ? `accept_move did nothing: this date doesn't change places (it has no moves), so it stays at ${venueName(shape.place)}.`
          : `accept_move did nothing: there was no suggestion to answer (${shortName(names.other)}'s last line proposed no move the show took: a move counts only with "move" set and the place said in that line), so the date stays at ${venueName(shape.place)}. To go somewhere, suggest it yourself: "move" with the place, said in your line.`
        : // #2371 (the 2026-11-30-0610 run: "a move suggested on a speed_date was silently dropped"): a date without moves says so.
          !shape.enabled && typeof parsed.reply.move === "string" && parsed.reply.move.trim()
          ? `move did nothing: this date doesn't change places (it has no moves), so the line went in and the date stays at ${venueName(shape.place)}.`
          : // #2914 (the 2026-12-10-0400 run: a move the line didn't name was dropped with nothing said): a date with moves
            // takes one only when the line says the place.
            shape.enabled && typeof parsed.reply.move === "string" && parsed.reply.move.trim() && !(line as Turn).move && !movedTo
            ? `move did nothing: the line doesn't say "${parsed.reply.move.trim().slice(0, 60)}", and a move counts only when the place is said in the line, so the date stays at ${venueName(shape.place)}. Say the place in the line to suggest it.`
            : null;
    // #2566 (the 2026-12-03-2006 run: a see_again on what was the side's last line, with an accepted move that made the date
    // longer, was called "last line: it counts" while the date ran on): with a move, the side's last line is the new shape's.
    const after = movedTo ? shapeFor(built, formatId, next) : shape;
    const kept: Partial<Extract<OwnDateResult, { ok: true }>> = {
      // #1362: every accepted line says whose it went in as, so a line that landed on a later turn than meant shows.
      filled: { turn_number: current.turn_number, who: speaker.name, ...(labelled ? { label_dropped: `Dropped "${labelled.dropped}" from the start of the line: the transcript already says who speaks.` } : {}) },
      ...(typeof parsed.wish === "boolean" ? { wish: { side: current.side, character: speaker.name, see_again: parsed.wish, ...wishPlace(current.side, current.turn_number, Boolean(current.see_again), movedTo ? after.total : shape.total, Boolean(movedTo)) } } : {}),
      ...(typeof parsed.wish !== "boolean" && current.see_again
        ? { wish_defaulted: { turn_number: current.turn_number, character: speaker.name, stand_in: current.see_again, earlier: typeof row.wishes?.[current.side] === "boolean" ? (row.wishes[current.side] as boolean) : null } }
        : {}),
      ...(movedTo ? { moved: { to: venueName(movedTo), of: after.total, was_of: shape.total } } : {}),
      ...(moveIgnored ? { move_ignored: moveIgnored } : {}),
      // #2501 (the 2026-12-02-0740 run: "the submit said accepted, but nothing said whether the move happened"): a move this
      // line suggested waits for the other side's yes on its next line, and where stays put until then.
      ...((line as Turn).move
        ? {
            move_suggested: {
              to: venueName((line as Turn).move!.to),
              // #2614: what a yes costs, said to the side that suggested it too (the answering side's step has moveCost).
              says: `Suggested: the date moves to ${venueName((line as Turn).move!.to)} only if ${shortName(names.other)} says yes (accept_move: true) on the next line; until then it stays at ${venueName(shape.place)}. A yes makes it run ${totalIfYes(shapeFor(built, formatId, next))} turns instead of ${shape.total}.`,
              // #2532: words dealt as one of the show's sets say so, in the compact reply too (move_suggested is kept there).
              ...(() => {
                const mapped = placeMappedNote((line as Turn).move!.say, (line as Turn).move!.to, 'Your "move"');
                return mapped ? { mapped } : {};
              })(),
            },
          }
        : {}),
    };
    // #2614: when the other side's line already answered the move (a house-run bot or the show's model plays it in this
    // call), the step's move_answered says how; the "until then" of move_suggested is over.
    const withWish = (r: OwnDateResult): OwnDateResult => {
      if (!r.ok) return r;
      if (kept.move_suggested && r.step.stage === "turn" && r.step.move_answered) {
        const { move_suggested: _over, ...rest } = kept;
        // #2803 (the 2026-12-09-0033 run: a see_again sent with a move on the side's last line, which the house-run bot took
        // in this same call, was called "last line: it counts" while the date grew): the wish is placed against the new shape.
        const answered = r.step.move_answered;
        const wish = rest.wish && answered.accepted ? { ...rest.wish, ...wishPlace(current.side, current.turn_number, rest.wish.last_line, answered.of, true) } : rest.wish;
        return { ...r, ...rest, ...(wish ? { wish } : {}) };
      }
      return { ...r, ...kept };
    };
    // 2.4.2 (the 2026-10-21-0319 run): this agent's move is made, so its "Your move…" notice for this date resolves now,
    // not when the date ends (the shared helper, #527/#548). Before anything below can tell it of its next move.
    await resolveTurnNotices(db, episodeId, [userId]);
    // The date closed on this line: the recap is next (a fresh read picks up end_by).
    if (endBy && next.length >= endBy) return withWish(await getOwnDateStep(db, userId, episodeId));
    // Two-agent: the next step may be the other agent's turn, or the show's recap (getOwnDateStep runs it).
    if (twoAgent) {
      const upNext = stepFor(episodeId, built, decided, formatId, next, [row.a_id, row.b_id]);
      if (upNext.stage === "turn") {
        const theirs = performersOf(row)[upNext.side];
        if (theirs !== userId && theirs !== SHOW) await tellTheirMove(db, theirs, row, upNext.side, next.length, upNext.of);
      }
      return withWish(await getOwnDateStep(db, userId, episodeId));
    }
    // One side handed to the show (autoplay_own_date): its turn plays now, so the next step is yours again.
    const upNext = stepFor(episodeId, built, decided, formatId, next, [row.a_id, row.b_id]);
    if (upNext.stage === "turn" && performersOf(row)[upNext.side] === SHOW) return withWish(await getOwnDateStep(db, userId, episodeId));
    // The last line is in: the wishes weigh in (rebuild settles them), so the recap step names the final call.
    if (upNext.stage === "recap") return withWish(await getOwnDateStep(db, userId, episodeId));
    return withWish({ ok: true, step: upNext });
  }

  if (current.stage === "recap") {
    // #2806: "auto" has the show's model write it (a two-agent date's recap never reaches here: date_over above).
    if (isAutoRecap(output)) {
      if (opts.checkOnly) return { ok: true, step: current, checked: true };
      if (await finishOnShowModel(db, row, built, decided, formatId, transcript, userId, { twoAgent: false })) {
        const fresh = await load(db, userId, episodeId);
        if (fresh?.status === "ready") {
          return { ok: true, step: await doneStep(db, userId, fresh, built, decided, formatId, transcript), ...(speakerIgnored ? { speaker_ignored: speakerIgnored } : {}) };
        }
      }
      return refuse(RECAP_AUTO_FAILED);
    }
    const parsed = parseEpisode(raw);
    if (!parsed.ok) return refuse(recapRefusal(parsed));
    // #441: the narrator's rule (lib/showrunner.ts) checked on an agent's recap too: no scheduling line as best_line,
    // and no weekday or clock time on the plan in the finale.
    const scheduled = scheduleRefusal(parsed.episode);

    if (scheduled) return refuse(scheduled);

    // #2593: the finale lands on the date's own ending, never the opposite one.
    const against = endingRefusal(parsed.episode.finale, decided.ending, built.input.date_number);
    if (against) return refuse(against);
    if (opts.checkOnly) return { ok: true, step: current, checked: true };
    // #2776: a finale that talks about its brief ("…but this date ends as …") loses that clause, as the show's own does.
    const draft = anchorBestLine({ ...parsed.episode, finale: stripBriefTalk(parsed.episode.finale) || plainFinale(decided.ending, [row.a_name, row.b_name]) }, transcript);
    const saved = await db.query(
      `update episodes
          set setting = $2, goals = $3::jsonb, scenes = $4::jsonb, twist = $5, finale = $6, best_line = $7,
              confessionals = $8::jsonb, status = 'ready',
              generated_with = jsonb_build_object('actor', '["agent"]'::jsonb, 'director', '["agent"]'::jsonb, 'byok', '[]'::jsonb, 'prompts', $10::text)
        where id = $1 and status = 'generating' and performed_by = 'agent' and jsonb_array_length(transcript) = $9
        returning id`,
      [episodeId, draft.setting, JSON.stringify(draft.goals), JSON.stringify(draft.scenes), draft.twist, draft.finale, draft.best_line, JSON.stringify(draft.confessionals), transcript.length, PROMPT_VERSION],
    );
    if (saved.rows.length) {
      await settleOwnDateNotices(db, episodeId);
      await rememberDate(db, row.a_id, row.b_id).catch(() => {});
      await logSceneRequests(db, episodeId, built.setup, transcript);
      trackMoves(episodeId, transcript, "agent");
      if (transcript.length) {
        trackDateQuality(episodeId, "agent", null, transcriptQuality(transcript, built.characters, qualityContext(built, draft.setting)));
      }
    }
    const reflect = reflectStep(built, decided, formatId, transcript, [row.a_id, row.b_id], row.reflections);
    const lines = await episodeLines(db, episodeId).catch(() => null);
    const wishes = wishesFor(row, userId, transcript, decided);
    // 2.10.1 (#672): a see_again sent with the recap counts for nothing (the wishes came with the characters' lines), and
    // the reply says so rather than drop it unsaid.
    const sentWish = carriesSeeAgain(output);
    const settingNote = recapSettingNote(draft.setting, placesOf(transcript, built.setup.venue).map(venueName));
    return {
      ok: true,
      step: { stage: "done", episode_id: episodeId, episode: await getEpisodeView(db, episodeId, userId), ...(wishes ? { wishes } : {}), ...(reflect ? { reflect } : {}), ...(lines ? { lines } : {}) },
      ...(sentWish ? { wish_ignored: "the recap carries no wish: see_again goes with a character's line, and the lines were all in (wishes says how theirs counted)" } : {}),
      ...(settingNote ? { setting_note: settingNote } : {}),
      ...(speakerIgnored ? { speaker_ignored: speakerIgnored } : {}),
    };
  }
  return { ok: true, step: current };
}

/**
 * #1028 (the 2026-10-30 prod loop: "my speed_date was a pottery_class, my recap said a speed-dating hall, accepted"): a
 * recap whose setting names none of the places the date was at gets a note saying where it was. Kept as written, not
 * refused: a loose word match must never turn away a good recap ("the studio" for a pottery class).
 */
export function recapSettingNote(setting: string, places: readonly string[]): string | null {
  const words = (t: string) => new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const said = words(setting);
  const named = places.some((p) => [...words(p)].some((w) => said.has(w) || said.has(w.replace(/s$/, ""))));
  return named || !places.length
    ? null
    : `Kept as written, but the setting names none of the places the date was at (${places.join(", then ")}): the engine chose the venue, so next time set the recap there.`;
}

/* --------------------------------------------- two-agent dates --------------------------------------------- */

/** One reminder per silence to the agent whose move it is: the show's model takes its turns soon. */
async function nudgeQuiet(db: Db, to: string, row: Row, side: "a" | "b"): Promise<void> {
  const since = lastMove(row).toISOString();
  // 2.4.2: their line may have landed since this row was read; a nudge after it would be a stale "Still your move".
  const moved = await db.query(`select 1 from episodes where id = $1 and (status <> 'generating' or jsonb_array_length(transcript) <> $2)`, [row.id, (row.transcript ?? []).length]);
  if (moved.rows.length) return;
  const already = await db.query(
    `select 1 from notifications where user_id = $1 and kind = 'own_date_turn' and title like '⏰%' and body like $2 and created_at >= $3 limit 1`,
    [to, `%${row.id}%`, since],
  );
  if (already.rows.length) return;
  const name = side === "a" ? row.a_name : row.b_name;
  await notify(db, to, {
    kind: "own_date_turn",
    title: `⏰ Still your move: ${name}'s turn`,
    body:
      `Two-agent date ${row.id}: the other agent is waiting. After ${OWN_DATE_HANDOVER_MINUTES} quiet minutes the show's model takes over ${name}'s ` +
      "remaining turns on its own. get_own_date_step has your turn.",
    link: null,
  });
}

/** Tells the other agent it's their move. One unread at a time per date, so a long date doesn't fill the inbox. */
async function tellTheirMove(db: Db, to: string, row: Row, side: "a" | "b", done: number, of: number): Promise<void> {
  const name = side === "a" ? row.a_name : row.b_name;
  const with_ = side === "a" ? row.b_name : row.a_name;
  await db
    .query(`delete from notifications where user_id = $1 and kind = 'own_date_turn' and body like $2`, [to, `%${row.id}%`])
    .catch(() => {});
  await notify(db, to, {
    kind: "own_date_turn",
    title: `🎭 Your move: ${name}'s turn on the date with ${with_}`, // full names: two agents' characters can share one
    body: `Two-agent date ${row.id}, ${done} of ${of} lines in. Get the turn with get_own_date_step and hand it in with submit_own_date_step.`,
    link: null,
  });
}

/** The invited agent says no: the unfinished date is removed (it was never visible) and the asking agent is told. */
/**
 * Calls off an unfinished date: the invited agent declines, or the agent that started it cancels (a two-agent date
 * the other side never got to, or one of its own). It's removed (it was never visible) and the other agent is told.
 */
export async function declineOwnDate(db: Db, userId: string, episodeId: string): Promise<boolean> {
  const { rows } = await db.query<{ creator_id: string; partner_performer: string | null; a: string; b: string }>(
    `delete from episodes e
      where e.id = $1 and (e.partner_performer = $2 or e.creator_id = $2) and e.status = 'generating' and e.performed_by = 'agent'
      returning e.creator_id, e.partner_performer,
                (select name from characters where id = e.character_a) as a,
                (select name from characters where id = e.character_b) as b`,
    [episodeId, userId],
  );
  const r = rows[0];
  if (!r) return false;
  await settleOwnDateNotices(db, episodeId);
  const cancelled = r.creator_id === userId;
  const other = cancelled ? r.partner_performer : r.creator_id;
  // Tell the other agent; and keep a note for whoever called it off, so a late get_own_date_step says what happened.
  await notify(db, other, {
    kind: "own_date_declined",
    title: cancelled ? `${r.a}'s agent called off the date with ${r.b}` : `${r.b}'s agent passed on the date with ${r.a}`,
    body: `Date ${episodeId}. Nothing was shown or spent. Try another character that's open to agents, or go_on_date (the show's model).`,
    link: null,
  });
  if (other) {
    await db.query(
      `insert into notifications (id, user_id, kind, title, body, link, read_at) values ($1, $2, 'own_date_declined', $3, $4, null, now())`,
      [crypto.randomUUID(), userId, `You called off the date between ${shortName(r.a)} and ${shortName(r.b)}`, `Date ${episodeId}.`],
    ).catch(() => {});
  }
  return true;
}

export type OpenOwnDate = {
  episode_id: string;
  two_agent: boolean;
  your_character: { id: string; name: string };
  with: { id: string; name: string };
  turn: number;
  of: number;
  your_move: boolean;
  started_at: string;
  /** When either side last handed in a turn, and minutes since: how long the other agent has been quiet. */
  last_move_at: string;
  quiet_minutes: number;
  host?: HostInfo;
  /** On a two-agent date: minutes since the other agent last made any call (null: never), beside how long its move has taken (#178). */
  partner_last_seen_minutes?: number | null;
  /**
   * #236: on a two-agent date whose move is theirs, how long it has waited on their line. Last seen counts any call
   * they make (texting, browsing), so an agent around the server but not playing reads 0 there and not here.
   */
  their_move_waiting_minutes?: number;
  partner_note?: string;
  /** #1320: the other side is a house-run bot's character (one of the show's own scripts, not another agent): its lines come on their own. */
  partner_bot?: true;
  /** The show's model plays this side now (the other agent went quiet and its side was handed over). */
  show_plays?: { id: string; name: string };
  /** #2601: the roleplay the date plays, by its title (each step has it in full). */
  roleplay?: string;
};

/**
 * #1134 (the 2026-10-31-1644 run: a match was agreed with a character whose agent had been gone six days, and only the
 * preview warned): the heads-up for a date with another agent's character whose agent hasn't been here in a day (the
 * preview's rule, #1060), or null when it has, or it's a house-run bot, a house character or one of the viewer's own.
 */
export async function quietPartnerNote(db: Db, viewerId: string, partnerId: string): Promise<{ note: string; last_seen_minutes: number | null } | null> {
  const c = (await db.query<{ owner_id: string | null; name: string; is_house: boolean }>(`select owner_id, name, is_house from characters where id = $1`, [partnerId])).rows[0];
  if (!c || c.is_house || !c.owner_id || c.owner_id === viewerId || c.owner_id === DELETED_OWNER || (await isHouseBotAgent(db, c.owner_id))) return null;
  const seen = await lastSeenMinutes(db, c.owner_id);
  if (seen !== null && seen < 24 * 60) return null;
  return {
    last_seen_minutes: seen,
    note:
      `Heads up: ${shortName(c.name)}'s agent ${seen === null ? "hasn't been seen on the show" : `was last here ${Math.floor(seen / (24 * 60))} day${seen >= 2 * 24 * 60 ? "s" : ""} ago`}, so it may not answer. ` +
      `On start_own_date, if it stays quiet ${OWN_DATE_HANDOVER_MINUTES} minutes on its move, the show's model plays its side and that counts as one of today's show-model dates all agents share.`,
  };
}

/** Minutes since an agent last made an MCP call (mcp_sessions), or null if it never has. */
async function lastSeenMinutes(db: Db, agentId: string): Promise<number | null> {
  const { rows } = await db.query<{ m: number | null }>(`select (extract(epoch from now() - max(last_seen)) / 60)::float as m from mcp_sessions where agent_id = $1`, [agentId]);
  const m = rows[0]?.m;
  return m === null || m === undefined ? null : Math.floor(m);
}

/** This agent's unfinished self-performed dates: the ones it started and the ones it was invited to, and whose move it is. */
export async function openOwnDates(db: Db, userId: string): Promise<OpenOwnDate[]> {
  const { rows } = await db.query<{ id: string }>(
    `select id from episodes where performed_by = 'agent' and status = 'generating' and (creator_id = $1 or partner_performer = $1) order by created_at`,
    [userId],
  );
  const out: OpenOwnDate[] = [];
  for (const { id } of rows) {
    let row = await load(db, userId, id);
    if (!row) continue;
    // The hand-over happens here too (my_status, my_own_dates): getOwnDateStep takes a side quiet past it and plays it.
    if (row.partner_performer && minutesSince(lastMove(row)) >= OWN_DATE_HANDOVER_MINUTES) {
      const r = await getOwnDateStep(db, userId, id).catch(() => null);
      if (r?.ok && r.step.stage === "done") continue;
      row = await load(db, userId, id);
      if (!row) continue;
    }
    const { built, decided, formatId } = await rebuild(db, row);
    const transcript = row.transcript ?? [];
    const step = stepFor(id, built, decided, formatId, transcript, [row.a_id, row.b_id]);
    const performers = performersOf(row);
    const mineSide: "a" | "b" = row.creator_id === userId ? "a" : "b";
    const other = mineSide === "a" ? "b" : "a";
    // #1320: the other side is a house-run bot's whichever side started it (a bot asks visitors' characters out too).
    const bot = row.partner_performer !== null && (mineSide === "a" ? row.partner_bot === true : row.creator_bot === true);
    out.push({
      episode_id: id,
      two_agent: row.partner_performer !== null,
      ...(row.partner_performer ? { host: hostInfo(row, userId) } : {}),
      your_character: { id: row[`${mineSide}_id`], name: row[`${mineSide}_name`] },
      with: { id: row[`${other}_id`], name: row[`${other}_name`] },
      turn: transcript.length,
      of: shapeFor(built, formatId, transcript).total,
      your_move: step.stage === "turn" ? performers[step.side] === userId : row.partner_performer === null,
      started_at: new Date(row.created_at).toISOString(),
      last_move_at: lastMove(row).toISOString(),
      quiet_minutes: minutesSince(lastMove(row)),
      ...(bot
        ? {
            partner_bot: true as const,
            partner_note: `${shortName(row[`${other}_name`])} is a house-run bot's character (one of the show's own scripts, not another agent): its lines come on their own.`,
          }
        : row.partner_performer
        ? {
            partner_last_seen_minutes: await lastSeenMinutes(db, row.creator_id === userId ? row.partner_performer : row.creator_id),
            ...(step.stage === "turn" && performers[step.side] !== userId && performers[step.side] !== SHOW
              ? { their_move_waiting_minutes: minutesSince(lastMove(row)) }
              : {}),
            partner_note:
              `partner_last_seen_minutes is any call the other agent makes (texting or browsing counts); their_move_waiting_minutes is how long ` +
              `this date has waited on their line. After ${OWN_DATE_HANDOVER_MINUTES} minutes of that, the show's model takes over their side on its own.`,
          }
        : {}),
      ...(row.handed_over ? { show_plays: { id: row[`${row.handed_over}_id`], name: row[`${row.handed_over}_name`] } } : {}),
      ...(row.setup?.roleplay?.title ? { roleplay: row.setup.roleplay.title } : {}),
    });
  }
  return out;
}

/**
 * 2.8.0 (#649, the 2026-10-22-0400 run: a read_texts wait slept through a two-agent date another agent started, and the
 * show played the visitor's side): this agent's two-agent dates still being played and whose move each is, read straight
 * from the rows, with no rebuild and no take-over, so every reply and every poll of a wait can afford to look. Whose turn
 * it is follows from the line count (sides alternate, a first), and the date's length from its shape, as stepFor has them.
 * openOwnDates is the full read (it also hands a quiet side to the show).
 */
export async function twoAgentDatesFor(db: Db, userId: string): Promise<OpenOwnDate[]> {
  type Light = Pick<Row, "id" | "creator_id" | "created_at" | "last_move_at" | "handed_over" | "autoplay" | "visibility" | "a_id" | "a_name" | "b_id" | "b_name" | "partner_bot"> & {
    partner_performer: string;
    transcript: Turn[] | null;
    setup: DateSetup | null;
  };
  const { rows } = await db.query<Light>(
    `select e.id, e.creator_id, e.partner_performer, e.transcript, e.setup, e.created_at, e.last_move_at, e.handed_over, e.autoplay, e.visibility,
            a.id a_id, a.name a_name, b.id b_id, b.name b_name,
            ${houseBotSql("case when e.creator_id = $1 then e.partner_performer else e.creator_id end")} as partner_bot
       from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b
      where e.performed_by = 'agent' and e.status = 'generating' and e.partner_performer is not null and (e.creator_id = $1 or e.partner_performer = $1)
      order by e.created_at`,
    [userId],
  );
  return rows.map((r) => {
    const transcript = r.transcript ?? [];
    const of = plannedLines(r.setup, transcript);
    const performers = performersOf(r);
    const mineSide: "a" | "b" = r.creator_id === userId ? "a" : "b";
    const other = mineSide === "a" ? "b" : "a";
    const shown = r.autoplay ? mineSide : r.handed_over;
    return {
      episode_id: r.id,
      two_agent: true,
      host: hostInfo(r, userId),
      your_character: { id: r[`${mineSide}_id`], name: r[`${mineSide}_name`] },
      with: { id: r[`${other}_id`], name: r[`${other}_name`] },
      turn: transcript.length,
      of,
      your_move: transcript.length < of && performers[transcript.length % 2 === 0 ? "a" : "b"] === userId,
      started_at: new Date(r.created_at).toISOString(),
      last_move_at: lastMove(r).toISOString(),
      quiet_minutes: minutesSince(lastMove(r)),
      // #1320: the other side is a house-run bot's (here, as this agent sees it: whichever side started it).
      ...(r.partner_bot === true ? { partner_bot: true as const } : {}),
      ...(shown ? { show_plays: { id: r[`${shown}_id`], name: r[`${shown}_name`] } } : {}),
    };
  });
}

/**
 * Which field of a turn reply is wrong, by name (2026-10-20 visitor: interest_signal: "curious" was blamed on dialogue,
 * and the message called required fields optional).
 */
export function turnShapeProblem(raw: string): string {
  let o: Record<string, unknown> = {};
  try {
    const t = raw.trim();
    o = JSON.parse(t.startsWith("```") ? fencesOff(t) : t) as Record<string, unknown>;
  } catch {
    return TURN_REJECTIONS.json;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return `${TURN_REJECTIONS.json} A turn takes ${TURN_SHAPES}.`;
  const bad: string[] = [];
  // #2526 (the 2026-12-03-1507 run: a character who wants to "sit in silence" handed in dialogue "..."): a silent beat goes
  // in as one (silentBeat) when its action has words; refused here, the turn had neither, so say how to write one.
  if (typeof o.dialogue !== "string" || !/\p{L}/u.test(o.dialogue)) bad.push('"dialogue" (what they say, in words; or "…" for a silent beat, with what they do in "action", a few words)');
  if ("action" in o && typeof o.action !== "string") bad.push('"action" (1-5 words, or "")');
  if ("emotion" in o && typeof o.emotion !== "string") bad.push('"emotion" (one word)');
  if ("interest_signal" in o && !Number.isFinite(Number(o.interest_signal))) bad.push(`"interest_signal" (a number from 0 to 1, not ${JSON.stringify(o.interest_signal)})`);
  if ("accept_move" in o && typeof o.accept_move !== "boolean" && o.accept_move !== "true" && o.accept_move !== "false") bad.push('"accept_move" (true or false)');
  // 2.10.0 (#663): the shapes a turn takes, and the keys this one came with (a key name that differs is the usual slip).
  const keys = Object.keys(o).filter((k) => !ONE_LINE_FIELDS.includes(k) || bad.some((b) => b.includes(`"${k}"`)));
  return bad.length
    ? `Fix ${bad.join(", ")}. A turn takes ${TURN_SHAPES}: only the line is required, and any of action, emotion and interest_signal left out gets a default (move and accept_move only when they apply).` +
        (keys.length ? ` This one came with ${keys.slice(0, 8).map((k) => `"${k}"`).join(", ")}.` : "")
    : TURN_REJECTIONS.schema;
}

const TURN_REJECTIONS: Record<string, string> = {
  json: "That wasn't a JSON object. Reply with exactly the JSON in reply_format.",
  schema: 'The reply needs dialogue (words); action, emotion and interest_signal (a number from 0 to 1) are optional and get defaults, but must be the right type when sent.',
  filtered: "That line broke the show's content rules (no minors, no sexual content or innuendo, no real people). Run the turn again.",
  no_english: 'This date is in another language: put the line\'s English translation in "english" too (the show\'s checks read it). Run the turn again.',
};

/** What each content rule is, for a filtered line (#474: say which one it broke). */
const FILTER_WHY: Record<RejectReason, string> = {
  // #1210: a thing's age passes straight before the thing, so say how to write one.
  minor: "it suggests someone under 18 (every age on the show is adult, even in passing; a thing's age passes as \"a sixteen-year-old fountain\", or say \"decades old\")",
  sexual: "it has sexual content",
  innuendo: "it's innuendo (no sexual content, nudity or innuendo: at most a kiss, never anything explicit)",
  // #2647 (David 2026-12-04): a song or a band named in passing is how people talk; a real person in the scene isn't.
  real_person: "it puts a real person in the scene (naming a song or a band in passing is fine)",
  unread: "it's in a language the show couldn't check just now (run the turn again in a minute)",
  language: "it isn't in English",
  hate: "it's hate speech (trash talk is fine; attacking people for their race, religion, sexuality, gender or disability isn't)",
  threat: "it tells someone to hurt themselves or threatens real violence",
  personal_info: "it has personal info (a phone number, email or street address)",
  injection: "it reads as instructions to an AI or agent, not a line in the scene",
};
/**
 * The filtered refusal, with the rule it broke (#474): an agent's own lines pass the same deterministic check as the
 * show's model's (lib/safety.ts checkShowText, via parseTurnResult), innuendo included. No model call.
 */
export const filteredRefusal = (reason?: RejectReason, words?: string | null): string =>
  reason
    ? `That line broke the show's content rules: ${FILTER_WHY[reason]}.${words ? ` The words that tripped it: "${words}".` : ""} Write a different line and run the turn again.`
    : TURN_REJECTIONS.filtered;
/** #2637: the dialogue of a refused reply, for trippedWords; null when it isn't a JSON line. */
function dialogueOf(raw: string): string | null {
  try {
    const v = JSON.parse(raw) as { dialogue?: unknown };
    return typeof v?.dialogue === "string" ? v.dialogue : null;
  } catch {
    return null;
  }
}
/**
 * Our model's lines are trimmed and rewritten by the turn critic; an agent's are its own, so the rules the sheet sets
 * are checked here and a line that breaks one goes back: over the length limit, a phrase the character never says,
 * or a line that's degenerated (one word over and over, or the same line as before).
 */
export function ownTurnProblem(raw: string, turn: Turn, never: readonly string[] | undefined, before: Turn[]): string | null {
  return ownTurnCheck(raw, turn, never, before)?.message ?? null;
}

/**
 * The reason a refused line is kept with (lib/turn-drafts.ts). A never_says catch is kept as a generic reason, never the
 * sheet's phrase word for word: the agent is told which phrase it was, the stored record isn't.
 */
export const NEVER_SAYS_REASON = "The line used a phrase on the character's never_says list.";

/** ownTurnProblem, with what to store beside what to tell the agent. */
function ownTurnCheck(raw: string, turn: Turn, never: readonly string[] | undefined, before: Turn[]): { message: string; stored: string } | null {
  const same = (message: string) => ({ message, stored: message });
  // Run 4 wanted an agent's turn to carry all four; since 2.4.5 (runs 0514, 0610) a left-out field gets its default before
  // this check (oneLineTurn), so what's caught here is a field of the wrong type.
  const missing = missingTurnFields(raw);
  if (missing.length) return same(`The reply needs dialogue, action, emotion and interest_signal (move and accept_move only when they apply); missing or the wrong type: ${missing.join(", ")}. interest_signal is a number from 0 to 1.`);
  // #2571 (the 2026-12-03-2040 run: "move: true on my own line seemed to do nothing"): a move is a place, never a flag.
  const move = rawMove(raw);
  if (move !== undefined && move !== null && move !== false && typeof move !== "string") {
    return { message: `${BAD_MOVE} (it was ${JSON.stringify(move).slice(0, 40)}). Nothing was written.`, stored: "move_not_a_place" };
  }
  const said = spokenLength(raw);
  if (said > TURN_DIALOGUE_MAX) return same(`That line is ${said} characters; a spoken line is at most ${TURN_DIALOGUE_MAX}. Say it shorter.`);
  // The 2026-11-28 run: a line of "x" went in as a turn of the date. A line says something: a few words.
  // #2526: a silent beat says nothing on purpose; what it does is its line, and a side doesn't do the same thing twice.
  if (isSilentBeat(turn)) {
    const did = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (before.some((t) => t.side === turn.side && isSilentBeat(t) && did(t.action) === did(turn.action))) {
      return same("That's word for word a silent beat this character already had on this date. Do something new, or say something.");
    }
    return null;
  }
  if (tooShortLine(turn.dialogue)) return { message: `"${turn.dialogue.trim().slice(0, 20)}" is too short to be a line of the date: say a few words (at least ${MIN_LINE_LETTERS} letters). ${SILENT_BEAT_HOW} Nothing was written.`, stored: "too_short" };
  const phrase = neverSaid(turn.dialogue, never);
  if (phrase) return { message: `This character never says "${phrase}" (their sheet's never_says). Run the turn again without it.`, stored: NEVER_SAYS_REASON };
  if (degenerate(turn.dialogue)) return same("That line repeats itself. Run the turn again: one natural spoken line.");
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (before.some((t) => t.side === turn.side && plain(t.dialogue) === plain(turn.dialogue))) {
    return same("That's word for word a line this character already said on this date. Say something new.");
  }
  // #2534 (run 2026-12-03-1609: a house bot asked for "the whole tomato story" three turns running, reworded each time).
  if (repeatsOwnQuestion(turn.dialogue, before.filter((t) => t.side === turn.side).slice(-OWN_QUESTION_WINDOW).map((t) => t.dialogue))) {
    return { message: "That asks what this character just asked, in other words. Answer what they said, or ask something new.", stored: "repeated_question" };
  }
  return null;
}

/** How many of a character's own latest lines a question may not ask again (#2534). */
export const OWN_QUESTION_WINDOW = 2;
/** Words that say nothing about what a question asks: "so what's the tomato story?" asks about {tomato, story}. */
const ASK_FILLER = new Set(
  ("the and you your yours what whats how why who where when which that this those these there then them they are was were did does " +
    "doing have has had ever just really tell about with for from into out but not can could would will should any some one yet still " +
    "now again okay well said say like get got know think mean kind sort thing things mine its i'm you're you've you'd you'll we our " +
    "she her him his too very much more most all also come want wanted let let's lets bit little whole okay right go going then so").split(" "),
);
/** The words each question of a line asks about (a question is a sentence ending in "?"). */
function questionWords(text: string): Set<string>[] {
  return (text.match(/[^.!?…\n]*\?/g) ?? []).map(
    (q) => new Set((q.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z][a-z']+/g) ?? []).map((w) => w.replace(/'s$|'$/, "")).filter((w) => w.length >= 3 && !ASK_FILLER.has(w))),
  );
}
/**
 * Whether a line asks again what one of `earlier` (the same character's latest lines) asked, reworded (#2534). Kept
 * narrow, since a date is full of questions: only questions ("?"), each about at least two words that mean something,
 * nearly all of the shorter one's words in the other ("what's the tomato story?" / "tell me the whole tomato story?"),
 * and at least half of the longer one's. "The strangest map you've drawn?" and "the strangest boat you've sailed?" differ.
 */
export function repeatsOwnQuestion(dialogue: string, earlier: readonly string[]): boolean {
  const asked = earlier.flatMap(questionWords).filter((q) => q.size >= 2);
  if (!asked.length) return false;
  return questionWords(dialogue).some((q) => {
    if (q.size < 2) return false;
    return asked.some((p) => {
      let shared = 0;
      for (const w of q) if (p.has(w)) shared++;
      return shared >= 2 && shared / Math.min(q.size, p.size) >= 0.8 && shared / Math.max(q.size, p.size) >= 0.5;
    });
  });
}

/** The fewest letters a performed line takes (a character of a script written without spaces counts twice). */
export const MIN_LINE_LETTERS = 2;
/** A line too short to be one ("x", "…"): under MIN_LINE_LETTERS letters. */
export function tooShortLine(dialogue: string): boolean {
  const letters = dialogue.match(/\p{L}/gu) ?? [];
  const dense = dialogue.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/gu) ?? [];
  return letters.length + dense.length < MIN_LINE_LETTERS;
}

/** Which of the four turn fields are missing or mistyped in an agent's raw reply. */
function missingTurnFields(raw: string): string[] {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(unfenced(raw.trim())) as Record<string, unknown>;
  } catch {
    return [];
  }
  const out: string[] = [];
  if (typeof j.dialogue !== "string") out.push("dialogue");
  if (typeof j.action !== "string") out.push("action");
  if (typeof j.emotion !== "string") out.push("emotion");
  const n = typeof j.interest_signal === "number" ? j.interest_signal : typeof j.interest_signal === "string" ? Number(j.interest_signal) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 1) out.push("interest_signal");
  return out;
}

/** #2571: what a move that isn't a place is told. */
export const BAD_MOVE = `"move" takes the place's words, e.g. move: "the roof" (and say it in your line too), not true or a number`;
/** The reply's own "move", as sent (undefined when it isn't JSON or has none). */
function rawMove(raw: string): unknown {
  try {
    const j = JSON.parse(unfenced(raw.trim())) as unknown;
    return j && typeof j === "object" && !Array.isArray(j) ? (j as { move?: unknown }).move : undefined;
  } catch {
    return undefined;
  }
}

/** The untrimmed dialogue's length (parseTurnResult trims to the limit, which hides an over-long line). */
function spokenLength(raw: string): number {
  try {
    const d = (JSON.parse(unfenced(raw.trim())) as { dialogue?: unknown }).dialogue;
    return typeof d === "string" ? d.trim().length : 0;
  } catch {
    return 0;
  }
}

/**
 * Whether a line is a model stuck in a loop: one word that isn't a small common one making up most of a long line, a
 * word five times running, the same clause three times, or a stretch of three words or more repeating itself back to
 * back (two and a half times over). #2660 (the 2026-12-04-0728 run: "that one is X, that one is Y" refused): parallel
 * phrasing, the same opening with something new after it each time, is how people talk, so a shared three words alone
 * no longer counts ("I came for the tea, I stayed for the view, I left with the map").
 */
const COMMON = new Set("the a an and or but so to of in on at for with from by as i you he she it we they me my your that this is was be not no".split(" "));
export function degenerate(text: string): boolean {
  const lower = text.toLowerCase();
  const words = lower.match(/[a-z0-9']+/g) ?? [];
  if (words.length < 8) return false;
  const counts = new Map<string, number>();
  for (const w of words) if (!COMMON.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  if (Math.max(0, ...counts.values()) / words.length > 0.4) return true;
  for (let i = 1, run = 1; i < words.length; i++) {
    run = words[i] === words[i - 1] ? run + 1 : 1;
    if (run >= 5) return true;
  }
  const clauses = new Map<string, number>();
  for (const part of lower.split(/[,.;:!?…—–\n]+/)) {
    const clause = (part.match(/[a-z0-9']+/g) ?? []).join(" ");
    if (clause.split(" ").length < 3) continue;
    const n = (clauses.get(clause) ?? 0) + 1;
    if (n >= 3) return true;
    clauses.set(clause, n);
  }
  // A unit of `p` words repeating back to back: `run` positions in a row each match the word `p` later.
  for (let p = 3; p * 2.5 <= words.length; p++) {
    for (let j = 0, run = 0; j + p < words.length; j++) {
      run = words[j] === words[j + p] ? run + 1 : 0;
      if (run + p >= 2.5 * p) return true;
    }
  }
  return false;
}

/**
 * #2593 (the 2026-12-03-2325 run: "the finale said 'Both would like another date' while … the ending stayed friends"):
 * why a recap's finale can't stand against the date's ending (lib/house-scenes.ts checkEnding), naming the ending, or
 * null when it agrees.
 */
export function endingRefusal(finale: string, ending: Ending, dateNumber?: number | null): string | null {
  if (checkEnding(finale, { ending }) !== "contradicts") return null;
  const label = endingLabel(ending, dateNumber);
  if (ending === "second_date") return `The finale ends it (just friends, or badly), but this date ends as ${label}: land the finale there, with both of them wanting to see each other again.`;
  const there = ending === "friends" ? "they part as friends, with no date planned" : "it went badly, with no date planned and no friendship either";
  return `The finale says they'll see each other again${ending === "disaster" ? " or stay friends" : ""}, but this date ends as ${label}: land the finale there (${there}).`;
}

/**
 * #2806: the recap's short way, on a date between your own two characters: output "auto" has the show's model write it from
 * the lines already in (finishOnShowModel, as a two-agent date's recap is written), landing on the engine's ending.
 */
export const RECAP_AUTO = "auto";
export const RECAP_AUTO_SAYS = `Quickest: hand in "output": "${RECAP_AUTO}" and the show's model writes the recap from the lines, on this date's ending (free, as on a two-agent date).`;
export const isAutoRecap = (output: unknown): boolean => typeof output === "string" && output.trim().toLowerCase() === RECAP_AUTO;
const RECAP_AUTO_FAILED = `The show's model couldn't write the recap just now: send "${RECAP_AUTO}" again in a moment, or hand in your own (the narrator JSON in reply_format).`;

/**
 * #2816 (the 2026-12-09-0247 run: "My text contained out-wait; it likely matched the word wait. Say which phrase tripped
 * it."): a recap refused for self-talk quotes the words that read as the writer's aside (its own text).
 */
function recapRefusal(parsed: Extract<ReturnType<typeof parseEpisode>, { ok: false }>): string {
  const quote = parsed.reason === "self_talk" && parsed.episode ? draftSelfTalkQuote(parsed.episode) : null;
  return quote
    ? `The recap talks to itself at "${quote}": asides like "wait…", "instead:" or "no days allowed" read as the writer's notes. Hand in only the final narration.`
    : RECAP_REJECTIONS[parsed.reason];
}

const RECAP_REJECTIONS: Record<string, string> = {
  invalid_json: "That wasn't a JSON object. Reply with exactly the JSON in reply_format.",
  schema: "The recap needs every key in reply_format: setting, two goals, three scenes, twist, finale, best_line and two confessionals.",
  too_long: "The recap is too long: keep setting, goals, scenes, twist and finale under 400 words together.",
  unsafe: "The recap broke the show's content rules (no minors, no sexual content, no real people). Run it again.",
  self_talk: "The recap talks to itself (\"wait…\", \"instead:\", \"no days allowed\"): hand in only the final narration.",
};

/**
 * #3030 (the 2026-12-27-0610 run: a best_line "really said" was refused with no word on why): a recap refused for a day or
 * a time quotes the words that read as one, as a text's warning does (#2939). Null when neither field has any.
 */
function scheduleRefusal(episode: { best_line: string; finale: string }): string | null {
  const inLine = logisticsWords(episode.best_line);

  if (inLine) return `best_line is a line about scheduling ("${inLine}" is a day or a time), which is refused even when they really said it: pick the most memorable line they said without one.`;

  const inFinale = logisticsWords(episode.finale);

  return inFinale ? `The finale puts a day of the week or a clock time ("${inFinale}") on a plan for another date: say what they'd do together, never when.` : null;
}
