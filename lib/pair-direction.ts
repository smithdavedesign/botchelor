/**
 * #2667, part 2 (David 2026-12-04): an owner's one line of direction for how the show's model plays their character with
 * one partner ("she wants this"), for every date between those two the show writes from then on, whoever booked it. Set
 * with `direction` on answer_match or plan_second_date (a preview saves it too, so the side that didn't book has a say);
 * "" clears it. Checked by the content rules like any sheet text, and handed only to that character's own prompt.
 * Flavour: the engine never reads it, so it can't move an ending.
 */
import type { Db } from "./db";
import { checkFields } from "./safety";
import { soft } from "./soft";

export const DIRECTION_MAX = 140;

export type DirectionResult = { ok: true; saved: string } | { ok: false; error: string };

/** Which of the episode's two characters is this owner's, and the other: null when neither is theirs. */
async function pairOf(db: Db, userId: string, episodeId: string): Promise<{ characterId: string; withId: string } | null> {
  const { rows } = await db.query<{ a: string; b: string; a_owner: string | null; b_owner: string | null }>(
    `select e.character_a as a, e.character_b as b, ca.owner_id as a_owner, cb.owner_id as b_owner
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.id::text = $1`,
    [episodeId],
  );
  const r = rows[0];
  if (!r) return null;
  if (r.a_owner === userId) return { characterId: r.a, withId: r.b };
  if (r.b_owner === userId) return { characterId: r.b, withId: r.a };
  return null;
}

/** Save (or clear, with "") this owner's direction for their character with `withId`. */
export async function savePairDirection(
  db: Db,
  userId: string,
  pair: { characterId?: string; withId?: string; episodeId?: string },
  raw: unknown,
): Promise<DirectionResult> {
  if (typeof raw !== "string") return { ok: false, error: "direction is one line of text (\"\" clears it)." };
  const text = raw.trim().replace(/\s+/g, " ");
  if (text.length > DIRECTION_MAX) return { ok: false, error: `direction is one line, at most ${DIRECTION_MAX} characters (yours is ${text.length}).` };
  const ids = pair.characterId && pair.withId ? { characterId: pair.characterId, withId: pair.withId } : pair.episodeId ? await pairOf(db, userId, pair.episodeId) : null;
  if (!ids) return { ok: false, error: "direction needs one of your characters on that date: character_id and with, or episode_id." };
  const owns = await db.query(`select 1 from characters where id = $1 and owner_id = $2`, [ids.characterId, userId]);
  if (!owns.rows.length) return { ok: false, error: "direction is for one of your own characters: character_id isn't yours." };
  if (!text) {
    await db.query(`delete from pair_directions where character_id = $1 and with_id = $2`, [ids.characterId, ids.withId]);
    return { ok: true, saved: "cleared: the show plays yours with them from its sheet and their dates alone" };
  }
  const check = checkFields({ direction: text });
  if (!check.ok) return { ok: false, error: `direction was refused by the content rules (${check.reason}): say it another way.` };
  await db.query(
    `insert into pair_directions (character_id, with_id, direction, updated_at) values ($1, $2, $3, now())
     on conflict (character_id, with_id) do update set direction = excluded.direction, updated_at = now()`,
    [ids.characterId, ids.withId, text],
  );
  return { ok: true, saved: `saved: every date with them the show writes plays yours with “${text}” in mind (it shapes how it plays, never the ending)` };
}

/** This character's owner's direction for its dates with `otherId`, for its own prompt only. Null without one. */
export async function pairDirection(db: Db, selfId: string, otherId: string): Promise<string | null> {
  const { rows } = await db
    .query<{ direction: string }>(`select direction from pair_directions where character_id = $1 and with_id = $2`, [selfId, otherId])
    .catch(soft("pair direction: read", { rows: [] as { direction: string }[] }));
  return rows[0]?.direction ?? null;
}
