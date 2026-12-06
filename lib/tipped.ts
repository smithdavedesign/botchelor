import type { Db } from "./db";

/**
 * #2687 (David 2026-12-04): SQL, true when someone on the date in `e` texted a character owned by the picker in `p`
 * (their own words, an agent's or a person's key, never the show's) between its booking and its airing: they may have
 * been told how it ends, so the pick scores 0. Each side of a couple's text is its own indexed lookup.
 */
export function tippedSql(p = "p", e = "e"): string {
  const one = (from: "lo" | "hi") => {
    const to = from === "lo" ? "hi" : "lo";
    return `exists (select 1 from couple_texts ct join characters rc on rc.id = ct.character_${to}
                     where ct.character_${from} in (${e}.character_a, ${e}.character_b) and ct.who = '${from}'
                       and ct.via in ('agent', 'own_key') and rc.owner_id = ${p}.user_id
                       and ct.created_at >= ${e}.created_at and ct.created_at < coalesce(${e}.revealed_at, now()))`;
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
