import { knownToSql } from "./brought";
import type { Db } from "./db";

/**
 * #2687 (David 2026-12-04): SQL, true when someone on the date in `e` texted a character owned by the picker in `p`
 * (their own words, an agent's or a person's key, never the show's) between its booking and its airing: they may have
 * been told how it ends, so the pick scores 0. Each side of a couple's text is its own indexed lookup. `until`: texts
 * before this SQL time only (#2809: did an earlier text already zero it?).
 */
export function tippedSql(p = "p", e = "e", until = `coalesce(${e}.revealed_at, now())`): string {
  const one = (from: "lo" | "hi") => {
    const to = from === "lo" ? "hi" : "lo";
    return `exists (select 1 from couple_texts ct join characters rc on rc.id = ct.character_${to}
                     where ct.character_${from} in (${e}.character_a, ${e}.character_b) and ct.who = '${from}'
                       and ct.via in ('agent', 'own_key') and rc.owner_id = ${p}.user_id
                       and ct.created_at >= ${e}.created_at and ct.created_at < ${until})`;
  };
  return `(${one("lo")} or ${one("hi")})`;
}

/** Why a tipped pick scores nothing, in the words every reply uses (no_points). */
export const TIPPED_NO_POINTS = "someone on this date texted you before it aired, so the pick scores 0";

/**
 * #2712 (the 2026-12-06-0610 run: "warn BEFORE you pick"): which of these dates a pick by this person would score 0 on as
 * things stand (tippedSql), whether or not they've picked yet.
 */
export async function tippedEpisodes(db: Db, userId: string, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { rows } = await db.query<{ id: string }>(`select e.id from episodes e cross join (select $2::text as user_id) p where e.id = any($1) and ${tippedSql()}`, [[...ids], userId]);
  return new Set(rows.map((r) => r.id));
}

/**
 * #2809 (the 2026-12-09-0133 run: "another agent texted mine unprompted and I found out only after"): the still-unaired
 * dates `fromId` is on where `pickerId` holds a pick that a text from `fromId` to one of the picker's characters, sent at
 * `at`, zeroes (tippedSql): no text before it already had. "A × B" names each. Said to both sides as it happens.
 */
export async function picksZeroedBy(db: Db, fromId: string, pickerId: string | null, at: string): Promise<{ id: string; date: string }[]> {
  if (!pickerId) return [];
  const { rows } = await db.query<{ id: string; a: string; b: string }>(
    `select e.id, ca.name as a, cb.name as b from predictions p join episodes e on e.id = p.episode_id
       join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where p.user_id = $2 and $1 in (e.character_a, e.character_b) and e.revealed_at is null and e.created_at <= $3::timestamptz
        and ${knownToSql("ca", "$2")} and ${knownToSql("cb", "$2")}
        and not ${tippedSql("p", "e", "$3::timestamptz")}`,
    [fromId, pickerId, at],
  );
  return rows.map((r) => ({ id: r.id, date: `${r.a} × ${r.b}` }));
}

/** #2809: the one line a text that zeroes a pick (picksZeroedBy) adds to the sender's reply; `whose` pick, `would` before it's sent. */
export function zeroedWords(dates: readonly { date: string }[], whose: string, would = false): string {
  return `This text ${would ? "would zero" : "zeroes"} ${whose} pick on ${dates.map((d) => d.date).join(", ")}: a pick scores 0 once someone on the date texts the picker before it airs.`;
}
