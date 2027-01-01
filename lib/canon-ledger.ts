/**
 * The canon ledger's wider half (the Heartsease world PRD, phase 4, "deep time": "every aired and published fact about a
 * character in one place ... given to every writer that speaks for them, and checked monthly for contradictions").
 *
 * lib/character-canon.ts keeps the ledger and wrote one thing to it: what a rose ceremony did to each suitor. The town
 * has more on the record than that, and until now none of it outlived its own page:
 *
 *  - A title won at the Heartsease Awards (lib/awards-night.ts): "The Heartsease Awards 2026: voted Messiest by the
 *    audience."
 *  - A secret that came out (lib/cast-secrets.ts): public from the moment it is out, and true for good, so nothing
 *    written later should contradict it. Only the show's own cast keeps the show's secrets, so a person's character
 *    never gets one of these rows.
 *
 * Both are words only: their kinds carry no effect (CANON_EFFECTS), so they reach a character's own date prompt and its
 * texts (the newest lines, as the ceremony's do) and never move a signal or an ending.
 *
 * The daily job writes them (app/api/jobs/daily, the show part): every night held so far, and the secrets out in this
 * season and in the one just closed, so a season's last reveal is caught the day after it ends. Writing is idempotent
 * (one row a character, source and kind).
 *
 * The check (canonContradictions, pure): rows on the ledger that can't both be true. Rules only, $0, no model:
 *  - a season with two final roses;
 *  - one character with the final rose and the runner-up's place in the same season;
 *  - one character sent home twice in a season;
 *  - a rose, a save or a finale place dated after that character was sent home in the same season;
 *  - one year's title won by two characters.
 * The daily job runs it and counts what it finds; it keeps a row in the servers' log (lib/ops-log.ts, canon_check, on
 * /admin) on the first of each month, and on any day it finds something. It reads; it never edits the ledger.
 *
 * No switch of its own: CHARACTER_CANON=0 (lib/character-canon.ts) stops the writing with the rest of the canon.
 */
import { castSecrets, secretCastIds } from "./cast-secrets";
import { characterCanonOn, keepCanon, type CanonKind, type CanonRow } from "./character-canon";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { RATING_CATEGORIES, type RatingCategory } from "./rules";
import { seasonNumber } from "./season-ref";
import { seasonIdOf, seasonWindow } from "./season-window";

type Env = Record<string, string | undefined>;

const TITLE: ReadonlyMap<string, string> = new Map(RATING_CATEGORIES.map((c) => [c.id, c.board.toString()]));
const seasonWord = (seasonId: string): string => {
  const n = seasonNumber(seasonId);
  return n ? `Season ${n}` : "The Botchelor";
};

/** An Awards night's canon (pure): one row for each title, on its winner's record. A title the show no longer gives is left out. */
export function awardsCanon(night: { year: number; held_at: string; winners: readonly { id: string; category: string }[] }): CanonRow[] {
  return night.winners.flatMap((w): CanonRow[] => {
    const title = TITLE.get(w.category);
    if (!title) return [];
    return [
      {
        character_id: w.id,
        season_id: seasonIdOf(new Date(night.held_at)),
        at: night.held_at,
        kind: "award",
        line: `The Heartsease Awards ${night.year}: voted ${title} by the audience.`,
        effect: {},
        source: `awards:${night.year}:${w.category}`,
      },
    ];
  });
}

/** How a `secret_out` line leads in to the secret itself. */
const SECRET_LEAD = "a secret of theirs came out. ";

/** The secret in a `secret_out` row's line, in its own words: the line without its season and its lead-in. */
export const secretWords = (line: string): string => {
  const i = line.indexOf(SECRET_LEAD);
  return i < 0 ? line : line.slice(i + SECRET_LEAD.length);
};

/** The secrets of one cast member that are out (pure): a row each, dated when it came out. */
export function secretsCanon(characterId: string, seasonId: string, out: readonly { secret: string; at: string }[]): CanonRow[] {
  return out.map((o) => ({
    character_id: characterId,
    season_id: seasonId,
    at: o.at,
    kind: "secret_out",
    line: `${seasonWord(seasonId)}: ${SECRET_LEAD}${o.secret}`,
    effect: {},
    // By the secret's own words: the order they come out in can change (a slip, a vote), the secret can't.
    source: `secret:${seasonId}:${seedFrom("canon-secret", o.secret).toString(36)}`,
  }));
}

export type WorldCanonWritten = { awards: number; secrets: number };

/**
 * Writes what the town has on the record that the ledger doesn't hold yet: every Awards night's titles, and the secrets
 * out this season and in the one just closed. Returns how many rows were new. Nothing with CHARACTER_CANON=0.
 */
export async function writeWorldCanon(db: Db, now: Date = new Date(), env: Env = process.env): Promise<WorldCanonWritten> {
  if (!characterCanonOn(env)) return { awards: 0, secrets: 0 };
  const nights = await db.query<{ year: number; held_at: string | Date; winners: { id: string; category: RatingCategory }[] }>(
    `select year, held_at, winners from awards_nights where jsonb_array_length(winners) > 0 and held_at <= $1 order by year`,
    [now.toISOString()],
  );
  const awards = await keepCanon(db, nights.rows.flatMap((n) => awardsCanon({ year: n.year, held_at: new Date(n.held_at).toISOString(), winners: n.winners })));
  // This season as it stands, and the last one as it stood at its final moment.
  const moments = [now, new Date(seasonWindow(now).start.getTime() - 1)];
  const out: CanonRow[] = [];
  for (const at of moments) {
    const season = seasonIdOf(at);
    for (const id of secretCastIds(at)) {
      const mine = await castSecrets(db, id, at);
      if (mine?.out.length) out.push(...secretsCanon(id, season, mine.out));
    }
  }
  const secrets = await keepCanon(db, out);
  return { awards, secrets };
}

export const CANON_RULES = ["two_final_roses", "won_and_lost", "sent_home_twice", "back_after_sent_home", "two_winners"] as const;
export type CanonRule = (typeof CANON_RULES)[number];
export type CanonContradiction = { rule: CanonRule; season_id: string; character_ids: string[]; detail: string };

type Checked = Pick<CanonRow, "character_id" | "season_id" | "at" | "source"> & { kind: string };

/** A ceremony's kinds that only somebody still on the show can get. */
const STILL_IN: ReadonlySet<string> = new Set<CanonKind>(["rose", "date_rose", "saved", "final_rose", "runner_up"]);

const groupBy = <T>(rows: readonly T[], key: (r: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const r of rows) out.set(key(r), [...(out.get(key(r)) ?? []), r]);
  return out;
};
const ids = (rows: readonly Checked[]): string[] => [...new Set(rows.map((r) => r.character_id))].sort();

/** The rows on a ledger that can't both be true (pure), in a stable order. Empty is the good answer. */
export function canonContradictions(rows: readonly Checked[]): CanonContradiction[] {
  const found: CanonContradiction[] = [];
  for (const [season, inSeason] of groupBy(rows, (r) => r.season_id)) {
    const finals = ids(inSeason.filter((r) => r.kind === "final_rose"));
    if (finals.length > 1) found.push({ rule: "two_final_roses", season_id: season, character_ids: finals, detail: `${finals.length} characters hold the final rose of one season` });
    for (const [id, mine] of groupBy(inSeason, (r) => r.character_id)) {
      const has = (kind: string) => mine.some((r) => r.kind === kind);
      if (has("final_rose") && has("runner_up")) found.push({ rule: "won_and_lost", season_id: season, character_ids: [id], detail: "the final rose and the runner-up's place in the same season" });
      const sentHome = mine.filter((r) => r.kind === "sent_home").sort((a, b) => a.at.localeCompare(b.at));
      if (sentHome.length > 1) found.push({ rule: "sent_home_twice", season_id: season, character_ids: [id], detail: `sent home ${sentHome.length} times in one season` });
      const later = sentHome.length ? mine.filter((r) => STILL_IN.has(r.kind) && r.at > sentHome[0].at) : [];
      if (later.length) found.push({ rule: "back_after_sent_home", season_id: season, character_ids: [id], detail: `${later[0].kind} (${later[0].source}) after being sent home (${sentHome[0].source})` });
    }
  }
  for (const [source, sameTitle] of groupBy(rows.filter((r) => r.kind === "award"), (r) => r.source)) {
    const winners = ids(sameTitle);
    if (winners.length > 1) found.push({ rule: "two_winners", season_id: sameTitle[0].season_id, character_ids: winners, detail: `${winners.length} characters won ${source}` });
  }
  const order = new Map<string, number>(CANON_RULES.map((r, i) => [r, i]));
  return found.sort((a, b) => a.season_id.localeCompare(b.season_id) || order.get(a.rule)! - order.get(b.rule)! || a.character_ids.join().localeCompare(b.character_ids.join()));
}

/** The most rows one check reads: years of seasons fit; past it the check says so instead of reading on. */
export const CANON_CHECK_ROWS = 50_000;

export type CanonCheck = { rows: number; complete: boolean; contradictions: CanonContradiction[] };

/** Reads the whole ledger and checks it. Reads only. */
export async function checkCanon(db: Db): Promise<CanonCheck> {
  const { rows } = await db.query<Omit<Checked, "at"> & { at: string | Date }>(`select character_id, season_id, at, kind, source from character_canon order by at, character_id limit $1`, [CANON_CHECK_ROWS + 1]);
  const read = rows.slice(0, CANON_CHECK_ROWS).map((r) => ({ ...r, at: new Date(r.at).toISOString() }));
  return { rows: read.length, complete: rows.length <= CANON_CHECK_ROWS, contradictions: canonContradictions(read) };
}

export type CanonPass = WorldCanonWritten & { rows: number; contradictions: number; first: string | null; logged: boolean };

/** What one contradiction reads as in a log: no names, only the rule, the season and the ids. */
export const contradictionLine = (c: CanonContradiction): string => `${c.rule} in ${c.season_id}: ${c.character_ids.join(", ")}`;

/**
 * The daily job's part: writes what's new, checks the ledger, and says whether the check belongs in the servers' log
 * (the first of the month, or any day it found something). The caller keeps the row.
 */
export async function runCanonPass(db: Db, now: Date = new Date(), env: Env = process.env): Promise<CanonPass> {
  const written = await writeWorldCanon(db, now, env);
  const check = await checkCanon(db);
  return {
    ...written,
    rows: check.rows,
    contradictions: check.contradictions.length,
    first: check.contradictions[0] ? contradictionLine(check.contradictions[0]) : null,
    logged: check.contradictions.length > 0 || now.getUTCDate() === 1,
  };
}
