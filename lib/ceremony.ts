/**
 * The rose ceremony (lib/season-format.ts 'botchelor'; David 2026-11-14: December's format is the show's own premise,
 * run original). On a Botchelor season one lead from the cast dates people's characters, the suitors, all week
 * (lib/season-cast.ts leadAndSuitors: the lobby's house dates and tonight's situation deal the lead with a suitor in
 * turn), and every Sunday at the ceremony hour the hourly lobby job holds a ceremony (ceremonyHourUtc: with the Sunday
 * premiere on, the premiere's hour, so its :20 pass comes after the premiere's decision; lib/sunday-premiere.ts):
 *
 *  - Two go home a week until two remain, then the last Sunday is the finale. (a) The audience's vote, "Who goes home?",
 *    open from Thursday (VOTE_OPEN_DAYS before) until the ceremony, one changeable vote a viewer, the ballot frozen
 *    when it opens, sends one suitor home. (b) The lead's own verdicts send another: the ending kinds of the week's
 *    dates between them (a second date beats friends beats a disaster), ties by the lead's own "see again" answer on
 *    those dates (episodes.sides, the living-dates engine), then by who the lead saw least. A suitor the lead didn't
 *    date all week ranks last. With three left only one can go: the audience decides. Nobody voted: the lead's dates
 *    decide both, and every place that tells it says so (the counts are published either way).
 *  - The finale: the lead's pick is the suitor with the better ending record over the whole season; the season recap
 *    bills it as "The final rose" (lib/season-recap.ts). Everyone else left gets "runner-up".
 *  - A suitor sent home leaves the cast at once (season_casts.withdrawn_at, as an owner's withdrawal does), keeps a
 *    "Season N suitor" badge (suitor_badges), and their owner hears: a notification, and, when they opted in to hear
 *    from their character (companion_threads.muted_proactive = false), the character's own text about it
 *    (lib/companion.ts postFromCharacter; the tag keeps it to one).
 *  - The ceremony itself is rows and templates ($0, no model call): the row (ceremonies) says who went home and why,
 *    and the /watch card and a `ceremony_held` notification tell it in the show's voice. The engine decided every
 *    date; the ceremony only reads the endings. Nothing here touches points, odds, pairings or endings.
 *  - Walk-ons (lib/casting.ts, open casting): people's new characters whose first date went to the lead get their own
 *    Sunday roses, outside the house: the card's "Walk-ons this week" line and the finale's "people's rose" come from there.
 */
import { portraitPathSql } from "./portrait-sql";
import { premiereHourUtc, sundayPremiereOn } from "./premiere-clock";
import { showCrowd } from "./crowd-threshold";
import { companionEligibleSql, companionOpen } from "./companion-shared";
import { DELETED_OWNER } from "./rules";
import { soft } from "./soft";
import { offShowSql } from "./brought";
import { writeCeremonyCanon } from "./character-canon";
import type { Db } from "./db";
import { shortName } from "./names";
import { tellAllOn } from "./tell-all-shared";
import { notify, notifyAll } from "./notifications";
import type { Ending } from "./rules";
import { forgetLoadedSeasonCast, housePrizes } from "./season-cast";
import { ceremonySundays, nextCeremonySunday, type SeasonFormatDef } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { seasonNumber, seasonPath } from "./season-ref";
import { seasonIdOf, seasonWindow } from "./season-window";
import { shotsJsonSql, shotUrl } from "./show-shots-sql";
import { venuePhrase } from "./venues";
import type { BombshellBoard } from "./bombshell";
import { ceremonyRevealOn, emptyVoteExits, exitInterview, exitInterviewsOn, roseOrder, type ExitInterview } from "./ceremony-night";
import { publicExtras, type CharacterExtras } from "./extras";

/** How many days before a Sunday its vote opens (Thursday). */
export const VOTE_OPEN_DAYS = 3;
/** The hourly job's pass that holds the ceremony runs at :20. */
export const CEREMONY_RUNS_AT_MINUTE = 20;
const RUNS_AT_MINUTE = CEREMONY_RUNS_AT_MINUTE;
/** The ceremony's hour with the Sunday premiere switched off (SUNDAY_PREMIERE=0) and no CEREMONY_HOUR_UTC: as it always was. */
const CLASSIC_CEREMONY_HOUR = 20;
/**
 * The hour (UTC) the ceremony is held on Sundays. With the Sunday premiere on (lib/premiere-clock.ts, the default) it is
 * the premiere's hour, PREMIERE_HOUR_UTC (23): the :20 pass comes after the premiere's decision (:04), so the lead's
 * verdicts see that date. CEREMONY_HOUR_UTC may move it later, never before the premiere. With SUNDAY_PREMIERE=0 it is
 * CEREMONY_HOUR_UTC, else 20, as before. Walk-on roses (lib/casting.ts) and every line that says when the roses are read it.
 */
export function ceremonyHourUtc(env: Record<string, string | undefined> = process.env): number {
  const raw = env.CEREMONY_HOUR_UTC?.trim();
  const n = raw ? Number(raw) : Number.NaN;
  const set = Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
  if (!sundayPremiereOn(env)) return set ?? CLASSIC_CEREMONY_HOUR;
  return Math.max(set ?? 0, premiereHourUtc(env));
}
/** A ceremony Sunday whose pass the job missed (one pass a Sunday at 23:20) is held on Monday's passes before this hour (UTC). */
export const CEREMONY_CATCH_UP_HOURS = 6;

const DAY_MS = 24 * 60 * 60 * 1000;
const dayId = (d: Date): string => d.toISOString().slice(0, 10);
/** When a Sunday's ceremony is held: the job's pass at the ceremony hour. */
export const ceremonyRunsAt = (heldOn: string, env?: Record<string, string | undefined>): Date =>
  new Date(Date.parse(`${heldOn}T00:00:00Z`) + (ceremonyHourUtc(env) * 60 + RUNS_AT_MINUTE) * 60 * 1000);
/** When a Sunday's vote opens: Thursday, midnight UTC. */
export const ceremonyVoteOpensAt = (heldOn: string): Date => new Date(Date.parse(`${heldOn}T00:00:00Z`) - VOTE_OPEN_DAYS * DAY_MS);

export type CeremonyChoice = { id: string; name: string };
export type CeremonyLine = string;

type CeremonyRow = {
  season_id: string;
  held_on: string;
  week: number;
  lead_id: string;
  choices: CeremonyChoice[];
  finale: boolean;
  held_at: string | Date | null;
  eliminated_by_vote: string | null;
  eliminated_by_lead: string | null;
  final_rose: string | null;
  votes: number | null;
  total: number | null;
  remaining: string[] | null;
  lines: CeremonyLine[] | null;
  /** The exit interviews (lib/ceremony-night.ts), written when the ceremony is held. Only the last-ceremony read selects it. */
  exits?: ExitInterview[] | null;
  /** 'save' since 2026-12-08: the vote saved `saved`, and both exits were the lead's. Only the last-ceremony read selects these. */
  vote_mode?: string | null;
  saved?: string | null;
  date_rose?: string | null;
};

const rowOf = async (db: Db, heldOn: string): Promise<CeremonyRow | null> =>
  (
    await db.query<CeremonyRow>(
      `select season_id, held_on, week, lead_id, choices, finale, held_at, eliminated_by_vote, eliminated_by_lead, final_rose, votes, total, remaining, lines
         from ceremonies where held_on = $1`,
      [heldOn],
    )
  ).rows[0] ?? null;

/** The season's lead and the suitors still in, from the stored cast (the database, not the loaded copy: a job reads live). */
export async function houseOf(db: Db, seasonId: string): Promise<{ lead: string | null; suitors: string[] }> {
  const { rows } = await db.query<{ character_id: string; source: string; is_on: boolean }>(
    `select s.character_id, s.source,
            (s.withdrawn_at is null and c.visibility = 'public' and c.owner_id is distinct from 'deleted') as is_on
       from season_casts s join characters c on c.id = s.character_id
      where s.season_id = $1 and s.source in ('lead', 'suitor') order by s.slot`,
    [seasonId],
  );
  return { lead: rows.find((r) => r.source === "lead")?.character_id ?? null, suitors: rows.filter((r) => r.source === "suitor" && r.is_on).map((r) => r.character_id) };
}

async function namesOf(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { rows } = await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [[...ids]]);
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Which week's ceremony a Sunday is (1-based), and whether it's the finale (the season's last). */
export function ceremonyWeek(def: SeasonFormatDef, heldOn: string, now: Date): { week: number; finale: boolean } {
  const days = ceremonySundays(def, now);
  return { week: days.indexOf(heldOn) + 1, finale: days[days.length - 1] === heldOn };
}

/**
 * Opens the next Sunday's vote once it's within VOTE_OPEN_DAYS (the hourly lobby job calls this): the row with its
 * frozen ballot, the suitors still in, inserted once. No vote with two or fewer left (they wait for the finale) or on
 * the finale itself (the lead's pick, not a vote). Returns the row, or null when none is open.
 */
export async function ensureCeremonyVote(db: Db, def: SeasonFormatDef, now: Date = new Date()): Promise<CeremonyRow | null> {
  if (!def.lead) return null;
  const heldOn = nextCeremonySunday(def, now);
  if (!heldOn || now < ceremonyVoteOpensAt(heldOn)) return null;
  const have = await rowOf(db, heldOn);
  if (have) return have;
  const seasonId = seasonIdOf(now);
  const { lead, suitors } = await houseOf(db, seasonId);
  const { week, finale } = ceremonyWeek(def, heldOn, now);
  if (!lead || finale || suitors.length <= 2) return null;
  const names = await namesOf(db, suitors);
  const choices = suitors.map((id) => ({ id, name: names.get(id) ?? id }));
  await db.query(`insert into ceremonies (season_id, held_on, week, lead_id, choices, finale) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict do nothing`, [
    seasonId,
    heldOn,
    week,
    lead,
    JSON.stringify(choices),
    finale,
  ]);
  return rowOf(db, heldOn);
}

export type CeremonyVoteResult = { ok: true; pick: string } | { ok: false; status: number; error: string; message: string };

/** One viewer's vote on who goes home this Sunday (a second vote changes it), until the ceremony is held. */
export async function voteCeremony(db: Db, userId: string, pick: string, now: Date = new Date()): Promise<CeremonyVoteResult> {
  const def = await seasonFormatNow(db, now);
  const heldOn = def.lead ? nextCeremonySunday(def, now) : null;
  const row = heldOn ? await rowOf(db, heldOn) : null;
  if (!row || row.held_at) return { ok: false, status: 404, error: "no_vote_open", message: "There's no rose ceremony vote open right now." };
  if (!row.choices.some((c) => c.id === pick)) return { ok: false, status: 400, error: "not_on_the_ballot", message: "That suitor isn't on the ballot." };
  await db.query(
    `insert into ceremony_votes (held_on, user_id, pick) values ($1, $2, $3)
     on conflict (held_on, user_id) do update set pick = excluded.pick, updated_at = now()`,
    [heldOn, userId, pick],
  );
  return { ok: true, pick };
}

async function tallyOf(db: Db, heldOn: string): Promise<Map<string, number>> {
  const { rows } = await db.query<{ pick: string; n: number }>(`select pick, count(*)::int as n from ceremony_votes where held_on = $1 group by pick`, [heldOn]);
  return new Map(rows.map((r) => [r.pick, r.n]));
}

/** How the engine's ending kinds rank for the lead's verdict: a second date beats friends beats a disaster. */
const ENDING_RANK: Record<Ending, number> = { second_date: 3, friends: 1, disaster: 0 };

export type Verdict = {
  suitor: string;
  /** The sum of the week's ending ranks; -1 when the lead never dated them in the window. */
  score: number;
  /** How many of those dates the lead's own side wanted to see them again (episodes.sides wants_another). */
  see_again: number;
  dates: number;
  /** The worst date's ending and place, for the words. */
  worst: { ending: Ending; venue: string | null } | null;
  best: { ending: Ending; venue: string | null } | null;
};

/**
 * The lead's verdicts on the suitors from the public dates between them aired in [since, until): the engine's endings,
 * nothing else. Ordered worst first (the first goes home): lowest score, then fewest "see again", then the most dates
 * (the lead has seen enough), then the ballot's order from the end, so a tie never depends on timing.
 */
export async function leadVerdicts(db: Db, lead: string, suitors: readonly string[], since: Date, until: Date): Promise<Verdict[]> {
  if (!suitors.length) return [];
  const { rows } = await db.query<{ suitor: string; ending: Ending; venue: string | null; see_again: boolean | null }>(
    `select case when e.character_a = $1 then e.character_b else e.character_a end as suitor, e.ending, e.setup ->> 'venue' as venue,
            case when e.character_a = $1 then (e.sides -> 0 ->> 'wants_another')::boolean else (e.sides -> 1 ->> 'wants_another')::boolean end as see_again
       from episodes e
      where (e.character_a = $1 or e.character_b = $1) and (e.character_a = any($2::text[]) or e.character_b = any($2::text[]))
        and e.status = 'ready' and e.visibility = 'public' and e.revealed_at >= $3 and e.revealed_at < $4
        and coalesce((e.setup ->> 'after_dark')::boolean, false) = false
      order by e.revealed_at`,
    [lead, [...suitors], since.toISOString(), until.toISOString()],
  );
  const by = new Map<string, Verdict>(suitors.map((s) => [s, { suitor: s, score: -1, see_again: 0, dates: 0, worst: null, best: null }]));
  for (const r of rows) {
    const v = by.get(r.suitor);
    if (!v) continue;
    v.score = Math.max(0, v.score) + ENDING_RANK[r.ending];
    v.dates += 1;
    if (r.see_again) v.see_again += 1;
    if (!v.worst || ENDING_RANK[r.ending] < ENDING_RANK[v.worst.ending]) v.worst = { ending: r.ending, venue: r.venue };
    if (!v.best || ENDING_RANK[r.ending] > ENDING_RANK[v.best.ending]) v.best = { ending: r.ending, venue: r.venue };
  }
  const order = new Map(suitors.map((s, i) => [s, i]));
  return [...by.values()].sort((x, y) => x.score - y.score || x.see_again - y.see_again || y.dates - x.dates || (order.get(y.suitor) ?? 0) - (order.get(x.suitor) ?? 0));
}

/**
 * Where a Sunday's verdicts start: the last ceremony held this season before that Sunday, else the season's start. The
 * finale weighs the whole season. The ceremony reads it, and so does the Sunday premiere (lib/sunday-premiere.ts) when it
 * picks the suitor in most danger, so both judge the same week.
 */
export async function verdictsSince(db: Db, seasonId: string, heldOn: string, finale: boolean, now: Date): Promise<Date> {
  const { start } = seasonWindow(now);
  if (finale) return start;
  const last = (await db.query<{ held_at: string | Date }>(`select held_at from ceremonies where season_id = $1 and held_at is not null and held_on < $2 order by held_on desc limit 1`, [seasonId, heldOn])).rows[0];
  return last ? new Date(last.held_at) : start;
}

/** A venue's phrase without its trouble ("a basement jazz bar"), as lib/season-recap.ts placeOf shortens it. */
const placeShort = (venue: string): string => {
  const phrase = venuePhrase(venue);
  return phrase.replace(/\s*\([^)]*\)/g, "").split(/,\s/)[0].split(/\s(?:with|that|on|where|for|while|during)\s/)[0].trim() || phrase;
};

/** The lead's reason, in the show's voice, for a verdict that sent someone home. */
function whyHome(name: string, v: Verdict): string {
  if (v.dates === 0) return `${name} never got a date with the lead this week.`;
  if (v.worst?.ending === "disaster") return `${name}'s date${v.worst.venue ? ` at ${placeShort(v.worst.venue)}` : ""} was a disaster, and the lead didn't forget it.`;
  if (v.best?.ending === "friends") return `${name} and the lead ended as friends, every time. Friends don't get roses.`;
  return `${name}'s week with the lead was the weakest of the house.`;
}

/**
 * The finale's pick (pure): the best of the final week's dates (`week`, worst first), the season's record (`season`,
 * worst first) breaking a tie, so the last dates matter most, as on television.
 */
export function finalRoseOf(week: readonly Verdict[], season: readonly Verdict[]): string {
  const at = (list: readonly Verdict[], id: string) => list.findIndex((v) => v.suitor === id);
  const score = (id: string) => week.find((v) => v.suitor === id)?.score ?? -1;
  return [...season].map((v) => v.suitor).sort((a, b) => score(b) - score(a) || at(season, b) - at(season, a))[0];
}

/**
 * The "next week on" line a held week ends on (pure): the next week's twist in the format's own words and who is left
 * to face it, nothing about how anything ends. Null with fewer than two left or no twist that week.
 */
export function nextWeekLine(def: SeasonFormatDef, nextWeek: number, remaining: readonly string[]): string | null {
  const twist = def.twists.find((t) => t.week === nextWeek) ?? null;
  if (!twist || remaining.length < 2) return null;
  const who = remaining.length === 2 ? remaining.join(" and ") : `${remaining.slice(0, -1).join(", ")} and ${remaining.at(-1)}`;
  return `Next week on ${def.title}: ${twist.tease} ${who} ${remaining.length === 2 ? "both want" : "all want"} the last rose.`;
}

/** What a week's ceremony decides (pure; ceremonyPlan). */
export type CeremonyPlan = { date_rose: string | null; saved: string | null; bombshell: string[]; gone: string[] };

/**
 * A week's ceremony, decided from the record (pure): the date rose (the week's best date with the lead that ended in a
 * second date: safe), the audience's save (the ballot's most-voted, among those not already safe), the bombshell's first
 * week (safe), and the lead's verdicts (worst first) sending `goCount` home from everyone else. Safety gives way when too
 * few would be left to send home: the save first, then the date rose, then the bombshell's, so a week always moves.
 */
export function ceremonyPlan(o: {
  suitors: readonly string[];
  verdicts: readonly Verdict[];
  tally: ReadonlyMap<string, number>;
  ballot: readonly string[];
  bombshell: ReadonlySet<string>;
  goCount: number;
  /** The week's two-on-one (lib/date-cards.ts): its winner holds the date rose, its loser goes first and can't be saved. */
  twoOnOne?: { kept: string; sent: string } | null;
}): CeremonyPlan {
  const inNow = new Set(o.suitors);
  const two = o.twoOnOne && inNow.has(o.twoOnOne.kept) && inNow.has(o.twoOnOne.sent) ? o.twoOnOne : null;
  const best = [...o.verdicts].reverse().find((v) => v.best?.ending === "second_date" && inNow.has(v.suitor) && !o.bombshell.has(v.suitor) && v.suitor !== two?.sent) ?? null;
  let dateRose: string | null = two?.kept ?? best?.suitor ?? null;
  const votable = o.ballot.filter((id) => inNow.has(id) && id !== dateRose && id !== two?.sent && !o.bombshell.has(id) && (o.tally.get(id) ?? 0) > 0);
  let saved: string | null = votable.sort((a, b) => (o.tally.get(b) ?? 0) - (o.tally.get(a) ?? 0) || o.ballot.indexOf(a) - o.ballot.indexOf(b))[0] ?? null;
  let bombshell = o.suitors.filter((id) => o.bombshell.has(id));
  const pool = () => {
    const p = o.verdicts.filter((v) => inNow.has(v.suitor) && v.suitor !== dateRose && v.suitor !== saved && !bombshell.includes(v.suitor));
    // The two-on-one's loser leads the way out.
    return two ? [...p.filter((v) => v.suitor === two.sent), ...p.filter((v) => v.suitor !== two.sent)] : p;
  };
  if (pool().length < o.goCount) saved = null;
  if (pool().length < o.goCount) dateRose = null;
  if (pool().length < o.goCount) bombshell = [];
  return { date_rose: dateRose, saved, bombshell, gone: pool().slice(0, o.goCount).map((v) => v.suitor) };
}

export type CeremonyRun =
  | { held: true; held_on: string; week: number; finale: boolean; went_home: string[]; final_rose: string | null }
  | { held: false; reason: "not_due" | "already" | "no_lead" | "no_suitors" | "waiting_for_finale" };

/** A suitor's own words to their person, the night a rose went elsewhere (lib/companion.ts postFromCharacter). */
export const SENT_HOME_LINES: readonly string[] = ["The rose went elsewhere. I'm fine. Mostly.", "Thanks for being in my corner."];
const FINAL_ROSE_LINES: readonly string[] = ["I got the final rose. I keep looking at it like it might change its mind.", "You were in my corner the whole way. Thank you."];
const RUNNER_UP_LINES: readonly string[] = ["Final two. Not the rose. I'm oddly okay.", "Thanks for watching every one of those dates."];

/**
 * Holds a Sunday's ceremony: claims the row (two job passes can't both hold it), reads the votes and the lead's verdicts,
 * sends the suitors home (the cast, badges, owners told, the characters' own texts), and keeps the words. The finale
 * hands the final rose instead. Idempotent through the claim; a season with no lead or no suitor holds nothing.
 */
export async function runCeremony(db: Db, def: SeasonFormatDef, heldOn: string, now: Date = new Date()): Promise<CeremonyRun> {
  if (!def.lead) return { held: false, reason: "no_lead" };
  const seasonId = seasonIdOf(now);
  const { lead, suitors } = await houseOf(db, seasonId);
  if (!lead) return { held: false, reason: "no_lead" };
  if (!suitors.length) return { held: false, reason: "no_suitors" };
  const { week, finale } = ceremonyWeek(def, heldOn, now);
  if (!finale && suitors.length <= 2) return { held: false, reason: "waiting_for_finale" };

  // The row may never have opened (two or fewer left all week, the finale, a job down all window): make it now.
  let row = await rowOf(db, heldOn);
  if (!row) {
    const names = await namesOf(db, suitors);
    await db.query(`insert into ceremonies (season_id, held_on, week, lead_id, choices, finale) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict do nothing`, [
      seasonId,
      heldOn,
      week,
      lead,
      JSON.stringify(suitors.map((id) => ({ id, name: names.get(id) ?? id }))),
      finale,
    ]);
    row = await rowOf(db, heldOn);
  }
  if (!row || row.held_at) return { held: false, reason: "already" };
  const claimed = await db.query(`update ceremonies set held_at = $3 where season_id = $1 and held_on = $2 and held_at is null returning held_on`, [seasonId, heldOn, now.toISOString()]);
  if (!claimed.rows.length) return { held: false, reason: "already" };

  // The week: since the last ceremony held this season, else the season's start. The finale weighs the whole season.
  const since = await verdictsSince(db, seasonId, heldOn, finale, now);
  const names = await namesOf(db, [lead, ...suitors]);
  const nameOf = (id: string) => shortName(names.get(id) ?? "someone");
  const leadName = nameOf(lead);
  const lines: string[] = [];
  const number = seasonNumber(seasonId);

  let goneByVote: string | null = null;
  let goneByLead: string | null = null;
  let finalRose: string | null = null;
  let votes = 0;
  let total = 0;
  let savedId: string | null = null;
  let dateRose: string | null = null;
  const verdicts = await leadVerdicts(db, lead, suitors, since, now);

  if (finale) {
    // The final rose (2026-12-08, the genre's finale): the final week's last dates decide it, the whole season breaks a
    // tie. The lobby deals the final two in turn all week (lib/suitor-due.ts), so each has their last dates with the lead.
    const lastWeek = await verdictsSince(db, seasonId, heldOn, false, now);
    const week = await leadVerdicts(db, lead, suitors, lastWeek, now);
    finalRose = finalRoseOf(week, verdicts);
    const others = suitors.filter((s) => s !== finalRose);
    lines.push(
      others.length
        ? `The last Sunday of the season. ${leadName} holds one rose, and ${others.map(nameOf).join(" and ")} ${others.length === 1 ? "waits" : "wait"} with ${nameOf(finalRose)}.`
        : `The last Sunday of the season. ${leadName} holds one rose, and only ${nameOf(finalRose)} is left to take it.`,
    );
    const w = verdicts.find((v) => v.suitor === finalRose)!;
    const lw = week.find((v) => v.suitor === finalRose);
    if (lw && lw.dates > 0) lines.push(`Each of them had a last date with ${leadName} this week. ${nameOf(finalRose)}'s ${lw.best?.ending === "second_date" ? "ended wanting more" : "said enough"}.`);
    lines.push(`The final rose goes to ${nameOf(finalRose)}: ${w.dates} ${w.dates === 1 ? "date" : "dates"} with ${leadName} this season${w.best?.ending === "second_date" ? ", and a second date among them" : ""}.`);
    if (others.length) lines.push(`${others.map(nameOf).join(" and ")} ${others.length === 1 ? "leaves" : "leave"} as the final ${others.length === 1 ? "two" : `${others.length + 1}`}.`);
  } else {
    const tally = await tallyOf(db, heldOn);
    total = [...tally.values()].reduce((s, n) => s + n, 0);
    // The bombshell (lib/bombshell.ts) is safe at their first ceremony: they walked in after the week's dates were dealt.
    const joinedNow = await import("./bombshell").then((m) => m.bombshellImmune(db, seasonId, since)).catch(() => new Set<string>());
    // The week as television runs it (2026-12-08, Dave "do all 6"): the lead hands out the roses. A date that ended in a
    // second date earned its rose on the night (the date rose: safe), the audience's vote saves one suitor (the save:
    // safe), and the lead's own dates send the weakest home, two a week while four or more are left, then one.
    const goCount = suitors.length >= 4 ? 2 : 1;
    const two = await import("./date-cards")
      .then((m) => m.twoOnOne(db, def, now, heldOn))
      .catch(soft("ceremony: the two-on-one", null));
    const twoDone = two?.kept && two.sent ? { kept: two.kept, sent: two.sent } : null;
    const plan = ceremonyPlan({ suitors, verdicts, tally, ballot: row.choices.map((c) => c.id), bombshell: joinedNow, goCount, twoOnOne: twoDone });
    if (plan.saved) votes = tally.get(plan.saved) ?? 0;
    savedId = plan.saved;
    dateRose = plan.date_rose;
    lines.push(`Sunday night at the house. ${leadName} holds ${suitors.length - plan.gone.length} ${suitors.length - plan.gone.length === 1 ? "rose" : "roses"} for ${suitors.length} suitors.`);
    if (twoDone && plan.date_rose === twoDone.kept) {
      lines.push(`Wednesday's two-on-one: ${nameOf(twoDone.kept)} and ${nameOf(twoDone.sent)} dated ${leadName} back to back. ${nameOf(twoDone.kept)} left with the rose, safe tonight.`);
    } else if (plan.date_rose) lines.push(`${nameOf(plan.date_rose)} already holds a rose: their date with ${leadName} ended in a second date, and that rose means safe tonight.`);
    for (const b of plan.bombshell) lines.push(`${nameOf(b)}, the bombshell, was safe this week: no rose needed.`);
    if (plan.saved) {
      lines.push(showCrowd(total) ? `The audience saved ${nameOf(plan.saved)}: ${votes} of ${total} ${total === 1 ? "vote" : "votes"}.` : `The audience saved ${nameOf(plan.saved)}.`);
    } else {
      lines.push(`Nobody voted to save anyone this week, so ${leadName}'s dates decided it all.`);
    }
    goneByLead = plan.gone[0] ?? null;
    // A second exit sits in eliminated_by_vote with vote_mode 'save': the column's old name, the lead's decision.
    goneByVote = plan.gone[1] ?? null;
    const v = (id: string) => verdicts.find((x) => x.suitor === id)!;
    if (goneByLead && goneByLead === twoDone?.sent) lines.push(`${nameOf(goneByLead)} lost the two-on-one, and on this show that means going home. No rose tonight.`);
    else if (goneByLead) lines.push(`${leadName}'s roses ran out before ${nameOf(goneByLead)}. ${whyHome(nameOf(goneByLead), v(goneByLead))}`);
    if (goneByVote) lines.push(`And ${nameOf(goneByVote)} goes home too. ${whyHome(nameOf(goneByVote), v(goneByVote))}`);
    const remaining = suitors.filter((s) => !plan.gone.includes(s));
    lines.push(remaining.length === 2 ? `Two remain: ${remaining.map(nameOf).join(" and ")}. The final rose on the last Sunday.` : `Still in: ${remaining.map(nameOf).join(", ")}.`);
    // The preview, last: the reveal ends on it (lib/ceremony-night.ts revealSteps' close).
    const next = nextWeekLine(def, week + 1, remaining.map(nameOf));
    if (next) lines.push(next);
  }

  const gone = [goneByVote, goneByLead].filter((s): s is string => Boolean(s));
  const remaining = finale ? (finalRose ? [finalRose] : []) : suitors.filter((s) => !gone.includes(s));
  // The limo (lib/ceremony-night.ts): who went home says a few lines on the way out, from their week and their public card.
  const exits: ExitInterview[] = [];
  const leaving: [string, "vote" | "lead"][] = finale
    ? suitors.filter((s) => s !== finalRose).map((s) => [s, "lead"] as [string, "lead"])
    : // "vote" only when people voted: with no votes the dates sent both home, and the limo says so (2026-12-08: week 1's
      // exit said "The audience sent me home" to an empty ballot).
      // Since the save (2026-12-08) every exit is the lead's call.
      gone.map((s) => [s, "lead"] as [string, "vote" | "lead"]);
  if (exitInterviewsOn() && leaving.length) {
    const cards = await db.query<{ id: string; extras: CharacterExtras | null }>(`select id, extras from characters where id = any($1)`, [leaving.map(([id]) => id)]);
    const extrasOf = new Map(cards.rows.map((r) => [r.id, publicExtras(r.extras)]));
    for (const [id, by] of leaving) {
      const v = verdicts.find((x) => x.suitor === id) ?? null;
      exits.push({ id, by, lines: exitInterview({ lead: leadName, by, week: v, extras: extrasOf.get(id), place: placeShort, finale }) });
    }
  }
  await db.query(
    `update ceremonies set eliminated_by_vote = $3, eliminated_by_lead = $4, final_rose = $5, votes = $6, total = $7, remaining = $8::jsonb, lines = $9::jsonb, exits = $10::jsonb,
            vote_mode = 'save', saved = $11, date_rose = $12
      where season_id = $1 and held_on = $2`,
    [seasonId, heldOn, goneByVote, goneByLead, finalRose, votes, total, JSON.stringify(remaining), JSON.stringify(lines), JSON.stringify(exits), savedId, dateRose],
  );

  // Who leaves with what (once a character a season), and the cast: a suitor sent home is off at once, like a withdrawal.
  const badges: [string, "suitor" | "runner_up" | "final_rose"][] = finale
    ? suitors.map((s) => [s, s === finalRose ? "final_rose" : "runner_up"] as [string, "runner_up" | "final_rose"])
    : gone.map((s) => [s, "suitor"] as [string, "suitor"]);
  for (const [id, badge] of badges) {
    await db.query(`insert into suitor_badges (season_id, character_id, badge, week) values ($1, $2, $3, $4) on conflict do nothing`, [seasonId, id, badge, week]);
  }
  if (gone.length) {
    await db.query(`update season_casts set withdrawn_at = $3 where season_id = $1 and character_id = any($2::text[]) and withdrawn_at is null`, [seasonId, gone, now.toISOString()]);
    forgetLoadedSeasonCast();
  }

  // The owners hear, and the characters text whoever opted in to hear from them.
  const seasonWord = number ? `Season ${number}` : "this season";
  const owners = (
    await db.query<{ id: string; owner_id: string | null; is_house: boolean }>(`select id, owner_id, is_house from characters where id = any($1) and owner_id is distinct from 'deleted'`, [
      [...gone, ...(finale ? suitors : [])],
    ])
  ).rows.filter((r) => !r.is_house && r.owner_id);
  const { postFromCharacter } = await import("./companion");
  for (const o of owners) {
    const name = nameOf(o.id);
    const kind = finale ? (o.id === finalRose ? "final_rose" : "runner_up") : "suitor";
    await notify(db, o.owner_id, {
      kind: "ceremony_held",
      title: kind === "final_rose" ? `🌹 ${name} got the final rose` : kind === "runner_up" ? `🥀 ${name} was ${leadName}'s final two` : `🥀 ${name} went home from The Botchelor`,
      body:
        kind === "final_rose"
          ? `${leadName} chose ${name} on the last Sunday of ${seasonWord}. The season recap tells it.`
          : kind === "runner_up"
            ? `${name} made it to the final rose and came second. A ${seasonWord} runner-up.`
            : `${lines.find((l) => l.includes(name)) ?? `${name} went home at the week ${week} rose ceremony.`} ${name} keeps a ${seasonWord} suitor badge.`,
      link: `/characters/${o.id}`,
    });
    const opted = await db.query(`select 1 from companion_threads where user_id = $1 and character_id = $2 and muted_proactive = false and paused_at is null`, [o.owner_id, o.id]);
    if (opted.rows.length) {
      await postFromCharacter(db, {
        userId: o.owner_id!,
        characterId: o.id,
        lines: kind === "final_rose" ? FINAL_ROSE_LINES : kind === "runner_up" ? RUNNER_UP_LINES : SENT_HOME_LINES,
        now,
        kind: "ceremony",
        dedupeKey: `ceremony:${seasonId}-${week}`,
      }).catch(() => null);
    }
  }

  // What tonight did to each of them, kept for good (lib/character-canon.ts): their history, and a small mark on how they date.
  await writeCeremonyCanon(db, seasonId).catch(soft("ceremony: the canon", 0));

  // The voters hear how it went (the card on /watch tells the whole ceremony).
  const voters = (await db.query<{ user_id: string }>(`select user_id from ceremony_votes where held_on = $1`, [heldOn])).rows.map((v) => v.user_id);
  const voterIds = voters.filter((v) => !owners.some((o) => o.owner_id === v));
  if (voterIds.length) {
    await notifyAll(db, voterIds, {
      kind: "ceremony_held",
      title: finale ? `🌹 The final rose went to ${nameOf(finalRose!)}` : `🥀 The rose ceremony: ${gone.map(nameOf).join(" and ")} went home`,
      body: lines.slice(1, 3).join(" "),
      link: "/watch#rose-ceremony",
    }).catch(() => {});
  }
  return { held: true, held_on: heldOn, week, finale, went_home: gone, final_rose: finalRose };
}

/**
 * The hourly lobby job's part: open the next Sunday's vote once it's Thursday, and hold today's ceremony at the
 * ceremony hour. A Sunday whose ceremony no pass held (at 23 there is one pass a Sunday, and a pass can fail) is held on
 * Monday's passes before CEREMONY_CATCH_UP_HOURS, in the same season. Null when the season's format has no lead or
 * nothing was due.
 */
export async function runDueCeremony(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<CeremonyRun | null> {
  const def = await seasonFormatNow(db, now);
  if (!def.lead) return null;
  await ensureCeremonyVote(db, def, now).catch(() => null);
  const heldOn = nextCeremonySunday(def, now);
  if (heldOn && heldOn === dayId(now) && now.getUTCHours() >= ceremonyHourUtc(env)) return runCeremony(db, def, heldOn, now);
  const yesterday = dayId(new Date(now.getTime() - DAY_MS));
  if (now.getUTCDay() !== 1 || now.getUTCHours() >= CEREMONY_CATCH_UP_HOURS || !ceremonySundays(def, now).includes(yesterday)) return null;
  const missed = await rowOf(db, yesterday);
  return missed?.held_at ? null : runCeremony(db, def, yesterday, now);
}

export type CeremonyFace = { id: string; name: string; hue: number | null; portrait: string | null; house: boolean };
export type SuitorState = "in" | "out" | "final_rose" | "runner_up";

export type CeremonyBoard = {
  title: string;
  /** With their rose shot (lib/show-shots.ts) once it's drawn: the card shows them holding it out. */
  /** `textable`: a stranger can text the lead now (the Companion): the card offers it before the ceremony. */
  lead: CeremonyFace & { rose: string | null; textable: boolean };
  suitors: (CeremonyFace & { state: SuitorState; week: number | null })[];
  /** The next ceremony (today's until it's held), when the season has one left. */
  next: { held_on: string; runs_at: string; week: number; finale: boolean } | null;
  /** The open vote, with counts once this viewer has voted (as on the situation vote). */
  vote: { held_on: string; closes_at: string; choices: { id: string; name: string; votes: number }[]; my_pick: string | null; total: number } | null;
  /**
   * This week's date cards (lib/date-cards.ts): each suitor still in and whether they've had their one-on-one with the
   * lead since the last ceremony, and the week's two-on-one once its pair is set (the winner and loser once both aired).
   */
  date_cards: { face: CeremonyFace; dated: boolean }[];
  /** One of this week's texts to the lead from a plan member who let it be quoted, unsigned (lib/viewer-quotes.ts). */
  viewer_quote?: { text: string; at: string } | null;
  two_on_one: { day: string; pair: [CeremonyFace, CeremonyFace]; kept: CeremonyFace | null; sent: CeremonyFace | null } | null;
  /** The newest ceremony held, in the show's words. */
  last: {
    held_on: string;
    week: number;
    finale: boolean;
    lines: string[];
    went_home: CeremonyFace[];
    final_rose: CeremonyFace | null;
    votes: number;
    total: number;
    /** For the staged reveal (lib/ceremony-night.ts): who kept a rose, who each went home by, the runners-up, the limo. */
    kept: CeremonyFace[];
    voted_out: CeremonyFace | null;
    /** Nobody voted: the "voted out" suitor went home by the lead's dates too (runCeremony), and the reveal says so. */
    no_vote: boolean;
    /** The audience's save, and the week's date rose (a second date with the lead): both safe before the roses. */
    saved: CeremonyFace | null;
    date_rose: CeremonyFace | null;
    textable: string[];
    lead_out: CeremonyFace | null;
    runners_up: CeremonyFace[];
    exits: ExitInterview[];
  } | null;
  /**
   * Open casting (lib/casting.ts): "Walk-ons this week" in words (the count under the empty-room rule) and the people's
   * rose once the finale handed it out. Null with casting switched off.
   */
  walk_ons: { line: string | null; peoples_rose: { id: string; name: string; roses: number } | null } | null;
  /**
   * The week's house challenge (lib/house-conflict.ts): who won the lead's next date, which day it is, and where the
   * scene is. From today's prize or the next one; null without one (or once its day has passed).
   */
  challenge: { winner: CeremonyFace; title: string | null; day: string; scene_path: string | null } | null;
  /** The bombshell (lib/bombshell.ts): the mid-season vote while it's open, or who walked in. */
  bombshell: BombshellBoard | null;
  /** "Previously on" (lib/season-story.ts): the night's opening lines. */
  previously: string[] | null;
  /** The staged reveal is on (lib/ceremony-night.ts CEREMONY_REVEAL). */
  staged: boolean;
  /** The season page, where the tea and the fantasy league are. */
  season_path: string;
  /** The Suitors Tell All is open or aired (lib/tell-all.ts): after the final rose. */
  tell_all: boolean;
  /**
   * How many of the season's suitors are people's own characters (not the house's, not made by the show's own agents:
   * lib/our-traffic.ts loadHouseIds), so the card says "your characters" only when some are. Left out, none.
   */
  players?: number;
};

/** Somebody there's nothing to show of any more: their place in what happened stays, and no id or name of theirs. */
const SOMEBODY: CeremonyFace = { id: "", name: "A suitor", hue: null, portrait: null, house: false };
export const faceIn =
  (faces: ReadonlyMap<string, CeremonyFace>) =>
  (id: string): CeremonyFace =>
    faces.get(id) ?? SOMEBODY;

/** The faces of these characters, without any that's off the show (lib/brought.ts). */
export async function facesOf(db: Db, ids: readonly string[]): Promise<{ faces: Map<string, CeremonyFace>; roses: Map<string, string> }> {
  if (!ids.length) return { faces: new Map(), roses: new Map() };
  // With each one's rose shot (lib/show-shots.ts) in the same read: the card shows the lead holding theirs out.
  const { rows } = await db.query<CeremonyFace & { rose_id: string | null }>(
    `select c.id, c.name, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait, c.is_house as house, ${shotsJsonSql("c.id")} ->> 'rose' as rose_id
       from characters c where c.id = any($1) and not ${offShowSql("c")}`,
    [[...ids]],
  );
  return {
    faces: new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, hue: r.hue, portrait: r.portrait, house: r.house }])),
    roses: new Map(rows.flatMap((r) => (r.rose_id ? [[r.id, shotUrl(r.rose_id)] as const] : []))),
  };
}

/** One held ceremony as its share card draws it (app/api/og/ceremony/[day]): who kept a rose, who went home, the final rose. */
export type CeremonyResult = {
  title: string;
  held_on: string;
  week: number;
  finale: boolean;
  lead: CeremonyFace;
  kept: CeremonyFace[];
  went_home: CeremonyFace[];
  final_rose: CeremonyFace | null;
  /** Who the night's last rose went to, as the staged reveal tells it (lib/ceremony-night.ts): the final rose at a finale. */
  last_rose: CeremonyFace | null;
};

/**
 * A held ceremony by its Sunday (YYYY-MM-DD), for its share card (2026-11-28, Dave: "a ceremony result card"): only
 * what the Botchelor card already shows everyone once it's held. Null for a day with no held ceremony. Two reads.
 */
export async function ceremonyResult(db: Db, heldOn: string): Promise<CeremonyResult | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heldOn)) return null;
  const row = (
    await db.query<Pick<CeremonyRow, "season_id" | "held_on" | "week" | "lead_id" | "finale" | "eliminated_by_vote" | "eliminated_by_lead" | "final_rose" | "remaining" | "choices">>(
      `select season_id, held_on, week, lead_id, choices, finale, eliminated_by_vote, eliminated_by_lead, final_rose, remaining
         from ceremonies where held_on = $1 and held_at is not null limit 1`,
      [heldOn],
    )
  ).rows[0];
  if (!row) return null;
  // A finale's runners-up are everyone in it but the winner; a week's, whoever the vote and the lead sent home.
  const home = row.finale
    ? (row.choices ?? []).map((c) => c.id).filter((id) => id !== row.final_rose)
    : [row.eliminated_by_vote, row.eliminated_by_lead].filter((s): s is string => Boolean(s));
  const kept = row.finale ? [] : (row.remaining ?? []);
  const [{ faces }, def] = await Promise.all([
    facesOf(db, [row.lead_id, ...kept, ...home, ...(row.final_rose ? [row.final_rose] : [])]),
    seasonFormatNow(db, new Date(`${row.held_on}T12:00:00Z`)).catch(() => null),
  ]);
  const face = faceIn(faces);
  const keptFaces = roseOrder(kept.map(face), row.held_on);
  return {
    title: def?.title ?? "The Botchelor",
    held_on: row.held_on,
    week: row.week,
    finale: row.finale,
    lead: face(row.lead_id),
    kept: keptFaces,
    went_home: home.map(face),
    final_rose: row.final_rose ? face(row.final_rose) : null,
    last_rose: row.finale ? (row.final_rose ? face(row.final_rose) : null) : row.eliminated_by_lead ? (keptFaces.at(-1) ?? null) : null,
  };
}

/** The card's headline: "Mara got the final rose" at a finale, else the last rose of the night. */
export function resultHeadline(result: Pick<CeremonyResult, "finale" | "last_rose" | "kept">): string {
  if (result.last_rose) return `${shortName(result.last_rose.name)} got the ${result.finale ? "final" : "last"} rose`;
  return result.kept.length ? `${result.kept.length} ${result.kept.length === 1 ? "rose" : "roses"}, handed out` : "The roses are handed out";
}

/** The Botchelor card's data for one viewer (/watch): null on any season without a lead, so a classic page is unchanged. */
export async function ceremonyBoard(db: Db, viewerId: string | null, now: Date = new Date()): Promise<CeremonyBoard | null> {
  const def = await seasonFormatNow(db, now);
  if (!def.lead) return null;
  const seasonId = seasonIdOf(now);
  // The walk-ons' line (open casting), started now so it rides alongside the board's own reads. Imported here:
  // lib/casting.ts reads this module's hour and house.
  const walkOnsP = import("./casting").then((m) => m.walkOnsLine(db, viewerId, now)).catch(() => null);
  const bombshellP = import("./bombshell").then((m) => m.bombshellBoard(db, viewerId, now)).catch(() => null);
  const previouslyP = import("./season-story").then((m) => m.seasonPreviously(db, seasonId, now)).catch(() => null);
  const { lead, suitors } = await houseOf(db, seasonId);
  if (!lead) return null;
  const [all, badges, lastRow] = await Promise.all([
    db.query<{ character_id: string }>(`select character_id from season_casts where season_id = $1 and source = 'suitor' order by slot`, [seasonId]),
    // The suitors' badges only: the people's rose is a walk-on's (lib/casting.ts), never a suitor's state.
    db.query<{ character_id: string; badge: "suitor" | "runner_up" | "final_rose"; week: number }>(`select character_id, badge, week from suitor_badges where season_id = $1 and badge <> 'peoples_rose'`, [seasonId]),
    db.query<CeremonyRow>(
      `select season_id, held_on, week, lead_id, choices, finale, held_at, eliminated_by_vote, eliminated_by_lead, final_rose, votes, total, remaining, lines, exits,
              vote_mode, saved, date_rose
         from ceremonies where season_id = $1 and held_at is not null order by held_on desc limit 1`,
      [seasonId],
    ),
  ]);
  const ids = [lead, ...all.rows.map((r) => r.character_id)];
  const { faces, roses } = await facesOf(db, ids);
  const badgeOf = new Map(badges.rows.map((b) => [b.character_id, b]));
  const cast = all.rows.map((r) => r.character_id).filter((id) => faces.has(id));
  const players = await peoplesSuitors(db, cast).catch(() => 0);
  const face = faceIn(faces);
  const suitorCards = cast.map((id) => {
    const b = badgeOf.get(id);
    const state: SuitorState = b ? (b.badge === "suitor" ? "out" : b.badge) : suitors.includes(id) ? "in" : "out";
    return { ...face(id), state, week: b?.week ?? null };
  });

  const heldOn = nextCeremonySunday(def, now);
  const row = heldOn ? await rowOf(db, heldOn) : null;
  const next = heldOn && (!row || !row.held_at) ? { held_on: heldOn, runs_at: ceremonyRunsAt(heldOn).toISOString(), ...ceremonyWeek(def, heldOn, now) } : null;
  let vote: CeremonyBoard["vote"] = null;
  if (row && !row.held_at && row.choices.length >= 2) {
    const [tally, mine] = await Promise.all([
      tallyOf(db, row.held_on),
      viewerId ? db.query<{ pick: string }>(`select pick from ceremony_votes where held_on = $1 and user_id = $2`, [row.held_on, viewerId]) : Promise.resolve({ rows: [] as { pick: string }[] }),
    ]);
    vote = {
      held_on: row.held_on,
      closes_at: ceremonyRunsAt(row.held_on).toISOString(),
      choices: row.choices.filter((c) => suitors.includes(c.id)).map((c) => ({ id: c.id, name: c.name, votes: tally.get(c.id) ?? 0 })),
      my_pick: mine.rows[0]?.pick ?? null,
      total: [...tally.values()].reduce((s, n) => s + n, 0),
    };
  }
  const lr = lastRow.rows[0];
  // Who a stranger can text among the lead and the night's exits (the Companion's rules, companionEligibleSql): the card
  // offers "Text <lead>" before Sunday, and the limo offers each exit one tap to text them (2026-12-08).
  const textIds = [lead, ...(lr ? [lr.eliminated_by_vote, lr.eliminated_by_lead].filter((s): s is string => Boolean(s)) : [])];
  const textable = companionOpen()
    ? (await db.query<{ id: string }>(`select c.id from characters c where c.id = any($1::text[]) and c.visibility = 'public' and ${companionEligibleSql("c", "$2", "$3")}`, [textIds, "", DELETED_OWNER])).rows.map((r) => r.id)
    : [];
  const last: CeremonyBoard["last"] = lr
    ? {
        held_on: lr.held_on,
        week: lr.week,
        finale: lr.finale,
        lines: lr.lines ?? [],
        went_home: [lr.eliminated_by_vote, lr.eliminated_by_lead].filter((s): s is string => Boolean(s)).map(face),
        final_rose: lr.final_rose ? face(lr.final_rose) : null,
        votes: lr.votes ?? 0,
        total: lr.total ?? 0,
        kept: lr.finale ? [] : (lr.remaining ?? []).map(face),
        voted_out: lr.eliminated_by_vote ? face(lr.eliminated_by_vote) : null,
        // Since 2026-12-08 the vote saves (vote_mode 'save') and both exits are the lead's; before, an empty ballot did.
        no_vote: (lr.total ?? 0) === 0 || lr.vote_mode === "save",
        saved: lr.saved ? face(lr.saved) : null,
        textable,
        date_rose: lr.date_rose ? face(lr.date_rose) : null,
        lead_out: lr.eliminated_by_lead ? face(lr.eliminated_by_lead) : null,
        runners_up: lr.finale ? suitorCards.filter((x) => x.state === "runner_up").map(({ state: _s, week: _w, ...f }) => f) : [],
        exits: Array.isArray(lr.exits) ? emptyVoteExits(lr.exits, lr.vote_mode === "save" ? 0 : (lr.total ?? 0), shortName(face(lead).name)).filter((e) => faces.has(e.id)) : [],
      }
    : null;
  // The week's date cards and the two-on-one (lib/date-cards.ts), from the dates aired since the last ceremony.
  let date_cards: CeremonyBoard["date_cards"] = [];
  let two_on_one: CeremonyBoard["two_on_one"] = null;
  if (next && !next.finale) {
    const since = await verdictsSince(db, seasonId, next.held_on, false, now);
    const week = await leadVerdicts(db, lead, suitors, since, now).catch(soft("board: the week's dates", [] as Verdict[]));
    const { dateCards, twoOnOne } = await import("./date-cards");
    date_cards = dateCards(suitors, new Set(week.filter((v) => v.dates > 0).map((v) => v.suitor))).map((c) => ({ face: face(c.id), dated: c.dated }));
    const two = await twoOnOne(db, def, now, next.held_on).catch(soft("board: the two-on-one", null));
    if (two) two_on_one = { day: two.day, pair: [face(two.pair[0]), face(two.pair[1])], kept: two.kept ? face(two.kept) : null, sent: two.sent ? face(two.sent) : null };
  }
  // The week's challenge prize, from the loaded cast (lib/season-cast.ts housePrizes): no read of its own.
  const today = dayId(now);
  // A plan member's text to the lead this week, quoted unsigned with their say-so (lib/viewer-quotes.ts); not after the finale.
  const viewer_quote = next
    ? await import("./viewer-quotes").then((m) => m.viewerQuote(db, lead, new Date(now.getTime() - 7 * DAY_MS), now)).catch(soft("board: a viewer's text", null))
    : null;
  const prize = housePrizes(now).find((p) => p.kind === "lead_date" && p.day >= today && suitors.includes(p.winner)) ?? null;
  const challenge: CeremonyBoard["challenge"] = prize
    ? { winner: face(prize.winner), title: prize.title, day: prize.day, scene_path: prize.scene ? `/house?scene=${encodeURIComponent(prize.scene)}#scene-${prize.scene}` : null }
    : null;
  return { title: def.title, lead: { ...face(lead), rose: roses.get(lead) ?? null, textable: textable.includes(lead) }, suitors: suitorCards, next, vote, date_cards, two_on_one, viewer_quote, last, walk_ons: await walkOnsP, challenge, bombshell: await bombshellP, previously: await previouslyP, staged: ceremonyRevealOn(), season_path: seasonPath(seasonId), tell_all: tellAllOn() && Boolean(last?.finale && (await db.query(`select 1 from tell_alls where season_id = $1`, [seasonId])).rows.length), players };
}

/**
 * How many of `ids` are people's own characters: not a house character, and not made by the show's own accounts (the
 * producers' picks and the house fill are, lib/season-cast.ts suitorQueue; an approved applicant isn't).
 */
export async function peoplesSuitors(db: Db, ids: readonly string[]): Promise<number> {
  if (!ids.length) return 0;
  const { loadHouseIds } = await import("./our-traffic");
  const ours = await loadHouseIds(db);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from characters c
      where c.id = any($1::text[]) and not c.is_house and c.owner_id is not null and c.owner_id <> 'deleted' and c.owner_id <> all($2::text[])`,
    [[...ids], ours],
  );
  return rows[0]?.n ?? 0;
}

export type CeremonySummary = {
  season_id: string;
  lead: { id: string; name: string } | null;
  ceremonies: {
    week: number;
    held_on: string;
    held_at: string | null;
    finale: boolean;
    eliminated_by_vote: { id: string; name: string } | null;
    eliminated_by_lead: { id: string; name: string } | null;
    final_rose: { id: string; name: string } | null;
    votes: number;
    total: number;
    remaining: { id: string; name: string }[];
    lines: string[];
  }[];
  badges: { character_id: string; name: string; badge: string; week: number }[];
  /** The walk-on with the most roses, named on the season's last Sunday (lib/casting.ts); null until then. */
  peoples_rose: { id: string; name: string; roses: number } | null;
};

/** A season's ceremonies in order, names resolved: for the clip scripts (scripts/clips/*) and the recap. */
export async function ceremonySummary(db: Db, seasonId: string): Promise<CeremonySummary> {
  const [{ lead }, rows, badges, peoplesRose] = await Promise.all([
    houseOf(db, seasonId),
    db.query<CeremonyRow>(
      `select season_id, held_on, week, lead_id, choices, finale, held_at, eliminated_by_vote, eliminated_by_lead, final_rose, votes, total, remaining, lines
         from ceremonies where season_id = $1 and held_at is not null order by held_on`,
      [seasonId],
    ),
    db.query<{ character_id: string; badge: string; week: number }>(`select character_id, badge, week from suitor_badges where season_id = $1 order by week, badge`, [seasonId]),
    import("./casting").then((m) => m.peoplesRoseOf(db, seasonId)).catch(() => null),
  ]);
  const ids = new Set<string>([...(lead ? [lead] : []), ...badges.rows.map((b) => b.character_id)]);
  for (const r of rows.rows) for (const id of [r.eliminated_by_vote, r.eliminated_by_lead, r.final_rose, ...(r.remaining ?? [])]) if (id) ids.add(id);
  const { faces } = await facesOf(db, [...ids]);
  const who = (id: string | null) => {
    const f = id ? faceIn(faces)(id) : null;

    return f && { id: f.id, name: f.name };
  };
  return {
    season_id: seasonId,
    lead: who(lead),
    ceremonies: rows.rows.map((r) => ({
      week: r.week,
      held_on: r.held_on,
      held_at: r.held_at ? new Date(r.held_at).toISOString() : null,
      finale: r.finale,
      eliminated_by_vote: who(r.eliminated_by_vote),
      eliminated_by_lead: who(r.eliminated_by_lead),
      final_rose: who(r.final_rose),
      votes: r.votes ?? 0,
      total: r.total ?? 0,
      remaining: (r.remaining ?? []).map((id) => who(id)!),
      lines: r.lines ?? [],
    })),
    badges: badges.rows.flatMap((b) => {
      const f = faces.get(b.character_id);

      return f ? [{ ...b, name: f.name }] : [];
    }),
    peoples_rose: peoplesRose,
  };
}

/** The season recap's award (lib/season-recap.ts): the final rose, when the season held a finale. Null otherwise. */
export async function finalRoseAward(db: Db, seasonId: string): Promise<{ title: string; name: string; detail: string; chars: CeremonyFace[] } | null> {
  const row = (await db.query<{ final_rose: string; lead_id: string; week: number }>(`select final_rose, lead_id, week from ceremonies where season_id = $1 and finale and final_rose is not null`, [seasonId])).rows[0];
  if (!row) return null;
  const { faces } = await facesOf(db, [row.final_rose, row.lead_id]);
  const rose = faces.get(row.final_rose);
  const lead = faces.get(row.lead_id);
  if (!rose || !lead) return null;
  return { title: "The final rose", name: shortName(rose.name), detail: `${shortName(lead.name)}'s pick on the last Sunday, after ${row.week} ${row.week === 1 ? "ceremony" : "ceremonies"}.`, chars: [lead, rose] };
}

/** What a character left a Botchelor season with, for its page and lists: null when it was never a suitor. */
export async function suitorBadgesOf(db: Db, characterId: string): Promise<{ season_id: string; badge: string; label: string }[]> {
  const { rows } = await db.query<{ season_id: string; badge: string }>(`select season_id, badge from suitor_badges where character_id = $1 order by season_id`, [characterId]);
  return rows.map((r) => {
    const n = seasonNumber(r.season_id);
    const season = n ? `Season ${n}` : r.season_id;
    return { ...r, label: r.badge === "final_rose" ? `${season} final rose` : r.badge === "runner_up" ? `${season} runner-up` : r.badge === "peoples_rose" ? `${season} people's rose` : `${season} suitor` };
  });
}
