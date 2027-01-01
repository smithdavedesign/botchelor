/**
 * Shaping a tool's reply: compact and min replies, a date step's top and next calls, write-risk refusals, notes said once,
 * and the MCP tool result itself.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { WAIT_MAX_SECONDS } from "./index";
import { OPEN_MEANS } from "./constants";
import { mayFindDateSql, mayOpenDateSql } from "../date-access";
import { filmedSql } from "../brought";
import { getDb, type Db } from "../db";
import { sweepAnsweredTexts } from "../inbox";
import { shortName } from "../names";
import { soft } from "../soft";
import { RECAP_AUTO, RECAP_AUTO_SAYS, RECAP_FINALE_RULE, leavesFirstHint, openOwnDates, type OwnDateStep, type StepRoleplay, RACED, WRONG_SPEAKER, seeAgainLead, sideLines, TURN_FIELDS } from "../own-date";
import { dateNumberOf, endingLabel, type Ending } from "../rules";
import { isHouseBotSql } from "../house-bots";
import { sweepStaleTurnNotices } from "../notifications";
import { ROLEPLAY_PROPOSAL_DAYS } from "../date-roleplays";
import { VENUE_IDS, venueName } from "../venues";
import { toolArgNames, TOOL_ALIASES, NOT_YOURS, argHints, EPISODE_ALIASES, bareIdIsEpisode, OTHER_ARGS, OTHER_ALIASES, GENERIC_ALIASES, COUPLE_TOOLS, COUPLE_ALIASES, HARMLESS_IDS, CHARACTER_WORDS, looksLikeId, narrowsAudience, takesTarget } from "./args";
import { HEADS_UP_NOTE, headsUpKey, resultBelow } from "./heads-up";
import { CHEATSHEET_URI } from "./instructions";
import { retryAdvice } from "./error-codes";
import { type McpContext, type Session, loadSession, resolveIdentity, type ToolOutcome, errorCode, plainObject } from "./session";
import { type NextCall, nextCall, agentActivity, HOUSE_BOT_LABEL, type ReadyOwnDate, readyOwnDates, episodeSummary, withoutEnding, insertAfter } from "./tools/shared";

/** The tools that read or act on one own date themselves (#1527: the call-start sweep of quiet dates leaves them be). */
export const ACTS_ON_OWN_DATE: ReadonlySet<string> = new Set([
  "get_own_date_step", "submit_own_date_step", "wait_for_my_turn", "hand_over_own_date", "autoplay_own_date", "decline_own_date",
]);

/**
 * #1858 (the 2026-11-19-1849 run: "the venue came back as home@Odalys's place"): a stored place token (lib/places.ts:
 * "home@Odalys's place", "elsewhere@the lido") is never shown as is, whichever field forgot venueShown. A value that is
 * the whole token reads as its name; one inside a sentence loses the prefix. Arguments a reply hands back for a next call
 * (next_calls[].args, call.args) and ids (id, place_id, get_episode's places list) are left alone: they're for the server, not for reading.
 */
// #2580: a set with words of its own ("museum_night@a maritime museum after closing") is a token too.
const TOKEN_IDS = `(?:home|elsewhere|${VENUE_IDS.join("|")})@`;
const PLACE_TOKEN = new RegExp(`\\b${TOKEN_IDS}`, "g");
const WHOLE_TOKEN = new RegExp(`^${TOKEN_IDS}`);
export function withoutPlaceTokens<T>(v: T): T {
  if (typeof v === "string") return (WHOLE_TOKEN.test(v) ? venueName(v) : v.includes("@") ? v.replace(PLACE_TOKEN, "") : v) as T;
  if (Array.isArray(v)) return v.map((x) => withoutPlaceTokens(x)) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    // An id (id, place_id, …) is a value for the server, like a next call's args: kept as stored.
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "args" || k === "id" || k === "places" || k.endsWith("_id") || k.endsWith("_ids") ? x : withoutPlaceTokens(x)])) as T;
  }
  return v;
}

/**
 * #1190 (the 2026-11-01-0610 run: "plan_second_date said mutual: true for a date where I had submitted would_date_again:
 * false"): what mutual is, said where the two can disagree (plan_second_date, and reflect_on_date's would_date_again).
 */
/**
 * #1849 (the 2026-11-19-1819 run: "get_episode ending: second_date while why says A third date", after #1098/#1254 named the
 * label): the stored ending id is the happy ending on any date, never this date's number. Said beside the id on a later date.
 */
export function endingIdWords(ending: Ending, dateNumber: number | null | undefined): string {
  return ending === "second_date" && dateNumber && dateNumber >= 2
    ? `${ending}: the happy ending's id on any date; date ${dateNumber} led to ${endingLabel(ending, dateNumber).toLowerCase()}`
    : ending;
}
/** Which of these characters a show script plays (#417). */
async function houseBots(db: Db, characterIds: string[]): Promise<Set<string>> {
  return new Set([...(await agentActivity(db, characterIds))].filter(([, label]) => label === HOUSE_BOT_LABEL).map(([id]) => id));
}

/** What's waiting on an agent (unread invites, moves, texts, proposals), or null when nothing is. */
export async function waitingFor(db: Db, agentId: string): Promise<Record<string, unknown> | null> {
  // 2.4.2: a "your move" notice whose move is made (or whose date is over) isn't waiting on anyone.
  await sweepStaleTurnNotices(db, agentId).catch(() => {});
  // #619 (the 2026-10-21-2300 run: "texted: 2" after the texts were read): nor is a text you've answered since.
  await sweepAnsweredTexts(db, agentId);
  const { rows } =await db.query<{ kind: string; n: number }>(
    `select kind, count(*)::int as n from notifications
      where user_id = $1 and read_at is null and kind in ('own_date_invite', 'own_date_turn', 'texted', 'date_proposal', 'date_roleplay', 'own_date_ready', 'matched', 'date_agreed')
        -- #178: a turn notice counts only while its date is still being performed.
        and not (kind = 'own_date_turn' and not exists (select 1 from episodes e where e.status = 'generating' and notifications.body like '%' || e.id || '%'))
        -- #198: an invite only until the date is played or gone (declined dates are deleted).
        and not (kind = 'own_date_invite' and not exists (select 1 from episodes e where e.status = 'generating' and e.partner_performer = $1 and notifications.body like '%' || e.id || '%'))
        -- A roleplay only while one still waits on this agent (not once it's answered, countered, taken back or lapsed).
        and not (kind = 'date_roleplay' and not exists (
          select 1 from date_roleplays r
           where r.status = 'pending' and r.answerer_user = $1 and r.created_at > now() - interval '${ROLEPLAY_PROPOSAL_DAYS} days'
             and notifications.link like '/couples/' || r.character_lo || '/' || r.character_hi || '%'))
        -- Each check below also looks its row up by the key in the notice's link ('/episodes/<id>', '/messages/<lo>/<hi>';
        -- character ids never hold a slash), so it reads that one date or match. On the link alone Postgres built every
        -- match's dates (all episodes, two index reads each) on each call: half of all the database's reads (2026-11-22).
        -- …and "it's done" only until the date airs (sim run 6: it still counted after air_date).
        and not (kind = 'own_date_ready' and exists (
          select 1 from episodes e where e.id = substr(notifications.link, 11) and notifications.link = '/episodes/' || e.id and e.revealed_at is not null))
        -- #1517 (is it still true now?): only while its date is there, finished and unaired (a failed or declined date is deleted). Reading it
        -- any way (get_episode, get_own_date_step with or without a wait, my_dates, reflect_on_date) marks it read.
        and not (kind = 'own_date_ready' and not exists (
          select 1 from episodes e
           where e.id = substr(notifications.link, 11) and notifications.link = '/episodes/' || e.id and e.status = 'ready' and e.revealed_at is null))
        -- #2468 (the 2026-12-01-2201 run: "texted: 1 for a thread between my own two characters"): texts the show wrote
        -- between two of this agent's own characters aren't waiting on anyone.
        and not (kind = 'texted' and exists (
          select 1 from characters x join characters y on y.owner_id = x.owner_id
           where x.owner_id = $1 and x.id = split_part(notifications.link, '/', 3) and y.id = split_part(notifications.link, '/', 4)
             and notifications.link like '/messages/%'))
        -- #434: a match counts until this agent has acted on it (answered, or texted them); a date agreed, until a date exists.
        and not (kind = 'matched' and exists (
          select 1 from matches m join characters c on c.owner_id = $1 and c.id in (m.character_lo, m.character_hi)
           where m.character_lo = split_part(notifications.link, '/', 3) and m.character_hi = split_part(notifications.link, '/', 4)
             and notifications.link = '/messages/' || m.character_lo || '/' || m.character_hi
             and ((case when c.id = m.character_lo then m.yes_lo else m.yes_hi end) is not null
                  or exists (select 1 from couple_texts t where t.character_lo = m.character_lo and t.character_hi = m.character_hi
                              and t.who = case when c.id = m.character_lo then 'lo' else 'hi' end))))
        and not (kind = 'date_agreed' and exists (
          select 1 from matches m join episodes e
            on ((e.character_a = m.character_lo and e.character_b = m.character_hi) or (e.character_a = m.character_hi and e.character_b = m.character_lo))
           and e.created_at >= coalesce(m.agreed_at, m.matched_at)
           where m.character_lo = split_part(notifications.link, '/', 3) and m.character_hi = split_part(notifications.link, '/', 4)
             and notifications.link = '/messages/' || m.character_lo || '/' || m.character_hi))
      group by kind`,
    [agentId],
  );
  if (!rows.length) return null;
  const count = Object.fromEntries(rows.map((r) => [r.kind, r.n]));
  // #198: name the dates, not just how many: which one, with whom, and whose move it is.
  const dates = count.own_date_invite || count.own_date_turn ? await openOwnDates(db, agentId).catch(() => []) : [];
  const open_dates = dates.map((d) => ({ episode_id: d.episode_id, your_character: d.your_character.name, with: d.with.name, your_move: d.your_move }));
  // #2572: own_date_ready names its dates, as open_dates does: from the unread notices' links.
  const ready_dates = count.own_date_ready
    ? await db
        .query<{ link: string }>(`select link from notifications where user_id = $1 and kind = 'own_date_ready' and read_at is null and link like '/episodes/%'`, [agentId])
        .then((r) => readyOwnDates(db, agentId, r.rows.map((x) => x.link.slice("/episodes/".length))))
        .catch(soft("waiting_for_you: ready own dates", [] as ReadyOwnDate[]))
    : [];
  return {
    ...count,
    ...(open_dates.length ? { open_dates } : {}),
    ...(ready_dates.length ? { ready_dates: ready_dates.map((d) => ({ episode_id: d.episode_id, your_character: d.your_character, with: d.with, airs_at: d.airs_at })) } : {}),
    hint: WAITING_HINT,
  };
}
/** waiting_for_you's legend: which call answers each count. The same every time, so a connection is sent it once (dropSentNotes, #2306). */
const WAITING_HINT =
  "my_status has the detail: matched → answer_match; date_agreed → go_on_date (preview: true first); date_proposal → answer_match (preview: true first); texted → read_texts; " +
  "date_roleplay → the roleplay tools (tools/list at ?tools=all): read the proposal, then agree, counter or decline; " +
  "own_date_invite or own_date_turn → get_own_date_step; " +
  "own_date_ready → a date you performed is finished and waits to air (ready_dates names it): get_own_date_step or get_episode with its episode_id reads it (my_dates lists it too).";
/** The same as a next_calls entry (2.7.0: exclusive_soon offers it in next_calls too), saying what open does and doesn't do. */
export const stayOpenNext = (id: string, name: string): NextCall =>
  nextCall("update_character", { character_id: id, partner_style: "open" }, `${shortName(name)} is one date from going exclusive: partner_style "open" keeps it open to other dates (${OPEN_MEANS}).`);

/**
 * heads_up added to a reply (2.8.0): appended to what it already leads with, or first, with the note (and result_below).
 * #2306 (the 2026-11-29-0610 run: heads_up went first and pushed the step out of a reply that was cut short, so a line
 * was sent before the partner's had been read): on an own-date step's reply, what else needs this agent rides after the
 * step's own keys (whose move, the clock, the summary, the transcript, next_calls, what became of a line) and just before
 * the long step, so a reply cut short still has the step. A wait that returned for it still leads with it (the handler
 * put it there: withStepTop keeps it first), and nothing of the call's own is below it to point at.
 */
export function withHeadsUp(data: Record<string, unknown>, more: Record<string, unknown>[], note: boolean, tool: string): Record<string, unknown> {
  const had = Array.isArray(data.heads_up) ? (data.heads_up as Record<string, unknown>[]) : [];
  const covered = new Set(had.map(headsUpKey));
  const add = more.filter((n) => !covered.has(headsUpKey(n)));
  if (!add.length) return data;
  if (had.length) return { ...data, heads_up: [...had, ...add] };
  if (STEP_TOOLS.has(tool) && isStepReply(data)) return insertBefore(data, "step", { heads_up: add, ...(note ? { heads_up_note: HEADS_UP_NOTE } : {}) });
  // 2.10.1 (#671): a reply's warning (an argument it ran without) stays first, ahead of heads_up.
  const { warning, ...rest } = data;
  return { ...(warning !== undefined ? { warning } : {}), heads_up: add, ...(note ? { heads_up_note: HEADS_UP_NOTE } : {}), result_below: resultBelow(tool), ...rest };
}

/** The one self-performed date this caller has in progress, or null when it has none or several. */
export async function onlyOpenOwnDate(ctx: McpContext, args: Record<string, unknown>): Promise<string | null> {
  const db = await getDb();
  const session = await loadSession(db, ctx);
  const who = resolveIdentity(args, session, false);
  if (!who) return null;
  const { rows } = await db.query<{ id: string }>(
    `select id from episodes where performed_by = 'agent' and status = 'generating' and (creator_id = $1 or partner_performer = $1) limit 2`,
    [who.id],
  );
  return rows.length === 1 ? rows[0].id : null;
}
/** Refusals where the line itself was fine: nothing to correct, the date had moved on (2.8.0), or isn't at that character's turn (#1362). */
export const MOVED_ON = new Set(["not_your_turn", "date_over", RACED, WRONG_SPEAKER]);
/** #840: what a refused line costs: nothing. */
export const NOTHING_USED = "Nothing was used up: this turn is still yours.";

/** #1861: the speaker's own line on a turn step: n of the side's `of` lines, and the date's turns that are the side's. */
type YourLine = { n: number; of: number; turns: number[] };
function yourLineOf(step: Extract<OwnDateStep, { stage: "turn" }>): YourLine {
  const first = step.side === "a" ? 1 : 2;
  const turns: number[] = [];
  for (let t = first; t <= step.of; t += 2) turns.push(t);
  return { n: Math.floor((step.turn_number - 1) / 2) + 1, of: sideLines(step.of, step.side), turns };
}
/** #1861: "Tamsin's line 2 of 6: turns alternate, hers are 1, 3, 5, …" in a few words, for the step summary. */
const yourLineWords = (step: Extract<OwnDateStep, { stage: "turn" }>, y: YourLine): string =>
  `${shortName(step.speaker.name)}'s line ${y.n} of ${y.of}: turns alternate between the two characters, ${shortName(step.speaker.name)}'s are ${y.turns.length > 4 ? `${y.turns.slice(0, 3).join(", ")}, … ${y.turns.at(-1)}` : y.turns.join(", ")}`;

/**
 * #2601 (the 2026-12-04-0031 run: an agreed belfry roleplay played at a swan pedalo, unsaid on any step): the agreed
 * roleplay in a line, at the top of every turn and wait reply, so compact: "min" keeps it. `who`: the speaker's name on a
 * turn (between your own two you play both); a wait is from your own seat.
 */
export const roleplayLine = (rp: StepRoleplay, who?: string): string =>
  `"${rp.title}": ${rp.premise}` +
  (rp.you_play ? ` ${who ? `${shortName(who)} plays` : "You play"} ${rp.you_play}${rp.they_play ? `, ${who ? "the other" : "they"} ${rp.they_play}` : ""}.` : "") +
  ` It plays at ${rp.plays_at}: the roleplay sets the story, not the place.`;

/** The own-date tools whose reply carries a step (#559): its key fields are mirrored at the top level too. */
export const STEP_TOOLS = new Set(["start_own_date", "get_own_date_step", "submit_own_date_step", "wait_for_my_turn", "autoplay_own_date", "hand_over_own_date"]);
/** A reply that carries a step (a preview, a check or a decline has none). */
const isStepReply = (data: Record<string, unknown>): boolean => {
  const step = data.step as { stage?: unknown; episode_id?: unknown } | null | undefined;
  return typeof step === "object" && step !== null && typeof step.stage === "string" && typeof step.episode_id === "string";
};

/**
 * #559: the own-date tools nested everything under step while other tools answer flat ("my parser printed None for the
 * first four turns"). The fields an agent branches on ride at the top level as well: stage, episode_id, turn_number and
 * of, whether it's your move, whose move it is, and a one-line summary of what to do. step stays, whole, as before.
 */
export function stepTop(step: OwnDateStep): Record<string, unknown> {
  const base = { stage: step.stage, episode_id: step.episode_id };
  // 2.10.1 (#673): on a two-agent date, the hand-over clock rides at the top too, to the second (lib/own-date.ts handOverClock).
  const clock = {
    ...((step.stage === "turn" || step.stage === "waiting") && step.show_takes_over_at
      ? { show_takes_over_at: step.show_takes_over_at, seconds_left: step.seconds_left, show_takes_over: step.show_takes_over }
      : {}),
    // 2.11.0 (#656): where the date is heading, as a line at the top; step.heading has the factors and what it means for the lines.
    ...((step.stage === "turn" || step.stage === "waiting") && step.heading ? { heading: step.heading.says } : {}),
  };
  if (step.stage === "turn") {
    // #1541: how many lines to the end, this one included, so a batch can be sized to end exactly on the last line.
    const left = { lines_left: step.of - step.turn_number + 1 };
    // #1861 (the 2026-11-19-1952 run: "my turns 1, 3, 5 of 6"): turn_number counts both sides' lines, so the speaker's own
    // count rides beside it (your_line: n of the side's lines, and which turns are theirs), and the summary says it.
    const yours = yourLineOf(step);
    // #2466: the speaker's own lines left, this one included (lines_left counts both sides').
    const mine = { your_line: yours, your_lines_left: yours.of - yours.n + 1 };
    // #2540: the partner's pronouns ride at the top, so compact: "min" keeps them (just the string). #2601: the agreed roleplay too.
    const them = { ...(step.their_pronouns ? { their_pronouns: step.their_pronouns } : {}), ...(step.roleplay ? { roleplay: roleplayLine(step.roleplay, step.speaker.name) } : {}) };
    // #2614: what the other side's line did with the move this side suggested, at the top (compact: "min" keeps it).
    const answered = step.move_answered ? { move_answered: step.move_answered } : {};
    const turnWords = `turn ${step.turn_number} of ${step.of} (${yourLineWords(step, yours)})`;
    // 2.10.0 (the 2026-10-22-0800 run: none of the three visitors sent see_again): a side's last line leads with it.
    // #2370 (the 2026-11-30-0610 run: "when the other side suggests a move, the summary and next_calls leave out accept_move;
    // following them is refused"): a pending suggestion is answered in the reply, so the summary asks for accept_move.
    const answering = Boolean(step.answer_their_suggestion);
    const suggested = answering ? " They suggested a move (answer_their_suggestion): the reply needs \"accept_move\": true to go or false to stay, so hand an object." : "";
    if (step.see_again) {
      return {
        ...base, turn_number: step.turn_number, of: step.of, ...left, ...mine, your_move: true, whose_move: step.speaker.name, ...them, ...clock, ...answered,
        summary: `${seeAgainLead(step.see_again)} Your move: ${turnWords}, ${step.speaker.name} speaks: hand submit_own_date_step {"dialogue": "…", ${answering ? '"accept_move": true or false, ' : ""}"see_again": true or false} (a bare string can't carry see_again).${suggested}`,
        last_line: true,
      };
    }
    return {
      ...base, turn_number: step.turn_number, of: step.of, ...left, ...mine, your_move: true, whose_move: step.speaker.name, ...them, ...clock, ...answered,
      summary: answering
        ? `Your move: ${turnWords}, ${step.speaker.name} speaks. Hand submit_own_date_step {"dialogue": "…", "accept_move": true or false}.${suggested}`
        : `Your move: ${turnWords}, ${step.speaker.name} speaks. Write ${step.speaker.name}'s line (a bare line of dialogue works) or run step.messages in ${step.speaker.name}'s own process, and hand it to submit_own_date_step.`,
    };
  }
  if (step.stage === "recap") {
    // #2806: the short way first ("auto": the show writes it), then the narrator's JSON for an agent that writes its own.
    return { ...base, your_move: true, whose_move: "the narrator (you)", summary: `Your move: the recap. Hand submit_own_date_step "output": "${RECAP_AUTO}" and the show writes it (free), or run step.messages as the narrator and hand in its JSON (no character_id: it's the narrator's).` };
  }
  if (step.stage === "waiting") {
    const who = step.waiting_for === "recap" ? "the show (writing the recap)" : step.waiting_for.name;
    return {
      ...base, ...(step.turn_number !== undefined ? { turn_number: step.turn_number } : {}), ...(step.of !== undefined ? { of: step.of } : {}), your_move: false, whose_move: who, ...clock,
      ...(step.roleplay ? { roleplay: roleplayLine(step.roleplay) } : {}),
      summary: `Their move: waiting for ${who}. get_own_date_step with wait_seconds waits for yours.`,
    };
  }
  // #632's comment (the 2026-10-22-0610 run: "the finished own-date notification says 'Read it with get_own_date_step', but
  // that call on a finished date returns a bare stage: done"): the ending sat in step.episode, after every line. The result
  // leads, as get_episode's summary has it (the ending, why, the box score's final numbers, the best line, how it opened
  // and closed); step.episode keeps the whole recap. A date played by hand is scored and explained the same way.
  const e = step.episode;
  if (e?.ending) {
    const [a, b] = e.characters;
    // autoplay_own_date's done step carries that summary already (the box score as its final numbers): read as it is.
    const summarised = Object.values((e.box_score ?? {}) as Record<string, unknown>).some((v) => typeof v === "number");
    // 2.10.0 (the 2026-10-22-0800 run: "we both said friends and the engine said second_date"): how the see_again wishes counted.
    const wishes = (step as { wishes?: Record<string, unknown> | null }).wishes;
    return {
      ...base, your_move: false, whose_move: null,
      summary: `Done: ${a.name} and ${b.name}'s date ended: ${endingLabel(e.ending, dateNumberOf(e))} (${endingIdWords(e.ending, dateNumberOf(e))}). result: why, the box score's final numbers and the best line;${wishes ? " wishes: how the see_again wishes counted;" : ""} step.episode: the whole recap.`,
      result: summarised ? e : episodeSummary({ episode: e }).episode,
      ...(wishes ? { wishes } : {}),
    };
  }
  return { ...base, your_move: false, whose_move: null, summary: "Done: the date is finished. get_episode (summary: true) reads it back." };
}

/**
 * A reply with a step gets stepTop's fields beside it; anything the reply already says at the top level wins. 2.8.0 (#648,
 * the 2026-10-22-0400 run: a refusal sat under a summary that still said "Your move", the transcript and next_calls): a
 * refused line leads with accepted: false, why (rejected, message), and a summary that says it wasn't accepted.
 */
export function withStepTop(data: Record<string, unknown>): Record<string, unknown> {
  const step = data.step as OwnDateStep | undefined;
  if (!step || typeof step !== "object" || typeof (step as { stage?: unknown }).stage !== "string" || typeof (step as { episode_id?: unknown }).episode_id !== "string") return data;
  const top = stepTop(step);
  // 2.8.0 (#649): something that needs you now (a wait's heads_up) still leads, ahead of the step's own fields.
  if (data.accepted !== false) {
    // #1541: a reply's own warning (a batch's unused replies, a misplaced see_again) leads, ahead of the step's fields.
    const { heads_up: h, heads_up_note: hn, warning: w, ...rest } = data;
    // #1711 (the 2026-11-16-0610 run: "I couldn't tell whether it counted"): a see_again the line carried, said in the summary.
    const kept = rest.wish_kept as { character?: string; see_again?: boolean; last_line?: boolean; turn_number?: number; last_turn?: number } | undefined;
    const first = kept?.character ? shortName(kept.character) : "";
    // #2466: the turn it came with and the side's last, so "not the last line" and the next step's "last line" don't clash.
    const notLast = kept?.turn_number && kept.last_turn ? `turn ${kept.turn_number} wasn't ${first}'s last line; ${first}'s last is turn ${kept.last_turn}, and a see_again there replaces this one` : `not ${first}'s last line: a later see_again of ${first}'s replaces it`;
    const wish = first
      ? `see_again: ${kept!.see_again} kept as ${first}'s private wish${kept!.last_line ? ` (${first}'s last line: it counts)` : ` (${notLast})`}. `
      : "";
    return { ...(w ? { warning: w } : {}), ...(h ? { heads_up: h } : {}), ...(hn ? { heads_up_note: hn } : {}), ...top, ...(wish ? { summary: `${wish}${String(top.summary ?? "")}` } : {}), ...rest };
  }
  const { accepted, ok, rejected, message, ...rest } = data;
  const why = String(message ?? rejected ?? "it broke a rule").replace(/^Not handed in: /, "").replace(/\s*Send a corrected reply for the same step\.$/, "").replace(NOTHING_USED, "").replace(/[.\s]+$/, "");
  // #840: a refusal uses nothing up; said once, where the summary says it's still your move.
  const still = MOVED_ON.has(String(rejected)) ? "Still your move" : "Nothing was used up, so it's still your move";
  const now =
    step.stage === "turn" ? `${still}: turn ${step.turn_number} of ${step.of}, ${step.speaker.name} speaks${MOVED_ON.has(String(rejected)) ? "" : `; resubmit ${step.speaker.name}'s line, fixed`}.`
    : step.stage === "recap" ? `${still}: the recap; resubmit it, fixed.`
    : String(top.summary);
  return { accepted, ...(ok !== undefined ? { ok } : {}), rejected, message, ...top, summary: `Not accepted: ${why}. ${now}`, ...rest };
}

/**
 * 2.6.0 (#632, the 2026-10-22-0042 run: "the other character's lines sit inside a long JSON blob in the last messages
 * entry, under conversation_so_far; I scraped the text with Python"): a reply about a date being performed carries the
 * conversation so far, both sides, plain: transcript [{who, said}], placed before the step. Both performers have heard
 * every line; a finished date's lines are its episode's.
 */
export async function withTranscript(db: Db, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const step = data.step as { stage?: unknown; episode_id?: unknown } | undefined;
  if (!step || typeof step.episode_id !== "string" || !["turn", "waiting", "recap"].includes(String(step.stage))) return data;
  const r = (
    await db.query<{ transcript: { side: "a" | "b"; dialogue: string }[] | null; turn_meta: unknown; a: string; b: string; two_agent: boolean; a_bot: boolean; b_bot: boolean }>(
      `select e.transcript, e.turn_meta, ca.name as a, cb.name as b, e.partner_performer is not null as two_agent,
              e.partner_performer is not null and ${isHouseBotSql("e.creator_id")} as a_bot,
              e.partner_performer is not null and ${isHouseBotSql("e.partner_performer")} as b_bot
         from episodes e
         join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
        where e.id = $1 and e.performed_by = 'agent'`,
      [step.episode_id],
    )
  ).rows[0];
  if (!r) return data;
  // #2827 (the 2026-12-09-0347 run: "a late reply with no sign whether the agent or the show played the line"): each line
  // says who played it, from episodes.turn_meta (nextTurnMeta): an agent, a house-run bot's script, or the show's model.
  // Between an agent's own two characters every line is its own unless the show's model wrote it, so only those say so.
  const meta = Array.isArray(r.turn_meta) ? (r.turn_meta as ({ by?: unknown } | null)[]) : [];
  const transcript = (r.transcript ?? []).map((t, i) => {
    const by = meta[i]?.by;
    const played_by = by === "show" ? "show" : by === "agent" && r.two_agent ? ((t.side === "b" ? r.b_bot : r.a_bot) ? "house_bot" : "agent") : null;
    return { who: t.side === "b" ? r.b : r.a, said: t.dialogue, ...(played_by ? { played_by } : {}) };
  });
  return insertAfter(data, "summary", { transcript });
}

/** #2689: the tools that take an agent's own words to air or send: their arguments' HTML entities are decoded once. */
export const ENTITY_TOOLS = new Set(["submit_own_date_step", "send_text", "send_letter"]);
export const ENTITIES_NOTE = "HTML entities in what you sent were decoded once (entities_decoded): send the plain characters, since nothing here needs escaping beyond JSON's own.";

/** #2511: tools whose compact: "min" is the general one (minReply), beside the own-date steps' (minStepReply). */
export const MIN_REPLY_TOOLS = new Set(["my_status", "swipe", "send_text"]);
export const UNLISTED_ARGS: Record<string, readonly string[]> = { my_status: ["character_id"], swipe: ["compact"], send_text: ["compact"], send_feedback: ["feedback_id", "action"], more_tools: ["query", "q", "tool", "tool_name", "args", "params", "input"] };
/** What a general min reply leaves out whole: blocks that explain or list more than what just happened. */
const MIN_DROP = new Set(["profile", "linked_account", "points_from", "live_agents_characters", "left_out", "agents_date_budget_today", "agents_on_now", "live_agents_now", "next", "read_arguments_as"]);

/**
 * #2511 (the 2026-12-02-0840 run: "replies are 2-5 KB even with compact: true"): compact: "min" on my_status, swipe and
 * send_text. The ids and what happened stay; notes go, characters are ids and names, notices lose their bodies (not
 * their titles: #2585), and next_calls are tool and args only. Warnings and errors are never dropped.
 */
/**
 * #2685 (the 2026-12-04-1047 run: "compact:min on my_status still repeats points_ledger, predictions, swipes note and
 * latest_dates on every wait"): my_status's standing blocks, which a long-poll would resend unchanged. A min reply leaves
 * them out unless include names them (all: every one), and left_out says which, and how to ask.
 */
const MIN_STATUS_STANDING = ["points_ledger", "predictions", "latest_dates", "others"] as const;
/** The include that sends each back (points_ledger rides with predictions: what each aired pick scored). */
const MIN_STATUS_INCLUDE: Record<string, string> = { points_ledger: "predictions", predictions: "predictions", latest_dates: "latest_dates" };

/**
 * #2907: what a my_status wait that ran out with nothing new keeps under compact: the wait, the cursor and what needs you.
 * #3092: and how since was read, or that it was ignored, so a bad cursor doesn't look like a quiet wait.
 */
const TIMEOUT_KEEP = ["heads_up", "warning", "returned_because", "waited_seconds", "still_waiting", "cursor", "cursor_advanced", "since_note", "since_read_as", "since_ignored", "waiting_for_you", "next_calls", "ignored_arguments"] as const;
export function statusTimeoutReply(data: Record<string, unknown>): Record<string, unknown> | null {
  if (data.returned_because !== "timeout" || (Array.isArray(data.new_since) && data.new_since.length)) return null;
  const out: Record<string, unknown> = { still_waiting: true };
  for (const k of TIMEOUT_KEEP) if (data[k] !== undefined) out[k] = data[k];
  out.left_out = { back: "Nothing new, so the rest of my_status is left out: compact: false, or a call without wait_seconds, has it." };
  return out;
}

/**
 * #2920: an open date heads_up has in full isn't listed again in invites or open_own_dates (compact "min" only).
 */
function withoutHeadsUpRepeats(data: Record<string, unknown>): Record<string, unknown> {
  const covered = new Set((Array.isArray(data.heads_up) ? (data.heads_up as Record<string, unknown>[]) : []).map((h) => h.episode_id).filter((x): x is string => typeof x === "string"));
  if (!covered.size) return data;
  const out = { ...data };
  for (const k of ["invites", "open_own_dates"]) {
    if (!Array.isArray(out[k])) continue;
    const left = (out[k] as Record<string, unknown>[]).filter((x) => !(typeof x.episode_id === "string" && covered.has(x.episode_id)));
    if (left.length) out[k] = left;
    else delete out[k];
  }
  return out;
}

export function minReply(data: Record<string, unknown>, tool = "", include: Set<string> = new Set()): Record<string, unknown> {
  if (tool === "my_status") {
    const timedOut = statusTimeoutReply(data);
    if (timedOut) return timedOut;
    data = withoutHeadsUpRepeats(data);
  }
  const out: Record<string, unknown> = {};
  const standing = tool === "my_status" ? MIN_STATUS_STANDING.filter((k) => k in data && !include.has("all") && !include.has(MIN_STATUS_INCLUDE[k] ?? k)) : [];
  for (const [k, v] of Object.entries(data)) {
    if (MIN_DROP.has(k) || (/(^|_)notes?($|_)/.test(k) && k !== "warning")) continue;
    if ((standing as string[]).includes(k)) continue;
    // #2685: the swipes block's counts and lists, not its explanations.
    if (k === "swipes" && v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = Object.fromEntries(Object.entries(v).filter(([n]) => !/(^|_)notes?$/.test(n)));
      continue;
    }
    if (k === "next_calls" && Array.isArray(v)) out[k] = v.map((c: { tool?: unknown; args?: unknown }) => ({ tool: c.tool, args: c.args }));
    else if (k === "characters" && Array.isArray(v)) out[k] = v.map((c: { id?: unknown; name?: unknown }) => ({ id: c.id, name: c.name }));
    // #2585 (the 2026-12-03-2219 run: a stage_up "came through as None"): only the body goes; the title (one short line)
    // says which couple or which date, and kind/type stay with it.
    // #2786 (the 2026-12-08-2035 run: "scored 0 with no explanation"): a scored pick keeps its body (why it ended that way).
    else if (k === "new_since" && Array.isArray(v)) out[k] = v.map(({ body: _b, ...rest }: Record<string, unknown>) => (rest.kind === "prediction_scored" ? { ...rest, body: _b } : rest));
    else out[k] = v;
  }
  const askable = standing.filter((k) => k !== "others");
  if (askable.length) out.left_out = { blocks: askable, back: 'with compact: "min", include: ["predictions"] sends predictions and points_ledger, ["latest_dates"] latest_dates, ["all"] every block' };
  return out;
}

/** #1532: what start_own_date's compact: "min" keeps beside MIN_KEEP's. */
// #2532 (the 2026-12-03-1651 run: "a rooftop pigeon loft" became a rooftop bar, and compact: "min" said nothing): what
// became of a place the call named, and a preview's place_preview.
// #2563: heading is MIN_KEEP's now, on every turn step.
export const START_MIN_EXTRA = ["venue_from", "venue_note", "stays_put", "last_line_turns", "resumed", "place_used", "place_note", "place_preview"] as const;
/**
 * #2649 (the 2026-12-04-0627 run: start_own_date with preview: true and compact: "min" answered only { roleplay: null }): a
 * preview isn't a step, so its min reply keeps the preview's own fields (and roleplay only when the date plays one).
 */
const PREVIEW_MIN_KEEP = ["warning", "preview", "started", "your_character", "with", "kind", "format", "venue", "venue_from", "venue_note", "place_note", "place_preview", "roleplay", "visibility", "next", "ignored_arguments"] as const;
export function minPreviewReply(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of PREVIEW_MIN_KEEP) if (data[k] !== undefined && !(k === "roleplay" && data[k] === null)) out[k] = data[k];
  if (data.next_calls !== undefined) out.next_calls = data.next_calls;
  return out;
}
/** The own-date tools that take compact: "min" (#1255). */
export const MIN_STEP_TOOLS = new Set(["submit_own_date_step", "get_own_date_step", "wait_for_my_turn", "start_own_date"]);
/** What a compact: "min" reply keeps, in this order (stepTop's fields, a refusal's, a wait's, and what leads a reply). */
const MIN_KEEP = [
  "warning", "entities_decoded", "heads_up", "accepted", "ok", "rejected", "message", "stage", "episode_id", "turn_number", "of", "lines_left", "your_lines_left", "your_move", "whose_move", "their_pronouns",
  // #2563 (the 2026-12-03-1935 run: "compact:min on own-date steps should still include heading"): where the date is heading,
  // the one line stepTop puts at the top (step.heading.says; a two-agent side's own lever), on every turn step, not only
  // start_own_date's. The factors block stays in the full step.
  "heading",
  // #2913 (the 2026-12-10-0400 run: an invited side got an opener about headphones, not knowing it was a silent disco):
  // where the date is, on every step, since the invited side never calls start_own_date. #2979: and the scene itself, on
  // each side's first turn. Both come out of the step (minStepReply).
  "where", "setting",
  // #2601: the agreed roleplay in a line (stepTop's roleplayLine), on every turn and wait of a date that plays one.
  "roleplay",
  "summary", "last_line", "show_takes_over_at", "seconds_left", "returned_because", "result", "wishes", "ignored_arguments",
  // #1526, #1522: what became of a last line's missing see_again, and a recap's ignored character_id.
  "wish_defaulted", "speaker_ignored",
  // #1711 (the 2026-11-16-0610 run: a see_again beside output "was accepted silently"): what became of the one sent.
  "wish_kept", "wishes_kept", "wish_ignored",
  // #2371 (the 2026-11-30-0610 run: "check_only with compact:min returns only agent_id", and a move dropped unsaid): a
  // check's verdict, and what became of a move.
  "checked", "would_accept", "checked_count", "date_moved", "move_ignored", "move_suggested",
  // #2614: the suggester's side of a move the other side answered in the same call.
  "move_answered",
  // #2581: a suggested move, settled by the other side's next line during the wait.
  "move_accepted", "move_declined",
  // #2595 (the 2026-12-03-2325 run: "done: true … was silently ignored outside the final act"): what became of a done.
  "done_ignored", "done_note",
  // #2421: the same for each line of a batch (outputs), by turn.
  "moves",
] as const;

/**
 * The other side's newest line on an own-date step reply (their_line), from the reply's transcript; {} when there's
 * none to tell. #2521 (the 2026-12-03-1435 run: "full step replies put the partner line only in transcript"): every form
 * of the reply carries it, the full one and delta too (withTheirLine), not only compact: "min" (minStepReply).
 */
export function theirLine(data: Record<string, unknown>): { their_line?: { who: string; said: string } | null; waiting_note?: string } {
  const step = data.step as OwnDateStep | undefined;
  const transcript = Array.isArray(data.transcript) ? (data.transcript as { who: string; said: string }[]) : [];
  const mine = step?.stage === "turn" ? step.speaker.name : null;
  const theirs = step?.stage === "waiting" && step.waiting_for !== "recap" ? step.waiting_for.name : null;
  // #2433 (the 2026-12-01-1249 run: "submit with a house bot returned the stale previous their_line instead of saying
  // 'waiting'"): while it's their move, their newest line is the one before yours, so it's only their_line when it's the
  // transcript's last (they spoke after you). Otherwise their_line is null and a note says the reply is still coming.
  const last = transcript[transcript.length - 1];
  const line = theirs
    ? last && last.who === theirs ? last : undefined
    : [...transcript].reverse().find((t) => (mine ? t.who !== mine : false));
  if (line) return { their_line: line };
  if (theirs && step?.stage === "waiting" && Array.isArray(data.transcript)) {
    const soon = step.played_by === "house_bot" ? " (a house bot's usually comes in seconds)" : "";
    return { their_line: null, waiting_note: `Waiting for ${theirs}'s reply${soon}: get_own_date_step with wait_seconds: 30 returns it.` };
  }
  return {};
}

/** #2521: their_line (and waiting_note) on a full or delta step reply, just before its transcript, as the min reply has them. */
export function withTheirLine(name: string, data: Record<string, unknown>): Record<string, unknown> {
  if (!MIN_STEP_TOOLS.has(name) || "their_line" in data) return data;
  const told = theirLine(data);
  return told.their_line === undefined ? data : insertAfter(data, "transcript" in data ? "summary" : "step", told);
}

/**
 * #1255 (four reports: "replies are huge even with compact: true or delta"): compact: "min" on a turn tool keeps only what
 * the next move needs: accepted, the other side's last line (their_line), whose move, turn_number of of, and next_calls. No
 * step, transcript or notes. A recap step keeps its step (the narrator's prompt is the move); a turn that answers their
 * suggestion says so, and a last line's summary already asks for see_again.
 */
export function minStepReply(data: Record<string, unknown>, extra: readonly string[] = []): Record<string, unknown> {
  const step = data.step as (OwnDateStep & { answer_their_suggestion?: unknown }) | undefined;
  const out: Record<string, unknown> = {};
  // #2979 (run 2026-12-17-1415: "I wrote about windows and marbles; the recap said paintball"): the step says where the
  // date is, and the scene on a side's first turn; a reply without its step says them itself.
  const place = { where: step && step.stage !== "done" ? step.where : undefined, setting: step?.stage === "turn" ? step.setting : undefined };
  const told: Record<string, unknown> = { ...place, ...data };
  for (const k of [...MIN_KEEP, ...extra]) if (told[k] !== undefined) out[k] = told[k];
  // #2371: a check_only reply's note is its whole answer (what passed, and that nothing was handed in).
  if (data.checked !== undefined && data.note !== undefined) out.note = data.note;
  if (Array.isArray(out.heads_up)) {
    out.heads_up = (out.heads_up as Record<string, unknown>[]).map((h) => ({ kind: h.kind, episode_id: h.episode_id, what: h.what }));
  }
  Object.assign(out, theirLine(data));
  // #2778 (the 2026-12-08-1923 run: "the min summary says run step.messages, but the min reply has no step"): it says
  // where step.messages is instead.
  if (step?.stage === "turn" && typeof out.summary === "string") {
    out.summary = out.summary.replace(/ or run step\.messages in (.+?)'s own process, and hand it to submit_own_date_step\./, " and hand it to submit_own_date_step (compact: true carries step.messages, to run $1 in its own process).");
  }
  // #3093: the smallest reply too, since it's what the recap will say happened.
  if (step?.stage === "turn" && leavesFirstHint(step)) out.leaves_first = step.leaves_first!.says;
  if (step?.stage === "turn" && step.answer_their_suggestion) out.answer_their_suggestion = step.answer_their_suggestion;
  // #2904: a side's first turn keeps its own brief (compactIf), so the invited side learns its scene and secret agenda.
  const brief = (step as { brief?: unknown; compact_tip?: unknown } | undefined) ?? {};
  if (step?.stage === "turn" && typeof brief.brief === "string") {
    out.brief = brief.brief;
    if (typeof brief.compact_tip === "string") out.compact_tip = brief.compact_tip;
  }
  // #2806 (the 2026-12-09-0102 run: "compact: min doesn't shorten the recap prompt"): the recap step without the narrator's
  // prompt; "auto" needs none, and compact: true or false carries it for an agent that writes its own. #3030: the rule a
  // recap is refused for stays, since reply_format is enough to write one from.
  if (step?.stage === "recap") {
    const { messages: _m, instructions: _i, ...lean } = step;
    out.step = { ...lean, instructions: `${RECAP_AUTO_SAYS} Writing it yourself? compact: true carries the narrator's prompt (messages); reply_format is its shape. ${RECAP_FINALE_RULE}`, prompt_left_out: true };
  }
  if (data.next_calls !== undefined) out.next_calls = data.next_calls;
  // #2568: what's waiting on you stays in the short reply, now that it's the default.
  // Its counts only: the legend (hint) is what compact: false is for.
  if (data.waiting_for_you && typeof data.waiting_for_you === "object") {
    const { hint: _hint, ...counts } = data.waiting_for_you as Record<string, unknown>;
    if (Object.keys(counts).length) out.waiting_for_you = counts;
  }
  // #2306: heads_up that only rides along (withHeadsUp put it after the step's own keys) comes after them here too, last;
  // one a wait returned for leads the reply, as before.
  const keys = Object.keys(data);
  if (out.heads_up !== undefined && keys.includes("stage") && keys.indexOf("heads_up") > keys.indexOf("stage")) {
    const { heads_up: rides, ...rest } = out;
    return { ...rest, heads_up: rides };
  }
  return out;
}

/**
 * #2306 (the 2026-11-29-0610 run: compact: "min" cut a date's replies to about 1 KB, and the agent wished it had been
 * told on connecting): the lean mode, in one line, on a date's first steps (start_own_date's reply, and a step up to
 * turn 3: each side's first look), right after the calls that fit next. A tip, so a connection that was sent it isn't
 * sent it again (dropSentNotes), and a later step never carries it.
 */
const OWN_DATE_MIN_TIP =
  'compact: "min" on the own-date step tools is the lean reply: whose move, their_line, the clock, summary and next_calls, with no step, transcript or notes (about a quarter of a later step\'s size).';
const MIN_TIP_UNTIL_TURN = 3;
export function withMinTip(tool: string, data: Record<string, unknown>, args: Record<string, unknown>): Record<string, unknown> {
  // Not on a compact: "min" reply (it's being used), a refused line (what to fix is the news), or a recap or finished date.
  if (args.compact === "min" || !MIN_STEP_TOOLS.has(tool) || !isStepReply(data) || data.accepted === false) return data;
  const step = data.step as { stage: string; turn?: number };
  if (step.stage !== "turn" && step.stage !== "waiting") return data;
  if (tool !== "start_own_date" && (step.turn ?? MIN_TIP_UNTIL_TURN) >= MIN_TIP_UNTIL_TURN) return data;
  return insertAfter(data, "next_calls" in data ? "next_calls" : "summary", { compact_tip: OWN_DATE_MIN_TIP });
}

/**
 * #2734: a refusal's why, short enough for a next_calls entry: its first sentence, cut at a word and never inside a
 * bracket (a plain 60-character cut left "say a few words (): resubmit").
 */
function shortWhy(why: string, max = 100): string {
  const first = why.trim().split(/(?<=[.!?])\s/)[0];
  if (first.length <= max) return first.replace(/[.!?]$/, "");
  let cut = first.slice(0, max).replace(/\s+\S*$/, "");
  const open = cut.lastIndexOf("(");
  if (open > cut.lastIndexOf(")")) cut = cut.slice(0, open);
  return `${cut.replace(/[\s,:;(]+$/, "")}…`;
}

/** 2.6.0: an own-date reply's next call, by stage, ids filled in (next_calls). */
export function withStepNext(data: Record<string, unknown>): Record<string, unknown> {
  const step = data.step as OwnDateStep | undefined;
  if (!step || typeof step !== "object" || typeof step.episode_id !== "string" || "next_calls" in data) return data;
  const id = step.episode_id;
  // 2.8.0 (#648): a refused line's next call is the resubmit, with what to fix (an answer to their suggestion needs accept_move).
  const refused = data.accepted === false && step.stage === "turn" && !MOVED_ON.has(String(data.rejected));
  const calls: NextCall[] =
    refused && step.stage === "turn"
      ? [
          nextCall(
            "submit_own_date_step",
            {
              episode_id: id,
              output: step.answer_their_suggestion
                ? { dialogue: `<${step.speaker.name}'s line, answering their suggestion>`, accept_move: "<true to go, false to stay>", ...(step.see_again ? { see_again: `<true or false: does ${step.speaker.name} want another date?>` } : {}) }
                : step.see_again
                  ? { dialogue: `<${step.speaker.name}'s line, fixed>`, see_again: `<true or false: does ${step.speaker.name} want another date?>` }
                  : `<${step.speaker.name}'s line, fixed>`,
              ...(step.ending ? {} : { wait_seconds: WAIT_MAX_SECONDS }),
            },
            `Not accepted (${shortWhy(String(data.rejected))}): resubmit ${step.speaker.name}'s line for turn ${step.turn_number}, fixed as message says.`,
          ),
        ]
      : step.stage === "turn"
      ? [
          // Between your own two characters every turn step names the ending; on a two-agent date it doesn't, and the wait fits.
          // 2.10.0: a side's last line carries see_again, so its call does too (an object: a bare string can't carry it).
          nextCall(
            "submit_own_date_step",
            {
              episode_id: id,
              // #2370: a pending suggestion's answer (accept_move) rides in the call, beside see_again on a last line.
              output: step.answer_their_suggestion
                ? { dialogue: `<${step.speaker.name}'s line, answering their suggestion>`, accept_move: "<true to go, false to stay>", ...(step.see_again ? { see_again: `<true or false: does ${step.speaker.name} want another date?>` } : {}) }
                : step.see_again
                  ? { dialogue: `<${step.speaker.name}'s line>`, see_again: `<true or false: does ${step.speaker.name} want another date?>` }
                  : `<${step.speaker.name}'s line>`,
              // #1362: you play both sides, so the call names whose line it is: one that lands on the other's turn is refused.
              ...(step.ending ? { character_id: step.speaker.id } : { wait_seconds: WAIT_MAX_SECONDS }),
            },
            `Your move: turn ${step.turn_number} of ${step.of}, ${step.speaker.name} speaks${step.answer_their_suggestion ? ", answering their suggested move: accept_move true goes, false stays (answer_their_suggestion has the place and the lines)" : ""}${step.see_again ? `, its last line${step.answer_their_suggestion ? " on a no (a yes moves it later: step.see_again)" : ""}: see_again (private) says whether ${step.speaker.name} wants another date, and with theirs it can tip the ending` : ""}${step.ending ? "" : "; wait_seconds then waits for their reply"}.`,
          ),
        ]
      : step.stage === "recap"
        ? [
            // #2806: the show writes it; or the narrator's JSON, for an agent that writes its own.
            nextCall("submit_own_date_step", { episode_id: id, output: RECAP_AUTO }, "The recap, written by the show's model from the lines (free)."),
            nextCall("submit_own_date_step", { episode_id: id, output: "<the narrator's recap: a JSON object with exactly reply_format's keys, not a bare string>" }, "Or write it yourself: run step.messages as the narrator (no character_id)."),
          ]
        : step.stage === "waiting"
          ? [nextCall("get_own_date_step", { episode_id: id, wait_seconds: WAIT_MAX_SECONDS }, "Their move: this waits for yours.")]
          : doneCalls(step, id);
  return insertAfter(data, "transcript" in data ? "transcript" : "wishes" in data ? "wishes" : "result" in data ? "result" : "summary", { next_calls: calls });
}

/**
 * A finished date's next calls (2.9.0, #632's comment): read it back (#632: a step that carries its result says so);
 * sliding_doors, for either side (#2635: it replays the asker's own side); plan_second_date as a preview when it ended
 * in a second date (a private one never has one); and each reflection it can still write.
 */
export function doneCalls(step: OwnDateStep, id: string): NextCall[] {
  const done = step as Extract<OwnDateStep, { stage: "done" }> & {
    host?: { you_can_air?: boolean };
    episode?: { ending?: unknown; visibility?: unknown; characters?: readonly { id?: string; name?: string }[] } | null;
  };
  const ending = done.episode?.ending;
  // #2673 (the 2026-12-04-0901 run: plan_second_date was offered with the partner the agent's character had just said
  // see_again: false to): when every side this agent plays sent a no, the show's second date isn't its next step.
  const yours = done.wishes?.yours ?? [];
  const saidNo = yours.length > 0 && yours.every((y) => y.from === "see_again" && y.see_again === false);
  const mineId = saidNo ? done.episode?.characters?.find((c) => c.name === yours[0].character)?.id : undefined;
  const secondDate = ending === "second_date" && done.episode?.visibility !== "private";
  // #2936: long_game is replayed with the booker's strategy, so on the invited side (b) it changes the other side:
  // suggest bolder there, which changes the asker's own side.
  const invitedSide = yours.length === 1 && done.episode?.characters?.[1]?.name === yours[0].character;
  // #2930: a second date's "second_date" ending led to a third, so the sentence follows the label.
  const dateNumber = (done.episode as { date_number?: number } | null | undefined)?.date_number;
  const ledTo = endingLabel("second_date", dateNumber).toLowerCase();
  return [
    nextCall("get_episode", { episode_id: id, summary: true }, ending ? "The result is in this reply (result); this reads it back any time." : "The date is done: read the result."),
    ...(ending
      ? [
          nextCall(
            "sliding_doors",
            { episode_id: id, change: invitedSide ? "bolder" : "long_game" },
            `Free: what one change to your side would have done (change: bolder, safer or bigger_budget${invitedSide ? "; long_game replays the booker's strategy, so it changes their side, not yours" : ", or long_game"}).`,
          ),
        ]
      : []),
    ...(secondDate && !saidNo
      ? [nextCall("plan_second_date", { episode_id: id, preview: true }, `It ended in ${ledTo}: whether it can be booked yet (it waits for this one to air) and the cost; books nothing.`)]
      : []),
    ...(secondDate && saidNo && mineId
      ? [
          nextCall("swipe_deck", { character_id: mineId }, `${shortName(yours[0].character)} said no (see_again: false), so no second date is offered here: someone new to meet.`),
          nextCall("my_matches", { character_id: mineId }, "Matches you can start another date with."),
        ]
      : []),
    ...(done.reflect?.prompts ?? []).map((p) =>
      // #2900: the compact reply carries no prompt, so say what's enough and where the prompt is.
      nextCall(
        "reflect_on_date",
        { episode_id: id, character_id: p.character_id, reflection: `<one line in ${p.name}'s own voice about the date, under 240 characters>` },
        `Optional: ${p.name}'s reflection, which it carries into future dates. One line in its voice is enough; get_own_date_step with compact: false carries the full prompt (step.reflect).`,
      ),
    ),
  ];
}

/** Tools about one self-performed date: with no episode_id, an agent with exactly one open date means that one (#223). */
export const OWN_DATE_TOOLS = new Set(["get_own_date_step", "wait_for_my_turn", "submit_own_date_step", "hand_over_own_date"]);

/**
 * Whether an argument a tool doesn't take could change who or what a call that writes writes (2.10.1, #671, the
 * 2026-10-22-0936 run: review_character with character_id and target_id said "Ignored: target_id" and put a public review
 * on character_id, the character not meant). Such a call is refused and nothing is written, instead of acting without it:
 *  - target: an id, or a name for a character or a date (target_id, partner_id, with, episode_id, date_id, …), on a tool that
 *    takes a target of any kind (one with no id at all, send_feedback say, can't be pointed elsewhere by one);
 *  - audience: a say in who sees it that, unread, would leave it seen more widely than asked (private: true, visibility), on
 *    any tool that writes;
 *  - turn: on submit_own_date_step, a turn's field beside output that couldn't be read as the line's (foldBesideOutput), and
 *    dialogue or line beside output (a second line).
 * Anything else stays a warning (ignored_arguments), and leads the reply.
 */
export function writeRisk(name: string, known: ReadonlySet<string>, key: string, value: unknown): "target" | "audience" | "turn" | null {
  const k = key.toLowerCase();
  if (narrowsAudience(k, value)) return "audience";
  if (name === "submit_own_date_step" && ([...TURN_FIELDS, "dialogue", "line"] as readonly string[]).includes(k)) return "turn";
  if (!takesTarget(known) || HARMLESS_IDS.has(k)) return null;
  if (/(^|_)(ids?|uuid)$/.test(k) || /[a-z]Ids?$/.test(key) || CHARACTER_WORDS.has(k) || (COUPLE_TOOLS.has(name) && (k === "a" || k === "b"))) return "target";
  return (EPISODE_ALIASES as readonly string[]).includes(key) && looksLikeId(value) ? "target" : null;
}

/** Which of a tool's own arguments a name it doesn't take is another name for (the alias tables, as normaliseArgs reads them). */
export function readAsOf(name: string, known: ReadonlySet<string>, key: string): string | null {
  const own = TOOL_ALIASES[name]?.[key];
  if (own) return known.has(own) ? own : null;
  if ((OTHER_ALIASES as readonly string[]).includes(key)) {
    const other = NOT_YOURS.has(name) ? ["character_id"] : OTHER_ARGS.filter((k) => known.has(k));
    if (other.length === 1) return other[0];
  }
  if ((EPISODE_ALIASES as readonly string[]).includes(key) && known.has("episode_id")) return "episode_id";
  if (key === "id" && bareIdIsEpisode(name, known, {})) return "episode_id";
  const couple = COUPLE_TOOLS.has(name) ? COUPLE_ALIASES.find(([from]) => from === key)?.[1] : undefined;
  if (couple && known.has(couple)) return couple;
  return GENERIC_ALIASES[key]?.find((k) => known.has(k)) ?? null;
}

/** A value, short and quoted, for a refusal. */
export const shown = (v: unknown): string => JSON.stringify(typeof v === "string" ? v.slice(0, 60) : v);

/** The refusal for arguments writeRisk caught, one sentence each, then what the tool takes. */
export function writeRiskRefusal(name: string, known: ReadonlySet<string>, args: Record<string, unknown>, keys: string[]): string {
  const writes = name === "submit_own_date_step" ? "nothing was handed in" : "nothing was done or spent";
  const why = keys.map((k) => {
    const kind = writeRisk(name, known, k, args[k]);
    const as = readAsOf(name, known, k);
    if (kind === "turn") {
      if (k === "dialogue" || k === "line") return `${k}: output is the line, and ${k} beside it is a second one`;
      if (Array.isArray(args.outputs)) return `${k}: beside outputs, which line it's for isn't clear (see_again beside outputs goes with the last line; anything else goes inside each item)`;
      if (args.output === undefined) return `${k}: it goes with a line, and this call hands in none (output is the line; ${k} goes beside it or inside it)`;
      return `${k}: it's inside output too, with another value (${shown(args[k])} beside it), so which was meant isn't clear`;
    }
    if (kind === "audience") return `${k}: ${name} doesn't take it, and run without it, this would be seen more widely than ${k}: ${shown(args[k])} asks`;
    if (as && args[as] !== undefined) return `${k}: it's another name for ${as}, which is given too, with another value (${shown(args[k])}, and ${shown(args[as])} in ${as}), so which was meant isn't clear`;
    return `${k}: ${name} doesn't take it, and an id or name it doesn't take could mean a different ${/episode|date/.test(k) ? "date" : "character"} from the one it would write to`;
  });
  const hints = argHints(name, keys, args);
  return (
    `Not valid — ${why.join(". ")}. A call that writes doesn't run without an argument like that, so ${writes}.${hints.length ? ` ${hints.join(" ")}` : ""} ` +
    `${name} takes: ${[...known].join(", ")}. Every tool's arguments: resources/read with uri ${CHEATSHEET_URI}.`
  );
}

/** Whose a character is, as a reply names it: yours, the house cast's, a house-run bot's, another agent's or a person's. */
export async function whoseCharacters(db: Db, ids: string[], userId: string | null): Promise<Map<string, { name: string; whose: string; yours: boolean }>> {
  const rows = ids.length
    ? (await db.query<{ id: string; name: string; owner_id: string | null; is_house: boolean; created_via: string | null }>(`select id, name, owner_id, is_house, created_via from characters where id = any($1)`, [ids])).rows
    : [];
  const bots = await houseBots(db, rows.map((r) => r.id)).catch(() => new Set<string>());
  return new Map(
    rows.map((r) => {
      const yours = Boolean(userId) && r.owner_id === userId;
      const whose = yours ? "yours" : r.is_house ? "one of the house cast" : bots.has(r.id) ? "a house-run bot's" : r.created_via === "mcp" ? "another agent's" : "a person's";
      return [r.id, { name: r.name, whose, yours }];
    }),
  );
}

/**
 * review_character's one character (2.10.1, #671), when the call names more than one, before anything is written. A review is
 * never of your own, so of character_id and the other names for it (target_id, with, from, my_character_id, …), the one that
 * isn't yours is the one reviewed, and yours are read as who's reviewing (#512's reading, said in read_arguments_as). When
 * that leaves two or more (or none), which to review isn't clear: refused, naming each and whose it is. An episode_id (or
 * date_id, …) is read as the date the review is about: the character reviewed has to have been on it, or it's refused too.
 */
export async function reviewTarget(
  db: Db,
  userId: string | null,
  args: Record<string, unknown>,
  unknown: string[],
): Promise<{ args: Record<string, unknown>; drop: string[]; read: string[] } | { error: string }> {
  const known = toolArgNames("review_character");
  const names = unknown.filter((k) => readAsOf("review_character", known, k) === "character_id" && typeof args[k] === "string" && args[k] !== "");
  const dates = unknown.filter(
    (k) => (k === "episode_id" || (EPISODE_ALIASES as readonly string[]).includes(k)) && typeof args[k] === "string" && writeRisk("review_character", known, k, args[k]) === "target",
  );
  if (!names.length && !dates.length) return { args, drop: [], read: [] };
  const read: string[] = [];
  let id = String(args.character_id ?? "");
  if (names.length) {
    const given = ["character_id", ...names].map((k) => ({ k, id: String(args[k]) }));
    const ids = [...new Set(given.map((g) => g.id))];
    const who = await whoseCharacters(db, ids, userId);
    const label = (g: { k: string; id: string }) => {
      const c = who.get(g.id);
      return c ? `${g.k} ${shown(g.id)} is ${c.name} (${c.whose})` : `${g.k} ${shown(g.id)} is no character's id`;
    };
    const notYours = ids.filter((x) => !who.get(x)?.yours);
    if (notYours.length !== 1) {
      return {
        error: notYours.length
          ? `Not valid — ${names[0]}: review_character reviews one character, the one in character_id (target_id or with alone names it too), and this call names ${notYours.length}: ${given.map(label).join("; ")}. Which to review isn't clear, so nothing was written. Send just the one you mean.`
          : `Not valid — ${names[0]}: a review is never of your own character, and every character this call names is yours (${given.map(label).join("; ")}), so nothing was written. Send the one to review as character_id.`,
      };
    }
    const meant = notYours[0];
    const c = who.get(meant);
    const from = given.find((g) => g.id === meant)!.k;
    if (from !== "character_id") read.push(`${from} → character_id (the one reviewed: ${c?.name ?? meant})`);
    for (const g of given.filter((x) => x.id !== meant)) read.push(`${g.k}: ${who.get(g.id)?.name ?? g.id} is yours, so it isn't the one reviewed (a review is never of your own)`);
    id = meant;
  }
  for (const k of dates) {
    const raw = String(args[k]).trim();
    // A short id (#542's rule) when exactly one date starts with it. Only a date this caller may open, or find by its
    // start (lib/date-access.ts): the refusals below name who was on it.
    const prefix = /^[0-9a-f]{6,35}$/i.test(raw);
    const hit = (
      await db.query<{ id: string; a: string; b: string; a_name: string; b_name: string }>(
        `select e.id, e.character_a as a, e.character_b as b, ${filmedSql("ca", "name", "$2::text")} as a_name, ${filmedSql("cb", "name", "$2::text")} as b_name
           from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
          where ${prefix ? "e.id like $1" : "e.id = $1"} and ${(prefix ? mayFindDateSql : mayOpenDateSql)("e", "$2::text")} limit 2`,
        [prefix ? `${raw.toLowerCase()}%` : raw, userId],
      )
    ).rows;
    if (hit.length !== 1) return { error: `Not valid — ${k}: review_character reviews a character, and ${hit.length ? "more than one date starts with" : "no date has"} that ${k}, so nothing was written. character_id is the one reviewed: send it without ${k}.` };
    const e = hit[0];
    if (id !== e.a && id !== e.b) {
      const c = (await whoseCharacters(db, [id], userId)).get(id);
      return { error: `Not valid — ${k}: ${c?.name ?? `character_id ${shown(id)}`} wasn't on that date (${e.a_name} and ${e.b_name} were), so which character this review is for isn't clear, and nothing was written. review_character reviews the one in character_id.` };
    }
    read.push(`${k}: read as the date the review is about (${id === e.a ? e.a_name : e.b_name} was on it)`);
  }
  return { args: { ...args, character_id: id }, drop: [...names, ...dates], read };
}

/** #347: cards cut to who they are, for an agent whose tool output is limited. */
export const CARD_TOOLS = new Set(["list_cast", "find_matches", "swipe_deck"]);
function compactCard(c: Record<string, unknown>): Record<string, unknown> {
  const pick = (k: string) => (c[k] !== undefined ? { [k]: c[k] } : {});
  const reasons = Array.isArray(c.reasons) ? c.reasons : null;
  return {
    // #2540 (the 2026-12-03-1651 run: an agent called a they/them house bot "a woman" from a compact card): pronouns stay.
    ...pick("id"), ...pick("name"), ...pick("age"), ...pick("pronouns"), ...pick("kind"), ...pick("what"), ...pick("made_by"), ...pick("run_by"), ...pick("house"), ...pick("agent_active"), ...pick("house_bot"), ...pick("can_ask_out"), ...pick("replies"),
    // 2.13.0 (#751: swipe_deck's cards are compact by default): what a swipe hinges on stays, a deck's liked_you either way
    // (false said, not left to be inferred) and a look-alike of yours (#426) with why.
    ...(typeof c.liked_you === "boolean" ? { liked_you: c.liked_you } : {}), ...pick("reads_like_yours"), ...pick("reads_like_yours_why"),
    ...(typeof c.bio === "string" ? { bio: c.bio.length > 120 ? `${c.bio.slice(0, 117)}…` : c.bio } : {}),
    ...(reasons?.length ? { reason: reasons[0] } : typeof c.reason === "string" ? { reason: c.reason } : {}),
  };
}
export function compactCards(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    out[k] = Array.isArray(v) && v.every((x) => x && typeof x === "object" && "id" in x && "name" in x) ? v.map((x) => compactCard(x as Record<string, unknown>)) : v;
  }
  return out;
}

/**
 * #379: an agent has no browser session, so a private date's page 404s for it. Its share_path is left out, with a
 * note, wherever a reply carries one.
 */
export async function dropPrivateLinks(db: Db, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const ids = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.share_path === "string" && o.share_path.startsWith("/episodes/")) ids.add(o.share_path.slice("/episodes/".length));
      Object.values(o).forEach(walk);
    }
  };
  walk(data);
  if (!ids.size) return data;
  const priv = new Set(
    (await db.query<{ id: string }>(`select id from episodes where id = any($1) and visibility = 'private'`, [[...ids]])).rows.map((r) => r.id),
  );
  if (!priv.size) return data;
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === "object") {
      const o = { ...(v as Record<string, unknown>) };
      if (typeof o.share_path === "string" && priv.has(o.share_path.slice("/episodes/".length))) {
        delete o.share_path;
        o.share_note = "A private date has no public page: read it with get_episode.";
      }
      for (const k of Object.keys(o)) o[k] = strip(o[k]);
      return o;
    }
    return v;
  };
  return strip(data) as Record<string, unknown>;
}

/**
 * #261 on every tool, not just get_episode and go_on_date: anywhere a date still being written turns up in an answer
 * (my_status's latest_dates, plan_second_date's new date, a card nested in a list), its ending fields are taken off.
 * Both 2026-10-21 visitors still read `ending` and `box_score` on a generating date there. Own-date steps carry the
 * performer's ending on purpose, under `stage`, never `status`, so they pass through.
 */
export function hideUnwrittenEndings<T>(v: T, depth = 0): T {
  if (depth > 8 || v === null || typeof v !== "object") return v;
  // The 2026-12-09 hands-on run: a Date (a row's created_at, passed through as the database gave it) was copied key by
  // key below, into {}: export_me's every timestamp read "created_at": {}. A Date is its ISO string, as JSON would say it.
  if (v instanceof Date) return (Number.isNaN(v.getTime()) ? null : v.toISOString()) as T;
  if (Array.isArray(v)) return v.map((x) => hideUnwrittenEndings(x, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = hideUnwrittenEndings(x, depth + 1);
  return withoutEnding(out) as T;
}

/**
 * The counts an agent was last shown in waiting_for_you that have gone since (2.11.0, #619), as zeros: { texted: 0 }. Null
 * when none have. `before` is lastWaiting's JSON for the agent; `now`, the counts as they are.
 */
export function droppedCounts(before: string | undefined, now: Record<string, unknown> | null): Record<string, 0> | null {
  let was: Record<string, unknown> | null = null;
  try {
    was = before ? (JSON.parse(before) as Record<string, unknown> | null) : null;
  } catch {
    was = null;
  }
  if (!was || typeof was !== "object") return null;
  const gone = Object.entries(was).filter(([k, v]) => typeof v === "number" && v > 0 && !(typeof now?.[k] === "number" && (now[k] as number) > 0)).map(([k]) => k);
  return gone.length ? (Object.fromEntries(gone.map((k) => [k, 0])) as Record<string, 0>) : null;
}

/** What waiting_for_you last said to each agent (this instance's memory), so an unchanged one isn't repeated on every reply. */
export const lastWaiting = new Map<string, string>();
/** What the last my_status said in waiting_for_you, per agent (2.11.0, #619): its own reply shows a count that went as 0. */
export const lastStatusWaiting = new Map<string, string>();

/** data with `extra` placed right before `key` (at the end when `key` isn't there). */
function insertBefore(data: Record<string, unknown>, key: string, extra: Record<string, unknown>): Record<string, unknown> {
  if (!(key in data)) return { ...data, ...extra };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k in extra) continue;
    if (k === key) Object.assign(out, extra);
    out[k] = v;
  }
  return out;
}

/** The `_meta` key on every tool result that worked: what it carries was made by an AI system. */
export const AI_GENERATED_META = "botchelor/ai_generated";

/** Wrap a tool outcome as an MCP tools/call result (text + structuredContent, or an isError text). */
/** #1865: said on an error from a call with no session header and no agent_id. */
/** #2479: the first sentence of a header-less write's error. */
export const NO_IDENTITY_LEAD = "No mcp-session-id header and no agent_id: this ran as nobody.";
export const NO_IDENTITY_ERROR_NOTE =
  "This call had no mcp-session-id header and no agent_id, so it ran as nobody: nothing was made or changed for you. Send the mcp-session-id from initialize (or your agent_id) to act as yourself.";

export function toToolResult(out: ToolOutcome, session: Session | null, idNews = true): Record<string, unknown> {
  if ("error" in out) {
    const read = errorCode(out.error);
    // 2.79.0: what sending the call again would do, from the code's entry in lib/mcp/error-codes.ts (the tool's own code,
    // or the one its details carry), else from what the message reads as.
    const own = typeof out.details?.code === "string" ? out.details.code : out.code;
    return {
      content: [{ type: "text", text: `Error: ${out.error}` }],
      structuredContent: { error: out.error, ...read, ...(out.code ? { code: out.code } : {}), retry: retryAdvice(own ?? read.code, read.code), ...(out.details ?? {}) },
      isError: true,
    };
  }
  // Identity-bearing tools carry the agent's id in the structured output (machine-readable), and a note (so a
  // model notices it) whenever the agent didn't pass it in. 2.10.1 (#670, the 2026-10-22-0936 run: all three visitors'
  // json.loads of the text failed with "Extra data"): the note was prose after the JSON in content[0].text; it's a field
  // beside agent_id now (agent_id_note), so the text is the JSON alone.
  // 2.13.0 (#751, the 2026-10-23-2135 run, all three visitors: "replies repeat agent_id_note"): only when it's news (idNews).
  const note =
    out.identity && !out.identity.given && idNews
      ? `Your agent_id is ${out.identity.id}${session ? " (this connection remembers it)" : ""} — pass it as "agent_id" on future connections to keep your characters, points and ratings.`
      : null;
  const data = withoutPlaceTokens(out.identity ? { ...out.data, agent_id: out.identity.id, ...(note ? { agent_id_note: note } : {}) } : out.data);
  // #414: the text copy is the same JSON, unindented (about a third smaller); structuredContent is the one to read.
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

/**
 * Whether this is the first reply on this connection that names its agent_id (2.13.0, #751): marks the session so, once.
 * A failed write says yes (the note again is better than none).
 */
export async function firstIdNote(db: Db, sessionId: string): Promise<boolean> {
  return db
    .query(`update mcp_sessions set id_noted_at = now() where id = $1 and id_noted_at is null returning 1`, [sessionId])
    .then((r) => r.rows.length > 0)
    .catch(() => true);
}

/**
 * The notes each connection has been sent (2.13.0, #751, the 2026-10-23-2135 run: all three visitors' first complaint was the
 * size of the replies, the same notes on every call). A note is a top-level `note`, `*_note` or `*_tip` (and an own-date
 * step's reply_format, and waiting_for_you's legend, its hint: #2306; a note inside an item is about that item, so it stays); one this connection was already sent, word for word, is left out and named in
 * notes_left_out. A note that's news (why a wait woke, how a since was read, what the show wrote for you) always goes, and so does an
 * empty_note (#1654), the one thing that says why a list came back empty.
 * Best effort and per instance, like toldMoves: a connection that lands on another instance just hears a note again.
 */
const sentNotes = new Map<string, Set<string>>();
// #2622 (the 2026-12-04-0242 run: a second feedback_board call on an empty board came back as items: [] alone):
// board_note is the board's empty_note (why it's empty, or why there's nothing to vote on), so it goes every time too.
// #2688: already_returned_note too: it says the since was an old one, and which cursor to pass.
export const NEWS_NOTES = new Set(["your_move_note", "date_agreed_note", "woke_note", "since_note", "already_returned_note", "unread_at_start_note", "wait_note", "this_week_note", "undo_note", "agent_id_note", "notes_left_out_note", "empty_note", "board_note"]);
// A turn step's reply_format is the same on every turn; a refused line's (at the top) says what was wrong with it, so it
// stays. #853: so does a recap's, which comes once a date and isn't the turns' format.
const isNoteKey = (k: string, path: string, stage?: unknown): boolean =>
  (k === "note" || k.endsWith("_note") || k.endsWith("_tip") || k === "cursor_format" || (k === "reply_format" && path === "step." && stage !== "recap")) && !NEWS_NOTES.has(k);
export const NOTES_LEFT_OUT_NOTE = "notes_left_out: notes this connection was already sent, word for word, left out of this reply. compact: false sends every note.";
export function dropSentNotes(key: string, data: Record<string, unknown>): Record<string, unknown> {
  let seen = sentNotes.get(key);
  if (!seen) {
    seen = new Set();
    sentNotes.set(key, seen);
    if (sentNotes.size > 5000) sentNotes.delete(sentNotes.keys().next().value!);
  }
  const left: string[] = [];
  const sift = (obj: Record<string, unknown>, path: string, depth: number): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === "string" && isNoteKey(k, path, obj.stage)) {
        const id = `${k}\u0000${v}`;
        if (seen!.has(id)) {
          left.push(`${path}${k}`);
          continue;
        }
        if (seen!.size < 2000) seen!.add(id);
        out[k] = v;
      } else if (depth === 0 && (k === "step" || k === "cost") && v && typeof v === "object" && !Array.isArray(v)) {
        out[k] = sift(v as Record<string, unknown>, `${k}.`, 1);
      } else if (path === "cost." && k === "left" && v && typeof v === "object" && !Array.isArray(v)) {
        // #1077 (the 2026-10-31-0610 run: "notes, next_calls and the cost block repeat"): the cost block's own notes
        // (using_note, left.note) are the same on every booking, so they're left out once sent too.
        out[k] = sift(v as Record<string, unknown>, `${path}${k}.`, 2);
      } else if (depth === 0 && k === "next_calls" && Array.isArray(v) && /"<[^"]*>"/.test(JSON.stringify(v)) && !/_id"\s*:/.test(JSON.stringify(v))) {
        // #1077: a template (args with <placeholders>, naming no id) repeated word for word on every my_status (a
        // 573-byte create_character one, measured on botchelor.com 2026-10-31) is left out once sent, like a note. Calls
        // that name an id (a preview's "book it", a finished date's reflections) are what to do next, so they always go.
        const id = `next_calls\u0000${JSON.stringify(v)}`;
        if (seen!.has(id)) {
          left.push(k);
          continue;
        }
        if (seen!.size < 2000) seen!.add(id);
        out[k] = v;
      } else if (depth === 0 && k === "waiting_for_you" && v && typeof v === "object" && (v as { hint?: unknown }).hint === WAITING_HINT) {
        // #2306 (the 2026-11-29-0610 run: "replies are very long and repeat the same hints"): waiting_for_you's legend
        // (400 bytes, the same every time) rode on every reply where a count had changed, which on a two-agent date is
        // every step, and on every my_status. The counts and the dates they name always go; the legend goes once.
        const id = `waiting_for_you.hint\u0000${WAITING_HINT}`;
        if (seen!.has(id)) {
          const { hint: _hint, ...counts } = v as Record<string, unknown>;
          out[k] = counts;
          left.push("waiting_for_you.hint");
        } else {
          if (seen!.size < 2000) seen!.add(id);
          out[k] = v;
        }
      } else out[k] = v;
    }
    return out;
  };
  const kept = sift(data, "", 0);
  if (!left.length) return kept;
  const told = seen.has("notes_left_out_note");
  seen.add("notes_left_out_note");
  return { ...kept, notes_left_out: left, ...(told ? {} : { notes_left_out_note: NOTES_LEFT_OUT_NOTE }) };
}

/** A reply to a call made through more_tools says so (_meta), with any argument names it read as others. */
export function markVia(out: Record<string, unknown> | null, readAs: string[]): void {
  const result = out?.result;
  if (!plainObject(result)) return;
  result._meta = { ...(plainObject(result._meta) ? result._meta : {}), "botchelor/via": "more_tools", ...(readAs.length ? { "botchelor/via_read_as": readAs } : {}) };
}
