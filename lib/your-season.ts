/**
 * Your Season (docs/your-season.md, 2026-12-11): a person is the lead of a private season of their own. Six of the
 * house cast court them over three rounds: two dates a round (each one a step-in date, lib/step-in.ts, on the same
 * daily free date and the same caps), texts in between (their companion threads, which know where each suitor stands),
 * and a rose ceremony after each round where the person sends suitors home: six, then four, then two, then one. The
 * last one standing is their companion, and that thread remembers the season.
 *
 * Private, start to finish: nothing here airs, it changes nothing on the show, and the show changes nothing here.
 * $0 beyond the dates and replies themselves: the ceremony's texts are written lines (no model call), and the dates
 * and texts cost what they cost anywhere else, under their own limits.
 *
 * Who: an account past the 18+ gate. A first season is free; another one is part of the Companion Plan.
 */
import { isAdmin } from "./admins";
import { track } from "./analytics";
import { postFromCharacter } from "./companion";
import { companionAllowance } from "./companion-plan";
import type { Db } from "./db";
import { HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import { english, msg, type T, told, type Told, type Vars } from "./i18n/translate";
import { characterPortrait } from "./portraits";
import { type Ending } from "./rules";
import { firstNameOf } from "./social/person-names";
import { soft } from "./soft";
import type { CrisisResources } from "./crisis";
import { saysMinor } from "./age-said";
import { yourSeasonOpen } from "./your-season-switch";
import { aboutThemselves, personaProblem, startStepIn, type Persona, type StepInNext, type StepInWho } from "./step-in";

export const YOUR_SEASON_PATH = "/your-season";

export const SEASON_SUITORS = 6;
/** Each round: how many dates before its ceremony, and how many roses the ceremony has. */
export const SEASON_ROUNDS = [
  { dates: 2, roses: 4 },
  { dates: 2, roses: 2 },
  { dates: 2, roses: 1 },
] as const;
export const SEASON_INTO = ["women", "men", "everyone"] as const;
export type SeasonInto = (typeof SEASON_INTO)[number];

type Suitor = { id: string; out: number | null };
type SeasonDate = { episode_id: string; with: string; round: number };
type SeasonRow = {
  id: string;
  user_id: string;
  status: "open" | "done" | "left";
  likes: SeasonInto;
  persona: Persona;
  suitors: Suitor[];
  dates: SeasonDate[];
  round: number;
  winner_id: string | null;
  started_at: string;
  ended_at: string | null;
};
const COLUMNS = "id, user_id, status, likes, persona, suitors, dates, round, winner_id, started_at, ended_at";

/* ------------------------------------------------- who's in it ------------------------------------------------- */

/** A number from a string, the same every time: the deal's seed. */
function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The six suitors for a season: from the house cast anyone can date (never a premium one), the ones the person is
 * into first, dealt by the seed. Pure. "everyone" takes three and three where it can.
 */
export function dealSuitors(into: SeasonInto, seed: string, pool: readonly HouseCharacter[] = HOUSE_CHARACTERS): string[] {
  const n = seedOf(seed);
  const women = shuffled(pool.filter((c) => c.pronouns === "she/her"), n);
  const men = shuffled(pool.filter((c) => c.pronouns === "he/him"), n ^ 0x9e3779b9);
  const others = shuffled(pool.filter((c) => c.pronouns === "they/them"), n ^ 0x85ebca6b);
  const half = Math.ceil(SEASON_SUITORS / 2);
  const order =
    into === "women" ? [...women, ...others, ...men] : into === "men" ? [...men, ...others, ...women] : [...women.slice(0, half), ...men.slice(0, half), ...others, ...women.slice(half), ...men.slice(half)];
  return shuffled(order.slice(0, SEASON_SUITORS), n ^ 0xc2b2ae35).map((c) => c.id);
}

const houseById = new Map(HOUSE_CHARACTERS.map((c) => [c.id, c]));
const nameOf = (id: string): string => houseById.get(id)?.name ?? "Someone";
const firstOf = (id: string): string => firstNameOf(nameOf(id));
const inIt = (s: Pick<SeasonRow, "suitors">): string[] => s.suitors.filter((x) => x.out === null).map((x) => x.id);
const listOf = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/* -------------------------------------------------- the texts -------------------------------------------------- */

/** One of a few written lines, the same one for the same season and suitor. */
const pick = (lines: readonly string[][], seed: string): string[] => lines[seedOf(seed) % lines.length];

const HELLO = (you: string): string[][] => [
  [`So I'm one of your six, ${you}.`, "No pressure. Some pressure."],
  [`${you}. Hi. I hear there are five others.`, "I plan to be the one you remember."],
  [`I got the call: your season, six of us, one of you.`, "Ask me anything before the others get to you."],
];
const KEPT = (you: string): string[][] => [
  ["You kept me.", `I wasn't sure you would, ${you}. Thank you for the rose.`],
  ["A rose. For me.", "I'm going to be insufferable about this for at least a day."],
  [`Still here, ${you}.`, "Next date, I'm picking the place."],
];
const HOME = (you: string): string[][] => [
  [`So that's me going home, ${you}.`, "No hard feelings. A few medium ones.", "You know where to find me."],
  ["No rose. Understood.", `I liked getting to know you, ${you}. I mean that.`],
  ["Well. I packed light, at least.", `Take care of yourself, ${you}. And pick someone who makes you laugh.`],
];
const WON = (you: string): string[][] => [
  [`It's me. You picked me, ${you}.`, "I had a whole gracious-loser speech ready. I'm thrilled I get to throw it away.", "So. Where were we?"],
  ["The last rose.", `${you}, I don't have a clever line. I'm just really glad.`, "Now it's only us. Tell me about your day."],
];

/** A written text from a suitor, into their thread with the person. Best effort: the season goes on without it. */
async function textFrom(db: Db, season: Pick<SeasonRow, "id" | "user_id" | "persona">, suitorId: string, kind: "hello" | "kept" | "home" | "won", round: number, now: Date): Promise<void> {
  const you = firstNameOf(season.persona.name);
  const lines = pick({ hello: HELLO, kept: KEPT, home: HOME, won: WON }[kind](you), `${season.id}:${suitorId}:${kind}`);
  await postFromCharacter(db, { userId: season.user_id, characterId: suitorId, lines, now, kind: "your_season", dedupeKey: `your_season:${season.id}.${kind}.${round}` }).catch(
    soft("your season: a suitor's text", null),
  );
}

/* ---------------------------------------------- reading a season ---------------------------------------------- */

const loadOpen = async (db: Db, userId: string): Promise<SeasonRow | null> =>
  (await db.query<SeasonRow>(`select ${COLUMNS} from your_seasons where user_id = $1 and status = 'open' order by started_at desc limit 1`, [userId])).rows[0] ?? null;
const loadLatest = async (db: Db, userId: string): Promise<SeasonRow | null> =>
  (await db.query<SeasonRow>(`select ${COLUMNS} from your_seasons where user_id = $1 and status <> 'left' order by started_at desc limit 1`, [userId])).rows[0] ?? null;

type DateState = SeasonDate & { status: "generating" | "ready"; ending: Ending | null; best_line: string | null };
/** A season's dates as they stand: one a person left is gone (lib/step-in.ts leaveStepIn deletes it), so it isn't here. */
async function datesOf(db: Db, season: Pick<SeasonRow, "dates">): Promise<DateState[]> {
  if (!season.dates.length) return [];
  const rows = (
    await db.query<{ id: string; status: "generating" | "ready"; ending: Ending | null; best_line: string | null }>(`select id, status, ending, best_line from episodes where id = any($1)`, [
      season.dates.map((d) => d.episode_id),
    ])
  ).rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return season.dates.flatMap((d) => {
    const e = byId.get(d.episode_id);
    return e ? [{ ...d, status: e.status, ending: e.status === "ready" ? e.ending : null, best_line: e.status === "ready" ? e.best_line : null }] : [];
  });
}

export type YourSeasonSuitor = { id: string; name: string; first: string; portrait: string | null; out: number | null; dates: number; archetype: string };
export type YourSeasonDate = { episode_id: string; with: string; round: number; done: boolean; ending: Ending | null; best_line: string | null };
export type YourSeasonNext =
  | { kind: "resume"; episode_id: string; with: string }
  | { kind: "date"; left: number; choices: string[] }
  | { kind: "ceremony"; roses: number; among: string[]; final: boolean }
  | { kind: "over"; winner: string | null };
export type YourSeasonView = {
  id: string;
  status: "open" | "done";
  you: string;
  round: number;
  rounds: number;
  suitors: YourSeasonSuitor[];
  dates: YourSeasonDate[];
  next: YourSeasonNext;
  /** What the house is saying about it: written from what has happened, never a model call. */
  chatter: string[];
  started_at: string;
};

/** What comes next in a season: a date to finish, a date to start, the round's ceremony, or nothing. Pure. */
export function seasonNext(season: Pick<SeasonRow, "status" | "round" | "suitors" | "winner_id">, dates: readonly Pick<DateState, "episode_id" | "with" | "round" | "status">[]): YourSeasonNext {
  if (season.status !== "open" || season.round > SEASON_ROUNDS.length) return { kind: "over", winner: season.winner_id };
  const open = dates.find((d) => d.status === "generating");
  if (open) return { kind: "resume", episode_id: open.episode_id, with: open.with };
  const rule = SEASON_ROUNDS[season.round - 1];
  const still = season.suitors.filter((s) => s.out === null).map((s) => s.id);
  const had = dates.filter((d) => d.round === season.round && d.status === "ready");
  if (had.length >= rule.dates) return { kind: "ceremony", roses: rule.roses, among: still, final: season.round === SEASON_ROUNDS.length };
  // Whoever hasn't had a date this round comes first: in the last round that is the other finalist.
  const dated = new Set(had.map((d) => d.with));
  return { kind: "date", left: rule.dates - had.length, choices: [...still.filter((id) => !dated.has(id)), ...still.filter((id) => dated.has(id))] };
}

const ENDING_WORDS: Record<Ending, string> = { second_date: "went well", friends: "ended as friends", disaster: "went badly" };

/** The house's chatter about a season, newest first: written from what happened, in the reader's language. Pure. */
export function seasonChatter(
  season: Pick<SeasonRow, "id" | "suitors" | "round" | "status" | "winner_id">,
  dates: readonly Pick<DateState, "with" | "round" | "status" | "ending">[],
  you: string,
  t: T = english,
): string[] {
  const lines: string[] = [];
  const still = season.suitors.filter((s) => s.out === null).map((s) => s.id);
  if (season.status === "done" && season.winner_id) lines.push(t("{name}: \"The house is very quiet. I'm not complaining.\"", { name: firstOf(season.winner_id) }));
  for (const round of [3, 2, 1]) {
    const home = season.suitors.filter((s) => s.out === round).map((s) => s.id);
    if (home.length) lines.push(t("After the round {n} roses, the bags were packed for: {names}.", { n: round, names: home.map(firstOf).join(", ") }));
    for (const d of dates.filter((x) => x.round === round && x.status === "ready").reverse()) {
      const rival = season.suitors.find((s) => s.id !== d.with && (s.out === null || s.out >= round));
      const vars = { name: firstOf(d.with), you, rival: rival ? firstOf(rival.id) : "" };
      lines.push(
        d.ending === "second_date"
          ? rival
            ? t("{name} came back from the date with {you} humming. {rival} left the room.", vars)
            : t("{name} came back from the date with {you} humming.", vars)
          : d.ending === "disaster"
            ? rival
              ? t("{name} isn't saying how the date with {you} went. {rival} is being very kind about it.", vars)
              : t("{name} isn't saying how the date with {you} went.", vars)
            : t("{name} says the date with {you} was \"nice\". The house has questions.", vars),
      );
    }
  }
  if (!dates.length && season.status === "open") lines.push(t("Everyone has moved in: {names}. Nobody has unpacked. They're waiting to see who gets the first date.", { names: still.map(firstOf).join(", ") }));
  return lines.slice(0, 6);
}

function viewOf(season: SeasonRow, dates: DateState[], t: T = english): YourSeasonView {
  const you = firstNameOf(season.persona.name);
  return {
    id: season.id,
    status: season.status === "open" ? "open" : "done",
    you,
    round: Math.min(season.round, SEASON_ROUNDS.length),
    rounds: SEASON_ROUNDS.length,
    suitors: season.suitors.map((s) => ({
      id: s.id,
      name: nameOf(s.id),
      first: firstOf(s.id),
      portrait: characterPortrait(s.id),
      out: s.out,
      dates: dates.filter((d) => d.with === s.id && d.status === "ready").length,
      archetype: houseById.get(s.id)?.archetype ?? "",
    })),
    dates: dates.map((d) => ({ episode_id: d.episode_id, with: d.with, round: d.round, done: d.status === "ready", ending: d.ending, best_line: d.best_line })),
    next: seasonNext(season, dates),
    chatter: seasonChatter(season, dates, you, t),
    started_at: new Date(season.started_at).toISOString(),
  };
}

/** The person's season as its page shows it: the one under way, else the last one they finished. Null: none yet. */
export async function yourSeason(db: Db, userId: string, t: T = english): Promise<YourSeasonView | null> {
  const season = (await loadOpen(db, userId)) ?? (await loadLatest(db, userId));
  return season ? viewOf(season, await datesOf(db, season), t) : null;
}

/* -------------------------------------------------- playing it -------------------------------------------------- */

export type YourSeasonFail = Told & { ok: false; status: number; error: string; next?: StepInNext[]; crisis_resources?: CrisisResources; episode_id?: string };
export type YourSeasonResult = { ok: true; view: YourSeasonView } | YourSeasonFail;
const fail = (status: number, error: string, of: string, extra: Partial<YourSeasonFail> = {}, slots?: Vars): YourSeasonFail => ({ ok: false, status, error, ...told({ of, with: slots }), ...extra });
const CLOSED = fail(404, "not_found", msg("Not found."));

/** Whether they may start one: a first season is free, another is the Companion Plan's (or an admin's). `played`: seasons that count. */
export async function seasonAllowance(db: Db, userId: string, now: Date = new Date()): Promise<{ played: number; may_start: boolean; plan: boolean }> {
  // A season counts once it's finished or past its first roses: one left in round 1 (the wrong six) doesn't.
  const played = (await db.query<{ n: number }>(`select count(*)::int as n from your_seasons where user_id = $1 and (status = 'done' or round > 1)`, [userId])).rows[0]?.n ?? 0;
  const plan = played === 0 ? false : (await isAdmin(db, userId)) || (await companionAllowance(db, userId, now)).unlimited;
  return { played, may_start: played === 0 || plan, plan };
}

/**
 * Starts a season: who they are (the same "you" a step-in date takes, checked the same way), who they're into, and
 * six suitors dealt. The one under way is handed back. Two of the six text first.
 */
export async function startYourSeason(db: Db, userId: string, input: { into: SeasonInto; persona: Persona }, now: Date = new Date(), t: T = english): Promise<YourSeasonResult> {
  if (!yourSeasonOpen()) return CLOSED;
  const open = await loadOpen(db, userId);
  if (open) return { ok: true, view: viewOf(open, await datesOf(db, open), t) };
  if (!(SEASON_INTO as readonly string[]).includes(input.into)) return fail(422, "invalid_request", msg("Pick who you're into: women, men or everyone."));
  const problem = personaProblem(input.persona);
  if (problem && !saysMinor(input.persona.about)) return { ok: false, status: 422, error: "persona_invalid", ...problem };
  const allowance = await seasonAllowance(db, userId, now);
  if (!allowance.may_start) {
    track("your_season_refused", { why: "plan" });
    return fail(402, "needs_plan", msg("Your first season was free. A new one whenever you like is part of the Companion Plan."), {
      next: [{ href: "/pricing", label: msg("See the Companion Plan"), track: "your-season-plan" }],
    });
  }
  // Null for the address: only an account starts a season.
  const stopped = await aboutThemselves(db, userId, input.persona.about, { paused: msg("Before any season: are you okay?"), now });
  if (stopped) return stopped;
  if (problem) return { ok: false, status: 422, error: "persona_invalid", ...problem };
  const id = crypto.randomUUID();
  // Every season deals again, one left early included: the count of all of theirs is the seed.
  const dealt = (await db.query<{ n: number }>(`select count(*)::int as n from your_seasons where user_id = $1`, [userId])).rows[0]?.n ?? 0;
  const suitors: Suitor[] = dealSuitors(input.into, `${userId}:${dealt}`).map((s) => ({ id: s, out: null }));
  const persona: Persona = { name: input.persona.name.trim(), pronouns: input.persona.pronouns, age: input.persona.age, about: input.persona.about.trim() };
  const made = await db.query<SeasonRow>(
    `insert into your_seasons (id, user_id, likes, persona, suitors, started_at, updated_at)
     select $1, $2, $3, $4::jsonb, $5::jsonb, $6, $6 where not exists (select 1 from your_seasons where user_id = $2 and status = 'open')
     returning ${COLUMNS}`,
    [id, userId, input.into, JSON.stringify(persona), JSON.stringify(suitors), now.toISOString()],
  );
  const season = made.rows[0] ?? (await loadOpen(db, userId));
  if (!season) return fail(409, "try_again", msg("That didn't start. Try again."));
  if (made.rows.length) {
    track("your_season_started", { into: input.into, again: allowance.played > 0 });
    for (const s of suitors.slice(0, 2)) await textFrom(db, season, s.id, "hello", 0, now);
  }
  return { ok: true, view: viewOf(season, await datesOf(db, season), t) };
}

/**
 * A date in the season: a step-in date with one of the suitors still in it, started (or handed back) under step-in's
 * own rules and limits. The round's dates come before its ceremony.
 */
export async function startSeasonDate(
  db: Db,
  userId: string,
  suitorId: string,
  now: Date = new Date(),
  who: StepInWho = {},
): Promise<{ ok: true; episode_id: string } | YourSeasonFail> {
  if (!yourSeasonOpen()) return CLOSED;
  const season = await loadOpen(db, userId);
  if (!season) return fail(404, "no_season", msg("Start your season first."));
  const next = seasonNext(season, await datesOf(db, season));
  if (next.kind === "resume") return { ok: true, episode_id: next.episode_id };
  if (next.kind === "ceremony") return fail(409, "ceremony_first", msg("This round's dates are done. Hand out the roses first."));
  if (next.kind !== "date") return fail(409, "season_over", msg("This season is over."));
  if (!next.choices.includes(suitorId)) return fail(404, "not_in_season", msg("Pick one of the suitors still in your season."));
  const started = await startStepIn(db, userId, { with: suitorId, persona: season.persona, format: "speed_date" }, now, { ...who, guest: false, cast: inIt(season) });
  if (!started.ok) return started;
  if (!season.dates.some((d) => d.episode_id === started.episode_id)) {
    const date: SeasonDate = { episode_id: started.episode_id, with: suitorId, round: season.round };
    await db.query(`update your_seasons set dates = dates || $2::jsonb, updated_at = $3 where id = $1`, [season.id, JSON.stringify([date]), now.toISOString()]);
    track("your_season_date", { round: season.round, n: season.dates.length + 1 });
  }
  return { ok: true, episode_id: started.episode_id };
}

/**
 * The round's rose ceremony: the person names who gets a rose, exactly as many as the round has, among those still
 * in. The rest go home and say goodbye in their thread; the first rose says thank you. The last round's one rose ends
 * the season: that suitor is the winner.
 */
export async function holdSeasonCeremony(db: Db, userId: string, roses: readonly string[], now: Date = new Date(), t: T = english): Promise<YourSeasonResult> {
  if (!yourSeasonOpen()) return CLOSED;
  const season = await loadOpen(db, userId);
  if (!season) return fail(404, "no_season", msg("Start your season first."));
  const next = seasonNext(season, await datesOf(db, season));
  if (next.kind !== "ceremony") return fail(409, "not_yet", next.kind === "over" ? msg("This season is over.") : msg("The roses come after this round's dates."));
  const picked = [...new Set(roses)];
  if (picked.length !== next.roses || picked.some((id) => !next.among.includes(id))) {
    return next.roses === 1
      ? fail(422, "wrong_roses", msg("Give the last rose to one of your two finalists."))
      : fail(422, "wrong_roses", msg("Give exactly {n} roses, to suitors still in your season."), {}, { n: next.roses });
  }
  const round = season.round;
  const suitors = season.suitors.map((s) => (s.out === null && !picked.includes(s.id) ? { ...s, out: round } : s));
  const winner = next.final ? picked[0] : null;
  // The round is the lock: two presses of the button hold one ceremony.
  const held = await db.query<SeasonRow>(
    `update your_seasons set suitors = $2::jsonb, round = round + 1, winner_id = $3, status = $4, ended_at = $5, updated_at = $6
      where id = $1 and status = 'open' and round = $7 returning ${COLUMNS}`,
    [season.id, JSON.stringify(suitors), winner, winner ? "done" : "open", winner ? now.toISOString() : null, now.toISOString(), round],
  );
  const after = held.rows[0];
  if (!after) return fail(409, "try_again", msg("That ceremony was already held."));
  track(winner ? "your_season_done" : "your_season_ceremony", { round });
  for (const s of season.suitors) if (s.out === null && !picked.includes(s.id)) await textFrom(db, after, s.id, "home", round, now);
  await textFrom(db, after, picked[0], winner ? "won" : "kept", round, now);
  return { ok: true, view: viewOf(after, await datesOf(db, after), t) };
}

/** Ends a season early. Its dates stay the person's; the suitors' threads stay too. */
export async function leaveYourSeason(db: Db, userId: string, now: Date = new Date()): Promise<{ ok: true } | YourSeasonFail> {
  const left = await db.query(`update your_seasons set status = 'left', ended_at = $2, updated_at = $2 where user_id = $1 and status = 'open' returning id`, [userId, now.toISOString()]);
  if (!left.rows.length) return fail(404, "no_season", msg("No season of yours is under way."));
  track("your_season_left");
  return { ok: true };
}

/* --------------------------------------- what a suitor knows when they text --------------------------------------- */

/** How long a finished season stays in a sent-home suitor's texts; the winner's thread keeps it. */
export const SEASON_AFTERGLOW_DAYS = 7;

/**
 * The lines a suitor's companion prompt carries about the person's season (lib/companion-prompt.ts `yourSeason`):
 * where they stand, who else is in it, the dates the two of them had, and what the game is. Only in this person's
 * thread with this character. Empty when there is nothing to say.
 */
export async function seasonPromptLines(db: Db, userId: string, characterId: string, now: Date = new Date()): Promise<string[]> {
  const season = (
    await db.query<SeasonRow>(`select ${COLUMNS} from your_seasons where user_id = $1 and status <> 'left' and suitors @> $2::jsonb order by started_at desc limit 1`, [
      userId,
      JSON.stringify([{ id: characterId }]),
    ])
  ).rows[0];
  if (!season) return [];
  const me = season.suitors.find((s) => s.id === characterId)!;
  const over = season.status === "done";
  const won = season.winner_id === characterId;
  const endedAt = season.ended_at ? new Date(season.ended_at).getTime() : null;
  if (over && !won && endedAt !== null && now.getTime() - endedAt > SEASON_AFTERGLOW_DAYS * 86_400_000) return [];
  const you = firstNameOf(season.persona.name);
  const dates = (await datesOf(db, season)).filter((d) => d.with === characterId && d.status === "ready");
  const rivals = season.suitors.filter((s) => s.id !== characterId && s.out === null).map((s) => firstOf(s.id));
  const gone = season.suitors.filter((s) => s.id !== characterId && s.out !== null).map((s) => firstOf(s.id));
  const lines: string[] = [`${you} is playing a private season on the site: six of you from the house court them, they go on dates with you one at a time, and after each round they give roses and send people home. It's a game between you and them: it never airs, and it has nothing to do with the show's own season.`];
  if (won) lines.push(`You won it: ${you} gave you the last rose. You're together in this story now, and glad of it, in your own way.`);
  else if (me.out !== null) lines.push(`${you} sent you home at the round ${me.out} roses. You took it with grace: a little bruised, no bitterness, and you don't ask to be taken back.`);
  else lines.push(`You're still in it${rivals.length ? `, with ${listOf(rivals)}` : ""}. You'd like the next rose and you can say so; you never run the others down cruelly.`);
  if (gone.length && me.out === null) lines.push(`Already sent home: ${listOf(gone)}.`);
  for (const d of dates.slice(-3)) lines.push(`You and ${you} had a date in round ${d.round}: it ${d.ending ? ENDING_WORDS[d.ending] : "happened"}.${d.best_line ? ` A line from it: "${d.best_line}"` : ""} You were there, so you can talk about it.`);
  if (!dates.length && me.out === null && !over) lines.push(`You haven't had a date with ${you} yet. You'd like one.`);
  lines.push(`Never claim a date, a rose or a ceremony that isn't listed here, and never say what ${you} did with the others: you weren't there.`);
  return lines;
}
