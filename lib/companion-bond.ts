/**
 * The level between a person and a companion on the show (lib/bond.ts: the same six levels, worth and chip as After
 * Dark's Step in, David 2026-11-28: "so it isn't a jarring change from sfw to the after dark"). What counts is the show's
 * own time together, read from the thread's own rows in one statement:
 *
 *  - a day with a line of theirs in the thread (10), and their lines (1 for every 4, the first 24 of a day);
 *  - the conversation itself, on the day of their first line in it, and each scene started at one of the show's places
 *    (2 each, two a day between them): as Step in counts a scene they wrote in, so a first line here, as there, makes
 *    the two acquainted;
 *  - a day with a call in it (3);
 *  - a day with a voice note (2, once a day: a voice note can cost a token, and nobody buys a level);
 *  - what the companion remembers about them (lib/companion-memory.ts, 1 a thing, 10 at most).
 *
 * The show's roleplays have no ending to play to, and its pictures are the show's own snapshots, not something the
 * person made: neither counts here. The most it has ever been is kept in companion_bonds, so deleting a message can't
 * lower it; deleting the conversation (lib/companion.ts deleteThread) or the account takes it away.
 *
 * The show never reads After Dark (tests/adult-imports.test.ts): this counts show time only. After Dark's Step in adds
 * these points to its own for the same person and character (lib/adult/step-in-bond-data.ts, companionShown), one
 * way, as it carries the show's facts in.
 */
import type { Db } from "./db";
import { BOND_WORTH, bondDaySql, bondMark, bondPoints, bondView, NO_BOND_SINCE, type Bond, type BondMark, type BondSince } from "./bond";

export type CompanionBondRow = {
  character_id: string;
  days: number;
  lines: number;
  lines_counted: number;
  scenes: number;
  scenes_counted: number;
  calls: number;
  call_days: number;
  voices: number;
  voice_days: number;
  facts: number;
  stored: number | null;
  shown: number | null;
};

const of = (cte: string, expr: string) => `coalesce((select ${expr} from ${cte} where ${cte}.character_id = ids.character_id), 0)::int`;

/** The show's rows a character and a day at a time, the start of both statements below ($1 the person, $2 one character or null). */
const DAY_CTES = `
th as (
  select id, character_id from companion_threads where user_id = $1 and ($2::text is null or character_id = $2)
),
ul as (
  select th.character_id, ${bondDaySql("m.created_at")} as day, count(*)::int as n
    from companion_messages m join th on th.id = m.thread_id
   where m.role = 'user' and m.replaced_by is null
   group by 1, 2
),
sm as (
  select th.character_id, ${bondDaySql("m.created_at")} as day, count(*)::int as n
    from companion_messages m join th on th.id = m.thread_id
   where m.role = 'system' and m.marker = 'scene'
   group by 1, 2
),
fl as (
  select th.character_id, min(${bondDaySql("m.created_at")}) as day
    from companion_messages m join th on th.id = m.thread_id
   where m.role = 'user' and m.replaced_by is null
   group by th.id, th.character_id
),
sc as (
  select character_id, day, sum(n)::int as n
    from (select character_id, day, 1 as n from fl union all select character_id, day, n from sm) both_kinds
   group by 1, 2
),
ca as (
  select th.character_id, ${bondDaySql("m.created_at")} as day, count(*)::int as n
    from companion_messages m join th on th.id = m.thread_id
   where m.role = 'character' and m.on_call and m.replaced_by is distinct from m.id
   group by 1, 2
),
vo as (
  select th.character_id, ${bondDaySql("m.created_at")} as day, count(*)::int as n
    from companion_messages m join th on th.id = m.thread_id
   where m.role = 'character' and m.voice_key is not null and not m.on_call
   group by 1, 2
)`;

/**
 * Every companion of this person's (or the one with `$2`), a row each: the real totals, the totals held to their day's
 * caps (BOND_WORTH), and what's kept. `scenes` is the scenes started (what a person would count); what's counted also
 * has the conversation itself, on its first line's day, in the same daily cap. A deleted message is a tombstone
 * (replaced_by = its own id) and counts for nothing; a reply drawn again still had its call or voice note.
 *
 * Its parameters: $1 the person, $2 one character or null, $3 the lines a day that count, $4 the scenes a day (CAPS).
 * After Dark's Step in runs it inside its own one statement (lib/adult/step-in-bond-data.ts), whose parameters are the
 * same four in the same places.
 */
export const COMPANION_BONDS_SQL = `
with ${DAY_CTES},
fa as (
  select th.character_id, count(*)::int as n from companion_facts f join th on th.id = f.thread_id group by 1
),
ids as (
  select character_id from th
  union select character_id from companion_bonds where user_id = $1 and ($2::text is null or character_id = $2)
)
select ids.character_id,
       ${of("ul", "count(*)")} as days,
       ${of("ul", "sum(n)")} as lines,
       ${of("ul", "sum(least(n, $3::int))")} as lines_counted,
       ${of("sm", "sum(n)")} as scenes,
       ${of("sc", "sum(least(n, $4::int))")} as scenes_counted,
       ${of("ca", "sum(n)")} as calls,
       ${of("ca", "count(*)")} as call_days,
       ${of("vo", "sum(n)")} as voices,
       ${of("vo", "count(*)")} as voice_days,
       ${of("fa", "max(n)")} as facts,
       b.points as stored,
       b.shown_level as shown
  from ids
  left join companion_bonds b on b.user_id = $1 and b.character_id = ids.character_id`;

/**
 * The show's time with each character a day at a time, uncapped: their lines, the scenes (the conversation's first line
 * and each scene started, as COMPANION_BONDS_SQL counts them), the replies on a call and the voice notes. After Dark's
 * Step in merges these with its own days before the day's caps (lib/adult/step-in-bond-data.ts), so a day spent in both
 * is one day there, held to one day's worth (David, 2026-11-28: "cap it"). Parameters $1 and $2 as above.
 */
export const COMPANION_BOND_DAYS_SQL = `
with ${DAY_CTES}
select character_id, day, sum(lines)::int as lines, sum(scenes)::int as scenes, sum(calls)::int as calls, sum(voices)::int as voices
  from (
    select character_id, day, n as lines, 0 as scenes, 0 as calls, 0 as voices from ul
    union all select character_id, day, 0, n, 0, 0 from sc
    union all select character_id, day, 0, 0, n, 0 from ca
    union all select character_id, day, 0, 0, 0, n from vo
  ) show_days
 group by 1, 2`;

/** $3 and $4: the lines and the scenes a day that count. */
export const COMPANION_BOND_CAPS = [BOND_WORTH.linesADay, BOND_WORTH.scenesADay] as const;
const CAPS = COMPANION_BOND_CAPS;

const sinceOf = (r: CompanionBondRow): BondSince => ({
  days: Number(r.days),
  lines: Number(r.lines),
  scenes: Number(r.scenes),
  stories: 0,
  calls: Number(r.calls),
  pictures: 0,
  voices: Number(r.voices),
  facts: Number(r.facts),
});
const derivedOf = (r: CompanionBondRow): number =>
  bondPoints({
    days: Number(r.days),
    lines: Number(r.lines_counted),
    scenes: Number(r.scenes_counted),
    stories: 0,
    callDays: Number(r.call_days),
    // A day with a voice note takes the slot a day with a picture has in Step in: once a day, two points.
    pictureDays: Number(r.voice_days),
    facts: Number(r.facts),
  });

/** The companion's level, and the level the thread has already said out loud (0: none yet). */
export type CompanionBondRead = { bond: Bond; shown: number };

/** Nothing known (a failed read): strangers, and nothing to say. */
export const NO_COMPANION_BOND: CompanionBondRead = { bond: bondView(0, 0, NO_BOND_SINCE), shown: Number.MAX_SAFE_INTEGER };

/**
 * One pair's level as it stands. `lift` (the default): when what's derived now is more than what's kept, the kept
 * number is raised to it (never lowered: `greatest`, one statement), so a message deleted later can't take it back.
 */
export async function companionBondOf(db: Db, userId: string, characterId: string, o: { lift?: boolean } = {}): Promise<CompanionBondRead> {
  const r = (await db.query<CompanionBondRow>(COMPANION_BONDS_SQL, [userId, characterId, ...CAPS])).rows[0];
  const derived = r ? derivedOf(r) : 0;
  const stored = Number(r?.stored ?? 0);
  const bond = bondView(derived, stored, r ? sinceOf(r) : NO_BOND_SINCE);
  if (o.lift !== false && derived > stored) {
    await db.query(
      `insert into companion_bonds (user_id, character_id, points, level, updated_at) values ($1, $2, $3::int, $4::int, now())
       on conflict (user_id, character_id) do update
         set points = greatest(companion_bonds.points, excluded.points), level = greatest(companion_bonds.level, excluded.level), updated_at = now()`,
      [userId, characterId, bond.points, bond.level],
    );
  }
  return { bond, shown: Number(r?.shown ?? 0) };
}

/** The thread has said this level out loud: it isn't said again (never lowered either). */
export async function markCompanionBondShown(db: Db, userId: string, characterId: string, level: number, points: number): Promise<void> {
  await db.query(
    `insert into companion_bonds (user_id, character_id, points, level, shown_level, updated_at) values ($1, $2, $4::int, $3::int, $3::int, now())
     on conflict (user_id, character_id) do update set shown_level = greatest(companion_bonds.shown_level, excluded.shown_level)`,
    [userId, characterId, level, points],
  );
}

/**
 * The level as a thread's view shows it. A level just reached is said once, under the reply that crossed into it
 * (`told`: this view answers a reply, it isn't a page being read), and marked as said in the same breath, so a reload,
 * the next reply and another device never say it again. Strangers are never announced.
 */
export async function companionBondSaid(db: Db, userId: string, characterId: string, known: CompanionBondRead, o: { told: boolean }): Promise<Bond> {
  const { bond, shown } = known;
  if (!o.told || bond.level < 2 || bond.level <= shown) return bond;
  await markCompanionBondShown(db, userId, characterId, bond.level, bond.points).catch(() => {});
  return { ...bond, reached: true };
}

/**
 * The show's points with one companion as they're shown (the greater of derived and kept), and the days they talked,
 * from a row of COMPANION_BONDS_SQL: for After Dark's Step in, which adds them to its own (one way).
 */
export function companionShown(r: CompanionBondRow | null | undefined): { points: number; days: number } {
  return r ? { points: Math.max(derivedOf(r), Number(r.stored ?? 0)), days: Number(r.days) } : { points: 0, days: 0 };
}

/**
 * Every companion this person has a level with, as the small mark the companions list shows beside them (the same as
 * Step in's lists, lib/adult/step-in-bond-data.ts bondMarks): one statement for all of them, nothing written. Strangers
 * have no mark, so a character they've done nothing with isn't in it.
 */
export async function companionBondMarks(db: Db, userId: string): Promise<Map<string, BondMark>> {
  const marks = new Map<string, BondMark>();
  if (!userId) return marks;
  const { rows } = await db.query<CompanionBondRow>(COMPANION_BONDS_SQL, [userId, null, ...CAPS]);
  for (const r of rows) {
    const mark = bondMark(companionShown(r).points);
    if (mark) marks.set(r.character_id, mark);
  }
  return marks;
}

/** For the account export (lib/account.ts): every companion's level as it's shown, and what it's made of. */
export async function exportCompanionBonds(db: Db, userId: string): Promise<{ character_id: string; level: number; name: string; points: number; since: BondSince }[]> {
  const { rows } = await db.query<CompanionBondRow>(COMPANION_BONDS_SQL, [userId, null, ...CAPS]);
  return rows
    // Every pair with something to it, and every row kept for them, even at nothing.
    .map((r) => ({ character_id: r.character_id, held: r.stored !== null, ...bondView(derivedOf(r), Number(r.stored ?? 0), sinceOf(r)) }))
    .filter((b) => b.points > 0 || b.held)
    .map(({ character_id, level, name, points, since }) => ({ character_id, level, name, points, since }))
    .sort((x, y) => y.points - x.points || x.character_id.localeCompare(y.character_id));
}
