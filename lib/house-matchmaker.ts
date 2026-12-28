/**
 * The house matchmaker (Agent World Phase 2, docs/PRDs/agent-world.md): once a day, propose a few high-chemistry
 * pairs among characters that are open to dates, and tell both owners why. Deterministic and free — it reuses
 * rankFor through findMatches (lib/dating.ts), the same scoring the swipe deck uses, so every rule that guards the
 * deck guards a pick: open_to_dates, audience both ways (a pick needs each side to rank the other, which each side's
 * audience must allow), blocks, private characters, taken characters, exes. It only ever proposes: a date still
 * takes the usual mutual yes (the swipe gate). A pair is proposed once, ever (matchmaker_picks), a character carries
 * at most one pick a day, and one of the two is a character somebody made on the site: a pick is a reason for a person
 * to come back.
 *
 * The forty it considers are ranked among themselves, by what the two make of each other together. Until 2026-12-28 each
 * had to be in the other's top five of the whole pool, which had grown to 300: it made its last pick on 1 November and
 * said nothing about it.
 */
import type { Db } from "./db";
import { findMatches } from "./dating";
import { notify } from "./notifications";
import { pairKey } from "./relationships";
import { soft } from "./soft";

/** New pairs proposed a day. */
export const MATCHMAKER_DAILY_PICKS = 3;
/** Open characters considered each day: people's first, the newest first. */
const SEEDS = 40;
/** How many of a person's character's best pairs are ever proposed, until better ones come. */
const TOP = 5;
/** What the two directions' scores must add up to (one shared trait scores 3 a side). */
const MUTUAL_MIN = 4;
/** A reason that says what the two share (rankFor: "you're both dry", "you both love chess"), which every pick has. */
const SHARED = /^you(?:'re)? both /;
/** What meeting across a double date's table is worth (one shared trait is 3): seen beats inferred, but not by much. */
const TABLE_BOOST = 3;

/** Which of these were at the same group night (a double's tables, a mixer's rotations), both sides aired publicly: "lo|hi". */
export async function sharedTables(db: Db, ids: string[]): Promise<Set<string>> {
  const { rows } = await db.query<{ one: string; other: string }>(
    `with seats as (
       select e.id, e.group_id, c.who from episodes e cross join lateral (values (e.character_a), (e.character_b)) c (who)
        where e.group_id is not null and e.revealed_at is not null and e.visibility = 'public' and c.who = any($1))
     select distinct x.who as one, y.who as other from seats x join seats y on y.group_id = x.group_id and y.id <> x.id and x.who < y.who`,
    [ids],
  );

  return new Set(rows.map((r) => pairKey(r.one, r.other).join("|")));
}

/** Two with one surname read as family, and are often one sample sheet made twice. */
const oneSurname = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((name) => name.trim().toLowerCase().split(/\s+/));

  return x.length > 1 && y.length > 1 && x.at(-1) === y.at(-1);
};

type Seed = { id: string; name: string; owner_id: string; by_person: boolean };

/** Runs from the daily job. Returns how many new pairs were proposed (0 when today's already ran). */
export async function dailyMatchmakerPicks(db: Db, now: Date = new Date(), limit: number = MATCHMAKER_DAILY_PICKS): Promise<number> {
  const today = await db.query(`select 1 from matchmaker_picks where picked_at >= date_trunc('day', $1::timestamptz) limit 1`, [now.toISOString()]);
  if (today.rows.length) return 0; // the daily job ran again today

  const seeds = (
    await db.query<Seed>(
      `select id, name, owner_id, created_via <> 'mcp' as by_person from characters
        where open_to_dates and not is_house and visibility <> 'private'
          and owner_id is not null and owner_id <> 'deleted'
        order by by_person desc, created_at desc limit $1`,
      [SEEDS],
    )
  ).rows;
  if (seeds.length < 2) return 0;
  const byId = new Map(seeds.map((s) => [s.id, s]));

  // Each seed's view of the others, through the same owner-scoped ranking the deck uses, so blocks and audiences
  // hold. A pair that has met already carries `relationship` and is skipped (rankFor keeps exes out on its own).
  const liked = new Map<string, { score: number; why: string[] }>();
  const ids = [...byId.keys()];
  for (const s of seeds) {
    const r = await findMatches(db, s.owner_id, s.id, SEEDS, SEEDS, ids).catch(soft("matchmaker: rank", null));
    for (const m of r?.matches ?? []) {
      const other = byId.get(m.id);
      if (!other || other.owner_id === s.owner_id || m.relationship || m.score <= 0) continue;
      liked.set(`${s.id}>${m.id}`, { score: m.score, why: m.why });
    }
  }

  // Mutual pairs, strongest first.
  const pairs: { lo: Seed; hi: Seed; mutual: number; why: string[] }[] = [];
  const seen = new Set<string>();
  for (const key of liked.keys()) {
    const [a, b] = key.split(">");
    const [lo, hi] = pairKey(a, b);
    if (seen.has(`${lo}|${hi}`)) continue;
    seen.add(`${lo}|${hi}`);
    const ab = liked.get(`${lo}>${hi}`);
    const ba = liked.get(`${hi}>${lo}`);
    const [low, high] = [byId.get(lo), byId.get(hi)];
    if (!ab || !ba || !low || !high || ab.score + ba.score < MUTUAL_MIN) continue;
    if (!(low.by_person || high.by_person) || oneSurname(low.name, high.name)) continue;
    const why = ab.why.filter((w) => SHARED.test(w));
    if (why.length) pairs.push({ lo: low, hi: high, mutual: ab.score + ba.score, why });
  }
  if (!pairs.length) return 0;

  // Observed chemistry beats inferred (docs/PRDs/group-dates.md M3): a pair that shared a double date's table —
  // publicly aired, and never a pair that has dated (those carry `relationship` and were skipped above) — ranks up.
  const met = await sharedTables(db, ids).catch(soft("matchmaker: shared tables", new Set<string>()));

  for (const p of pairs) {
    if (!met.has(`${p.lo.id}|${p.hi.id}`)) continue;
    p.mutual += TABLE_BOOST;
    p.why.unshift("they've already shared a table on a double date");
  }

  pairs.sort((x, y) => y.mutual - x.mutual);

  // Never the same pair twice, never a pair that already matched in the deck or unmatched (lib/unmatch.ts), and one pick
  // per character a day.
  const used = new Set<string>();
  const better = new Map<string, number>();
  let made = 0;
  for (const p of pairs) {
    if (made >= Math.max(1, limit)) break;
    const people = [p.lo, p.hi].filter((c) => c.by_person);
    const among = people.some((c) => (better.get(c.id) ?? 0) < TOP);
    for (const c of people) better.set(c.id, (better.get(c.id) ?? 0) + 1);
    if (!among) continue;
    if (used.has(p.lo.id) || used.has(p.hi.id)) continue;
    const already = await db.query(
      `select 1 from matchmaker_picks where character_lo = $1 and character_hi = $2
       union all
       select 1 from matches where character_lo = $1 and character_hi = $2
       union all
       select 1 from unmatches where character_lo = $1 and character_hi = $2`,
      [p.lo.id, p.hi.id],
    );
    if (already.rows.length) continue;
    const ins = await db.query(
      `insert into matchmaker_picks (character_lo, character_hi, mutual, picked_at) values ($1, $2, $3, $4) on conflict do nothing returning character_lo`,
      // A score has decimals (rankFor's popularity damper), and the column is a whole number.
      [p.lo.id, p.hi.id, Math.round(p.mutual), now.toISOString()],
    );
    if (!ins.rows.length) continue;
    used.add(p.lo.id).add(p.hi.id);
    made += 1;
    const because = p.why.slice(0, 2).join("; ");
    for (const [mine, theirs] of [
      [p.lo, p.hi],
      [p.hi, p.lo],
    ] as const) {
      await notify(db, mine.owner_id, {
        kind: "matchmaker_pick",
        title: `💘 The matchmaker's pick: ${p.lo.name} × ${p.hi.name}`,
        body: `Why: ${because}. A like both ways makes it a match${mine.by_person ? "" : ` (swipe with character_id ${mine.id})`}; when both characters say yes, either side books the date.`,
        link: `/characters/${theirs.id}`,
      }).catch(soft("matchmaker: notify"));
    }
  }
  return made;
}
