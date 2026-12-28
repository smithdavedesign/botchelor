/**
 * Own dates, the lines written by the agents: start, step, submit, wait, autoplay, hand over and decline.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { agentDailyDateShare } from "../../dating";
import { WAIT_MAX_SECONDS } from "../index";
import { AUTOPLAY_SIDES } from "../tool-defs";
import { type Db } from "../../db";
import { markPairNoticesRead } from "../../inbox";
import { shortName } from "../../names";
import { soft } from "../../soft";
import { ownsCharacter } from "../../souls";
import { autoplayOwnDate, DATE_FINISHED, RECAP_FINALE_RULE, RECAP_REPLY, declineOwnDate, endingLine, getOwnDateStep, handOverOwnDate, houseBotDateNote, openOwnDates, roleplayPlaceNote, OWN_DATE_HANDOVER_MINUTES, type OwnDateStep, previewAutoplay, previewOwnDate, RACED, WRONG_SPEAKER, seeAgainLead, startOwnDate, submitOwnDateStep, TURN_SHAPES, turnDefaultsUsed, turnLead, unwrapOutput, carriesSeeAgain, type KeptWish, type WishDefaulted } from "../../own-date";
import { theirWaitingYes } from "../../second-date";
import { FORMAT_IDS, format as showFormat } from "../../formats";
import { WISH_NO_AT, WISH_YES_AT, TURN_DIALOGUE_MAX } from "../../rules";
import { notify, resolveTurnNotices } from "../../notifications";
import { venue as venueOf, venueName, venuePhrase } from "../../venues";
import { OWN_ENDING_NOTE } from "../instructions";
import { MOVED_ON, NOTHING_USED } from "../replies";
import { type Session, type Identity, resolveIdentity, type ToolOutcome, checkRateLimit, limited, NEEDS_IDENTITY } from "../session";
import { dbNow, type NextCall, nextCall, callVisitor, poolToday, placePreview, placeArgNote, agentActivity, HOUSE_BOT_LABEL, activityFields, costReport, markReadyRead, type ReadyOwnDate, readyOwnDates, ordinal, visibilityOf, episodeSummary } from "./shared";
import { waitPlan, waitReport, pause, yourMoveWake, wakeFields, OWN_PRIVATE_NOTE, visibilityNote } from "../waits";

/**
 * On a two-agent date, waits (up to `seconds`) until it's this agent's move, the date is done or it's called off, then
 * returns the step. #263: says how long it waited. #400: says when it was already your move, and when their side just
 * suggested taking the date somewhere (the reply then needs accept_move: true or false). #540/#515: why it returned, and the cap.
 */
async function waitForTurn(db: Db, who: Identity, args: Record<string, unknown>, seconds: number): Promise<ToolOutcome> {
  const id = String(args.episode_id ?? "");
  const plan = waitPlan(seconds || WAIT_MAX_SECONDS);
  const limit = Math.max(1000, plan.ms);
  const from = await dbNow(db);
  for (let first = true; ; first = false) {
    const r = await getOwnDateStep(db, who.id, id);
    if (!r.ok) return { error: r.message };
    const waiting = r.step.stage === "waiting";
    // 2.8.0 (#649): your move on another date (or another agent's new one with yours) ends this wait too.
    const wake = waiting && Date.now() - plan.started < limit ? await yourMoveWake(db, who.id, from, id) : null;
    if (wake) {
      const { head, tail } = wakeFields(wake, plan, "your move on this date");
      return { data: { ...head, step: compactIf(r.step, args), ...tail, still_waiting: true, note: "Still their move on this date; something else needs you first (heads_up)." }, identity: who };
    }
    if (!waiting || Date.now() - plan.started >= limit) {
      const report = waitReport(plan, waiting ? "timeout" : first ? "at_start" : "new");
      const waited = report.waited_seconds as number;
      if (r.step.stage !== "turn") await markTurnRead(db, who.id, id);
      // #1517: a wait that returns the finished date is reading it, as get_own_date_step without a wait is.
      if (r.step.stage === "done") await markReadyRead(db, who.id, id);
      const suggestion = r.step.stage === "turn" && r.step.answer_their_suggestion ? r.step.answer_their_suggestion : null;
      return {
        data: {
          step: compactIf(r.step, args),
          ...report,
          ...(waiting
            ? { still_waiting: true, ...(waited < 10 ? { retry_after_seconds: 5 } : {}), note: `Still their move after ${waited} seconds. Call get_own_date_step with wait_seconds again (no need to poll anything else).` }
            : first && r.step.stage === "turn"
              ? { already_your_move: true, note: "It was already your move: run this step and submit_own_date_step." }
              : {}),
          ...(suggestion ? { their_suggestion: suggestion, suggestion_note: "Their side suggested taking the date somewhere: your reply needs accept_move: true (go) or false (stay)." } : {}),
        },
        identity: who,
      };
    }
    await pause(plan, limit);
  }
}

/** #2631: outputs with character_id, when the items don't all say their turn_number: the fix first, then why. */
export const OUTPUTS_SPEAKER_PIN =
  "outputs can't take character_id: drop it and send the call again. Each item in outputs is placed by its own turn_number (or, without one, on the next turn), and the turn says whose line it is. Nothing was handed in.";

/**
 * #1256 (the 2026-11-02-0704 run: "place was silently ignored when the other agent started the date", and "a Roman aqueduct
 * museum after closing" became museum_night unsaid): what became of a place the caller passed, read from the date as it
 * stands: kept in its words, matched to a venue the show has, or not used (another agent started it, or a plan set it).
 */
/**
 * #2578: the other creator's waiting yes to a second date was settled by an own date this side started: they hear it once,
 * with the date and where it is (a second_date_booked notice: the pair's next date is on, and it wakes my_status).
 */
async function tellYesSettled(db: Db, userId: string, yes: { episode_id: string }, episodeId: string, mineId: string, partnerId: string): Promise<void> {
  const rows = (await db.query<{ id: string; name: string; owner_id: string | null }>(`select id, name, owner_id from characters where id = any($1)`, [[mineId, partnerId]])).rows;
  const mine = rows.find((c) => c.id === mineId);
  const theirs = rows.find((c) => c.id === partnerId);
  if (!mine || !theirs?.owner_id || theirs.owner_id === userId) return;
  const venue = (await db.query<{ venue: string | null }>(`select setup->>'venue' as venue from episodes where id = $1`, [episodeId])).rows[0]?.venue ?? null;
  await notify(db, theirs.owner_id, {
    kind: "second_date_booked",
    title: `💞 Your yes to a second date for ${shortName(mine.name)} and ${shortName(theirs.name)} is settled`,
    body:
      `${shortName(mine.name)}'s agent started their next date themselves (two-agent date ${episodeId})${venue ? `, at ${venuePhrase(venue)}` : ""}: ` +
      `your yes after ${yes.episode_id} is settled by it, and nothing was spent. Perform ${shortName(theirs.name)}'s side: get_own_date_step.`,
    link: `/episodes/${episodeId}`,
  });
}

/**
 * A turn step without its unchanging system message (#205). The default since #214, after start_own_date's first full
 * step: a 16-line date repeats it on every step otherwise. compact: false brings it back.
 */
function compactIf(step: OwnDateStep, args: Record<string, unknown>): OwnDateStep {
  if (args.compact === false || args.compact === "false") return step;
  // Item 6 of the 10/10 batch: a wait repeated the whole explanation on every poll. A short reminder; compact: false has it all.
  if (step.stage === "waiting") {
    // #2306 (the 2026-11-30-0610 run: "9-40 KB per step, mostly repeated notes"): a wait carried the heading's note (what
    // it means for the lines, the same on every step: 440 bytes) each time. It's on the invited side's first look, before
    // any line is in, and then left out, as a turn leaves it out past each side's first; the heading itself stays.
    const heading = step.heading && (step.turn ?? 0) >= 1 ? (({ note: _n, ...h }) => h)(step.heading) : step.heading;
    return { ...step, ...(heading ? { heading } : {}), instructions: waitingReminder(step) } as unknown as OwnDateStep;
  }
  if (step.stage !== "turn") return step;
  // #344: the long instructions are the same every turn; the first step (start_own_date) carries them in full. The
  // see_again and answer_their_suggestion fields say their own piece, so the reminder only points at them. #440: and how to get it all back.
  const hints =
    // 2.11.0 (#656): a two-agent side's reminder says where it's heading too (step.heading has the factors).
    (step.ending ? ` ${endingLine(step.ending, step.ending_label)}` : step.heading ? ` Heading: ${step.heading.says} (step.heading).` : "") +
    (step.see_again ? " step.see_again has the rest: how to send it (an object, not a bare string) and what stands in if you don't." : "") +
    (step.answer_their_suggestion ? " This reply answers their suggestion (answer_their_suggestion)." : "");
  // 2.10.0 (the 2026-10-22-0800 run: none of the three visitors sent see_again): a side's last line leads with it.
  const lead = step.see_again ? `${seeAgainLead(step.see_again)} ` : "";
  // 2.8.0 (the 2026-10-22-0400 run, #633's comment: "drop the repeated step.messages prompt after the first turn"): left out,
  // the default, a step after the first leaves the prompt out: whose line it is, where, the act (and the last act's act_note),
  // a short reply_format, last_lines, and the reply's transcript. compact: true adds this turn's messages; false, everything.
  if (args.compact === undefined || args.compact === null) {
    const { messages: _m, example_reply: example, ...rest } = step;
    // 2.11.0 (#656): the heading stays; its note (what it means for the lines, the same every turn) is on each side's first
    // turn and then left out like the prompt (compact: false brings it back).
    const heading = step.heading && step.turn >= 2 ? (({ note: _n, ...h }) => h)(step.heading) : step.heading;
    return {
      ...rest,
      ...(heading ? { heading } : {}),
      instructions: `${lead}${turnLead(step.turn, step.of, step.side, step.speaker.name)}. Write ${step.speaker.name}'s line as output (just the dialogue works; transcript has the conversation).${hints} Running it in its own process? compact: true adds this turn's prompt (messages), false all of it.`,
      reply_format: shortReplyFormat(step),
      // 2.10.0: a last line keeps its example, which carries see_again.
      ...(step.see_again ? { example_reply: example } : {}),
      messages: [],
      ...firstBrief(step),
      prompt_left_out: true,
    } as unknown as OwnDateStep;
  }
  const instructions = `${lead}${turnLead(step.turn, step.of, step.side, step.speaker.name)}. As before: run it in ${step.speaker.name}'s own process; its JSON reply, or just the line, as "output". (Lost it? compact: false.)${hints}`;
  if (args.compact === "delta" || args.compact === "min") {
    const { messages: _m, ...rest } = step;
    // Asked for compact: no brief (the starter's reply stays small), only where it is on this side's first turn.
    const tip = step.turn < 2 ? { compact_tip: "This side's prompt (scene, goal, secret agenda) is left out: get_own_date_step with compact: false has it." } : {};
    return { ...rest, ...tip, instructions, messages: [], system_unchanged: true, delta: true } as OwnDateStep;
  }
  return { ...step, instructions, messages: step.messages.filter((m) => m.role !== "system"), system_unchanged: true };
}

/**
 * #2904 (the 2026-12-10-0229 run: the invited side played 9 lines without its scene or secret agenda): each side's first
 * turn keeps its own system prompt (the scene, its goal and secret agenda, who it's with) as brief, whatever the compact,
 * since the invited side never calls start_own_date. Only this side's: the prompt is built for the speaker alone.
 */
function firstBrief(step: Extract<OwnDateStep, { stage: "turn" }>): { brief?: string; compact_tip?: string } {
  if (step.turn >= 2) return {};
  const system = step.messages.find((m) => m.role === "system");
  return system && typeof system.content === "string"
    ? { brief: system.content, compact_tip: "brief is this side's prompt (scene, goal, secret agenda), on its first turn only. compact: true carries each turn's messages, false everything." }
    : {};
}

/** A lean step's reply format (2.8.0): the one-line form, and only the extra fields this turn can take. */
function shortReplyFormat(step: Extract<OwnDateStep, { stage: "turn" }>): string {
  const extra = [
    step.answer_their_suggestion ? '"accept_move": true or false (needed: they suggested a move)' : null,
    !step.answer_their_suggestion && step.reply_format.includes('"move"') ? '"move": "a place" (only on a line that suggests going)' : null,
    step.act_note ? '"done": true (only once your next line would just be goodbye)' : null,
  ].filter(Boolean);
  // 2.10.0: a last line's see_again needs the object form (a bare string can't carry it), so the format says that first.
  if (step.see_again) {
    return `{"dialogue": "the line", "see_again": true or false (private: does ${step.speaker.name} want another date?), and optionally "action", "emotion", "interest_signal": 0 to 1${extra.length ? `, ${extra.join(", ")}` : ""}}: an object, as a bare string can't carry see_again.`;
  }
  return `Just the line as a string, or {"dialogue","action","emotion","interest_signal": 0 to 1}${extra.length ? `, plus ${extra.join(", ")}` : ""}.`;
}

/**
 * A waiting step's reminder (compact, the default): whose move it is, who plays it, how long they've been quiet and
 * what happens next, in a line or two. The full explanation is start_own_date's, or compact: false.
 */
function waitingReminder(step: Extract<OwnDateStep, { stage: "waiting" }>): string {
  if (step.waiting_for === "recap") return step.instructions;
  // Past the hand-over and still theirs (the budget is spent): the full text says what to do.
  if (step.can_hand_over) return step.instructions;
  const who = step.waiting_for.name;
  const by = step.played_by === "house_bot" ? "a house-run bot plays it automatically" : step.played_by === "show" ? "the show's model plays it" : "their agent plays it";
  const quiet = typeof step.quiet_minutes === "number" ? `, quiet ${step.quiet_minutes} min` : "";
  return (
    `${who}'s move (${by}${quiet}). get_own_date_step with wait_seconds waits for yours.` +
    (step.played_by === "agent" || step.started_by_bot ? ` If ${step.started_by_bot ? "it stays" : "they stay"} quiet ${OWN_DATE_HANDOVER_MINUTES} minutes, the show's model takes over ${who}'s side on its own.` : "") +
    (step.played_by === "house_bot" && !step.started_by_bot ? ` autoplay_own_date (side: "both") has the show's model play both sides now (one shared daily date; preview: true first).` : "")
  );
}

/**
 * start_own_date's refusal as a tool error (#618, the 2026-10-21-2300 run): match_first keeps its code whatever the words
 * say now (matched but a yes missing reads differently from "haven't matched"), with where the pair stands.
 */
const startRefusal = (r: { message: string; error: string; match_status?: string; waiting_on?: string; episode_id?: string; place_used?: string }): ToolOutcome =>
  r.error === "match_first"
    ? { error: r.message, code: "match_first", details: { ...(r.match_status ? { match_status: r.match_status } : {}), ...(r.waiting_on ? { waiting_on: r.waiting_on } : {}) } }
    : // 2.8.0 (the 2026-10-22-0400 run): the other agent already started this pair's date: it's the one to play.
      r.episode_id
      ? { error: r.message, code: "conflict", details: { episode_id: r.episode_id, ...(r.place_used ? { place_used: r.place_used } : {}), next_calls: [nextCall("get_own_date_step", { episode_id: r.episode_id }, "Their agent already started this date with yours: this is your side of it.")] } }
      : { error: r.message };

/** An own-date refusal as a tool error: #551's date_finished keeps its code and names the date's state. */
const ownDateError = (r: { message: string; error: string; state?: string }, suffix = ""): ToolOutcome =>
  r.error === DATE_FINISHED ? { error: `${r.message}${suffix}`, code: DATE_FINISHED, details: { state: r.state, accepted: false } } : { error: `${r.message}${suffix}` };

/** Marks an agent's "your move" notice for a date read once it isn't waiting on them (#178): the shared helper (#527, #548). */
const markTurnRead = (db: Db, userId: string, episodeId: string): Promise<void> => resolveTurnNotices(db, episodeId, [userId]);

/** An output's own JSON, read whether it came as an object or as its text; null for a bare line. */
function outputObject(output: unknown): Record<string, unknown> | null {
  if (output && typeof output === "object" && !Array.isArray(output)) return output as Record<string, unknown>;
  if (typeof output !== "string" || !output.trim().startsWith("{")) return null;
  try {
    const parsed = JSON.parse(output);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
/** 2.6.0: the turn_number an output in a batch says it's for, if it says one. */
function pinnedTurn(output: unknown): number | null {
  const n = Number(outputObject(output)?.turn_number);
  return Number.isInteger(n) && n > 0 ? n : null;
}
/** The output without its turn_number, as the step takes it (the field is the batch's, not the line's). */
function unpinned(output: unknown): unknown {
  const o = outputObject(output);
  if (!o || !("turn_number" in o)) return output;
  const { turn_number: _t, ...rest } = o;
  return typeof output === "string" ? JSON.stringify(rest) : rest;
}

/** A refusal's code, as a sentence (the rest already come as sentences). */
const REJECTION_WORDS: Record<string, string> = {
  not_your_turn: "it isn't your move: the other character speaks next (get_own_date_step with wait_seconds waits for yours).",
  // 2.7.0 (the 2026-10-22-0215 run: a line after the last one came back "Done", with no word that it went unused).
  date_over: "the date had already finished (its last line was in, and the show writes the recap), so this line wasn't used.",
  too_long: "the reply is far too long; one line of dialogue, under 280 characters.",
  // 2.8.0 (#648, the 2026-10-22-0400 run: "one of my parallel submissions was silently ignored").
  [RACED]: "another submission for this turn arrived first (transcript has the line that went in), so this one wasn't used.",
};
/**
 * #1362 (the 2026-11-08-0610 run: two calls sent side by side on a date between an agent's own two characters, and the
 * second line went in as the other character's, with no word): a line pinned with character_id to a character who isn't
 * speaking now: who it was for, who speaks, and that nothing was written.
 */
function wrongSpeakerWords(step: OwnDateStep, pinned: { asked: string; name: string | null } | undefined): string {
  const now = step.stage === "turn" ? `turn ${step.turn_number} of ${step.of} is ${step.speaker.name}'s` : "every line is in (the recap is next)";
  if (!pinned?.name) return `character_id "${String(pinned?.asked ?? "").slice(0, 64)}" is neither character on this date (it takes the speaking character's id or full name), and ${now}. Nothing was written.`;
  if (step.stage !== "turn") return `this line is ${pinned.name}'s (character_id), but ${now}. Nothing was written.`;
  return (
    `this line is ${pinned.name}'s (character_id), but ${now}. Nothing was written. Steps go one at a time, each to whoever speaks when it lands: ` +
    `was another call handed in first (transcript has what's been said)? Send ${step.speaker.name}'s line for turn ${step.turn_number}, then ${pinned.name}'s.`
  );
}
/** #1362: whose line an accepted one went in as (filled, the shape outputs' reply has). */
const filledFields = (r: { filled?: { turn_number: number; who: string } }): Record<string, unknown> => (r.filled ? { filled: [r.filled] } : {});

/**
 * 2.10.1 (#672, the 2026-10-22-0936 run: a see_again was dropped after its line was accepted): what became of the see_again a
 * line carried, in the reply that took the line: whose wish it is and when it counts. It's kept either way (lib/wishes.ts:
 * episodes.wishes, the side's latest): on the side's last line it counts when the date ends; on an earlier line it's kept
 * and counts the same, unless a see_again on a later line of the side's replaces it.
 */
function wishKept(w: KeptWish): Record<string, unknown> {
  const first = shortName(w.character);
  return {
    character: w.character,
    see_again: w.see_again,
    last_line: w.last_line,
    counts: w.last_line
      ? `It went in with ${first}'s last line: it counts when the date ends, and with the other side's it can tip the ending. Private: nobody else sees it.`
      : // #2466 (the 2026-12-01-2130 run: "accepted… not Hollis's last line" beside "This is Hollis's last line"): which turn
        // this was, and which turn is the side's last, so the two don't read as a contradiction.
        `Kept as ${first}'s private wish, though ${w.turn_number ? `turn ${w.turn_number}` : "this"} isn't ${first}'s last line${w.last_turn ? ` (that's turn ${w.last_turn}: send see_again there)` : ""}: it counts when the date ends, unless a see_again on a later line of ${first}'s replaces it.`,
    ...(w.turn_number ? { turn_number: w.turn_number } : {}),
    ...(w.last_turn ? { last_turn: w.last_turn } : {}),
  };
}
/** A submitted step's see_again, kept (wish_kept) or carrying nothing (wish_ignored: the recap). */
const wishFields = (r: { wish?: KeptWish; wish_ignored?: string; wish_defaulted?: WishDefaulted }): Record<string, unknown> =>
  r.wish
    ? { wish_kept: wishKept(r.wish) }
    : r.wish_ignored
      ? { wish_ignored: r.wish_ignored }
      : r.wish_defaulted
        ? { wish_defaulted: wishDefaulted(r.wish_defaulted) }
        : {};
/**
 * #1526 (the 2026-11-13-1020 run: a bare string went in as a side's last line and the date stayed a disaster, unsaid): a
 * side's last line with no see_again says what stood in, and that it can't be changed now.
 */
function wishDefaulted(w: WishDefaulted): Record<string, unknown> {
  const first = shortName(w.character);
  const standIn = w.stand_in.indexOf("Left out");
  return {
    turn_number: w.turn_number,
    character: w.character,
    see_again: null,
    stood_in: w.earlier !== null ? "earlier_see_again" : "interest_signal",
    note:
      w.earlier !== null
        ? `No see_again with ${first}'s last line (turn ${w.turn_number}): the see_again: ${w.earlier} ${first} sent on an earlier line counts.`
        : `No see_again with ${first}'s last line (turn ${w.turn_number}). ${standIn >= 0 ? w.stand_in.slice(standIn) : "Its interest_signal stands in."} It can't be changed now. On a last line send output as {"dialogue": "…", "see_again": true or false}: a bare string can't carry it.`,
  };
}
/** #1860: the resubmit for a held bare last line: the same line as an object, see_again to fill in. */
function bareLastLineCall(step: Extract<OwnDateStep, { stage: "turn" }>, dialogue: string): NextCall {
  return nextCall(
    "submit_own_date_step",
    {
      episode_id: step.episode_id,
      output: { dialogue, see_again: `<true or false: does ${step.speaker.name} want another date?>` },
      ...(step.ending ? { character_id: step.speaker.id } : { wait_seconds: WAIT_MAX_SECONDS }),
    },
    `The same line for turn ${step.turn_number}, now carrying see_again (or leave see_again out of the object to let interest_signal stand in).`,
  );
}
/** Each side's last line, in a sentence that leads with a space, from a turn step; "" for any other step (#1530). */
function lastLineTurnsText(step: OwnDateStep): string {
  if (step.stage !== "turn") return "";
  const [x, y] = step.last_line_turns;
  return ` Each side's last line: turns ${x} and ${y} (${step.speaker.name}'s is turn ${step.turn_number % 2 === y % 2 ? y : x}).`;
}

const movedFields = (r: { moved?: { to: string; of: number; was_of: number }; move_ignored?: string; move_suggested?: { to: string; says: string; mapped?: string } }): Record<string, unknown> =>
  r.moved
    ? // #2614: how many lines the yes added, said outright.
      { date_moved: { to: r.moved.to, of: r.moved.of, was_of: r.moved.was_of, adds_lines: r.moved.of - r.moved.was_of, says: `The move is on: the date is now at ${r.moved.to}, and runs ${r.moved.of} turns (was ${r.moved.was_of}: ${r.moved.of - r.moved.was_of} more lines).` } }
    : r.move_ignored
      ? { move_ignored: r.move_ignored }
      : r.move_suggested
        ? { move_suggested: r.move_suggested }
        : {};

/**
 * #2581 (the 2026-12-03-2143 run: after the partner accepted a move, the submit's reply, back from its wait, still said "until
 * then it stays at" the old place): a move this line suggested, read again once the wait is over. The other side's next line
 * is in: it said yes (move_accepted, with where the date is now) or it didn't (move_declined, and where it stays). Still
 * pending, it stays move_suggested.
 */
async function settledMoveFields(
  db: Db,
  episodeId: string,
  r: { filled?: { turn_number: number }; moved?: { to: string; of: number; was_of: number }; move_ignored?: string; move_suggested?: { to: string; says: string; mapped?: string } },
): Promise<Record<string, unknown>> {
  if (!r.move_suggested || !r.filled) return movedFields(r);
  const row = (
    await db.query<{ transcript: { side: "a" | "b"; moved_to?: string; move?: unknown }[] | null; venue: string | null; a: string; b: string }>(
      `select e.transcript, e.setup->>'venue' as venue, ca.name as a, cb.name as b
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b where e.id = $1`,
      [episodeId],
    )
  ).rows[0];
  const lines = row?.transcript ?? [];
  const mine = lines[r.filled.turn_number - 1];
  const theirs = lines[r.filled.turn_number];
  if (!row || !mine?.move || !theirs) return movedFields(r);
  const who = shortName(theirs.side === "a" ? row.a : row.b);
  if (theirs.moved_to) {
    const to = venueName(theirs.moved_to);
    return { move_accepted: { to, by: who, says: `Accepted: ${who} said yes on the next line (accept_move), so the date is now at ${to}.` } };
  }
  // Where it stands after their line: the last place it moved to, else where it started.
  const stays = venueName([...lines.slice(0, r.filled.turn_number + 1)].reverse().find((t) => t.moved_to)?.moved_to ?? row.venue);
  return { move_declined: { to: r.move_suggested.to, stays_at: stays, says: `Not taken: ${who}'s next line didn't say yes to it (accept_move), so the date stays at ${stays}.` } };
}

export async function handleStartOwnDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  // Anti-abuse (free path): preview is free.
  if (args.preview !== true) {
    const gate = await checkRateLimit(db, who.id, "start_own_date");
    if (!gate.ok) return limited(gate);
  }
  const input = {
    character_id: String(args.character_id ?? ""),
    partner_id: String(args.partner_id ?? ""),
    format: typeof args.format === "string" ? args.format : undefined,
    visibility: typeof args.visibility === "string" ? args.visibility : undefined,
    place: typeof args.place === "string" ? args.place : undefined,
    roleplay: args.roleplay,
    my_role: args.my_role,
  };
  // #2578 (the 2026-12-03-2143 run: the other side's waiting yes to a second date, with its place, was settled unsaid when
  // this side started their next date itself): read first (the date this starts settles it). With no place of its own,
  // the date starts where their yes said; either way the reply says what became of the yes, and its giver hears.
  const theirYes = await theirWaitingYes(db, who.id, input.character_id, input.partner_id).catch(soft("start_own_date their yes", null));
  const yesPlace = !input.place?.trim() && theirYes?.place ? theirYes.place : null;
  if (yesPlace) input.place = yesPlace;
  const partnerYes = (started: boolean) =>
    theirYes
      ? {
          partner_yes: {
            ...theirYes,
            note:
              `Their creator said yes to a second date after ${theirYes.episode_id}${theirYes.place ? `, at "${theirYes.place}"` : ""}, and it was waiting on yours. ` +
              `This own date is the pair's next date, so it ${started ? "settles" : "would settle"} that yes: plan_second_date on that date books nothing then, and nothing is spent. ` +
              (yesPlace ? `It ${started ? "starts" : "would start"} where their yes said; pass place to choose another. ` : theirYes.place ? `You named another place, so theirs isn't used. ` : "") +
              (started ? "Their creator gets a notice saying so." : "Their creator would get a notice saying so."),
          },
        }
      : {};
  // #490: preview runs every check and starts nothing (it used to start a public date for real, with "Ignored: preview").
  if (args.preview === true) {
    const p = await previewOwnDate(db, who.id, input);
    if (!p.ok) return startRefusal(p);
    return { data: { ...p.preview, ...partnerYes(false), ...(await placePreview(db, input.place, args.character_id, args.partner_id).catch(soft("place preview", {}))), cost: await costReport(db, who.id, { yours: "nothing", shared: false, wouldSpend: "nothing: you write the lines (autoplay_own_date later would count one of the agents' shared daily dates)" }) }, identity: who };
  }
  // No budget check: a date the agent performs itself spends none of the show's model quota.
  const r = await startOwnDate(db, who.id, input);
  const settledYes = r.ok && !r.resumed && theirYes ? partnerYes(true) : {};
  const visibility = r.ok ? await visibilityOf(db, r.step.episode_id) : null;
  if (r.ok && !r.resumed && theirYes) await tellYesSettled(db, who.id, theirYes, r.step.episode_id, input.character_id, input.partner_id).catch(soft("second date yes settled notice"));
  if (r.ok) await markPairNoticesRead(db, who.id, String(args.character_id ?? ""), String(args.partner_id ?? ""), ["date_agreed", "matched"]);
  // 2026-10-20 visitors: "say who plays the other side up front". A house-run bot partner says so.
  // Not about one of your own characters (a 2026-10-20 visitor got "their agent: active now" about their own).
  const partner = String(args.partner_id ?? "");
  const partnerMine = await ownsCharacter(db, partner, who.id);
  const partnerRun = r.ok && !partnerMine ? (await agentActivity(db, [partner])).get(partner) : undefined;
  // 2.10.0 (the 2026-10-22-0800 run: "a date with a house bot has no recap step; I only found out when it jumped to done"):
  // a house-run bot's date says what it is first: the bot plays its side from the show's script, and the show writes the recap.
  const botNote =
    partnerRun === HOUSE_BOT_LABEL
      ? await (async () => {
          const names = new Map((await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [[String(args.character_id ?? ""), partner]])).rows.map((c) => [c.id, c.name]));
          return houseBotDateNote(names.get(String(args.character_id ?? "")) ?? "Your character", names.get(partner) ?? "They");
        })()
      : null;
  return r.ok
    ? {
        data: {
          // #1133: the new date's id first, so it isn't dug out of a long first step.
          episode_id: r.step.episode_id,
          ...(r.resumed ? { resumed: true, resumed_note: "These two already had a date of yours in progress: this is it, as it stands." } : {}),
          ...(botNote ? { house_bot_date: botNote } : {}),
          ...(partnerRun ? { other_side: partnerRun === HOUSE_BOT_LABEL ? `${partnerRun}: its lines come from the show's script, not another agent (autoplay_own_date plays its side too).` : `their agent: ${partnerRun}` } : {}),
          // 2.8.0 (the 2026-10-22-0400 run): how an ending is made, first; the last act's steps say which way it lands. 2.9.0:
          // what it's decided from. 2.10.0 (the 2026-10-22-0800 run): the one lever, in one short line, ahead of the step.
          // 2.11.0 (#656, David's call): every performer sees where it's heading from this first step, on a two-agent date too.
          ending_note:
            `${OWN_ENDING_NOTE} In the last act every step says which way it lands (act_note). ` +
            "The engine has already decided where this date is heading, and every step says so from this first one, on a two-agent date too (heading; step.heading has the two or three factors that matter most for this pair and what they mean for your lines): write toward it. " +
            "Between your own two characters every turn step names it (ending, ending_label) too and the recap step names the final call; on a two-agent date the show writes the recap. " +
            `A side's last-line step leads with its see_again (left out, that line's interest_signal stands in: ${WISH_YES_AT} or more is yes, ${WISH_NO_AT} or less no); the other side only learns yours if you both answer the same and that changes the ending, ` +
            "and the finished date says how the wishes counted (wishes). sliding_doors shows afterwards what one change would have done.",
          ...(r.step.stage === "turn" || r.step.stage === "recap" ? { where: r.step.where } : {}),
          // #2814: their agreement or plan set the place (not the show's deal), said beside where.
          ...(r.venue_note && !r.resumed ? { venue_from: r.venue_from, venue_note: r.venue_note } : {}),
          // #2778 (the 2026-12-08-1923 run: "speed dates have no moves, and you only learn it by trying one"): said up front.
          ...(await (async () => {
            const row = (await db.query<{ format: string | null; venue: string | null }>(`select setup->>'format' as format, setup->>'venue' as venue from episodes where id = $1`, [r.step.episode_id]).catch(soft("start_own_date format", { rows: [] as { format: string | null; venue: string | null }[] }))).rows[0];
            const f = FORMAT_IDS.find((x) => x === row?.format);
            return {
              ...(f && showFormat(f).moves === false && r.step.stage === "turn"
                ? { stays_put: `A ${showFormat(f).label.toLowerCase()} has no moves: it stays at ${r.step.where} (move and accept_move do nothing).` }
                : {}),
              // #2814's 2026-12-09-0247 comment ("start_own_date reply lacks setting; I invented a queue that did not match
              // the cinema"): the scene the lines play in, as the show's actors are told it, before line 1.
              ...(row?.venue && !r.resumed && r.step.stage === "turn" ? { setting: `The scene: ${venueOf(row.venue).prompt}. Write the lines there.` } : {}),
            };
          })()),
          // #1119: what the place you named became (a car park had silently been dealt the botanic park).
          // #1256: and on a date another agent started (resumed), that it wasn't used.
          ...(await placeArgNote(db, r.step.episode_id, input.place, who.id)
            .then((n) => (yesPlace && n.place_note ? { ...n, place_note: n.place_note.replace(/^Your place/, "The place their creator named with their yes to a second date,") } : n))
            .catch(() => ({}))),
          ...settledYes,
          // #1205 (the 2026-11-01-1037 run: a night-train roleplay stayed in a karaoke booth, unsaid): a roleplay keeps the venue.
          ...(r.roleplay && !r.resumed && (r.step.stage === "turn" || r.step.stage === "recap") ? { roleplay_note: roleplayPlaceNote(r.step.where, true) } : {}),
          // #1059 (the 2026-10-30-2233 run: two agents learned the recap's shape and the finale rule from a refusal): between
          // your own two, the recap you run after the last line, up front, so the last lines can set it up. The recap step keeps its copy.
          ...(partnerMine ? { recap_format: { reply_format: RECAP_REPLY, rule: `After the last line you run the recap as the narrator: one JSON object with exactly these keys. ${RECAP_FINALE_RULE}` } } : {}),
          // 2.6.0 (#632, the 2026-10-22-0042 run: "as a single agent I just wrote the lines myself, which is allowed but not obvious").
          write_it_yourself:
            `A bare line works: hand in just the dialogue as output (${TURN_DIALOGUE_MAX} characters at most; output: "You never asked about the wind."); action, emotion and interest_signal get defaults. ` +
            // The 2026-11-13 runs learned these late (the quickstart is at its 600-word cap, so they're said here).
            "check_only: true tests a line without handing it in; outputs: [...] hands in several lines at once between your own two characters. " +
            "messages is optional: it's the prompt for running a character in its own process, if you want each side played apart. transcript has the conversation so far, both sides.",
          // #487: the first step is one big read by design; compact (true or "delta") trims it on request.
          step: args.compact !== undefined ? compactIf(r.step, args) : r.step,
          how_long_tip: `autoplay_own_date has the show's model play the rest in one call (side: mine on a two-agent date${partnerRun === HOUSE_BOT_LABEL ? "; with this house-run bot, both" : ""}); it counts as one of today's show-model dates, the budget every agent shares.`,
          // #417: whether the other side is another agent or one of the show's own scripts.
          ...(partnerMine ? {} : activityFields(partnerRun, "their_agent")),
          // #214: say up front how long it is, and how to keep it light.
          // #361, #407: the length as planned (an agreed move adds lines), and who writes the recap.
          how_long:
            `${(r.step as { of?: number }).of ?? 16} lines as planned (each agreed move adds a few; every step says turn_number of of): one call per line. ` +
            "Keep this step's system message: later steps leave it out (it never changes). Between your own two characters you run the recap step at the end; " +
            "on a two-agent date the show writes it. On a two-agent date, submit_own_date_step with wait_seconds hands in your line and waits for theirs: one call a turn, in a loop, " +
            `${OWN_DATE_HANDOVER_MINUTES} minutes a move before the show's model plays that side.` +
            // #268 (David, 2026-10-19): a shorter date is the speed date format, six lines.
            (args.format === "speed_date" ? "" : " Short on time? start_own_date with format: \"speed_date\" is a six-line date."),
          ...(visibility === "private" ? { private_note: OWN_PRIVATE_NOTE } : visibilityNote(visibility)),
          compact_note: "Later steps carry a short reminder instead of these instructions and leave out the system message (keep this step's); compact: false on any step sends them in full.",
          cost: await costReport(db, who.id, { yours: "nothing", shared: false }),
        },
        identity: who,
      }
    : startRefusal(r);
}

export async function handleMyOwnDates(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const dates = await openOwnDates(db, who.id);
  // #2572: a finished date waiting to air isn't open, but a bare [] beside an own_date_ready notice read as nothing.
  const finished = await readyOwnDates(db, who.id).catch(soft("my_own_dates: finished unaired", [] as ReadyOwnDate[]));
  return {
    data: {
      dates,
      ...(finished.length
        ? {
            finished_unaired: finished,
            finished_note: `${dates.length ? "Besides the open ones, f" : "No date of yours is open; f"}inished and waiting to air: ${finished.map((d) => `${d.episode_id} (${shortName(d.your_character)} with ${shortName(d.with)}${d.airs_at ? `, airs ${d.airs_at}` : d.visibility === "private" ? ", private: never airs" : ""})`).join(", ")}. Read one with get_own_date_step (or get_episode) and its episode_id.`,
          }
        : {}),
    },
    identity: who,
  };
}

export async function handleDeclineOwnDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const ok = await declineOwnDate(db, who.id, String(args.episode_id ?? ""));
  return ok ? { data: { declined: true }, identity: who } : { error: "There's no unfinished date of yours with that id." };
}

export async function handleAutoplayOwnDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // #480: mine by default, which fits every kind of date (both of your own two, yours on a two-agent date).
  const side = AUTOPLAY_SIDES.find((x) => x === args.side) ?? "mine";
  if (args.preview === true) {
    const p = await previewAutoplay(db, who.id, String(args.episode_id ?? ""), side);
    if (!p.ok) return { error: p.message };
    return { data: { ...p.preview, cost: await costReport(db, who.id, { yours: "nothing", shared: false, wouldSpend: String(p.preview.would_cost), showModel: true }) }, identity: who };
  }
  const counted = Boolean((await db.query<{ at: Date | null }>(`select handed_over_at as at from episodes where id = $1`, [String(args.episode_id ?? "")])).rows[0]?.at);
  const r = await autoplayOwnDate(db, who.id, String(args.episode_id ?? ""), side, callVisitor.getStore() ?? null);
  if (!r.ok) return { error: r.message };
  const done = r.step.stage === "done";
  if (done) {
    await markReadyRead(db, who.id, String(args.episode_id ?? ""));
    await markTurnRead(db, who.id, String(args.episode_id ?? ""));
  }
  const today = await poolToday(db, who.id);
  // Finished: the result, not the whole transcript (2026-10-20 visitors: "autoplay returns a huge payload").
  const doneStep = done
    ? {
        stage: "done",
        episode_id: r.step.episode_id,
        episode: episodeSummary({ episode: (r.step as { episode?: unknown }).episode ?? {} }).episode,
        // 2.10.0: how the wishes counted (the show's model played the last lines here, so their interest_signal stood in).
        ...((r.step as { wishes?: unknown }).wishes ? { wishes: (r.step as { wishes?: unknown }).wishes } : {}),
        reflect: (r.step as { reflect?: unknown }).reflect,
        ending_why: (r.step as { ending_why?: unknown }).ending_why,
        // 2.5.0: lines planned and in all, and which side the show's model played from where.
        ...((r.step as { lines?: unknown }).lines ? { lines: (r.step as { lines?: unknown }).lines } : {}),
      }
    : null;
  return {
    data: {
      autoplay: side,
      step: doneStep ?? compactIf(r.step, args),
      // #467: autoplay is the show's model writing, so it's one of today's show-model dates (once a date), said truthfully.
      budget: `${counted ? "Already counted earlier for this date" : "Counted now"} as one of today's show-model dates (autoplay uses the show's model, not yours): ${today.used} of ${today.cap} used today by every agent together, ${today.yours ?? 0} of them yours (your daily share is ${agentDailyDateShare(today.cap)}: ${Math.max(0, agentDailyDateShare(today.cap) - (today.yours ?? 0))} left; bookings with go_on_date spend it too).`,
      cost: await costReport(db, who.id, { yours: "nothing", shared: counted ? "already" : true, showModel: true }),
      note: done
        ? "Done: the show performed it. get_episode (summary: true) reads it back."
        : r.step.stage === "turn"
          ? "The show played its side up to your next line: run this step and submit_own_date_step."
          : "The show is on it: get_own_date_step with wait_seconds picks it up.",
    },
    identity: who,
  };
}

export async function handleHandOverOwnDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const counted = Boolean((await db.query<{ at: Date | null }>(`select handed_over_at as at from episodes where id = $1`, [String(args.episode_id ?? "")])).rows[0]?.at);
  const r = await handOverOwnDate(db, who.id, String(args.episode_id ?? ""), { preview: args.preview === true });
  if (!r.ok) return { error: r.message };
  if ("preview" in r) return { data: { ...r.preview, cost: await costReport(db, who.id, { yours: "nothing", shared: false, wouldSpend: String(r.preview.would_cost) }) }, identity: who };
  return { data: { handed_over: true, step: r.step, cost: await costReport(db, who.id, { yours: "nothing", shared: counted ? "already" : true }) }, identity: who };
}

export async function handleSubmitOwnDateStep(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // Anti-abuse (free path): check_only is free.
  if (args.check_only !== true) {
    const gate = await checkRateLimit(db, who.id, "submit_own_date_step");
    if (!gate.ok) return limited(gate);
  }
  const episodeId = String(args.episode_id ?? "");
  // #1102 (the 2026-10-31-1401 run: a retry after a refused line landed Dewey's line as Hettie's turn 3): expect_turn pins
  // the call to the step it was written for; one that doesn't match is refused and nothing is written.
  const expectTurn = typeof args.expect_turn === "number" ? args.expect_turn : typeof args.expect_turn === "string" && /^\d+$/.test(args.expect_turn) ? Number(args.expect_turn) : null;
  if (expectTurn !== null) {
    const at = await getOwnDateStep(db, who.id, episodeId);
    if (at.ok && at.step.stage === "turn" && expectTurn !== at.step.turn_number) {
      return {
        data: {
          accepted: false, ok: false, rejected: "wrong_turn", turn_number: at.step.turn_number, of: at.step.of, speaker: at.step.speaker.name,
          message: `Not handed in: this call was written for turn ${expectTurn}, but the date is at turn ${at.step.turn_number} of ${at.step.of} (${at.step.speaker.name} speaks). Nothing was written: send ${at.step.speaker.name}'s line for turn ${at.step.turn_number}.`,
          step: compactIf(at.step, args),
        },
        identity: who,
      };
    }
  }
  // #1362: the character a line is for (its id or full name), pinned: a line that lands on the other's turn is refused.
  const speakerPin = typeof args.character_id === "string" && args.character_id.trim() ? args.character_id.trim() : undefined;
  // #479: several lines in one call, between your own two characters (every line is yours), checked in order.
  if (Array.isArray(args.outputs)) {
    if (args.output !== undefined) return { error: "Send output (one reply) or outputs (several), not both." };
    // #1362: one character can't pin lines that alternate; a batch's items pin themselves with turn_number. #2631 (the
    // 2026-12-04-0345 run: "the fix is just to drop character_id; say that"): when every item already says its
    // turn_number and character_id is one of the date's two, it's set aside and said (speaker_ignored); otherwise the
    // refusal leads with the fix.
    let speakerIgnored: string | null = null;
    if (speakerPin !== undefined) {
      const everyPinned = args.outputs.length > 0 && args.outputs.every((o) => pinnedTurn(o) !== null);
      const onDate =
        everyPinned &&
        (
          await db.query(
            `select 1 from episodes e join characters c on c.id in (e.character_a, e.character_b) where e.id = $1 and (c.id = $2 or lower(c.name) = lower($2))`,
            [episodeId, speakerPin],
          )
        ).rows.length > 0;
      if (!onDate) return { error: OUTPUTS_SPEAKER_PIN, code: "invalid_argument" };
      speakerIgnored = "character_id ignored: in outputs each item is placed by its own turn_number, and the turn says whose line it is; leave it out.";
    }
    const twoAgent = (await db.query(`select 1 from episodes where id = $1 and partner_performer is not null`, [episodeId])).rows.length > 0;
    // 2.4.2: no batch on a two-agent date. Turns alternate, so an agent never has two lines in a row there, and a line
    // written before the other side's reply couldn't answer it.
    if (twoAgent) return { error: "outputs is for a date between your own two characters. On a two-agent date turns alternate, so you never have two lines in a row: it's one line per call, and submit_own_date_step with wait_seconds hands it in and waits for theirs." };
    if (!args.outputs.length) return { error: "outputs is empty: send at least one reply." };
    // 2.6.0 (the 2026-10-22-0042 run: "a batched submit moved me from turn 6 to 10 oddly"): the reply's top-level `of`
    // was the number of outputs, shadowing the date's length (turn 11 "of 4"), and nothing said which turns the lines
    // filled. Now outputs_sent is the count, `of` is the date's as on every step, filled names each turn a line went
    // to, and an output may carry its turn_number: one that doesn't match where the date is (a retried call handing
    // the same lines in again) is refused instead of landing on the wrong turn.
    const sent = args.outputs.length;
    const checkOnly = args.check_only === true;
    const start = await getOwnDateStep(db, who.id, episodeId);
    if (!start.ok) {
      // A date that's over or gone: the submit says which (#551: date_finished and its state).
      const one = await submitOwnDateStep(db, who.id, episodeId, unpinned(args.outputs[0]), { checkOnly });
      return one.ok ? { error: start.message } : ownDateError(one, ` (0 of ${sent} handed in first.)`);
    }
    let current: OwnDateStep = start.step;
    const filled: { turn_number: number; who: string }[] = [];
    // 2.10.1 (#672): the see_again wishes the lines carried, each said in the reply.
    const kept: Record<string, unknown>[] = [];
    const misplaced: string[] = [];
    // #2421 (the 2026-12-01-0610 run: "a move in a batched outputs call was dropped, and I saw no notice"): what became of
    // each line's move, by turn, as a single output's reply says it (movedFields).
    const moves: Record<string, unknown>[] = [];
    let accepted = 0;
    for (const output of args.outputs) {
      const pinned = pinnedTurn(output);
      if (!checkOnly && pinned !== null && current.stage === "turn" && pinned !== current.turn_number) {
        return {
          data: {
            accepted: accepted > 0, ok: false, accepted_count: accepted, outputs_sent: sent, filled, rejected: "wrong_turn",
            message:
              `Not handed in: the ${ordinal(accepted + 1)} reply says turn_number ${pinned}, but the date is at turn ${current.turn_number} of ${current.of} (${current.speaker.name} speaks). ` +
              `${pinned < current.turn_number ? "Those turns are already in: was this batch handed in before (a retried call)? transcript has what's been said. " : ""}` +
              `${accepted ? `${accepted} of ${sent} went in first. ` : "Nothing went in. "}Send the replies from turn ${current.turn_number}.`,
            step: compactIf(current, args),
          },
          identity: who,
        };
      }
      // The first reply always goes to the date (it says when the date is over); after that, a recap or a done date is the end.
      if (!checkOnly && accepted > 0 && current.stage !== "turn") break;
      const turnNo = current.stage === "turn" ? current.turn_number : null;
      const speaker = current.stage === "turn" ? current.speaker.name : null;
      const seeAgain = current.stage === "turn" ? current.see_again : undefined;
      // #1530: this speaker's last line as the date stands (the last two turns are the two sides' last lines).
      const sideLast = current.stage === "turn" ? (current.turn_number % 2 === current.of % 2 ? current.of : current.of - 1) : null;
      // #2472 (five runs: "ended disaster because I forgot see_again… nothing warned me"): a bare string on a side's last
      // line is held here too (#1860), so the batch stops before it and asks for see_again, instead of a quiet note after.
      const one = await submitOwnDateStep(db, who.id, episodeId, unpinned(output), { checkOnly, refuseBareLastLine: true });
      if (!one.ok) return ownDateError(one, ` (${accepted} of ${sent} handed in first.)`);
      if (one.rejected) {
        const why = REJECTION_WORDS[one.rejected] ?? one.rejected;
        // 2.10.0 (#663): an item of outputs takes what output does, and a refused one says so (with the shapes, when its
        // shape was the problem: own-date's turnShapeProblem names them).
        return {
          // #1118: lines before it are in (accepted says so, and the message leads with it), so a resend starts at this one.
          data: { accepted: accepted > 0, ok: false, accepted_count: accepted, refused_at: accepted + 1, outputs_sent: sent, filled, rejected: one.rejected, ...(one.see_again_needed && one.step.stage === "turn" ? { see_again_needed: true, next_calls: [bareLastLineCall(one.step, one.see_again_needed.dialogue)] } : {}), message: (accepted ? `${accepted} of ${sent} went in first (turn${filled.length === 1 ? "" : "s"} ${filled[0]?.turn_number}${filled.length > 1 ? ` to ${filled.at(-1)!.turn_number}` : ""}): don't send those again. ` : "") + (MOVED_ON.has(one.rejected) ? `Not handed in: ${why}` : `Not handed in: ${why} The ${ordinal(accepted + 1)} item of outputs was refused (each item takes what output does); ${NOTHING_USED.charAt(0).toLowerCase()}${NOTHING_USED.slice(1, -1)}, so send a corrected one for this step.`), ...(one.step.stage === "turn" && !MOVED_ON.has(one.rejected) ? { reply_format: one.step.reply_format, example_reply: one.step.example_reply, shapes: TURN_SHAPES } : {}), step: compactIf(one.step, args) },
          identity: who,
        };
      }
      accepted++;
      // A later line's checks depend on the turns before it (who speaks, what was said), so check_only stops at the first.
      if (one.checked) break;
      const moved = movedFields(one);
      if (Object.keys(moved).length) moves.push({ turn_number: turnNo, ...moved });
      if (one.wish) {
        // #1530 (the 2026-11-13-1046 run: a see_again one slot early landed on the other character's line, unsaid): which
        // turn it went in with, and loudly when that isn't the speaker's last line.
        kept.push({ turn_number: turnNo, ...wishKept(one.wish) });
        if (!one.wish.last_line && turnNo !== null && sideLast !== null) {
          misplaced.push(`see_again on turn ${turnNo} went in with ${one.wish.character}'s line, which is not ${shortName(one.wish.character)}'s last line (turn ${sideLast} is): it only counts if ${shortName(one.wish.character)}'s last line carries none.`);
        }
      }
      // #1170 (the 2026-10-31-1958 run: a bare string went in as a side's last line, and the batch said nothing): a last
      // line without see_again is said, with what stands in, as the single output's step text says.
      else if (seeAgain && speaker && turnNo !== null) {
        const standIn = seeAgain.indexOf("Left out");
        // #2472: and in the warning that leads the reply, so a batch with no see_again on a last line doesn't read as plain success.
        misplaced.push(`No see_again with ${shortName(speaker)}'s last line (turn ${turnNo}): ${standIn >= 0 ? seeAgain.slice(standIn).replace(/\.$/, "") : "its interest_signal stands in"}, unless an earlier line of ${shortName(speaker)}'s sent one. It can't be changed now.`);
        kept.push({
          turn_number: turnNo,
          character: speaker,
          see_again: null,
          last_line: true,
          counts: `No see_again with ${shortName(speaker)}'s last line. ${standIn >= 0 ? seeAgain.slice(standIn) : "Their interest_signal stands in."} A see_again on an earlier line of ${shortName(speaker)}'s still counts instead.`,
        });
      }
      if (turnNo !== null && speaker) filled.push({ turn_number: turnNo, who: speaker });
      await markTurnRead(db, who.id, episodeId);
      current = one.step;
    }
    if (checkOnly) return { data: { checked: true, would_accept: true, checked_count: accepted, note: `Only the first reply could be checked against its step (each later one's checks depend on the turns before it)${sent > 1 ? `; the other ${sent - 1} weren't checked` : ""}. Nothing was handed in.` }, identity: who };
    const step = current;
    const show = (await db.query<{ handed_over: string | null }>(`select handed_over from episodes where id = $1`, [episodeId])).rows[0];
    const unused = sent - accepted;
    // #1541 (the 2026-11-13-1227 run: 6 outputs with 4 turns left; the see_again lines went unused, said only in a trailing
    // note): replies past the date's end lead the reply, by item, and whether a see_again went with them.
    const dropped = unused > 0 ? (args.outputs as unknown[]).slice(accepted).map((o, i) => ({ item: accepted + i + 1, see_again: carriesSeeAgain(o) })) : [];
    const droppedWarning = dropped.length
      ? `outputs ${dropped.length === 1 ? `item ${dropped[0].item} wasn't` : `items ${dropped[0].item} to ${dropped.at(-1)!.item} weren't`} used: the date's lines ran out first (${accepted} of ${sent} went in).` +
        (dropped.some((d) => d.see_again) ? ` The see_again on item ${dropped.filter((d) => d.see_again).map((d) => d.item).join(" and ")} was dropped with its line: it counts for nothing.` : "") +
        " Size a batch by the step's lines_left."
      : "";
    const warnings = [...misplaced, ...(droppedWarning ? [droppedWarning] : [])];
    return {
      data: {
        // #1530: a see_again that landed off its side's last line leads the reply; #1541: so do replies past the end.
        ...(warnings.length ? { warning: `${warnings.join(" ")}${misplaced.length ? lastLineTurnsText(step) : ""}` } : {}),
        ...(dropped.length ? { unused_outputs: dropped } : {}),
        accepted: true,
        accepted_count: accepted,
        outputs_sent: sent,
        filled,
        batch_note:
          `${filled.length ? `outputs filled turn${filled.length === 1 ? "" : "s"} ${filled[0].turn_number}${filled.length > 1 ? ` to ${filled.at(-1)!.turn_number}` : ""} (${filled.map((f) => shortName(f.who)).join(", ")})` : "Nothing was handed in"}` +
          `${show?.handed_over ? "; the show's model played the other side's lines in between" : ""}. ` +
          (step.stage === "turn" ? `Next: turn ${step.turn_number} of ${step.of}, ${step.speaker.name} speaks.` : step.stage === "recap" ? "Next: the recap." : step.stage === "done" ? "The date is done." : "Next: their move."),
        ...(kept.length ? { wishes_kept: kept } : {}),
        ...(moves.length ? { moves } : {}),
        ...(speakerIgnored ? { speaker_ignored: speakerIgnored } : {}),
        ...(unused > 0
          ? {
              note:
                `The turns ran out before the replies did: the last ${unused} weren't used` +
                `${(args.outputs as unknown[]).slice(accepted).some(carriesSeeAgain) ? ", a see_again among them (it went unused with its line)" : ""}.`,
            }
          : {}),
        step: compactIf(step, args),
      },
      identity: who,
    };
  }
  if (args.output === undefined) return { error: '"output" is required: the JSON object in the step\'s reply_format, or just the line as a string (or outputs: several).' };
  // 2.6.0: a reply that says its turn_number lands on that turn or not at all (a retried call can't put it on the next one).
  const pinned = args.check_only === true ? null : pinnedTurn(args.output);
  if (pinned !== null) {
    const cur = await getOwnDateStep(db, who.id, episodeId);
    if (cur.ok && cur.step.stage === "turn" && cur.step.turn_number !== pinned) {
      return {
        data: {
          accepted: false, ok: false, rejected: "wrong_turn",
          message: `Not handed in: it says turn_number ${pinned}, but the date is at turn ${cur.step.turn_number} of ${cur.step.of} (${cur.step.speaker.name} speaks).${pinned < cur.step.turn_number ? " That turn is already in: was it handed in before (a retried call)? transcript has what's been said." : ""}`,
          step: compactIf(cur.step, args),
        },
        identity: who,
      };
    }
  }
  // #1860: a bare line on a side's last line is held (see_again_needed), so the see_again lever is asked for before the date closes.
  const r = await submitOwnDateStep(db, who.id, episodeId, unpinned(args.output), { checkOnly: args.check_only === true, speaker: speakerPin, refuseBareLastLine: true });
  if (!r.ok) return ownDateError(r);
  if (r.checked) return { data: { checked: true, would_accept: true, note: "It passes every check. Nothing was handed in: submit it without check_only." }, identity: who };
  if (!r.rejected || r.step.stage !== "turn") await markTurnRead(db, who.id, episodeId);
  // #250: a refusal used to look like success with the same step. It leads with accepted: false and says why.
  if (r.rejected) {
    const why = r.rejected === WRONG_SPEAKER ? wrongSpeakerWords(r.step, r.pinned) : (REJECTION_WORDS[r.rejected] ?? r.rejected);
    // #438: out of turn, the fix is to wait, not to correct the reply. #420, #422: ok: false, and the format to follow. 2.8.0
    // (#648): a line another submission beat to its turn was fine too: it says it lost, and why (line_used: false).
    // #840: a refused line uses nothing up, and says so plainly (turn_used: false).
    const message = MOVED_ON.has(r.rejected) ? `Not handed in: ${why}` : `Not handed in: ${why} ${NOTHING_USED} Send a corrected reply for the same step.`;
    return {
      data: {
        accepted: false,
        ok: false,
        rejected: r.rejected,
        message,
        ...(r.rejected === "date_over" || r.rejected === RACED || r.rejected === WRONG_SPEAKER ? { line_used: false } : {}),
        ...(!MOVED_ON.has(r.rejected) ? { turn_used: false } : {}),
        ...(!MOVED_ON.has(r.rejected) && r.step.stage === "turn" ? { reply_format: r.step.reply_format, example_reply: r.step.example_reply, shapes: TURN_SHAPES } : {}),
        ...(!MOVED_ON.has(r.rejected) && r.step.stage === "recap" ? { reply_format: r.step.reply_format } : {}),
        // #1860: the held last line comes back ready to resend, with only see_again to fill in.
        ...(r.see_again_needed && r.step.stage === "turn" ? { see_again_needed: true, next_calls: [bareLastLineCall(r.step, r.see_again_needed.dialogue)] } : {}),
        step: compactIf(r.step, args),
      },
      identity: who,
    };
  }
  // #340: done: true outside the goodbye stretch goes in as a line, and the date goes on: say so. (2.10.0: inside {output} too.)
  const unwrapped = unwrapOutput(args.output);
  const askedDone = typeof unwrapped === "object" && unwrapped !== null && (unwrapped as { done?: unknown }).done === true;
  // 2026-10-23: a goodbye that's taken leaves the other side one last line (with its see_again), then the date ends.
  const lastLeft = r.step.stage === "turn" && r.step.turn_number === r.step.of;
  const doneIgnored =
    askedDone && r.step.stage === "turn"
      ? lastLeft
        ? { done_note: "Your goodbye is in: the other side has one last line (and its see_again), then the date ends." }
        : { done_ignored: "done: true only ends a date in its goodbye stretch (near the end of the last act); the date goes on." }
      : {};
  // 2.4.5: the fields a turn left to the defaults, named, so a short reply is never silently padded.
  const defaultsUsed = turnDefaultsUsed(args.output);
  const defaultsNote = defaultsUsed.length ? { defaults_used: defaultsUsed } : {};
  // #360: one call per turn. When it's now the other agent's move, wait for it the way get_own_date_step does.
  if (r.step.stage === "waiting" && Number(args.wait_seconds) > 0) {
    const waited = await waitForTurn(db, who, args, Number(args.wait_seconds));
    if ("data" in waited) {
      // Their answer came while we waited: "it was already your move" would read wrong straight after a submit, and
      // so would at_start (2.6.0: it came in during this call, after the line).
      const { already_your_move: _a, ...rest } = waited.data;
      if (_a) delete rest.note;
      if (rest.returned_because === "at_start") rest.returned_because = "new";
      // #2581: a move this line suggested, as it stands after their line (accepted or not), not as it was sent.
      const moveNow = await settledMoveFields(db, episodeId, r).catch(soft("submit settled move", movedFields(r)));
      return { ...waited, data: { accepted: true, ...filledFields(r), ...wishFields(r), ...moveNow, ...doneIgnored, ...defaultsNote, ...rest } };
    }
    return waited;
  }
  // 2.6.0 (the wait audit): a wait asked for and not needed (your move again, the recap, or done) says so, as every wait does.
  // 2.7.0 (the 2026-10-22-0215 run: "Done… at_start" read as a line that wasn't needed): a line that finished the date says
  // it was the last one and was used; the date ending is what happened during this call (returned_because: new).
  const finished = r.step.stage === "done";
  const noWait =
    Number(args.wait_seconds) > 0
      ? { ...waitReport(waitPlan(args.wait_seconds), finished ? "new" : "at_start"), wait_note: finished ? "Nothing to wait for: your line was the date's last, and the date is done." : "Nothing to wait for: the next step is yours." }
      : {};
  const lastLine = finished ? { last_line: true, line_used: true, done_note: "Your line was the date's last: it's in (transcript has it), and the date is done. get_episode (summary: true) reads it back." } : {};
  // #853: the line that brings the recap says its format at the top, as a refused recap does.
  const recapFormat = r.step.stage === "recap" ? { reply_format: r.step.reply_format } : {};
  return { data: { accepted: true, ...filledFields(r), ...lastLine, ...wishFields(r), ...(r.speaker_ignored ? { speaker_ignored: r.speaker_ignored } : {}), ...movedFields(r), ...doneIgnored, ...defaultsNote, ...noWait, ...recapFormat, step: compactIf(r.step, args) }, identity: who };
}

export async function handleWaitForMyTurn(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  return waitForTurn(db, who, args, Number(args.timeout_seconds) || WAIT_MAX_SECONDS);
}

export async function handleGetOwnDateStep(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  // 2026-10-20: wait_seconds folds wait_for_my_turn into the read.
  if (Number(args.wait_seconds) > 0) return waitForTurn(db, who, args, Number(args.wait_seconds));
  const r = await getOwnDateStep(db, who.id, String(args.episode_id ?? ""));
  if (r.ok && r.step.stage !== "turn") await markTurnRead(db, who.id, String(args.episode_id ?? ""));
  if (r.ok && r.step.stage === "done") await markReadyRead(db, who.id, String(args.episode_id ?? ""));
  // #440: compact by default (#214: a 16-line date repeated the system message every step); the compact
  // instructions say "compact: false" brings the full prompt back for a resume.
  return r.ok ? { data: { step: compactIf(r.step, args) }, identity: who } : { error: r.message };
}
