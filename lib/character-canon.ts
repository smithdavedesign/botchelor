/**
 * A character's canon: what happened to them on the show, kept for good (2026-12-12; Dave: "I want things to all tie
 * together in the world, character growth, show", "growth should change them", and on whether what they learn should
 * also change how their dates end: "Words and endings, small nudge").
 *
 * Until now a season's story stopped at the season: a suitor sent home in week one carried nothing of it into her next
 * date, her texts or the next show. This is the one ledger of it (the Heartsease world's later phases read and write the
 * same table, lib/tabloid.ts and docs/PRDs/heartsease-world.md):
 *
 *  - Written at each rose ceremony (lib/ceremony.ts runCeremony calls writeCeremonyCanon), from the ceremony's own row:
 *    who kept a rose, who earned the week's date rose, who the audience saved, who went home, the final rose and the
 *    runner-up. One row a character a ceremony a kind, so a second pass writes nothing; every held ceremony of the
 *    season is read each time, which also backfills the ones held before this shipped.
 *  - Words: `line` is the public record in one plain sentence ("Season 3, week 1: sent home by Teo at the rose
 *    ceremony."). It goes in the character's own date prompt as its history on the show (lib/character.ts), and other
 *    surfaces may print it: a ceremony's result is public the moment it is held.
 *  - Growth: `effect` is a small move to the character's engine signals, learned from what happened to it: a rose warms
 *    and opens it a little, going home makes it more guarded. It is added to the drift its own dates already taught it
 *    (lib/memory.ts signal_delta), and the two together stay inside the one cap (MEMORY_SIGNAL_CAP per axis), with the
 *    canon's own share capped lower still (CANON_SIGNAL_CAP). So a season leaves a mark and can tip a close date, and no
 *    amount of history decides one. The engine is unchanged: it reads signals, and a date's signals are snapshotted on
 *    its setup, so a replay is the same date.
 *  - $0: no model call. Rules over the ceremony's row.
 *
 *  - The town writes here too (lib/canon-ledger.ts, the Heartsease world's phase 4): a title won at the Awards night and
 *    a secret that came out. Words only: those kinds have no effect, so they never move a signal. The same file checks
 *    the whole ledger for rows that can't both be true.
 *
 * CHARACTER_CANON=0 turns it off without a deploy of code: nothing is written, no prompt carries a line and no signal
 * moves. Rows already written stay and come back with the switch.
 */
import type { Db } from "./db";
import type { SoulSignals } from "./engine";
import { shortName } from "./names";
import { seasonNumber } from "./season-ref";

export const characterCanonOn = (env: Record<string, string | undefined> = process.env): boolean => env.CHARACTER_CANON?.trim() !== "0";

export const CANON_KINDS = ["rose", "date_rose", "saved", "sent_home", "final_rose", "runner_up", "award", "secret_out"] as const;
export type CanonKind = (typeof CANON_KINDS)[number];

/** The most the canon may move one signal, whatever its history (inside lib/memory.ts MEMORY_SIGNAL_CAP, 0.15). */
export const CANON_SIGNAL_CAP = 0.08;
/** How many lines a prompt carries, newest first. */
export const CANON_LINES_KEPT = 4;

/** What each kind of moment does to the one it happened to. Small on purpose: a character grows, it doesn't transform. */
export const CANON_EFFECTS: Record<CanonKind, Partial<SoulSignals>> = {
  rose: { warmth: 0.01, openness: 0.01 },
  date_rose: { warmth: 0.02, openness: 0.02 },
  saved: { warmth: 0.02 },
  sent_home: { guardedness: 0.04, openness: -0.02 },
  final_rose: { warmth: 0.04, openness: 0.04, guardedness: -0.02 },
  runner_up: { guardedness: 0.05, openness: -0.01 },
  // The town's own kinds (lib/canon-ledger.ts): words on the record only. They never move a signal, so never an ending.
  award: {},
  secret_out: {},
};

export type CanonRow = { character_id: string; season_id: string; at: string; kind: CanonKind; line: string; effect: Partial<SoulSignals>; source: string };

const AXES = ["warmth", "openness", "guardedness", "humor"] as const;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The canon's move to a character's signals (pure): its effects summed, each axis inside ±CANON_SIGNAL_CAP. Only non-zero axes. */
export function canonDelta(rows: readonly Pick<CanonRow, "effect">[]): Partial<SoulSignals> {
  const out: Partial<SoulSignals> = {};
  for (const k of AXES) {
    const sum = rows.reduce((s, r) => s + (Number.isFinite(r.effect?.[k]) ? (r.effect[k] as number) : 0), 0);
    const v = round3(Math.max(-CANON_SIGNAL_CAP, Math.min(CANON_SIGNAL_CAP, sum)));
    if (v !== 0) out[k] = v;
  }
  return out;
}

export type CeremonyFacts = {
  season_id: string;
  /** "Season 3", or null before the show numbered its seasons. */
  season_word: string | null;
  held_on: string;
  held_at: string;
  week: number;
  finale: boolean;
  lead_name: string;
  remaining: readonly string[];
  eliminated: readonly string[];
  saved: string | null;
  date_rose: string | null;
  final_rose: string | null;
};

/** A ceremony's canon (pure): one row for each thing that happened to each suitor that night. */
export function ceremonyCanon(c: CeremonyFacts): CanonRow[] {
  const lead = shortName(c.lead_name);
  const when = `${c.season_word ?? "The Botchelor"}, week ${c.week}`;
  const row = (character_id: string, kind: CanonKind, line: string): CanonRow => ({
    character_id,
    season_id: c.season_id,
    at: c.held_at,
    kind,
    line,
    effect: CANON_EFFECTS[kind],
    source: `ceremony:${c.held_on}`,
  });
  const out: CanonRow[] = [];
  if (c.finale) {
    if (c.final_rose) out.push(row(c.final_rose, "final_rose", `${c.season_word ?? "The Botchelor"}: got ${lead}'s final rose.`));
    for (const id of new Set([...c.remaining, ...c.eliminated])) {
      if (id !== c.final_rose) out.push(row(id, "runner_up", `${c.season_word ?? "The Botchelor"}: made ${lead}'s final two and didn't get the final rose.`));
    }
    return out;
  }
  for (const id of c.remaining) {
    if (id === c.date_rose) out.push(row(id, "date_rose", `${when}: earned a rose on a date with ${lead}, before the ceremony.`));
    else if (id === c.saved) out.push(row(id, "saved", `${when}: saved by the audience's vote at the rose ceremony.`));
    else out.push(row(id, "rose", `${when}: kept a rose from ${lead}.`));
  }
  for (const id of c.eliminated) out.push(row(id, "sent_home", `${when}: sent home by ${lead} at the rose ceremony.`));
  return out;
}

/**
 * Writes a season's canon from every ceremony it has held. Idempotent (one row a character, source and kind), so it is
 * safe after each ceremony and it fills in the ones held before. Returns how many rows were new.
 */
export async function writeCeremonyCanon(db: Db, seasonId: string, env: Record<string, string | undefined> = process.env): Promise<number> {
  if (!characterCanonOn(env)) return 0;
  const { rows } = await db.query<{
    held_on: string;
    held_at: string | Date;
    week: number;
    finale: boolean;
    lead_name: string | null;
    remaining: string[] | null;
    eliminated_by_vote: string | null;
    eliminated_by_lead: string | null;
    saved: string | null;
    date_rose: string | null;
    final_rose: string | null;
  }>(
    `select c.held_on, c.held_at, c.week, c.finale, l.name as lead_name, c.remaining, c.eliminated_by_vote, c.eliminated_by_lead, c.saved, c.date_rose, c.final_rose
       from ceremonies c left join characters l on l.id = c.lead_id
      where c.season_id = $1 and c.held_at is not null order by c.held_on`,
    [seasonId],
  );
  if (!rows.length) return 0;
  const n = seasonNumber(seasonId);
  const canon = rows.flatMap((c) =>
    ceremonyCanon({
      season_id: seasonId,
      season_word: n ? `Season ${n}` : null,
      held_on: c.held_on,
      held_at: new Date(c.held_at).toISOString(),
      week: c.week,
      finale: c.finale,
      lead_name: c.lead_name ?? "the lead",
      remaining: c.remaining ?? [],
      eliminated: [c.eliminated_by_vote, c.eliminated_by_lead].filter((s): s is string => Boolean(s)),
      saved: c.saved,
      date_rose: c.date_rose,
      final_rose: c.final_rose,
    }),
  );
  return keepCanon(db, canon);
}

/**
 * Keeps rows on the ledger and says how many were new. One row a character, source and kind, so writing the same thing
 * again keeps nothing; a row for a character that no longer exists is left out.
 */
export async function keepCanon(db: Db, canon: readonly CanonRow[]): Promise<number> {
  if (!canon.length) return 0;
  const written = await db.query(
    `insert into character_canon (character_id, season_id, at, kind, line, effect, source)
     select x.character_id, x.season_id, x.at::timestamptz, x.kind, x.line, x.effect::jsonb, x.source
       from jsonb_to_recordset($1::jsonb) as x(character_id text, season_id text, at text, kind text, line text, effect text, source text)
       join characters ch on ch.id = x.character_id
     on conflict (character_id, source, kind) do nothing
     returning character_id`,
    [JSON.stringify(canon.map((r) => ({ ...r, effect: JSON.stringify(r.effect) })))],
  );
  return written.rows.length;
}

/** What a date carries of a character's canon: its newest lines for its own prompt, and its move to the signals. */
export type CanonForDate = { lines: string[]; delta: Partial<SoulSignals> };

/** Each character's canon for a date, by id; an id without any (or the switch off) is left out. One read for all of them. */
export async function canonForDate(db: Db, ids: readonly string[], env: Record<string, string | undefined> = process.env): Promise<Map<string, CanonForDate>> {
  if (!characterCanonOn(env) || !ids.length) return new Map();
  const { rows } = await db.query<{ character_id: string; line: string; effect: Partial<SoulSignals> | null }>(
    `select character_id, line, effect from character_canon where character_id = any($1) order by at desc, kind`,
    [[...ids]],
  );
  const out = new Map<string, CanonForDate>();
  for (const id of ids) {
    const mine = rows.filter((r) => r.character_id === id);
    if (mine.length) out.set(id, { lines: mine.slice(0, CANON_LINES_KEPT).map((r) => r.line), delta: canonDelta(mine.map((r) => ({ effect: r.effect ?? {} }))) });
  }
  return out;
}

/** A character's canon, newest first: for its page, its texts and the town's tabloid. Empty with the switch off. */
export async function canonOf(db: Db, characterId: string, limit = 20, env: Record<string, string | undefined> = process.env): Promise<CanonRow[]> {
  if (!characterCanonOn(env)) return [];
  const { rows } = await db.query<Omit<CanonRow, "at"> & { at: string | Date }>(
    `select character_id, season_id, at, kind, line, effect, source from character_canon where character_id = $1 order by at desc, kind limit $2`,
    [characterId, limit],
  );
  return rows.map((r) => ({ ...r, at: new Date(r.at).toISOString(), effect: r.effect ?? {} }));
}
