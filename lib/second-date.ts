/**
 * The second date: the morning after, when BOTH characters want to see each other again (the engine's
 * wants_another, the afterglow's "it was mutual"), an owner can book it. It costs a token like any date, and it
 * happens where they planned it, with the plan from their texts in both prompts (lib/relationships.ts).
 *
 * Consent, social-network style: the characters agreed, and the other character's owner says yes as well
 * (`second_date_requests`); whichever owner completes the agreement books it, on their own dates. The show's own side
 * has no one else to ask, so it agrees at once: a house character, a house-run bot's (lib/house-bots.ts), or both
 * characters yours. Blocks always win. One second date per date (episodes.followup_of is unique).
 *
 * open_to_dates is a standing yes to FIRST dates only (#1343, 2026-11-08: both sides of an agent pair reported a second
 * date booked on the shared budget "using texts as consent"; David: fix it). A second date is a choice about this one
 * person, so their owner makes it.
 */
import { filmedSql, knownToSql } from "./brought";
import type { Db } from "./db";
import { mayOpenDateSql } from "./date-access";
import { dateNumberSql, publicDateSql } from "./date-number";
import { takenWith } from "./partners";
import { loadRelationship, planHeld, readablePlans, type End, type Plan, type PlanSource, type Relationship } from "./relationships";
import { isHouseBotAgent } from "./house-bots";
import { DELETED_OWNER, type DateVisibility, type Ending } from "./rules";
import { secondDateFreeNow } from "./allowance";
import { nextDatePlace, planFromChain, plannedPlanOf, type PlannedPlan } from "./next-date-place";
import { shortName } from "./names";
import { loadChain } from "./text-chain";
import { soft } from "./soft";
import { venueName } from "./venues";

type DateRow = {
  id: string;
  status: string;
  visibility: DateVisibility;
  ending: Ending | null;
  sides: { wants_another: boolean }[] | null;
  a_id: string;
  b_id: string;
  a_name: string;
  b_name: string;
  a_owner: string | null;
  b_owner: string | null;
  a_open: boolean;
  b_open: boolean;
  planned: string | null;
  /** A block between the two owners, or the other one left the show since (lib/brought.ts). */
  blocked: boolean;
  /** Which date this one was for the couple (1 for a first date). */
  date_number: number;
  /**
   * The number its follow-up gets: this date's plus one, or more when the pair has dated since (#1254: a roleplay own
   * date after their first, then a second date planned from the first, was booked as "Date 2" a second time). Counted
   * the way every other booking is (lib/date-number.ts nextDateNumber: 1 + the pair's public dates).
   */
  next_number: number;
  /**
   * A later date of the pair, started after the first yes to this one's second date (the 2026-11-28 run: one agent said
   * yes here and waited, the other performed their next date themselves with start_own_date, and the waiting yes still
   * read can_plan: true and could book a further date): that date settled the yes. Null when there's no yes or no such date.
   */
  later_id: string | null;
  later_number: number | null;
  later_own: boolean | null;
};

async function loadDate(db: Db, episodeId: string, viewerId: string): Promise<DateRow | null> {
  const { rows } = await db.query<DateRow>(
    `select e.id, e.status, e.visibility, e.ending, e.sides, a.id as a_id, b.id as b_id, ${filmedSql("a", "name", "$2::text")} as a_name, ${filmedSql("b", "name", "$2::text")} as b_name,
            a.owner_id as a_owner, b.owner_id as b_owner, a.open_to_dates as a_open, b.open_to_dates as b_open,
            (select f.id from episodes f where f.followup_of = e.id limit 1) as planned,
            coalesce(${dateNumberSql("e")}, 1) as date_number,
            greatest(coalesce(${dateNumberSql("e")}, 1) + 1,
                     (select count(*)::int + 1 from episodes p
                       where ((p.character_a = e.character_a and p.character_b = e.character_b)
                           or (p.character_a = e.character_b and p.character_b = e.character_a))
                         and ${publicDateSql("p")})) as next_number,
            later.id as later_id, later.number as later_number, later.own as later_own,
            (not ${knownToSql("a", "$2::text")} or not ${knownToSql("b", "$2::text")}
              or exists (select 1 from blocks bl
                          where a.owner_id is not null and b.owner_id is not null
                            and ((bl.blocker_id = a.owner_id and bl.blocked_id = b.owner_id)
                              or (bl.blocker_id = b.owner_id and bl.blocked_id = a.owner_id)))) as blocked
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
       left join lateral (
         select p.id, coalesce(${dateNumberSql("p")}, 1) as number, p.performed_by = 'agent' as own from episodes p
          where ((p.character_a = e.character_a and p.character_b = e.character_b) or (p.character_a = e.character_b and p.character_b = e.character_a))
            and p.id <> e.id and p.varies_episode_id is null and p.followup_of is distinct from e.id
            and p.created_at > (select min(r.created_at) from second_date_requests r where r.episode_id = e.id)
          order by p.created_at limit 1) later on true
      where e.id = $1 and ${mayOpenDateSql("e", "$2::text")}`,
    [episodeId, viewerId],
  );
  return rows[0] ?? null;
}

/** Where a date's second date stands, for one of its owners. Null for anyone who owns neither character. */
export type SecondDateState = {
  /** Both characters wanted to see each other again. Without it there's no second date to plan. */
  mutual: boolean;
  /**
   * How the date ended (#1849: "ending friends, yet mutual: true"): mutual is the two characters' wish to meet again
   * (wants_another), which a friends ending can carry too, so both are said side by side.
   */
  ending: Ending | null;
  /** Whether this viewer can plan or say yes to it right now. */
  can_plan: boolean;
  /**
   * Why not, when they can't: "not_mutual" | "planned" | "blocked" | "not_ready" | "partner_gone" | "taken" (the
   * viewer's character is with someone else and wants only them: `taken_with`) | "superseded" (the pair went on a later
   * date after a yes here: `superseded_by`).
   */
  reason: string | null;
  /** The pair's date that followed a yes to this second date and settled it (reason "superseded"). */
  superseded_by?: { episode_id: string; date_number: number; own: boolean; note: string } | null;
  /** Who the viewer's character is with, when that's why ("taken"). */
  taken_with?: string | null;
  /** The second date, once it's booked. */
  planned_episode_id: string | null;
  /**
   * The other character's owner has to say yes too: anyone but the show's own side (a house character, a house-run
   * bot's) or yourself. open_to_dates doesn't count here: it's a yes to first dates (#1343).
   */
  needs_their_yes: boolean;
  /** This owner already said yes and is waiting; the other owner already asked. */
  you_asked: boolean;
  they_asked: boolean;
  /** This viewer's character (side A of the second date) and the one they'd meet again. */
  my_character_id: string;
  my_character_name: string;
  partner_character_id: string;
  partner_name: string;
  /** The plan from their morning-after texts (both sides' last plan-like text), left out while those are held (#3150). */
  plan: string[];
  /** #2527: where the plan was said (texts after the date, the morning after, or the date's closing lines), when all of it was said there. */
  plan_from?: PlanSource;
  /** #3121: where each of plan's lines was said, in plan's order, when they weren't all said in the same place (no plan_from then). */
  plan_sources?: PlanSource[];
  /** Which date the next one would be for the couple (2 after a first date, 3 after a second...). */
  next_date_number: number;
  /** Booking it would cost this owner no date (once it can be booked): their free second date (FREE_WEEKLY_SECOND_DATE, lib/allowance.ts). */
  free: boolean;
  /**
   * #2493: where their texts' plan would put it, said before booking: the set it names, or why the show deals another
   * (no set matched, or it's where their last date was). Absent with no plan.
   */
  plan_place_note?: string;
};

/** A date's plans as the state says them: their words, and where they were said. */
function planFields(plans: readonly Plan[]): Pick<SecondDateState, "plan" | "plan_from" | "plan_sources"> {
  const plan = plans.map((p) => p.text);
  const sources = plans.flatMap((p) => p.from ?? []);
  // A plan stored before #2527 has no source: then none is claimed for the lot.
  if (!sources.length || sources.length < plans.length) return { plan };

  return new Set(sources).size === 1 ? { plan, plan_from: sources[0] } : { plan, plan_sources: sources };
}

/** The second-date state of a date, as one of its owners sees it. */
export async function secondDateState(db: Db, episodeId: string, userId: string, asCharacter?: string | null): Promise<SecondDateState | null> {
  const d = await loadDate(db, episodeId, userId);
  if (!d) return null;
  // #1104 (the 2026-10-31-1401 run: plan_second_date with Hettie's character_id answered as Dewey): both characters yours,
  // the one you name is yours here; otherwise side A, as before.
  const mine = asCharacter && d.b_id === asCharacter && d.b_owner === userId ? "b" : d.a_owner === userId ? "a" : d.b_owner === userId ? "b" : null;
  if (!mine) return null;
  const theirs = mine === "a" ? "b" : "a";
  const partnerOwner = d[`${theirs}_owner`];
  const mutual = Boolean(d.sides?.[0]?.wants_another && d.sides?.[1]?.wants_another);
  // Both characters yours: your yes is theirs too. The show's own side agrees at once.
  const needsTheirYes = !(await agreesAtOnce(db, partnerOwner, userId));
  // The asks, who theirs is taken by and the pair's relationship, all at once (2026-11-04 performance audit).
  const [asksRows, taken, rel] = await Promise.all([
    db.query<{ user_id: string }>(`select user_id from second_date_requests where episode_id = $1`, [episodeId]),
    // Theirs is with someone else and wants only them (lib/partners.ts): the booking would refuse it, so it says so here.
    takenWith(db, [d[`${mine}_id`]]).catch(() => new Map<string, { id: string; name: string }[]>()),
    loadRelationship(db, d.a_id, d.b_id).catch(() => null),
  ]);
  const asks = asksRows.rows.map((r) => r.user_id);
  const withWhom = taken.get(d[`${mine}_id`]) ?? [];
  const takenWithName = withWhom.length && !withWhom.some((p) => p.id === d[`${theirs}_id`]) ? withWhom[0].name : null;
  const reason =
    d.status !== "ready" ? "not_ready"
    : !mutual ? "not_mutual"
    : d.planned ? "planned"
    : d.blocked ? "blocked"
    : partnerOwner === DELETED_OWNER ? "partner_gone"
    : takenWithName ? "taken"
    : d.later_id ? "superseded"
    : null;
  return {
    mutual,
    ending: d.ending,
    can_plan: reason === null,
    reason,
    taken_with: takenWithName,
    ...(reason === "superseded" ? { superseded_by: supersededBy(d) } : {}),
    planned_episode_id: d.planned,
    needs_their_yes: needsTheirYes,
    you_asked: asks.includes(userId),
    they_asked: partnerOwner !== null && asks.includes(partnerOwner),
    my_character_id: d[`${mine}_id`],
    my_character_name: d[`${mine}_name`],
    partner_character_id: d[`${theirs}_id`],
    partner_name: d[`${theirs}_name`],
    ...planFields((rel ? readablePlans(rel) : []).filter((p) => p.episode_id === episodeId)),
    // Only while there's a second date to plan: it reads their chain, as the booking does.
    ...(mutual && !d.planned && d.status === "ready" ? await planPlaceNote(db, userId, rel, episodeId, d.a_id, d.a_name, d.b_id, d.b_name).catch(soft("second date plan note", {})) : {}),
    next_date_number: d.next_number,
    // #2439: whether booking it would cost no date, said even while something else stops it (the other yes, the airing),
    // so it agrees with the preview's cost line, which names the free second date by the same check.
    free: await secondDateFreeNow(db, userId).catch(() => false),
  };
}

/** The later date that settled a waiting yes, said by id and number (reason "superseded"). */
function supersededBy(d: DateRow): NonNullable<SecondDateState["superseded_by"]> {
  const how = d.later_own ? "performed by their agents (start_own_date)" : "booked on the show";
  return {
    episode_id: d.later_id!,
    date_number: d.later_number ?? 2,
    own: Boolean(d.later_own),
    note: `Settled: after the yes to this second date, ${d.a_name} and ${d.b_name} went on date ${d.later_number ?? 2} (${d.later_id}), ${how}, so this yes has nothing left to book. Plan from that date instead.`,
  };
}

/**
 * The other side has no one else to ask, so its yes comes with the booking: a house character (no owner), a house-run
 * bot's character, or your own. Everyone else's owner says yes themselves (#1343: open_to_dates is not a yes here).
 */
async function agreesAtOnce(db: Db, partnerOwner: string | null, userId: string): Promise<boolean> {
  if (partnerOwner === null || partnerOwner === userId) return true;
  return isHouseBotAgent(db, partnerOwner).catch(() => false);
}

/** Records this owner's yes, with the place they named (kept until they name another). Idempotent. */
export async function sayYesToSecondDate(db: Db, episodeId: string, userId: string, place?: string | null): Promise<void> {
  await db.query(
    `insert into second_date_requests (episode_id, user_id, place) values ($1, $2, $3)
     on conflict (episode_id, user_id) do update set place = coalesce(excluded.place, second_date_requests.place)`,
    [episodeId, userId, place ?? null],
  );
}

/** The place the other owner named with their yes to this second date (not `userId`'s own), if they named one. */
export async function savedYesPlace(db: Db, episodeId: string, userId: string): Promise<string | null> {
  const { rows } = await db.query<{ place: string | null }>(
    `select place from second_date_requests where episode_id = $1 and user_id <> $2 and place is not null order by created_at desc limit 1`,
    [episodeId, userId],
  );
  return rows[0]?.place ?? null;
}

/**
 * #2578 (the 2026-12-03-2143 run: one side said yes to a second date with a place, the other side then started an own date
 * somewhere else, and the yes was settled unsaid): the other creator's yes to a second date of this pair that still waits,
 * on the pair's newest ready date, with the place it named. Read before an own date starts (that date settles it).
 */
export async function theirWaitingYes(
  db: Db,
  userId: string,
  mineId: string,
  partnerId: string,
): Promise<{ episode_id: string; place: string | null; said_at: string } | null> {
  const row = (
    await db.query<{ id: string; place: string | null; at: Date | string }>(
      `select e.id, r.place, r.created_at as at
         from episodes e join second_date_requests r on r.episode_id = e.id and r.user_id <> $3
        where e.status = 'ready' and ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))
          and not exists (select 1 from episodes f where f.followup_of = e.id)
          and e.id = (select l.id from episodes l where l.status = 'ready' and l.varies_episode_id is null
                       and ((l.character_a = $1 and l.character_b = $2) or (l.character_a = $2 and l.character_b = $1)) order by l.created_at desc limit 1)
        order by r.created_at desc limit 1`,
      [mineId, partnerId, userId],
    )
  ).rows[0];
  if (!row) return null;
  const state = await secondDateState(db, row.id, userId, mineId);
  if (!state?.can_plan || !state.they_asked || state.you_asked) return null;
  return { episode_id: row.id, place: row.place, said_at: new Date(row.at).toISOString() };
}

/** One second-date yes that's waiting: on the other creator (yours) or on you (theirs). */
export type PendingSecondDateYes = {
  episode_id: string;
  your_character: { id: string; name: string };
  with: { id: string; name: string };
  /** Which date the second date would be for the couple (2 after a first date). */
  date_number: number;
  /** When the waiting yes was said. */
  yes_at: string;
};

/**
 * #1878 (the 2026-11-20-0610 run: "plan_second_date with Cornelius: my yes is recorded, waiting on their creator ... I
 * never saw it complete"): the second-date yeses still open on this user's characters' dates, both ways: waiting_on_them
 * (this user said yes, the other creator hasn't) and waiting_on_you (they said yes, this user hasn't). Read from
 * secondDateState, so only a date that can still be booked counts: one already booked, blocked, or with nobody else to
 * ask (house, a house-run bot's, both yours) never lists.
 */
export async function pendingSecondDateYeses(
  db: Db,
  userId: string,
  characterIds: string[],
): Promise<{ waiting_on_them: PendingSecondDateYes[]; waiting_on_you: PendingSecondDateYes[]; confirm_again?: PendingSecondDateYes[] }> {
  const out = { waiting_on_them: [] as PendingSecondDateYes[], waiting_on_you: [] as PendingSecondDateYes[], confirm_again: [] as PendingSecondDateYes[] };
  if (!characterIds.length) return out;
  const { rows } = await db.query<{ episode_id: string; user_id: string; at: Date | string }>(
    `select r.episode_id, r.user_id, r.created_at as at
       from second_date_requests r join episodes e on e.id = r.episode_id
      where e.status = 'ready' and (e.character_a = any($1) or e.character_b = any($1))
        and not exists (select 1 from episodes f where f.followup_of = e.id)
      order by r.created_at desc limit 20`,
    [characterIds],
  );
  const episodes = [...new Set(rows.map((r) => r.episode_id))].slice(0, 5);
  for (const id of episodes) {
    const state = await secondDateState(db, id, userId);
    if (!state?.can_plan || !state.needs_their_yes) continue;
    const yesOf = (mine: boolean) => rows.find((r) => r.episode_id === id && (r.user_id === userId) === mine);
    const entry = (yes: { at: Date | string } | undefined): PendingSecondDateYes => ({
      episode_id: id,
      your_character: { id: state.my_character_id, name: state.my_character_name },
      with: { id: state.partner_character_id, name: state.partner_name },
      date_number: state.next_date_number,
      yes_at: new Date(yes?.at ?? Date.now()).toISOString(),
    });
    if (state.you_asked && !state.they_asked) out.waiting_on_them.push(entry(yesOf(true)));
    else if (state.they_asked && !state.you_asked) out.waiting_on_you.push(entry(yesOf(false)));
    else if (state.you_asked && state.they_asked) {
      // #2565 (David 2026-12-03, re-confirm): both said yes and nothing's booked, so the last yes had no date to book it on.
      // The side that said yes first books it on its own dates with a fresh yes.
      const mine = yesOf(true);
      const theirs = yesOf(false);
      if (mine && theirs && new Date(mine.at).getTime() <= new Date(theirs.at).getTime()) out.confirm_again.push(entry(mine));
    }
  }
  if (!out.confirm_again.length) delete (out as { confirm_again?: unknown }).confirm_again;
  return out;
}

export type SecondDateCheck =
  /** `visibility`: the first date's, which this one is never more public than (lib/rules.ts stricter). */
  | { ok: true; followupOf: string; visibility: DateVisibility; dateNumber: number }
  | { ok: false; status: number; error: string; message: string };

/**
 * The gate the episodes route runs for a second date (`second_date_of`): the date is ready, both characters wanted
 * more, `ownId` is this user's character in it and `partnerId` the other, nothing's booked yet, no block, and the
 * other owner has agreed (house, open to dates, or their own yes). Everything is re-checked here, so the route
 * can't be used to skip any of it.
 */
export async function checkSecondDate(
  db: Db,
  userId: string,
  ownId: string,
  partnerId: string,
  episodeId: string,
): Promise<SecondDateCheck> {
  const d = await loadDate(db, episodeId, userId);
  const no = (status: number, error: string, message: string): SecondDateCheck => ({ ok: false, status, error, message });
  if (!d) return no(404, "episode_not_found", "That date doesn't exist.");
  const mine = d.a_owner === userId && d.a_id === ownId ? "a" : d.b_owner === userId && d.b_id === ownId ? "b" : null;
  if (!mine || d[`${mine === "a" ? "b" : "a"}_id`] !== partnerId) {
    return no(403, "not_your_date", "Only an owner of one of the two characters can plan their second date.");
  }
  const theirs = mine === "a" ? "b" : "a";
  const partnerOwner = d[`${theirs}_owner`];
  if (d.status !== "ready") return no(409, "not_ready", "Their first date is still being filmed.");
  if (!(d.sides?.[0]?.wants_another && d.sides?.[1]?.wants_another)) {
    return no(409, "not_mutual", "A second date happens only when they both want one, and this time they didn't.");
  }
  if (d.planned) return no(409, "already_planned", "Their second date is already booked.");
  if (d.blocked) return no(409, "match_unavailable", "That match is no longer available.");
  if (partnerOwner === DELETED_OWNER) return no(409, "partner_gone", "That character's creator has left the show.");
  if (d.later_id) return no(409, "superseded", supersededBy(d).note);
  if (!(await agreesAtOnce(db, partnerOwner, userId))) {
    const yes = (await db.query(`select 1 from second_date_requests where episode_id = $1 and user_id = $2`, [episodeId, partnerOwner])).rows.length > 0;
    if (!yes) return no(409, "needs_their_yes", `${d[`${theirs}_name`]}'s creator hasn't said yes to a second date yet.`);
  }
  return { ok: true, followupOf: episodeId, visibility: d.visibility, dateNumber: d.next_number };
}

/** #2615: where a plan was said, as plan_from names it (lib/relationships.ts PlanSource). */
const PLAN_WHERE: Record<PlanSource, string> = {
  texts: "their texts after the date",
  morning_after: "their morning-after texts",
  closing_lines: "their last date's closing lines",
};

/**
 * #2615 (the 2026-12-04-0210 run: "Their texts' plan puts it at A corner café that closes in an hour", when nobody texted
 * it): the plan that puts the next date somewhere, by whose words they were and where they were said (plan_from's
 * sources), quoted, and whether the show read them as one of its own sets or kept them as their own place.
 */
export function plannedPlaceNote(plan: PlannedPlan, names: Record<End, string>, booked = false): string {
  const where = plan.from ? PLAN_WHERE[plan.from] : "their plans after the date";
  const words = plan.text.trim().replace(/\s+/g, " ");
  const quoted = `"${words.length > 90 ? `${words.slice(0, 89)}…` : words}"`;
  const said = `${shortName(names[plan.by])}'s plan in ${where} (${plan.held ? "shown once that date airs" : quoted})`;
  // #2814: said by start_own_date once it's booked, the plan won over the show's deal, as plan_second_date reads it.
  if (booked) return `${said} ${plan.place.includes("@") ? "puts it at" : "reads as the show's set"} ${venueName(plan.place)}, so that's where it was booked: a plan wins over the show's deal, as plan_second_date reads it.`;
  return plan.place.includes("@")
    ? `${said} puts it at ${venueName(plan.place)}, so that's where it's booked (unless you pass place).`
    : `${said} reads as the show's set ${venueName(plan.place)}, so that's where it's booked (unless you pass place to choose somewhere else).`;
}

/**
 * #2493: where their plan would put the next date. #2538 (the 2026-12-03-1651 run: this note said a café, and the date
 * was booked at date 1's hot air balloon): read by the booking's own rule (lib/next-date-place.ts), from the same
 * agreement and plans buildDate reads, so what it promises is what gets booked.
 */
async function planPlaceNote(
  db: Db,
  userId: string,
  rel: Relationship | null,
  episodeId: string,
  aId: string,
  aName: string,
  bId: string,
  bName: string,
): Promise<{ plan_place_note?: string }> {
  const [loId, hiId] = aId < bId ? [aId, bId] : [bId, aId];
  const names = { lo: aId < bId ? aName : bName, hi: aId < bId ? bName : aName };
  const agreed = await planFromChain(db, await loadChain(db, loId, hiId, { usableBy: userId }), loId, names).catch(soft("second date plan", null));
  const plannedPlan = plannedPlanOf(rel?.plans ?? [], episodeId, names);
  const planned = plannedPlan?.place ?? null;
  const last = (rel?.history ?? []).slice(-1)[0]?.venue;
  const pick = nextDatePlace({ agreed, planned, lastVenue: last });
  if (pick.from === "agreed") {
    const where = pick.agreed?.from === "their_texts" ? "in their texts" : "on their last date";
    return { plan_place_note: `They agreed ${where} to go to ${venueName(pick.place)}, so that's where it's booked (unless you pass place).` };
  }
  if (pick.from === "plans" && plannedPlan && rel) return { plan_place_note: plannedPlaceNote({ ...plannedPlan, held: planHeld(rel, { episode_id: episodeId, from: plannedPlan.from }) }, names) };
  if (!(rel?.plans ?? []).some((p) => p.episode_id === episodeId)) return {};
  if (pick.repeat) return { plan_place_note: `Their plan names ${venueName(pick.repeat)}, where their last date was, so the show deals somewhere new unless you pass place.` };
  return { plan_place_note: "No place in their texts' plan matched a set the show has, so the show deals one (never where their last two dates were). Pass place to choose it." };
}
