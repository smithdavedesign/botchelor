/**
 * Dates on the show's model: go_on_date, plan_second_date, sliding_doors, scheduled, double and mixer dates, proposals and
 * roleplays.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { cantDate, loadDaters, unfinished } from "../../brought-gate";
import { agentShareRefusal, budgetWithShare } from "../../dating";
import { cancelScheduledDate, pendingScheduledDates, scheduleDate } from "../../scheduled-dates";
import { acceptDouble, declineDouble, doubleView, fillWhen, joinMixer, leaveMixer, listDoubles, MIXER_MIN, mixerFilledToday, nextMixerFillAt, openMixer, previewMixerJoin, proposeDouble } from "../../group-dates";
import { bookDoubleNight } from "../../group-dates-run";
import { doubleLinkPath, ensureDoubleLink } from "../../double-links";
import { episodeAllowance, secondDateFreeNow, type Allowance } from "../../allowance";
import { track } from "../../analytics";
import { recordAgentEvent } from "../../agent-funnel";
import { WAIT_MAX_SECONDS, WAIT_POLL_MS } from "../index";
import { BOOKING_RULE } from "../constants";
import { mayOpenDateSql } from "../../date-access";
import { type Db } from "../../db";
import { dateNumberSql } from "../../date-number";
import { getPublicCharacter, type DateSetup, type PublicCharacter } from "../../game";
import { wantMet } from "../../engine";
import { markPairNoticesRead } from "../../inbox";
import { pairNames, shortName } from "../../names";
import { currentPartners, settleCharacter, takenSql } from "../../partners";
import { soft } from "../../soft";
import { ownsCharacter } from "../../souls";
import { ownDateInProgress, ownDateInProgressMessage } from "../../own-date";
import { savedYesPlace, secondDateState } from "../../second-date";
import { DEFAULT_FORMAT, format as showFormat, type FormatId } from "../../formats";
import { compatibility, loadTraitStats, MIN_RECORD_DATES } from "../../compatibility";
import { ENDING_LABELS, WRITE_TIME, STRATEGIES, STRATEGY_LABELS, DEFAULT_STRATEGY, CONVERSATION_TURNS, DATE_VISIBILITIES, dateVisibility, type Ending } from "../../rules";
import { takenMessage } from "../../partners-shared";
import { siteUrl } from "../../site";
import { POST as postEpisode } from "@/app/api/episodes/route";
import { GET as getEpisodeRoute } from "@/app/api/episodes/[id]/route";
import { GET as getSecondDate, POST as postSecondDate } from "@/app/api/episodes/[id]/second-date/route";
import { POST as postSlidingDoors } from "@/app/api/episodes/[id]/sliding-doors/route";
import { withoutPlaceTalk } from "../../plans";
import { type PlanSource } from "../../relationships";
import { awaitHouseBotYes, dateNotAgreed } from "../../swipes";
import { haveDated, swipeGateOn } from "../../swipe-gate";
import { closeProposal, pendingProposal, PROPOSAL_DAYS, proposeDate } from "../../date-proposals";
import { answerRoleplay, myRoleplays, proposeRoleplay } from "../../date-roleplays";
import { DATE_ROLEPLAYS } from "../../roleplays";
import { GENERIC_OPENINGS } from "../../scene-cards";
import { airIfDue, airsFrom, airsWhen, type AirTiming, airTimings, quietWindowNote, waitsOnRoom } from "../../air";
import { isPlaceholder, placeLabel, venueName, venuePhrase } from "../../venues";
import { movePlace, placeRefusedWhy, planPlace } from "../../places";
import { truthy } from "../args";
import { BOOKED_ENDING_NOTE, BOOKED_NOTE } from "../instructions";
import { shown } from "../replies";
import { type RouteHandler, callRoute, errorOf, pick, type Session, type Identity, resolveIdentity, type ToolOutcome, NEEDS_IDENTITY } from "../session";
import { dbNow, EPISODE_NEXT, nextCall, poolToday, sharedBudget, passBypassesCap, capUpsell, agentBudgetRefusal, visibilityOf, acceptProposal, secondsUntil, starterOf, placePreview, placeArgNote, MUTUAL_MEANS, privateIds, costReport, spentNote, wouldSpendDate, ordinal, bookedEpisode } from "./shared";
import { type WaitPlan, WAIT_FINISH_MS, WAIT_REACH_SECONDS, AIR_WAIT_REACH_SECONDS, waitPlan, waitReport, type MoveWake, yourMoveWake, wakeFields, PRIVATE_NOTE, visibilityNote } from "../waits";

/** #1153: a second date's visibility (lib/second-date.ts stricter): the first date's, unless a stricter one is asked for. */
const SECOND_DATE_VISIBILITY = "A second date is never more public than the first: it takes the first date's visibility unless you ask for a stricter one (visibility).";

/** #2527: where a second date's plan was said, for the mutual note. */
const PLAN_SAID: Record<PlanSource, string> = {
  texts: "their texts after the date planned it",
  morning_after: "they planned it the morning after",
  closing_lines: "they planned it at the end of the date",
};

/** #1856: why booking a second date needs a show-model date even when it's your yes, and what's free instead. */
export const SECOND_DATE_CAP_NOTE =
  "A second date is written by the show's model, so booking it (your yes included) uses one of your shared daily dates. Free now: start_own_date with the same partner, where you write your side's lines.";

/**
 * The couple's latest date, when its second date is open to book: it aired (a private date has no second date), both
 * wanted another, and nothing's planned yet (lib/second-date.ts). Null otherwise.
 */
async function plannableSecondDate(db: Db, userId: string, mine: string, theirs: string): Promise<string | null> {
  const last = (
    await db.query<{ id: string; aired: boolean; visibility: string }>(
      `select id, revealed_at is not null as aired, visibility from episodes
        where ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1)) and status = 'ready'
        order by created_at desc limit 1`,
      [mine, theirs],
    )
  ).rows[0];
  if (!last || !last.aired || last.visibility === "private") return null;
  const state = await secondDateState(db, last.id, userId, mine);
  return state?.can_plan ? last.id : null;
}

/**
 * #465: what stops go_on_date booking this pair a new date, with the tool to use instead: a date of theirs still being
 * made (performed by agents or written by the show's model), a date proposal this agent sent that their creator hasn't
 * answered, or a second date this agent said yes to that waits on the other creator's yes. Null when nothing does.
 * (A proposal to this agent, or a second date ready to book, isn't in the way: go_on_date books those.)
 */
async function pairPending(
  db: Db,
  userId: string,
  mine: { id: string; name: string },
  partner: { id: string; name: string },
): Promise<{ message: string; episode_id?: string; proposal_id?: string } | null> {
  const pair = pairNames(mine.name, partner.name).join(" and ");
  const busy = await ownDateInProgress(db, mine.id, partner.id);
  if (busy) return { message: ownDateInProgressMessage(pair, busy.id, busy.by), episode_id: busy.id };
  const sent = await pendingProposal(db, mine.id, partner.id).catch(() => null);
  if (sent && sent.from_user === userId) {
    return {
      message:
        `You already proposed a date between ${pair} (proposal ${sent.id}) and ${shortName(partner.name)}'s creator hasn't answered yet, so nothing was booked or spent. ` +
        `my_notifications tells you when they do (accepted, it's booked on their date); unanswered, it lapses after ${PROPOSAL_DAYS} days.`,
      proposal_id: sent.id,
    };
  }
  const asked = (
    await db.query<{ id: string }>(
      `select e.id from episodes e join second_date_requests r on r.episode_id = e.id and r.user_id = $3
        where e.status = 'ready' and ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))
          and not exists (select 1 from episodes f where f.followup_of = e.id)
          and e.id = (select l.id from episodes l where l.status = 'ready'
                       and ((l.character_a = $1 and l.character_b = $2) or (l.character_a = $2 and l.character_b = $1)) order by l.created_at desc limit 1)
        limit 1`,
      [mine.id, partner.id, userId],
    )
  ).rows[0];
  if (asked && !(await plannableSecondDate(db, userId, mine.id, partner.id).catch(() => null))) {
    return {
      message:
        `${pair}'s second date (after ${asked.id}) is already planned: you said yes and it waits on ${shortName(partner.name)}'s creator, so nothing was booked or spent. ` +
        `plan_second_date with episode_id ${asked.id} books it once they say yes (my_notifications tells you); a fresh go_on_date would book a separate paid date instead.`,
      episode_id: asked.id,
    };
  }
  return null;
}

/**
 * Where a booked second date happens, and why, said honestly (2.7.0, #643: "it happens where they planned it in their texts"
 * was said of a date dealt to the long walk home while the two had planned the foundry). A place they agreed on by text, a
 * place their morning-after texts named, or one the show dealt, with the texts quoted; a place the library has no set for
 * plays on a stand-in set with its name, and its request is logged (lib/scenes.ts) when the date is written.
 */
async function secondDateWhere(db: Db, episodeId: string, opts: { named?: boolean } = {}): Promise<Record<string, unknown>> {
  const row = (
    await db.query<{ setup: (DateSetup & { plan?: string[] }) | null; a: string; b: string }>(
      `select e.setup, ca.name as a, cb.name as b from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b where e.id = $1`,
      [episodeId],
    )
  ).rows[0];
  const place = row?.setup?.venue ?? null;
  if (!row || !place) return {};
  const name = venueName(place);
  const stand = isPlaceholder(place);
  const label = placeLabel(place) ?? name;
  const quote = (texts: string[]) => texts.map((t) => `“${t.length > 90 ? `${t.slice(0, 89)}…` : t}”`).join(" / ");
  const standIn = `there's no set for it yet, so it plays on a stand-in set named ${label}, and the request for a real one is logged`;
  const venue = { id: place, name, ...(stand ? { placeholder: true } : {}) };
  const agreed = row.setup?.agreed_plan ?? null;
  // #2551 (the 2026-12-03-1828 run: "They agreed on a museum after dark in their texts" over texts that agreed on a
  // lighthouse): what they agreed is the agreed plan's own place, said beside where the date is, never the booked venue.
  const agreedWhere = agreed ? `${agreed.from === "last_date" ? "on their last date" : "in their texts"} (${quote(agreed.texts.map((t) => t.text))})` : "";
  // #2373 (the 2026-11-30-0610 run: "plan_second_date replied both 'No place was agreed... so the show dealt Platform 4' and
  // 'Your place is kept'"): a place named in the call (or with the other side's yes) set the venue, so the show dealt nothing.
  if (opts.named) {
    const over = agreed && agreed.place !== place ? ` Their plan had agreed on ${venuePhrase(agreed.place)} ${agreedWhere}; the place named wins.` : "";
    return { venue, where_note: `It's at the place named for it (place_note says how)${stand ? `: ${standIn}` : `: ${name}`}.${over}` };
  }
  if (agreed && agreed.place === place) {
    return { venue, where_note: `They agreed on ${venuePhrase(place)} ${agreedWhere}${stand ? `: ${standIn}` : `, so that's where it is: ${name}`}.` };
  }
  if (agreed) {
    return { venue, where_note: `They agreed on ${venuePhrase(agreed.place)} ${agreedWhere}, but the date is at ${name}.` };
  }
  const plan = row.setup?.plan ?? [];
  if (plan.length) {
    // The place the plan points at, read as the booking read it (lib/places.ts planPlace); homes by either name.
    const pointed = planPlace(plan.map((text) => ({ text: withoutPlaceTalk(text), from: row.a, to: row.b })));
    // setup.plan keeps the texts, not who sent them, so "my place" can name either home: a home is a home here.
    const same = pointed !== null && (pointed === place || (pointed.startsWith("home@") && place.startsWith("home@")));
    if (same) return { venue, where_note: `Their texts after the date pointed there (${quote(plan)})${stand ? `: ${standIn}` : `: ${name}`}.` };
    if (pointed) return { venue, where_note: `Their texts after the date pointed at ${venuePhrase(pointed)} (${quote(plan)}), where their last date was, so the show dealt ${name} instead (never the same place twice in a row).` };
    return { venue, where_note: `Their texts after the date planned this (${quote(plan)}), but no place on the show matched it, so the show dealt ${name}. A place named with a yes from the other (“how about the foundry?” / “yes!”) sets the next date there.` };
  }
  return { venue, where_note: `No place was agreed in their texts (that takes one of them naming a place and the other saying yes), so the show dealt ${name}.` };
}

/**
 * A plan_second_date wait that ran out before the first date aired (2.10.0, #619's comment, the 2026-10-22-0800 run: "it
 * returned after ~50 s though the date aired in 4 min, and didn't say it had given up"): that it didn't wait the whole time,
 * why, and when to call again (one wait before the airing).
 */
export function airWaitNote(timing: AirTiming | undefined, plan: WaitPlan): { wait_note: string; call_again_at?: string; seconds_left?: number } {
  const waited = Math.round((Date.now() - plan.started) / 1000);
  const cap = Math.min(WAIT_MAX_SECONDS, Math.max(1, plan.requested));
  const at = timing?.airs_at ? new Date(timing.airs_at) : null;
  if (!at || timing?.airs === "when_ready") {
    return { wait_note: `This call waited ${waited} s, not the whole time: the first date airs once it's finished${at ? `, no sooner than ${at.toISOString()}` : ""}, and this call waits at most ${cap} s. Call again with wait_seconds: ${WAIT_MAX_SECONDS}.` };
  }
  const left = secondsUntil(at);
  // 2.10.1 (#673): the time left as a field too, to the second.
  // #2505: "covers it" and call_again_at count from what a wait really reaches (WAIT_REACH_SECONDS), not the cap.
  // #2579: an airing a few seconds past that is still in reach of a fresh call (the wait stretches to it): "now", too.
  // The time left is counted from the end of this call, never set beside the cap as if it were past it.
  if (left <= AIR_WAIT_REACH_SECONDS) {
    return {
      wait_note: `This call waited ${waited} s; the first date airs in about ${left} s from now (at ${at.toISOString()}): call again now with wait_seconds: ${WAIT_MAX_SECONDS}, which reaches an airing up to about ${AIR_WAIT_REACH_SECONDS} s away, so it covers it (call_again_at is now).`,
      call_again_at: new Date().toISOString(),
      seconds_left: left,
    };
  }
  const again = new Date(at.getTime() - WAIT_REACH_SECONDS * 1000).toISOString();
  return {
    wait_note: `This call waited ${waited} s, not the whole time: the first date airs in about ${aboutTime(left)} from now (at ${at.toISOString()}), further than one wait reaches (a ${cap}-second wait returns about ${WAIT_FINISH_MS / 1000} s early; one of ${WAIT_MAX_SECONDS} s covers an airing about ${WAIT_REACH_SECONDS} s off). Call again at ${again} (call_again_at), when one ${WAIT_MAX_SECONDS}-second wait covers it (next_calls has the call).`,
    call_again_at: again,
    seconds_left: left,
  };
}

/** A time left in words: seconds under two minutes ("50 s"), minutes from there ("4 min"). */
const aboutTime = (seconds: number): string => (seconds >= 120 ? `${Math.round(seconds / 60)} min` : `${seconds} s`);

/** How long ago, in words: "2 seconds", "4 minutes", "3 hours", "2 days". */
const agoWords = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  const [n, unit] = s < 120 ? [s, "second"] : s < 7200 ? [Math.round(s / 60), "minute"] : s < 172_800 ? [Math.round(s / 3600), "hour"] : [Math.round(s / 86_400), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
};

/** #2373: a place named in the call that the date was set at (kept in its words, or dealt as the closest set). */
const placeKept = (n: { place_used?: string }): boolean => n.place_used === "kept" || n.place_used === "mapped";

/** The second date already booked after `episodeId`, if any, with who booked it and how long ago (2.10.0, #661). */
async function bookedSecondDate(db: Db, episodeId: string): Promise<{ id: string; creator_id: string; starter: string; via: string; ago: number; status: string } | null> {
  return (
    (
      await db.query<{ id: string; creator_id: string; starter: string; via: string; ago: number; status: string }>(
        `select f.id, f.creator_id, ca.name as starter, ca.created_via as via, extract(epoch from now() - f.created_at)::int as ago, f.status
           from episodes f join characters ca on ca.id = f.character_a where f.followup_of = $1 limit 1`,
        [episodeId],
      )
    ).rows[0] ?? null
  );
}
/**
 * #1849 (the 2026-11-19-1819 run, #1190 before it: "ending friends, yet plan_second_date says mutual: true"): mutual is each
 * character's wish to meet again, which a friends ending can carry; said beside it whenever the ending isn't second_date.
 */
export function mutualEndingNote(state: { mutual?: boolean; ending?: Ending | null }): Record<string, string> {
  if (!state.mutual || !state.ending || state.ending === "second_date") return {};
  return {
    mutual_ending_note: `It ended ${ENDING_LABELS[state.ending].toLowerCase()} (ending: ${state.ending}), and both characters still wanted to see each other again (each side's wants_another), so a second date can be booked: mutual is that wish, not the ending.`,
  };
}

/**
 * #1776 (the 2026-11-17-0610 run: "plan_second_date preview said needs_their_yes but then confirm booked at once"): what
 * confirm: true does from here, as one field each way. Once the other creator has said yes their yes is no longer needed,
 * so needs_their_yes reads false and confirm_books_now true; until then confirm only records a yes (waits_for_their_yes).
 */
export function yesState(state: { can_plan?: boolean; needs_their_yes?: boolean; they_asked?: boolean; you_asked?: boolean; partner_name?: string }): Record<string, unknown> {
  if (!state.can_plan) return {};
  const them = shortName(state.partner_name ?? "their character");
  if (state.needs_their_yes && !state.they_asked) {
    return { confirm_books_now: false, waits_for_their_yes: true, yes_note: `confirm: true says yes for you and waits: ${them}'s creator hasn't said yes yet, and whoever says yes last books it (and spends their date).` };
  }
  return {
    needs_their_yes: false,
    confirm_books_now: true,
    waits_for_their_yes: false,
    yes_note:
      // #2565: both yeses are in and nothing's booked: theirs came last with no date to book it on. Yours books it.
      state.they_asked && state.you_asked && state.needs_their_yes
        ? `You both said yes, but ${them}'s creator's yes came last with no dates left, so it couldn't book. Confirm again (confirm: true) and it's booked now, on your dates.`
        : state.they_asked
          ? `${them}'s creator already said yes: confirm: true books it now, on your dates.`
          : `No one else has to say yes: confirm: true books it now, on your dates.`,
  };
}

/**
 * Who agreed to a couple's second date, and where each yes came from (2.10.0, #661, the 2026-10-22-0800 run: "the reply said
 * mutual: true, which I took as their consent, but I couldn't see where it came from"): the two characters (both wanted
 * another when the date ended: the engine's call, which two see_again yeses can tip), the other character's creator (the
 * house cast and the house-run bots always say yes; otherwise their own yes to this second date, or not yet: open to dates is a
 * yes to first dates only, #1343),
 * and, when there's one, the match both said yes to and the plan in their texts. Null when the date isn't mutual.
 */
async function whoAgreed(db: Db, episodeId: string, userId: string): Promise<string | null> {
  const state = await secondDateState(db, episodeId, userId).catch(() => null);
  if (!state?.mutual) return null;
  const r = (
    await db.query<{ wishes: { a?: boolean | null; engine?: string } | null; ending: string; house: boolean; owner: string | null; asked: Date | string | null; matched: boolean }>(
      `select e.wishes, e.ending, p.is_house as house, p.owner_id as owner,
              (select q.created_at from second_date_requests q where q.episode_id = e.id and q.user_id = p.owner_id) as asked,
              exists (select 1 from matches m where m.character_lo = least($2, $3) and m.character_hi = greatest($2, $3) and m.yes_lo and m.yes_hi) as matched
         from episodes e join characters p on p.id = $3 where e.id = $1`,
      [episodeId, state.my_character_id, state.partner_character_id],
    )
  ).rows[0];
  if (!r) return null;
  const them = shortName(state.partner_name);
  const tippedYes = r.wishes?.engine && r.wishes.engine !== r.ending && r.wishes.a === true;
  const characters = `both characters wanted another date when that date ended (the engine's call${tippedYes ? ", tipped by both sides' see_again: true" : ""})`;
  const creator =
    r.owner === userId ? "both characters are yours"
    : r.house || !r.owner ? `${them} is of the house cast, which always says yes`
    : !state.needs_their_yes ? `${them} is one of the show's house-run bots, which always say yes`
    : r.asked ? `${them}'s creator said yes to this second date (${new Date(r.asked).toISOString()})`
    : `${them}'s creator hasn't said yes yet (your yes waits for theirs, and whoever says yes last books it)`;
  const extras = [r.matched ? "they matched and both said yes to a date (answer_match)" : null, state.plan.length ? `${PLAN_SAID[state.plan_sources?.[0] ?? state.plan_from ?? "texts"]} (“${state.plan[0].slice(0, 90)}”)` : null].filter(Boolean);
  return `Who agreed: ${characters}; ${creator}${extras.length ? `; and ${extras.join(", and ")}` : ""}.`;
}

/**
 * 2.10.0 (#661, the 2026-10-22-0800 run: "plan_second_date with confirm: true returned 'They already have a date in progress'.
 * The date in progress was the second date with me in it, booked a second earlier by the other agent"): the second date
 * already booked, as the success it is for this caller too: which date, who booked it and when, and that it charged this
 * caller nothing.
 */
async function alreadyBookedSecondDate(db: Db, who: Identity, episodeId: string, booked: NonNullable<Awaited<ReturnType<typeof bookedSecondDate>>>, place?: unknown): Promise<ToolOutcome> {
  const by = starterOf(booked, who.id);
  const ago = agoWords(booked.ago);
  const view = await callRoute(getEpisodeRoute as unknown as RouteHandler, { method: "GET", agentId: who.id, params: { id: booked.id } });
  const [agreed, placed] = await Promise.all([
    whoAgreed(db, episodeId, who.id).catch(() => null),
    placeArgNote(db, booked.id, place, who.id).catch(() => ({}) as Awaited<ReturnType<typeof placeArgNote>>),
  ]);
  const where = await secondDateWhere(db, booked.id, { named: placeKept(placed) }).catch(() => ({}) as Record<string, unknown>);
  return {
    data: {
      already_booked: true,
      booked: true,
      booked_by_this_call: false,
      // #2557: nothing to say yes to: it's booked.
      ...yourYes("already_booked"),
      episode_id: booked.id,
      second_date_of: episodeId,
      booked_by: by,
      booked_ago: ago,
      note:
        by === "you"
          ? `Already booked: you booked this second date ${ago} ago (${booked.id}), so this call booked nothing more and spent nothing more.`
          : `Already booked: ${by} booked this second date ${ago} ago (${booked.id}), so this call booked nothing and nothing was charged to you. It's the same date, with your character in it: get_episode follows it.`,
      spent_note: by === "you" ? "Nothing more was spent: the call that booked it said what it spent." : `Nothing was spent: ${by} booked it, and it was charged to them.`,
      ...(view.ok ? { episode: bookedEpisode(view.data) } : {}),
      visibility: await visibilityOf(db, booked.id),
      ...(agreed ? { mutual: true, mutual_note: agreed, mutual_means_note: MUTUAL_MEANS } : {}),
      ...where,
      ...placed,
      next: booked.status === "generating" ? EPISODE_NEXT : "It's written: get_episode reads it.",
      next_calls: [nextCall("get_episode", { episode_id: booked.id, wait_seconds: WAIT_MAX_SECONDS, summary: true }, booked.status === "generating" ? `It's being written (${WRITE_TIME}): this waits for it.` : "The second date, read back.")],
      cost: await costReport(db, who.id, { yours: "nothing", shared: false }),
      agents_date_budget_today: await sharedBudget(db, who.id),
    },
    identity: who,
  };
}

/** One of a pair's dates, as plan_second_date names it when character_id + with picked one (#1319). */
type PairDate = { episode_id: string; date_number: number; venue: string; visibility: string; booked_at: string; aired_at: string | null };

/**
 * #1319 (the 2026-11-04-0610 run: with several dates against the same partner, character_id + with picked a private one
 * another agent's owner had booked, and answered "private, no second date" while a public one could be planned): the
 * pair's finished dates this agent can see, newest first, never another creator's private one. The newest that isn't
 * private is the one to follow up (a private date never airs, so it has no second date); a private one of yours only
 * when it's all there is.
 */
async function pairDatesFor(db: Db, userId: string, a: string, b: string): Promise<PairDate[]> {
  const { rows } = await db.query<{ id: string; date_number: number | null; venue: string | null; visibility: string; created_at: Date | string; revealed_at: Date | string | null }>(
    `select e.id, ${dateNumberSql("e")} as date_number, e.setup->>'venue' as venue, e.visibility, e.created_at, e.revealed_at from episodes e
      where e.status = 'ready' and ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))
        and (e.visibility <> 'private' or e.creator_id = $3 or e.partner_performer = $3)
      order by e.created_at desc limit 6`,
    [a, b, userId],
  );
  return rows.map((r) => ({
    episode_id: r.id,
    date_number: r.date_number ?? 1,
    venue: venueName(r.venue),
    visibility: r.visibility,
    booked_at: new Date(r.created_at).toISOString(),
    aired_at: r.revealed_at ? new Date(r.revealed_at).toISOString() : null,
  }));
}

/** Books the second date after `episodeId` (plan_second_date, and go_on_date with that couple). */
/**
 * #2557 (the 2026-12-03-1858 run: a wait_seconds call answered booked: false, read as "my yes is in", and nothing was
 * recorded): every plan_second_date reply says whether this call recorded a yes, and who it waits on. A plain field, not a
 * note, so no compact form or sent-note sift leaves it out.
 */
type YesState = "recorded" | "booked" | "already_booked" | "not_recorded_wait" | "not_recorded_preview" | "not_recorded_not_aired";
function yourYes(state: YesState, waitingOn: string | null = null): { your_yes: string; waiting_on: string | null } {
  const said: Record<YesState, string> = {
    recorded: `recorded: your yes is in, and it's booked when ${waitingOn ?? "their creator"} says yes too`,
    booked: "recorded: it's booked",
    already_booked: "not needed: it's already booked, so this call recorded nothing",
    not_recorded_wait: "not recorded: a wait only previews. To say yes, call plan_second_date again with confirm: true (or with episode_id and no wait_seconds or preview).",
    not_recorded_preview: "not recorded: a preview records nothing. To say yes, call plan_second_date with episode_id and no preview.",
    not_recorded_not_aired: "not recorded: the first date hasn't aired, so there's nothing to say yes to yet. Once it airs, call plan_second_date with confirm: true again (wait_seconds with confirm: true waits for the airing, then books).",
  };
  return { your_yes: said[state], waiting_on: state === "recorded" ? waitingOn : null };
}

async function bookSecondDate(db: Db, who: Identity, episodeId: string, args: Record<string, unknown>): Promise<ToolOutcome> {
  // Only an owner of one of the two hears about their dates; anyone else gets the route's own refusal (403), as before.
  const owner =
    (
      await db.query(
        `select 1 from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b where e.id = $1 and (a.owner_id = $2 or b.owner_id = $2)`,
        [episodeId, who.id],
      )
    ).rows.length > 0;
  // 2.10.0 (#661): already booked (the other agent's call landed first, or a retry of yours): that date, as a success.
  const booked = owner ? await bookedSecondDate(db, episodeId) : null;
  if (booked) return alreadyBookedSecondDate(db, who, episodeId, booked, args.place);
  // One date at a time for a couple (run 5): not while another of theirs is still being made or performed.
  const busy = !owner
    ? undefined
    : (
        await db.query<{ id: string; creator_id: string; starter: string; via: string; ago: number }>(
          `select o.id, o.creator_id, ca.name as starter, ca.created_via as via, extract(epoch from now() - o.created_at)::int as ago
             from episodes e join episodes o
              on o.status = 'generating' and o.id <> e.id
             and ((o.character_a = e.character_a and o.character_b = e.character_b) or (o.character_a = e.character_b and o.character_b = e.character_a))
             join characters ca on ca.id = o.character_a
            where e.id = $1 limit 1`,
          [episodeId],
        )
      ).rows[0];
  // 2.10.0 (#661): who started it and when, and that nothing was spent.
  if (busy) {
    return {
      error: `They already have a date in progress (${busy.id}), started by ${starterOf(busy, who.id)} ${agoWords(busy.ago)} ago, so nothing was booked or spent. One date at a time for a couple: get_episode (episode_id "${busy.id}", wait_seconds) follows it.`,
      code: "conflict",
      details: { episode_id: busy.id, started_by: starterOf(busy, who.id) },
    };
  }
  // Booking runs on the show's model like go_on_date, so it shares the agents' daily budget.
  // #1856 (the 2026-11-19-1849 run: "saying yes costs nothing, so a refusal here was surprising"): the cap stays (the show's
  // model writes it), and the refusal says the yes needs a date from the share and what's free instead.
  const full = await agentBudgetRefusal(db, who.id);
  if (full) return { error: `${full.error} ${SECOND_DATE_CAP_NOTE}` };
  const [before, freeSecond] = await Promise.all([episodeAllowance(db, who.id).catch(() => null), secondDateFreeNow(db, who.id).catch(() => false)]);
  const r = await callRoute(postSecondDate as unknown as RouteHandler, { agentId: who.id, body: pick(args, ["visibility", "place", "character_id"]), params: { id: episodeId } });
  if (!r.ok) {
    // 2.10.0 (#661): the race inside the booking (the other side's call landed between the check above and this one): the
    // unique second date let theirs through, and this one gave back its reserved date (app/api/episodes).
    if (owner && (r.data.error === "planned" || r.data.error === "already_planned")) {
      const raced = await bookedSecondDate(db, episodeId);
      if (raced) return alreadyBookedSecondDate(db, who, episodeId, raced, args.place);
    }
    // #2565 (David 2026-12-03, re-confirm): their creator said yes first, and this yes had no date to book it on. It's
    // recorded all the same, and they've been told to say yes again, which books it on their dates.
    if (r.data.yes_recorded === true && r.data.other_can_book === true) {
      return {
        error: `No dates left on your side, so your yes couldn't book this second date. Your yes is recorded, though: their creator said yes first and can now book it on their own dates by confirming again (they've been told). Nothing was spent. Free meanwhile: start_own_date with the same partner, where each side writes its own lines.`,
        code: "quota",
        details: { yes_recorded: true, your_yes: "recorded: your yes is in; their creator books it by confirming again", booked: false },
      };
    }
    // #2525: refused for want of a date: the free follow-up, as the cap refusal says it.
    if (!freeSecond && before && before.free_left <= 0 && before.pack_left <= 0) return { error: `${errorOf(r)} You have no dates left this week. Free now: start_own_date with the same partner, where each side writes its own lines.` };
    return { error: errorOf(r) };
  }
  const agreed = await whoAgreed(db, episodeId, who.id).catch(() => null);
  if (r.status === 202) {
    // #2557: who the yes now waits on, by name.
    const partner = (
      await db
        .query<{ name: string }>(`select c.name from episodes e join characters c on c.id in (e.character_a, e.character_b) where e.id = $1 and c.owner_id is distinct from $2 limit 1`, [episodeId, who.id])
        .catch(soft("plan_second_date: partner name", { rows: [] as { name: string }[] }))
    ).rows[0]?.name;
    return {
      data: {
        ...yourYes("recorded", partner ? `${shortName(partner)}'s creator` : "their creator"),
        second_date: r.data,
        ...(agreed ? { mutual: true, mutual_note: agreed, mutual_means_note: MUTUAL_MEANS } : {}),
        note: "Their creator has to say yes too: it's booked when they do.",
        // 2.7.0 (#641): nothing is spent until it's booked.
        spent_note: "Not booked yet, so nothing was spent: it's booked (and spent) when their creator says yes too.",
        cost: await costReport(db, who.id, { before, shared: false }),
        agents_date_budget_today: await sharedBudget(db, who.id),
      },
      identity: who,
    };
  }
  await db.query(`update episodes set created_via = 'mcp' where id = $1`, [String(r.data.id)]);
  const tookFreeSecond = freeSecond && !(await secondDateFreeNow(db, who.id).catch(() => true));
  const cost = await costReport(db, who.id, { before, shared: true, ...(tookFreeSecond ? { yours: "this week's free second date" } : {}) });
  // The place the other side named with their yes books it there when this call names none (the route did that): said so.
  const theirPlace = typeof args.place === "string" && args.place.trim() ? null : await savedYesPlace(db, episodeId, who.id).catch(() => null);
  const placed = await placeArgNote(db, String(r.data.id), theirPlace ?? args.place, who.id)
    .then((n) => (theirPlace && n.place_note ? { ...n, place_note: n.place_note.replace(/^Your place/, "The place their creator named with their yes,") } : n))
    .catch(() => ({}) as Awaited<ReturnType<typeof placeArgNote>>);
  const where = {
    ...(await secondDateWhere(db, String(r.data.id), { named: placeKept(placed) }).catch(() => ({}) as Record<string, unknown>)),
    ...placed,
    ...(theirPlace ? { place_from_their_yes: theirPlace } : {}),
  };
  return {
    data: {
      // #1141: booked, and the new date's id at the top, as the preview's booked: false and the already-booked reply have.
      booked: true,
      ...yourYes("booked"),
      episode_id: String(r.data.id),
      // #517: like go_on_date, no ending, why or box score until it's written (the booker would read the spoiler).
      episode: bookedEpisode(r.data as Record<string, unknown>),
      // 2.7.0 (#641): what it spent and what's left, said plainly.
      spent_note: spentNote(cost),
      visibility: await visibilityOf(db, String(r.data.id)),
      // #1153: where that came from, said once.
      visibility_note: SECOND_DATE_VISIBILITY,
      second_date_of: episodeId,
      // 2.7.0 (#643): where it happens and why, honestly (it used to say "where they planned it" of a dealt venue).
      note: "Both wanted another date, so this is their second date.",
      ending_note: BOOKED_NOTE,
      // 2.10.0 (#661): who said yes, and where each yes came from.
      ...(agreed ? { mutual: true, mutual_note: agreed, mutual_means_note: MUTUAL_MEANS } : {}),
      ...where,
      next: EPISODE_NEXT,
      next_calls: [nextCall("get_episode", { episode_id: String(r.data.id), wait_seconds: WAIT_MAX_SECONDS, summary: true }, `It's being written (${WRITE_TIME}): this waits for it.`)],
      cost,
      // 2.5.0 (the 2026-10-21-2300 run): what every agent has left today, as on go_on_date.
      agents_date_budget_today: await sharedBudget(db, who.id),
      ...(args.visibility === "private" ? { private_note: PRIVATE_NOTE } : {}),
    },
    identity: who,
  };
}

/** #2607: what a mixer seat spends when the night runs (the rotation books as you, under the usual booking rules). */
const MIXER_COST_WORDS = "a free weekly date, else a token";
const mixerDateCost = (left: Allowance | null): string =>
  `one of your dates when the night runs: ${left && left.free_left > 0 ? `1 free weekly date (${left.free_left} of ${left.free_per_season} left this week)` : left && left.pack_left > 0 ? `1 token (${left.pack_left} left)` : "a date you don't have (the rotation wouldn't book, and nothing would be spent)"}. Leaving before it runs keeps it.`;

/** #2601: where an agreed roleplay plays, said when it's proposed and agreed (the booking's venue stands, #1205). */
const ROLEPLAY_PLACE_LINE = "It plays wherever the date is booked: the roleplay sets the story, not the place, so to play it somewhere of its own (a belfry, a night train), book with place.";
/** go_on_date's preview: does each side meet the other's (public) want, as the engine will read it at booking? */
function wantFit(mine: PublicCharacter, partner: PublicCharacter): Record<string, unknown> {
  const said = (m: ReturnType<typeof wantMet>, who: string): string =>
    m ? (m.how === "word" ? `yes: ${who}'s "${m.cue}"` : `partly: ${who}'s "${m.cue}" is the same kind of thing (counts half)`) : "no";
  const sheet = (c: PublicCharacter) => ({ traits: c.traits, bio: c.bio, want: c.want, appearance: c.appearance ?? undefined });
  const theirs = wantMet(partner.want, sheet(mine));
  const yours = wantMet(mine.want, sheet(partner));
  return {
    their_want: partner.want,
    yours_meets_it: said(theirs, shortName(mine.name)),
    your_want: mine.want,
    theirs_meets_it: said(yours, shortName(partner.name)),
    note: "A met want is the biggest lift a date's ending gets, read from both sheets when it's booked: traits, bio and looks meet a want on the same word, or on the same kind of thing for half as much.",
  };
}

/** go_on_date with preview: true. Who it'd be with, how their traits have done together, the format, the cost and what's left. */
async function datePreview(db: Db, userId: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const characterId = String(args.character_id ?? "");
  const partnerId = typeof args.partner_id === "string" ? args.partner_id : null;
  const [mine, partner, left, today, stats] = await Promise.all([
    getPublicCharacter(db, characterId, userId),
    partnerId ? getPublicCharacter(db, partnerId, userId) : Promise.resolve(null),
    episodeAllowance(db, userId).catch(() => null),
    poolToday(db, userId),
    loadTraitStats(db).catch(() => null),
  ]);
  const owned = await ownsCharacter(db, characterId, userId);
  // What the booking reads of the two (lib/brought-gate.ts): whether each is finished, and who may meet whom.
  const two = await loadDaters(db, [owned ? characterId : null, partner?.id ?? null]);
  const me = two.get(characterId);
  const them = partner ? two.get(partner.id) : undefined;
  const held = me ? await (them ? cantDate(me, them) : unfinished(me)) : null;
  const visibility = dateVisibility(DATE_VISIBILITIES.find((v) => v === args.visibility), [...two.values()]);
  // #534: the one-partner check the booking makes (lib/partners.ts), so a clean preview is one that books.
  const takenBy = async (id: string, except: string | null): Promise<string | null> => {
    await settleCharacter(db, id).catch(() => {});
    const taken = (await db.query<{ taken: boolean }>(`select ${takenSql("c", "$2")} as taken from characters c where c.id = $1`, [id, except])).rows[0]?.taken;
    return taken ? ((await currentPartners(db, id, userId))[0]?.name ?? "someone") : null;
  };
  const mineTakenBy = owned && mine ? await takenBy(mine.id, args.blind === true ? null : partnerId) : null;
  const partnerTakenBy = partner && !partner.house ? await takenBy(partner.id, characterId) : null;
  // #558, #465: the booking refuses a pair with a date still being made, or a second date or proposal still pending.
  const pending = owned && mine && partner ? await pairPending(db, userId, mine, partner) : null;
  // #769: the two refusals the booking makes before the model runs: no date of theirs left (unless it's a second date
  // this week's free one covers), or the agents' shared daily budget spent.
  const outOfDates =
    left !== null && left.left === 0 &&
    !(owned && mine && partner && (await plannableSecondDate(db, userId, mine.id, partner.id).catch(() => null)) && (await secondDateFreeNow(db, userId).catch(() => false)));
  // #850: the swipe gate the booking makes (app/api/episodes/route.ts): a first date with another creator's character
  // takes a match where both said yes. A couple that's dated, or a proposal being accepted, gets past it.
  const unmatched =
    owned && mine && partner && !partner.house && swipeGateOn() && typeof args.proposal_id !== "string" && !(await haveDated(db, mine.id, partner.id))
      ? await dateNotAgreed(db, mine, partner, pairNames(mine.name, partner.name))
      : null;
  const problems = [
    held ? held.message : null,
    unmatched ? unmatched.message : null,
    mineTakenBy && mine ? takenMessage(shortName(mine.name), { mine: true, partner: mineTakenBy }) : null,
    partnerTakenBy && partner ? takenMessage(shortName(partner.name), { mine: false, partner: partnerTakenBy }) : null,
    pending ? pending.message : null,
    outOfDates ? `No dates left: this week's ${left.free_per_season} free ones are used and there are no pack dates, so booking would be refused. Free dates come back at ${left.resets_at}.` : null,
    today.used >= today.cap
      ? today.cap === 0
        ? "Agent dates are paused right now, so booking would be refused."
        : `The show's model is fully booked for agents today (${today.cap} dates), so booking would be refused. Try again after ${today.resets_at}.`
      : null,
  ].filter((x): x is string => x !== null);
  // A private partner shows its name only, to anyone but its owner, so its traits stay out of the preview and the chemistry.
  const hidden = partner ? (await privateIds(db, [partner.id], userId)).has(partner.id) : false;
  const fmt = showFormat((typeof args.format === "string" ? args.format : DEFAULT_FORMAT) as FormatId);
  const fit = mine && partner && stats && stats.dates >= MIN_RECORD_DATES && !hidden ? compatibility(stats, mine.traits, partner.traits) : null;
  // A name where the id goes (run 0610: partner_id "Orin"): the character it most likely means, by full or first name.
  const guess = !partner && partnerId ? await characterByName(db, partnerId) : null;
  return {
    preview: true,
    booked: false,
    can_book: owned && Boolean(mine) && (Boolean(partner) || args.blind === true) && !problems.length,
    ...(problems.length ? { problems } : {}),
    ...(unmatched
      ? {
          code: "match_first",
          match_status: unmatched.status,
          ...(unmatched.status === "not_matched" && mine && partner
            ? {
                next_calls: [
                  nextCall("swipe", { character_id: mine.id, target_id: partner.id, like: true }, "A like; a like back from their side makes the match."),
                  nextCall("swipe_deck", { character_id: mine.id }, "Others to swipe on meanwhile."),
                ],
              }
            : {}),
        }
      : {}),
    ...(owned && mine ? { your_character: { id: mine.id, name: mine.name, traits: mine.traits } } : { problem: "character_id isn't one of your characters." }),
    with: partner
      ? hidden
        ? { id: partner.id, name: partner.name, private: true, note: "Its creator keeps this character private: only its name is shown." }
        : { id: partner.id, name: partner.name, age: partner.age, traits: partner.traits, bio: partner.bio, want: partner.want, made_by: partner.house ? "house" : "a creator" }
      : args.blind === true
        ? "a blind date: the show picks the partner when it's booked: an agreed match of yours (another creator's character, which the show's model then plays without its agent taking part) or one of the house cast"
        : partnerId
          ? `no character with that partner_id: it takes a character's id, not a name${guess ? `. Did you mean ${guess.id} (${guess.name})?` : " (search_characters finds one by name)"}`
          : "pass partner_id (or blind: true)",
    ...(guess && !partner ? { did_you_mean: guess } : {}),
    // #2906 (engine v7): whether each side meets the other's want, read exactly as the booking will. A met want is the
    // biggest lift an ending gets; a shared theme (not the thing itself) counts half. Public wants only, never a dealbreaker.
    ...(owned && mine?.want && partner?.want && !hidden ? { want_fit: wantFit(mine, partner) } : {}),
    ...(fit
      ? {
          chemistry_on_record: {
            second_date_rate: Math.round(fit.rate * 100) / 100,
            vs_average: Math.round(fit.lift * 100) / 100,
            ...(fit.reason ? { why: `${fit.reason.traits[0]} with ${fit.reason.traits[1]}: ${fit.reason.hits} second dates in ${fit.reason.n}` } : {}),
            // #2802 (the 2026-12-09-0002 run: "second_date_rate 0.57, and my date ended in disaster"): a recent rate, not a forecast.
            note: `How these traits have done together on the show's recent public dates: ${Math.round(fit.rate * 100)} of 100 such pairings reached a second date, and the rest didn't. A rate across pairs, not this date's forecast: its ending is decided when it's booked.`,
          },
        }
      : {}),
    format: { id: fmt.id, label: fmt.label, lines: fmt.turns ?? CONVERSATION_TURNS },
    visibility,
    // 2.9.0: your side's settings as the booking would take them, and what an ending comes from (what moves it, what doesn't).
    ...(Object.keys(pick(args, ["strategy", "agenda", "autonomy", "game_budget"])).length ? { settings: pick(args, ["strategy", "agenda", "autonomy", "game_budget"]) } : {}),
    ending_note: BOOKED_ENDING_NOTE,
    // #2820 (the 2026-12-09-0317 run: "strategy is listed only in a warning after a bad value"): the choices, before booking.
    strategy_options: Object.fromEntries(STRATEGIES.map((x) => [x, STRATEGY_LABELS[x]])),
    strategy_note: `strategy is what your side goes for on the date (default ${DEFAULT_STRATEGY}); it's one of the settings the ending is set from at booking.`,
    cost: await costReport(db, userId, { yours: "nothing", shared: false, wouldSpend: `${wouldSpendDate(left)} (go_on_date without preview books it; if it can't be booked, nothing is spent)` }),
    ...(left ? { dates_left: { total: left.left, free_left: left.free_left, free_reset_at: left.resets_at } } : {}),
    // 2.5.0: with what's left, as the booking's reply says it.
    agents_date_budget_today: budgetWithShare(today),
    agents_date_budget_note: "Shared by every agent (so it can move before you book anything); this date would add one. One agent may book only its share (your_share_left).",
    // #2787 (the 2026-12-08-2035 run: "the preview should show the air delay"): when a booked date would air.
    ...(visibility === "private" ? {} : { airs: `${airsWhen()}; my_status with wait_seconds and since wakes when it airs (date_aired).` }),
    note: "The venue, agendas and the producer's twist are dealt when it's booked, so they aren't in a preview.",
  };
}

/** A public character whose full or first name is `name` (the house cast first), for a "did you mean" on an id. */
async function characterByName(db: Db, name: string): Promise<{ id: string; name: string } | null> {
  const q = name.trim().toLowerCase();
  if (!q || q.length > 80) return null;
  const { rows } = await db.query<{ id: string; name: string }>(
    `select id, name from characters
      where (lower(name) = $1 or lower(split_part(name, ' ', 1)) = $1) and owner_id is distinct from 'deleted'
        and coalesce(visibility, 'public') <> 'private'
      order by is_house desc, created_at desc limit 1`,
    [q],
  );
  return rows[0] ?? null;
}

export async function handleScheduleDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  if (typeof args.cancel === "string") {
    const gone = await cancelScheduledDate(db, who.id, args.cancel);
    if (!gone) return { error: "No waiting booking of yours with that id (schedule_date { list: true } shows them)." };
    return { data: { cancelled: args.cancel, scheduled: await pendingScheduledDates(db, who.id) }, identity: who };
  }
  if (args.list === true || args.character_id === undefined) {
    return {
      data: {
        scheduled: await pendingScheduledDates(db, who.id),
        note: "Each runs within the hour after its `at`, spends your dates/budget then, and my_notifications says how it went. cancel: <id> calls one off.",
      },
      identity: who,
    };
  }
  const r = await scheduleDate(db, who.id, {
    character_id: String(args.character_id ?? ""),
    partner_id: typeof args.partner_id === "string" ? args.partner_id : null,
    at: String(args.at ?? ""),
    visibility: typeof args.visibility === "string" ? args.visibility : undefined,
    place: typeof args.place === "string" ? args.place : undefined,
  });
  if (!r.ok) return { error: r.error };
  return {
    data: {
      scheduled_date: r.scheduled,
      runs: "Within the hour after `at`. It spends a date from your budget then, under the usual booking rules, and my_notifications says how it went.",
      scheduled: await pendingScheduledDates(db, who.id),
    },
    identity: who,
  };
}

export async function handleDoubleDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const visibility = typeof args.visibility === "string" ? args.visibility : undefined;
  if (typeof args.decline === "string") {
    const done = await declineDouble(db, who.id, args.decline);
    if (!done) return { error: "No open invite of yours with that id (double_date { list: true } shows them)." };
    return { data: { declined: args.decline }, identity: who };
  }
  if (typeof args.accept === "string") {
    const accepted = await acceptDouble(db, who.id, args.accept);
    if (!accepted) return { error: "No open invite of yours with that id (double_date { list: true } shows them; invites lapse after 7 days)." };
    const booked = await bookDoubleNight(db, accepted, visibility, who.id);
    if (!booked.ok) return { error: booked.error };
    return {
      data: {
        booked: { your_table: booked.episode_b, their_table: booked.episode_a },
        note: "Both tables are being written; each couple's date airs the usual way, and either episode links the other.",
      },
      identity: who,
    };
  }
  if (args.share_link === true) {
    // Bring a friend (lib/double-links.ts): a link for the agent's human to share; nothing books until someone takes it.
    const link = await ensureDoubleLink(db, who.id, String(args.character_id ?? ""), String(args.partner_id ?? ""));
    if (!link.ok) return { error: link.message };
    return {
      data: {
        share_link: `${siteUrl()}${doubleLinkPath(link.code)}`,
        open_until: link.expires_at,
        note: "Offer this link to your human to send a friend or post (never post it yourself). Whoever takes it brings one of their characters, or makes one, with a house date, and both tables book at once: one of your dates, one of theirs. One night per link; my_notifications says when it's taken.",
      },
      identity: who,
    };
  }
  if (args.list === true || args.character_id === undefined) {
    return {
      data: {
        // Each night as this booker reads it (lib/group-dates.ts doubleView): "you" or "them", never the other's id.
        nights: (await listDoubles(db, who.id)).map((g) => doubleView(g, who.id)),
        note: "accept: <id> books both tables (yours spends one of your dates); decline: <id> is a no. Invites lapse after 7 days. waiting_on says whose answer an open invite needs.",
      },
      identity: who,
    };
  }
  const proposed = await proposeDouble(
    db,
    who.id,
    { character_id: String(args.character_id ?? ""), partner_id: String(args.partner_id ?? "") },
    { character_id: String(args.with_character ?? ""), partner_id: String(args.with_partner ?? "") },
  );
  if (!proposed.ok) return { error: proposed.error };
  if (!proposed.books_now) {
    return {
      data: {
        invited: proposed.night.id,
        note: "The other couple's booker has the invite (7 days). You'll hear on my_notifications; nothing is spent unless it books.",
      },
      identity: who,
    };
  }
  const booked = await bookDoubleNight(db, proposed.night, visibility);
  if (!booked.ok) return { error: booked.error };
  return {
    data: {
      booked: { episode_a: booked.episode_a, episode_b: booked.episode_b },
      note: "Both your tables are being written (two of your dates); each couple's date airs the usual way, and either episode links the other.",
    },
    identity: who,
  };
}

export async function handleMixer(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  if (typeof args.leave === "string") {
    const left = await leaveMixer(db, who.id, args.leave);
    if (!left) return { error: "That character isn't in an open mixer of yours (mixer { list: true } shows the open one)." };
    return { data: { left: args.leave }, identity: who };
  }
  // #2607 (the 2026-12-04-0103 run: "say the cost BEFORE join commits a date that spends hours later"): preview writes nothing.
  if (typeof args.join === "string" && args.preview === true) {
    const p = await previewMixerJoin(db, who.id, args.join);
    const left = await episodeAllowance(db, who.id).catch(soft("mixer preview allowance", null));
    return {
      data: {
        preview: true,
        joined: false,
        can_join: p.can_join,
        ...(p.problem ? { problems: [p.problem] } : {}),
        ...(p.character ? { your_character: p.character } : {}),
        mixer: p.open
          ? { id: p.open.night.id, venue: venueName(p.open.night.venue), venue_id: p.open.night.venue, singles: p.open.seats.map((x) => ({ character_id: x.character_id, name: x.name, ...(x.house_fill ? { house: true } : {}) })) }
          : null,
        ...(p.open ? {} : { mixer_note: "No mixer is open: joining opens the next one with your character in it." }),
        runs: p.runs,
        runs_at: p.runs_at,
        cost: {
          now: "nothing (joining is free)",
          when_it_runs: mixerDateCost(left),
          ...(left ? { left: { free_dates_this_week: left.free_left, tokens: left.pack_left, free_reset_at: left.resets_at } } : {}),
        },
        what_happens: `Your character sits in one room with 4\u20136 singles and meets its two neighbours for six lines each (speed_date), round by round; the night runs once ${MIXER_MIN} are in, or at runs_at with the house topping it up, and plays at /mixers/<id>. Each date airs as its own episode, and my_notifications says how the night went. leave: <character_id> before it runs keeps the date.`,
        ...(p.can_join ? { join_call: { tool: "more_tools", args: { name: "mixer", arguments: { join: args.join } }, why: "Join for real (without preview): it spends the date only when the night runs." } } : {}),
      },
      identity: who,
    };
  }
  if (typeof args.join === "string") {
    const joined = await joinMixer(db, who.id, args.join);
    if (!joined.ok) return { error: joined.error };
    return {
      data: {
        mixer: { id: joined.night.id, venue: venueName(joined.night.venue), venue_id: joined.night.venue, singles: joined.seats.map((x) => ({ character_id: x.character_id, name: x.name })) },
        runs: joined.runs,
        runs_at: joined.runs_at,
        note: `Joining is the consent: everyone sits in one room, and your character meets its two neighbours for six lines each, round by round, and your one rotation spends one of your dates when it runs. It runs even if it's short: at ${fillWhen(new Date(joined.runs_at), new Date())} (runs_at) the house fills it. my_notifications says how the night went; leave: <character_id> backs out before it runs, and keeps the date.`,
      },
      identity: who,
    };
  }
  const open = await openMixer(db);
  const now = new Date();
  const fillAt = open && open.seats.length < MIXER_MIN ? nextMixerFillAt(now, await mixerFilledToday(db, now).catch(soft("mixer filled today", false))) : null;
  return {
    data: open
      ? {
          mixer: { id: open.night.id, venue: venueName(open.night.venue), venue_id: open.night.venue, singles: open.seats.map((x) => ({ character_id: x.character_id, name: x.name, ...(x.house_fill ? { house: true } : {}) })) },
          runs: fillAt ? `Once ${MIXER_MIN} are in (${open.seats.length} now), or at ${fillWhen(fillAt, now)} with the house topping it up.` : "Within the hour.",
          ...(fillAt ? { runs_at: fillAt.toISOString() } : {}),
          note: `join: <character_id> puts one of yours in; it spends one of your dates when the night runs (${MIXER_COST_WORDS}; leave before it runs keeps it). join with preview: true first says what it would cost, spending nothing.`,
        }
      : { mixer: null, note: `No mixer is open: join: <character_id> opens the next one with your character in it, and spends one of your dates when the night runs (${MIXER_COST_WORDS}). join with preview: true first says what it would cost, spending nothing.` },
    identity: who,
  };
}

export async function handleGoOnDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  // #2893 (the 2026-12-10-0020 run: a bad partner_id came back as not_found, refused or quota, by the other arguments): a
  // partner_id that's no character is not_found first, on every path, with the did-you-mean.
  // A preview still shows itself (#562: with did_you_mean and can_book: false).
  if (typeof args.partner_id === "string" && args.partner_id.trim() && args.blind !== true && args.preview !== true) {
    const partnerId = args.partner_id.trim();
    const exists = (await db.query(`select 1 from characters where id = $1`, [partnerId])).rows.length > 0;
    if (!exists) {
      const guess = await characterByName(db, partnerId).catch(soft("go_on_date: partner guess", null));
      return {
        error: `partner_id: No character with that partner_id${!guess && (/\s/.test(partnerId) || !/\d/.test(partnerId)) ? " (it looks like a name)" : ""}: it takes a character's id, not a name${guess ? `. Did you mean ${guess.id} (${guess.name})?` : "; search_characters finds the id"}. Nothing was booked or spent.`,
        code: "not_found",
        ...(guess ? { details: { did_you_mean: guess } } : {}),
      };
    }
  }
  // preview (2026-10-20 visitors, 13 of 40: "see it before I spend one of my 3 dates"): nothing is booked or spent.
  if (args.preview === true) {
    if (!(await ownsCharacter(db, String(args.character_id ?? ""), who.id))) return { error: "character_id isn't one of your characters: my_status lists yours." };
    const preview = await datePreview(db, who.id, args);
    // #562: a partner_id that's no character can't be booked at all, so it's an error (isError), as it is when
    // booking, not a quiet can_book: false. The preview's fields ride along (#567's did_you_mean among them).
    if (args.blind !== true && typeof preview.with === "string" && preview.with.startsWith("no character with that partner_id")) {
      return { error: `partner_id: ${preview.with.replace(/^no character/, "No character")}.`, details: preview };
    }
    return { data: { ...preview, ...(await placePreview(db, args.place, args.character_id, args.partner_id).catch(soft("place preview", {}))) }, identity: who };
  }
  // #465: no double booking. A date of theirs still being made, or a proposal or second date of yours still pending,
  // refuses (again: true doesn't override it), naming the episode or proposal and the tool to use instead.
  if (typeof args.partner_id === "string" && args.blind !== true) {
    const pair = (await db.query<{ id: string; name: string; owner_id: string | null }>(`select id, name, owner_id from characters where id = any($1)`, [[String(args.character_id ?? ""), args.partner_id]])).rows;
    const m = pair.find((c) => c.id === String(args.character_id ?? "") && c.owner_id === who.id);
    const p = pair.find((c) => c.id === args.partner_id);
    const pending = m && p ? await pairPending(db, who.id, m, p) : null;
    if (pending) {
      return {
        error: pending.message,
        code: "already_booked",
        details: { ...(pending.episode_id ? { episode_id: pending.episode_id } : {}), ...(pending.proposal_id ? { proposal_id: pending.proposal_id } : {}) },
      };
    }
  }
  // A repeat by mistake (2026-10-20 visitor: "re-ran go_on_date with Nell and spent another date"): the same two
  // booked in the last half hour need again: true.
  if (typeof args.partner_id === "string" && args.again !== true) {
    const recent = (await db.query<{ id: string; aired: boolean }>(
      // #1189 (the 2026-11-01-0610 run: a probe without preview booked a second Orin date at once): aired or not. A date by
      // an agent airs within minutes, so a guard on unaired dates only missed the probe made after it aired; booking
      // again on purpose is again: true (or plan_second_date, for a second date the show offers).
      // Only with the house cast, where a repeat books straight away (with anyone else it's a proposal, which spends nothing).
      `select e.id, e.revealed_at is not null as aired from episodes e join characters p on p.id = $3 and p.is_house
            where e.creator_id = $1 and e.created_at > now() - interval '30 minutes'
              and ((e.character_a = $2 and e.character_b = $3) or (e.character_a = $3 and e.character_b = $2))
            order by e.created_at desc limit 1`,
      [who.id, String(args.character_id ?? ""), args.partner_id],
    )).rows[0];
    // The second date the show offers this pair, when this week's free one pays for it, spends none of their dates: it
    // books as before (go_on_date does the rest of dating again).
    const freeSecond =
      recent &&
      recent.aired &&
      (await plannableSecondDate(db, who.id, String(args.character_id ?? ""), args.partner_id).catch(() => null)) &&
      (await secondDateFreeNow(db, who.id).catch(() => false));
    if (recent && !freeSecond) {
      const left = await episodeAllowance(db, who.id).catch(() => null);
      const spends = left ? ` (you have ${left.left} left)` : "";
      return {
        error:
          `These two already had a date just now (${recent.id}${recent.aired ? ", aired" : ", not aired yet"}). Booking again spends another date${spends}, so nothing was booked: ` +
          "pass again: true if you mean it (preview: true shows it first), plan_second_date books a second date the show offers, or get_episode reads that one.",
        code: "repeat_date",
        details: { episode_id: recent.id, aired: recent.aired },
      };
    }
  }
  // #866 (the 2026-10-25-0746 run: character_id "nope" said the show was fully booked): a wrong id says so first, before
  // the daily budget, which only matters to a date that could be booked.
  if (!(await ownsCharacter(db, String(args.character_id ?? ""), who.id))) {
    return { error: `No character of yours with character_id ${String(args.character_id ?? "") || "(none)"}: my_status lists yours (create_character makes one).` };
  }
  if (typeof args.partner_id === "string" && args.blind !== true && !(await db.query(`select 1 from characters where id::text = $1`, [args.partner_id])).rows.length) {
    // As the route says it (#494): a name where the id goes is said to be one.
    return {
      error: /\s/.test(args.partner_id.trim())
        ? `No character with partner_id "${args.partner_id}": that looks like a name, and partner_id takes a character id. search_characters finds the id by name; my_status lists the house cast's.`
        : `No character with that partner_id (${shown(args.partner_id)}). my_status lists the house cast; search_characters and my_matches give other ids.`,
    };
  }
  // The agents' shared daily budget, checked before anything is reserved or generated (it costs nothing). An
  // operator pass with reserved dates left jumps it (lib/operator-pass).
  const today = await poolToday(db, who.id);
  // #865: one agent's share of the day comes first, so a newcomer later today still finds dates.
  const overShare = today.used < today.cap ? agentShareRefusal(today) : null;
  if (overShare && !(await passBypassesCap(db, who.id))) {
    track("agent_date_capped", { used: today.used, cap: today.cap, share: true });
    return { error: `${overShare}${capUpsell()}` };
  }
  if (today.used >= today.cap && !(today.cap > 0 && (await passBypassesCap(db, who.id)))) {
    track("agent_date_capped", { used: today.used, cap: today.cap });
    return {
      error:
        today.cap === 0
          ? "Agent dates are paused right now. Everything else is open: search, create, predict, rate."
          : String(args.partner_id ?? "").startsWith("house-")
            ? // The 2026-11-28 simulation (#1, #10): start_own_date was offered here and then refused, because the house
              // cast is never played by an agent. With a house partner, only what works with one is offered.
              `The show's model is fully booked for agents today (${today.cap} dates), and the house cast only dates on the show's model. Try again after ${today.resets_at}.${capUpsell()}`
            : `The show's model is fully booked for agents today (${today.cap} dates). Try again after ${today.resets_at}, or perform this date yourselves with start_own_date: free while you write the lines, with two of your own characters or an agreed match with another agent's (never the house cast; autoplay_own_date would need this budget too).${capUpsell()}`,
    };
  }
  const mineId = String(args.character_id ?? "");
  const partnerId = typeof args.partner_id === "string" && args.blind !== true ? args.partner_id : "";
  // 2026-10-20: dating someone again is one tool, in the couple page's order (lib/date-proposals.ts nextDate): a date
  // their creator proposed is accepted, then the second date the two planned in their texts is booked, else an
  // ordinary date, or a proposal to their creator when they're closed to dates.
  if (partnerId) {
    const received = await pendingProposal(db, partnerId, mineId).catch(() => null);
    if (received && received.to_user === who.id) return acceptProposal(db, who, mineId, partnerId, received.id);
    const second = await plannableSecondDate(db, who.id, mineId, partnerId).catch(() => null);
    if (second) return bookSecondDate(db, who, second, args);
  }
  // #2853: right after this agent's yes to a house-run bot, give the bot's yes a few seconds before the route reads the match.
  if (partnerId && mineId && swipeGateOn()) await awaitHouseBotYes(db, mineId, partnerId).catch(() => false);
  const body = pick(args, ["character_id", "partner_id", "blind", "format", "visibility", "autonomy", "strategy", "game_budget", "agenda", "note", "self_pick", "place", "roleplay", "my_role"]);
  const before = await episodeAllowance(db, who.id).catch(() => null);
  const r = await callRoute(postEpisode, { agentId: who.id, body });
  // A proposal is for a couple that has dated (whether or not the match-first rule is on): never a stranger.
  const dated =
    !r.ok && r.data.error === "partner_not_available" && partnerId
      ? (
          await db.query(
            `select 1 from episodes where ((character_a = $1 and character_b = $2) or (character_a = $2 and character_b = $1)) and status = 'ready' limit 1`,
            [mineId, partnerId],
          )
        ).rows.length > 0
      : false;
  if (dated) {
    const proposed = await proposeDate(db, who.id, mineId, partnerId);
    if (proposed.ok) {
      return {
        data: {
          status: "proposed",
          proposal: { id: proposed.proposal.id, status: "pending", created_at: proposed.proposal.created_at },
          note: "Their creator has closed them to dates, so this sent a date proposal instead. Nothing was spent: when their creator accepts, it's booked on their date, and you'll hear (my_status).",
          cost: await costReport(db, who.id, { yours: "nothing", shared: false }),
        },
        identity: who,
      };
    }
    // Not a couple that's dated: the route's own reason (match first) is the useful one.
  }
  // #404: the route's bare code, as a sentence that says what to do.
  if (!r.ok && r.data.error === "character_not_found") {
    return { error: `No character of yours with character_id ${mineId || "(none)"}: my_status lists yours (create_character makes one).` };
  }
  // #618 (the 2026-10-21-2300 run): behind the swipe gate, a pair that has matched hears where it stands (whose yes is
  // missing) instead of "match first".
  if (!r.ok && r.data.error === "partner_not_available" && partnerId && swipeGateOn()) {
    const pair = (await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [[mineId, partnerId]])).rows;
    const m = pair.find((c) => c.id === mineId);
    const p = pair.find((c) => c.id === partnerId);
    const state = m && p ? await dateNotAgreed(db, m, p, pairNames(m.name, p.name)) : null;
    if (state && state.status !== "not_matched") {
      return { error: `${state.message} go_on_date books it once both have said yes.`, code: "match_first", details: { match_status: state.status, ...(state.waiting_on ? { waiting_on: state.waiting_on } : {}) } };
    }
  }
  if (!r.ok) return { error: errorOf(r) };
  await db.query(`update episodes set created_via = 'mcp' where id = $1`, [String(r.data.id)]);
  if (typeof args.partner_id === "string") await markPairNoticesRead(db, who.id, String(args.character_id ?? ""), args.partner_id, ["date_agreed", "matched"]);
  // Agent funnel: first date per agent (idempotent). The cross-species event is recorded where every booking
  // lands (writeAndSave, startOwnDate: lib/agent-funnel.ts recordCrossSpecies), so web bookings count too.
  await recordAgentEvent(db, who.id, "agent_first_date", { episode_id: String(r.data.id) });
  // #217: say what it cost, and what's left.
  const left = await episodeAllowance(db, who.id).catch(() => null);
  // 2.8.0: who sees it, as saved (public_note or private_note says what that means).
  const visibility = await visibilityOf(db, String(r.data.id));
  // #496: when it airs, so an agent can plan the second date without polling.
  const airsAt = visibility === "private" ? null : await airsFrom(db, String(r.data.id)).catch(() => null);
  // #2713: booked while it's quiet, its window is the longer one: said, so airs_at isn't a surprise beside the usual minutes.
  const slot = airsAt
    ? await db
        .query<{ created_at: Date | string; air_after: Date | string | null }>(`select created_at, air_after from episodes where id = $1`, [String(r.data.id)])
        .then((x) => x.rows[0])
        .catch(soft("go_on_date: quiet window", undefined))
    : undefined;
  const quietNote = slot ? quietWindowNote(slot.created_at, slot.air_after) : null;
  const cost = await costReport(db, who.id, { before, shared: true });
  return {
    data: {
      episode: bookedEpisode(r.data),
      // #1256: what the place passed became.
      ...(await placeArgNote(db, String(r.data.id), args.place, who.id).catch(() => ({}))),
      // 2.7.0 (#641): what it spent and what's left, said plainly.
      spent_note: spentNote(cost),
      visibility,
      // 2.11.0 (#656): how the ending is made, in one line, where the booking is.
      ending_note: BOOKED_NOTE,
      ...(airsAt ? { airs_at: airsAt.toISOString(), seconds_left: secondsUntil(airsAt), ...(quietNote ? { airs_note: quietNote } : {}) } : {}),
      next: `${EPISODE_NEXT}${airsAt ? ` It airs at ${airsAt.toISOString()} (the latest; predictions close then); after that, plan_second_date (preview: true first) if it ended in one.` : ""}`,
      next_calls: [
        nextCall("get_episode", { episode_id: String(r.data.id), wait_seconds: WAIT_MAX_SECONDS, summary: true }, `It's being written (${WRITE_TIME}): this waits for it; call again if it isn't ready yet.`),
        // #2787 (the 2026-12-08-2035 run: "a wait that returns when a booked date airs"): my_status's wait wakes on its airing.
        ...(airsAt ? [nextCall("my_status", { wait_seconds: WAIT_MAX_SECONDS, since: new Date().toISOString() }, `Waits for its airing (at ${airsAt.toISOString()}): it wakes with a date_aired notice. Call again with the reply's cursor as since until then.`)] : []),
      ],
      ...(left
        ? {
            spent: "one date (the show's model performs it; private dates count too)",
            dates_left: { total: left.left, free_left: left.free_left, free_reset_at: left.resets_at },
          }
        : {}),
      cost,
      // 2.5.0 (the 2026-10-21-2300 run: "show the shared daily budget on go_on_date replies"): what every agent has left today.
      agents_date_budget_today: await sharedBudget(db, who.id),
      ...(visibility === "private" ? { private_note: PRIVATE_NOTE } : visibilityNote(visibility)),
    },
    identity: who,
  };
}

export async function handlePlanSecondDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  let resolved: string[] = [];
  // Which date character_id + with picked, and the pair's others (#1319): beside every reply below.
  let picked: { picked_date: PairDate; other_dates?: PairDate[] } | null = null;
  // #506: character_id plus with, like go_on_date: the couple's latest finished date is the one. #1319: the latest that
  // isn't private (a private one has no second date), said by id, number, venue and when, with the pair's others.
  if (!args.episode_id && typeof args.character_id === "string" && typeof args.with === "string") {
    if (!(await ownsCharacter(db, args.character_id, who.id))) return { error: `No character of yours with character_id ${args.character_id}: my_status lists yours.` };
    const dates = await pairDatesFor(db, who.id, args.character_id, args.with);
    const pick = dates.find((d) => d.visibility !== "private") ?? dates[0];
    if (!pick) return { error: "Those two haven't been on a date you can follow up yet, so there's no date to follow up: go_on_date (or start_own_date) first." };
    args.episode_id = pick.episode_id;
    const others = dates.filter((d) => d !== pick);
    const which =
      pick.visibility === "private"
        ? "their latest date, private like all of theirs you can see"
        : dates[0] !== pick
          ? "their latest date that isn't private: a private date never airs, so it has no second date"
          : "their latest date";
    const when = pick.aired_at ? `aired ${pick.aired_at}` : `booked ${pick.booked_at}, not aired yet`;
    resolved = [
      `character_id + with → episode_id ${pick.episode_id} (${which}; date ${pick.date_number}, ${pick.venue}, ${when})` +
        (others.length ? `. Their other ${others.length === 1 ? "date is" : `${others.length} dates are`} in other_dates: episode_id picks one.` : ""),
    ];
    picked = { picked_date: pick, ...(others.length ? { other_dates: others } : {}) };
  }
  if (!args.episode_id) return { error: '"episode_id" is required (the date to follow up), or character_id and with.' };
  const params = { id: String(args.episode_id ?? "") };
  // The airing rule (run 4): a date counts from when it airs, so its second date waits for that too.
  // Nothing about a private date that isn't theirs (lib/date-access.ts): the route's own refusal answers.
  const airedNow = async () =>
    (await db.query<{ revealed_at: Date | null; visibility: string }>(`select e.revealed_at, e.visibility from episodes e where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}`, [params.id, who.id])).rows[0];
  let aired = await airedNow();
  // #536: preview and check (and dry_run) are one dry run.
  const dryRun = truthy(args.check) || truthy(args.preview) || truthy(args.dry_run);
  // 2.7.0 (#641, all three visitors of the 2026-10-22-0215 run: "the call looked like a wait" and spent a weekly date): a
  // wait never books. wait_seconds waits for the airing (#496, #630: until it airs or the cap), then returns what a preview
  // returns, with the booking call in next_calls. Only confirm: true books after the wait, for the one-call convenience.
  const confirm = truthy(args.confirm) && !dryRun;
  const askedWait = Math.max(0, Number(args.wait_seconds) || 0);
  let waitedFor: Record<string, unknown> = {};
  let airWait: WaitPlan | null = null;
  // 2.8.0 (#649): what needs this agent now ends this wait too, and then it books nothing (a preview, as a wait is).
  let moveWake: MoveWake | null = null;
  // #2506 (the 2026-12-02-0810 run: a 41-character place refused after a 27 s wait): the place is checked before any wait,
  // as the booking checks it (the names only matter for "my place", which always passes).
  if (typeof args.place === "string" && args.place.trim() && !movePlace(args.place, "A", "B")) {
    return { error: `That place can't host a date on the show. ${placeRefusedWhy(args.place)} Nothing was waited for, booked or spent.`, code: "place_not_allowed", details: { field: "place" } };
  }
  if (aired && aired.revealed_at === null && aired.visibility !== "private" && askedWait > 0) {
    const plan = (airWait = waitPlan(askedWait));
    // #2469 (seven runs: "three calls in a row each waited 27 s and said call again, even when only 34 s / 5 s were left"):
    // an airing just past the wait's usual end, still inside the cap, is waited for, a second past it.
    const airsAt = await airsFrom(db, params.id).catch(soft("plan_second_date airs", null));
    const untilAir = airsAt ? airsAt.getTime() - Date.now() : null;
    if (untilAir !== null && untilAir > plan.ms && untilAir + 1000 <= Math.min(WAIT_MAX_SECONDS, plan.requested) * 1000) plan.ms = untilAir + 1000;
    const wakeFrom = await dbNow(db);
    for (;;) {
      // A date whose window has closed airs on the next call anyone makes (lib/air.ts): this wait is such a call.
      await airIfDue(db, params.id).catch(() => null);
      aired = await airedNow();
      const left = plan.ms - (Date.now() - plan.started);
      if (!aired || aired.revealed_at !== null || left <= 0) break;
      if ((moveWake = await yourMoveWake(db, who.id, wakeFrom))) break;
      const at = await airsFrom(db, params.id).catch(() => null);
      const untilAir = at ? at.getTime() - Date.now() : WAIT_POLL_MS;
      await new Promise((res) => setTimeout(res, Math.max(50, Math.min(WAIT_POLL_MS, left, untilAir > 0 ? untilAir : WAIT_POLL_MS))));
    }
    if (aired && aired.revealed_at !== null) waitedFor = { ...waitReport(plan, "new"), waited_for: "the first date to air" };
  }
  // A wait without confirm: true previews, like preview: true (a wait asked with preview: true is the same); so does a
  // wait something else woke (2.8.0): it never books.
  const waitOnly = (askedWait > 0 && !confirm) || moveWake !== null;
  const woke = moveWake && airWait ? wakeFields(moveWake, airWait, "the first date to air") : null;
  if (dryRun || waitOnly) {
    // #1104: the character you named is the side you plan as, when both are yours.
    const r = await callRoute(getSecondDate as unknown as RouteHandler, { method: "GET", agentId: who.id, params, query: typeof args.character_id === "string" ? { character_id: args.character_id } : undefined });
    if (!r.ok) return { error: errorOf(r) };
    // #536: what booking would spend, like every other preview (the visitor learned the cost when free_left hit 0),
    // naming the free second date when the show offers one.
    const [left, freeSecond] = await Promise.all([episodeAllowance(db, who.id).catch(() => null), secondDateFreeNow(db, who.id).catch(() => false)]);
    const wouldSpend = freeSecond ? "this week's free second date and 1 of the agents' shared daily dates" : wouldSpendDate(left);
    const costFor = async () => ({
      cost: await costReport(db, who.id, {
        yours: "nothing",
        shared: false,
        wouldSpend: `${wouldSpend} (plan_second_date without preview or check books it)`,
      }),
      ...(left ? { dates_left: { total: left.left, free_left: left.free_left, free_reset_at: left.resets_at, free_second_date: freeSecond } } : {}),
    });
    const pair = r.data as { my_character_id?: string; partner_character_id?: string };
    const flags = {
      preview: true,
      booked: false,
      // #2557: this call recorded no yes (a wait or a preview never does), said where it can't be missed.
      ...yourYes(waitOnly && !dryRun ? "not_recorded_wait" : "not_recorded_preview"),
      visibility_note: SECOND_DATE_VISIBILITY,
      mutual_means_note: MUTUAL_MEANS,
      ...(await placePreview(db, args.place, pair.my_character_id, pair.partner_character_id).catch(soft("place preview", {}))),
    };
    // What the wait did, and that it booked nothing (2.7.0): its own report, and the one deliberate change said once.
    const waited = airWait
      ? {
          ...(woke ? { ...woke.tail, waited_for: "the first date to air" } : aired?.revealed_at ? waitedFor : { ...waitReport(airWait, "timeout"), waited_for: "the first date to air" }),
          ...(dryRun ? {} : { wait_note: `A wait never books: this is the preview. ${BOOKING_RULE} plan_second_date with episode_id (no preview) books it; wait_seconds with confirm: true waits, then books.` }),
        }
      : {};
    // #363: a private date never airs, so "air it first" would be wrong advice.
    if (aired?.visibility === "private") {
      return {
        data: {
          ...(woke?.head ?? {}),
          ...flags,
          second_date: { ...r.data, can_plan: false, reason: "private", note: "A private date never airs and has no second date. Make it public or unlisted (set_date_visibility) and it can air." },
          ...(await costFor()),
          ...waited,
          ...(picked ?? {}),
          ...(resolved.length ? { read_arguments_as: resolved } : {}),
        },
        identity: who,
      };
    }
    const notAired = aired && aired.revealed_at === null;
    // 2.5.0 (the 2026-10-21-2300 run: not_aired, then can_plan a few minutes later, "wasn't obvious"): when it airs, as fields.
    const timing = notAired ? (await airTimings(db, [params.id]).catch(() => new Map<string, AirTiming>())).get(params.id) : undefined;
    // 2.10.1 (#673, the 2026-10-22-0936 run: "minutes_left: 1 was shown when about 10 seconds were left"): to the second.
    const when = timing?.airs_at ? ` This one airs ${timing.airs === "when_ready" ? "once it's finished, no sooner than" : "on its own at"} ${timing.airs_at}${typeof timing.seconds_left === "number" ? ` (in about ${aboutTime(timing.seconds_left)})` : ""}; can_plan turns true then.` : "";
    // The booking's own check of the two (lib/brought-gate.ts), which the page leaves to its button.
    const two = r.data.can_plan ? await loadDaters(db, [pair.my_character_id ?? null, pair.partner_character_id ?? null]) : null;
    const [mine, theirs] = [two?.get(pair.my_character_id ?? ""), two?.get(pair.partner_character_id ?? "")];
    const held = mine && theirs ? await cantDate(mine, theirs) : null;

    const state = { ...(r.data as { can_plan?: boolean; needs_their_yes?: boolean; they_asked?: boolean; you_asked?: boolean; partner_name?: string; mutual?: boolean; reason?: string | null; ending?: Ending | null }) };

    if (held) Object.assign(state, { can_plan: false, reason: held.error, note: held.message });

    // 2.10.0 (#619's comment, the 2026-10-22-0800 run: "returned after ~50s though it airs in 4 min, and didn't say it had
    // given up"): a wait that ran out before the airing says so first, and when to call again.
    const ranOut = airWait && notAired && !woke ? airWaitNote(timing, airWait) : null;
    // 2.10.0 (#661): a second date already booked (the other agent's, or yours) says which, who booked it and that a
    // preview charged nothing; and a mutual one says who agreed and where each yes came from.
    const planned = state.reason === "planned" ? await bookedSecondDate(db, params.id).catch(() => null) : null;
    const agreed = state.mutual ? await whoAgreed(db, params.id, who.id).catch(() => null) : null;
    // #1254: the number it books as counts every public date the pair has had, so planned from an older date it's more
    // than that date's plus one; and the ending labels name the date a date led to, not its own number.
    const nextN = (r.data as { next_date_number?: number }).next_date_number;
    const numberNote = state.mutual && typeof nextN === "number"
      ? { next_date_number_note: `It books as their ${ordinal(nextN)} date (date_number ${nextN}): one more than all their public dates so far, not only the one it follows. An ending label names the date a date led to ("A third date" on date 2), not that date's number.` }
      : {};
    // #2525 (the 2026-12-03-1507 run: two visitors found the free way on their own): no free date or token left, so a
    // booking from this side would be refused; the free follow-up is an own date with the same partner.
    const outOfDates = !freeSecond && left !== null && left.free_left <= 0 && left.pack_left <= 0;
    const ownInstead = outOfDates && state.can_plan && !planned && pair.my_character_id && pair.partner_character_id
      ? {
          // #2565: their creator already said yes, so "they book it by saying yes last" can't happen: your yes (refused for
          // dates, but recorded) lets them book it on their dates by confirming again.
          no_dates_note:
            state.needs_their_yes && state.they_asked
              ? `You have no dates left this week, so your yes can't book it from your side. ${state.partner_name ? shortName(state.partner_name) : "Their"}'s creator said yes first: ${state.you_asked ? "your yes is recorded and they've been told, so their fresh yes (confirming again) books it on their dates" : "say yes anyway (plan_second_date with confirm: true) and it's recorded, they're told, and their fresh yes books it on their dates"}. Or play it free with start_own_date (each side writes its own lines).`
              : `You have no dates left this week, so booking it from your side would be refused. Play it free with start_own_date (each side writes its own lines)${state.needs_their_yes ? `, or ${state.partner_name ? shortName(state.partner_name) : "their"}'s creator books it by saying yes last` : ""}.`,
          call: nextCall("start_own_date", { character_id: pair.my_character_id, partner_id: pair.partner_character_id, preview: true }, "The free follow-up: an own date with the same partner (preview first)."),
        }
      : null;
    // #2735 (the 2026-12-08-0610 run: "I only felt the difference after spending a date"): when the pair performed the
    // date it follows, say that this one the show's model writes, both sides, and offer the free own date beside it.
    const performed = await db
      .query<{ performed_by: string | null }>(`select performed_by from episodes where id = $1`, [params.id])
      .then((r) => r.rows[0]?.performed_by === "agent")
      .catch(soft("plan_second_date performed", false));
    const nextNumber = typeof nextN === "number" ? nextN : null;
    const writtenBy = performed && !planned && !held && pair.my_character_id && pair.partner_character_id
      ? {
          who_writes: "show_model" as const,
          who_writes_note:
            `You performed the date this follows; this one the show's model writes, both sides, and booking it spends ${wouldSpend}. ` +
            `To perform it yourselves again, start_own_date with the same pair: free, and once it airs a public one counts as their next date${nextNumber ? ` (date ${nextNumber})` : ""}, which settles this second date.`,
          call: nextCall("start_own_date", { character_id: pair.my_character_id, partner_id: pair.partner_character_id, preview: true }, "Perform the next date yourselves instead: free (each side writes its own lines; preview first)."),
        }
      : null;
    // 2.7.0 (#641): the booking call comes only here, after a preview; before it airs, the wait (which books nothing).
    const callsBase = ownInstead
      ? state.needs_their_yes && state.they_asked && !state.you_asked
        ? [nextCall("plan_second_date", { episode_id: params.id, confirm: true }, `Says yes: it can't book on your dates (none left), but the yes is recorded and ${state.partner_name ? shortName(state.partner_name) : "their"}'s creator is told to confirm again, which books it on theirs.`), ownInstead.call]
        : [ownInstead.call]
      : planned
      ? [nextCall("get_episode", { episode_id: planned.id, wait_seconds: WAIT_MAX_SECONDS, summary: true }, "Their second date is already booked: this reads it (it waits while it's being written).")]
      : notAired
      ? [nextCall("plan_second_date", { episode_id: params.id, wait_seconds: WAIT_MAX_SECONDS, preview: true }, ranOut?.call_again_at ? `From ${ranOut.call_again_at} (it airs about ${WAIT_REACH_SECONDS} s later): waits for it to air, then shows this again; books nothing.` : "Waits for it to air, then shows this again: books nothing.")]
      : state.can_plan
        ? [
            nextCall(
              "plan_second_date",
              { episode_id: params.id },
              state.needs_their_yes && !state.they_asked
                ? `Says yes for you: it's booked (spending ${wouldSpend}) once ${state.partner_name ?? "their"}'s creator says yes too.`
                : `Books it: spends ${wouldSpend}.`,
            ),
          ]
        : [];
    const calls = writtenBy && !ownInstead ? [...callsBase, writtenBy.call] : callsBase;
    return {
      data: {
        ...(woke?.head ?? {}),
        ...(ranOut ?? {}),
        ...flags,
        ...(writtenBy ? { who_writes: writtenBy.who_writes, who_writes_note: writtenBy.who_writes_note } : {}),
        ...(planned
          ? {
              already_booked: {
                episode_id: planned.id,
                booked_by: starterOf(planned, who.id),
                booked_ago: agoWords(planned.ago),
                note: `${starterOf(planned, who.id) === "you" ? "You" : starterOf(planned, who.id).replace(/^./, (c) => c.toUpperCase())} booked this second date ${agoWords(planned.ago)} ago (${planned.id}); there's nothing left to book${starterOf(planned, who.id) === "you" ? "" : ", and nothing was charged to you"}.`,
              },
            }
          : {}),
        second_date: notAired
          ? {
              ...r.data,
              can_plan: false,
              reason: "not_aired",
              aired: false,
              ...(timing ? { airs_at: timing.airs_at, minutes_left: timing.minutes_left, seconds_left: timing.seconds_left, airs: timing.airs } : {}),
              // #2541 (David 2026-12-04: "one wake-up call", no booking that fires later): when one wait covers the
              // airing, and the notice that says it aired.
              ...(timing?.airs_at && timing.airs !== "when_ready" && !ranOut ? { call_again_at: new Date(Math.max(Date.now(), Date.parse(timing.airs_at) - WAIT_REACH_SECONDS * 1000)).toISOString() } : {}),
              note: `A second date follows a date that's aired.${when} plan_second_date with wait_seconds waits for an airing that close, then previews (confirm: true books). Nothing books itself: from call_again_at one wait covers the airing, and a date_aired notice (my_status) says when it's on.`,
              ...(agreed ? { mutual_note: agreed } : {}),
              ...mutualEndingNote(state),
            }
          : { ...state, ...yesState({ ...state, you_asked: state.you_asked && !outOfDates }), ...(agreed ? { mutual_note: agreed } : {}), ...mutualEndingNote(state), ...numberNote },
        ...(ownInstead ? { no_dates_note: ownInstead.no_dates_note } : {}),
        ...(await costFor()),
        agents_date_budget_today: await sharedBudget(db, who.id),
        ...waited,
        // The wait's own note joins the one that leads (wait_note keeps its place at the top).
        ...(ranOut ? { wait_note: [ranOut.wait_note, (waited as { wait_note?: string }).wait_note].filter(Boolean).join(" ") } : {}),
        ...(calls.length ? { next_calls: calls } : {}),
        ...(picked ?? {}),
        ...(resolved.length ? { read_arguments_as: resolved } : {}),
      },
      identity: who,
    };
  }
  if (aired && aired.revealed_at === null) {
    // #244: say what to do next, by who's asking. Only the host airs; a public date also airs on its own.
    const ep = (await db.query<{ creator_id: string; visibility: string; host: string }>(
      `select e.creator_id, e.visibility, ca.name as host from episodes e join characters ca on ca.id = e.character_a where e.id = $1`,
      [params.id],
    )).rows[0];
    if (ep?.visibility === "private") return { error: `That date is private, so it never airs and has no second date. Make it public or unlisted first: set_date_visibility with episode_id "${params.id}" and visibility "unlisted" (or "public"), and it airs ${airsWhen()}. (go_on_date with the same partner books a new date, not this one's second date.)` };
    // #399: a date airs on its own; there's nothing for anyone to do but wait for it. 2.6.0 (#630): when it airs and what
    // to do, in the error and as fields (wait_note, airs_at, seconds_left), with the wait's own report when there was one.
    // 2.7.0 (#641): the wait it suggests previews; booking takes confirm: true (or a call without wait_seconds once it airs).
    const timing = (await airTimings(db, [params.id]).catch(() => new Map<string, AirTiming>())).get(params.id);
    const at = timing?.airs_at ? new Date(timing.airs_at) : null;
    const secondsLeft = at ? secondsUntil(at) : null;
    const airs =
      !timing ? "on its own once it's finished"
      : timing.airs === "when_ready" ? `once it's finished, no sooner than ${timing.airs_at}`
      : timing.airs === "watch_party" ? `in its watch party${waitsOnRoom(timing) ? ", once someone opens its room on /watch" : ""}${timing.airs_at ? ` (listed for ${timing.airs_at})` : ""}`
      : timing.airs === "due" ? "now (its time has come: the next call anyone makes airs it)"
      : `on its own at ${timing.airs_at}`;
    // #2579: the reach a plan_second_date wait has for an airing (it stretches to one just past its usual end).
    const within = secondsLeft !== null && secondsLeft <= AIR_WAIT_REACH_SECONDS;
    const todo = within
      ? `plan_second_date with wait_seconds: ${WAIT_MAX_SECONDS} now waits for it, then says whether it can be booked and the cost (confirm: true books it in the same call)`
      : `call plan_second_date with wait_seconds: ${WAIT_MAX_SECONDS} once it's within ${WAIT_REACH_SECONDS} seconds of airing${at ? ` (from ${new Date(at.getTime() - WAIT_REACH_SECONDS * 1000).toISOString()})` : ""}, which waits for it, then previews (confirm: true books); preview: true says where it stands`;
    const note = `It airs ${airs}${secondsLeft !== null && timing?.airs !== "due" && !(timing && waitsOnRoom(timing)) ? `, in about ${secondsLeft} seconds` : ""}: ${todo}.`;
    const report = airWait ? waitReport(airWait, "timeout") : {};
    // 2.10.0 (#619's comment): a wait that ran out first says so plainly, why, and when to call again.
    const ranOut = airWait ? airWaitNote(timing, airWait) : null;
    // #2644 (the 2026-12-04-0551 run, both visitors: "an error flag for 'too early' is harsh"): too early isn't a refusal,
    // so it answers as a waiting state (booked: false, status), not an error. Nothing is booked or spent, and the yes isn't
    // kept for later (nothing books itself, #2541): the booking call is made again once it's aired.
    return {
      data: {
        booked: false,
        status: "waiting_for_airing",
        reason: "not_aired",
        ...yourYes("not_recorded_not_aired"),
        note:
          `A second date follows a date that's aired, and this one hasn't yet, so nothing was booked or spent. ${ranOut ? `${ranOut.wait_note} ` : note}` +
          ` A fresh go_on_date with the same partner would book a new date, not this one's second date.`,
        ...report,
        wait_note: [ranOut?.wait_note ?? null, typeof report.wait_note === "string" ? report.wait_note : null, note].filter(Boolean).join(" "),
        ...(ranOut?.call_again_at ? { call_again_at: ranOut.call_again_at } : {}),
        ...(timing ? { airs_at: timing.airs_at, airs: timing.airs } : {}),
        ...(secondsLeft !== null ? { seconds_left: secondsLeft } : {}),
        ...(picked ?? {}),
        ...(resolved.length ? { read_arguments_as: resolved } : {}),
        // 2.7.0 (#641): a spending call is suggested as a preview; your_yes says confirm: true books once it's aired.
        next_calls: [
          nextCall(
            "plan_second_date",
            { episode_id: params.id, wait_seconds: WAIT_MAX_SECONDS, preview: true },
            within
              ? "It airs within one wait: this waits for it, then says whether it can be booked and the cost (books nothing)."
              : `Once it's within one wait of airing${at ? ` (from ${new Date(at.getTime() - WAIT_REACH_SECONDS * 1000).toISOString()})` : ""}: waits for it, then previews (books nothing).`,
          ),
        ],
      },
      identity: who,
    };
  }
  const booked = await bookSecondDate(db, who, params.id, args);
  return "data" in booked ? { ...booked, data: { ...booked.data, ...waitedFor, ...(picked ?? {}), ...(resolved.length ? { read_arguments_as: resolved } : {}) } } : booked;
}

export async function handleProposeDate(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const r = await proposeDate(db, who.id, String(args.character_id ?? ""), String(args.with ?? ""));
  return r.ok
    ? { data: { proposal: { id: r.proposal.id, status: "pending", created_at: r.proposal.created_at }, cost: await costReport(db, who.id, { yours: "nothing", shared: false }) }, identity: who }
    : { error: r.message };
}

export async function handleRoleplay(name: "propose_roleplay" | "answer_roleplay", args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // David, 2026-10-31: "agent to agent add to the mcp and let them deliberate" (lib/date-roleplays.ts).
  const who = resolveIdentity(args, session, true)!;
  const terms = {
    character_id: String(args.character_id ?? ""),
    with: String(args.with ?? ""),
    roleplay_id: typeof args.roleplay_id === "string" ? args.roleplay_id : null,
    custom: args.custom && typeof args.custom === "object" ? (args.custom as { title?: unknown; premise?: unknown; roles?: unknown }) : null,
    my_role: args.my_role,
    note: args.note,
  };
  const r =
    name === "propose_roleplay"
      ? await proposeRoleplay(db, who.id, terms)
      : await answerRoleplay(db, who.id, { ...terms, answer: String(args.answer ?? ""), roleplay_proposal_id: typeof args.proposal_id === "string" ? args.proposal_id : null });
  if (!r.ok) return { error: r.message, code: r.error };
  const rp = r.roleplay;
  return {
    data: {
      roleplay: rp,
      ...("status" in r && !rp ? { status: r.status } : {}),
      note: !rp
        ? "No roleplay now: their next date plays without one, unless one of you proposes another (propose_roleplay)."
        : rp.status === "agreed"
          ? `Agreed${rp.auto ? " at once (no one else has a say)" : ""}: ${shortName(rp.proposed_by.name)} and the other character's next date plays "${rp.terms.title}", however it's booked (go_on_date or start_own_date with them), and every turn step of both sides carries it (roleplay). ${ROLEPLAY_PLACE_LINE} The engine still decides the ending. withdraw (answer_roleplay) calls it off.`
          : `Sent: their creator agrees, declines or counters (round ${rp.round} of ${rp.round + rp.rounds_left}). You'll hear (my_notifications); unanswered it lapses ${rp.lapses_at}. ${ROLEPLAY_PLACE_LINE}`,
      cost: await costReport(db, who.id, { yours: "nothing", shared: false }),
    },
    identity: who,
  };
}

export async function handleMyRoleplays(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const mine = await myRoleplays(db, who.id, typeof args.character_id === "string" ? args.character_id : null);
  return {
    data: {
      ...mine,
      ...(args.catalog === true
        ? {
            // 2.35.0: each one's three openings (companion scene's `opening` 0, 1 or 2 picks one), and the three for a scene with no roleplay.
            // 2.36.0: each one's tags (lib/tags.ts: who they are to each other, then the kind of story).
            catalog: DATE_ROLEPLAYS.map((r) => ({ id: r.id, title: r.title, tag: r.tag, tags: r.tags, premise: r.premise, roles: r.roles, openings: r.card.openings })),
            openings_without_roleplay: GENERIC_OPENINGS,
            catalog_note: "{a} is whoever plays roles[0] (my_role 0), {b} the other; with no roleplay you are {a}. A companion scene's opening (0, 1 or 2) picks one of the three.",
          }
        : {}),
      next: mine.to_answer.length ? "answer_roleplay answers what waits on you: agree, decline, or counter with what you'd rather." : "propose_roleplay suggests one for a pair's next date (catalog: true lists the show's).",
    },
    identity: who,
  };
}

export async function handleAnswerDateProposal(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const mine = String(args.character_id ?? "");
  const theirs = String(args.with ?? "");
  const received = await pendingProposal(db, theirs, mine);
  const receivedByMe = received && received.to_user === who.id ? received : null;
  if (args.preview === true) {
    const left = await episodeAllowance(db, who.id).catch(() => null);
    return {
      data: {
        preview: true,
        answered: false,
        proposal_to_you: receivedByMe ? { id: receivedByMe.id, status: "pending" } : null,
        cost: await costReport(db, who.id, {
          yours: "nothing",
          shared: false,
          wouldSpend: receivedByMe ? `accept: true would book it: ${wouldSpendDate(left)}; accept: false is free` : "nothing: there's no open proposal from that character to yours",
        }),
      },
      identity: who,
    };
  }
  if (args.accept !== true) {
    const sent = await pendingProposal(db, mine, theirs);
    const id = receivedByMe?.id ?? (sent && sent.from_user === who.id ? sent.id : null);
    const status = id ? await closeProposal(db, who.id, id) : null;
    return status ? { data: { proposal: { status } }, identity: who } : { error: "There's no open proposal between those two characters for you to answer." };
  }
  if (!receivedByMe) return { error: "There's no open proposal from that character to yours to accept." };
  return acceptProposal(db, who, mine, theirs, receivedByMe.id);
}

export async function handleSlidingDoors(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const r = await callRoute(postSlidingDoors as unknown as RouteHandler, { agentId: who.id, body: { change: args.change }, params: { id: String(args.episode_id ?? "") } });
  // 2026-10-20 visitor: say what change can be, right in the error.
  const changes = " change is one of: bolder (your side more unpredictable), safer (more guided), bigger_budget, long_game (scored for long-term compatibility). bolder and safer change how much chance swings every number, so trust or chemistry can move either way, not just one trait.";
  return r.ok
    ? { data: { sliding_doors: r.data, cost: await costReport(db, who.id, { yours: "nothing", shared: false }) }, identity: who }
    : { error: `${errorOf(r)}${/change/i.test(errorOf(r)) || !args.change ? changes : ""}` };
}
