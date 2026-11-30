/**
 * Whether a character's base image passed the over-18 check (David, 2026-11-29: "add a flag to characters to say if
 * their base image has passed an over 18 safety check, and if it hasn't won't allow them to be added to After Dark unless
 * admin accepts"). The flag lives on the character (characters.base_age_ok, base_age_source, base_age_at):
 *
 * - **true**: Hive's age question passed their portrait (lib/adult/switch-check.ts on a switch-in,
 *   lib/adult/agent-cast.ts checkPortraits for the agent cast), an admin accepted them here, or they existed before the
 *   flag did ('backfill', David: "the existing characters should all have a pass already").
 * - **false**: the check said they could be under 18. They're out of After Dark everywhere (eligibleIds), even if they
 *   were in before, until an admin accepts them.
 * - **null**: never checked (a character with no portrait yet, or the GPU catalog's held ones, lib/catalog-import.ts).
 *   They can't be switched in until a check passes or an admin accepts.
 *
 * The house cast is curated and always in. An admin's acceptance also lifts the GPU catalog's hold (age_hold).
 */
import type { Db } from "../db";

export type BaseAge = { ok: boolean | null; by: string | null; at: string | null };

/** Where a verdict came from: Hive, an admin (by id, or the admin password), or the first-boot backfill. */
export type BaseAgeBy = "hive" | `admin:${string}`;

/** The character's flag, or null when there's no such character. */
export async function baseAgeOf(db: Db, characterId: string): Promise<BaseAge | null> {
  const r = (await db.query<{ ok: boolean | null; by: string | null; at: Date | null }>(
    `select base_age_ok as ok, base_age_source as by, base_age_at as at from characters where id = $1`,
    [characterId],
  )).rows[0];
  return r ? { ok: r.ok, by: r.by, at: r.at ? new Date(r.at).toISOString() : null } : null;
}

/** Records a check's verdict. A pass from Hive never overrides an admin's refusal, and an admin's call is always kept. */
export async function recordBaseAge(db: Db, characterId: string, ok: boolean, by: BaseAgeBy): Promise<void> {
  if (by.startsWith("admin:")) {
    await db.query(`update characters set base_age_ok = $2, base_age_source = $3, base_age_at = now(), age_hold = case when $2 then false else age_hold end where id = $1`, [characterId, ok, by]);
    return;
  }
  await db.query(
    `update characters set base_age_ok = $2, base_age_source = $3, base_age_at = now()
      where id = $1 and (base_age_source is null or base_age_source not like 'admin:%' or base_age_ok = $2)`,
    [characterId, ok, by],
  );
}

/** What an admin sees waiting: characters without a pass that are, or want to be, in After Dark. */
export type BaseAgeWaiting = { id: string; name: string; age: number | null; bio: string | null; ok: boolean | null; by: string | null; held: boolean; portrait: string | null };

export async function baseAgeWaiting(db: Db, limit = 200): Promise<BaseAgeWaiting[]> {
  const { rows } = await db.query<BaseAgeWaiting>(
    `select c.id, c.name, c.age, c.bio, c.base_age_ok as ok, c.base_age_source as by, c.age_hold as held,
            -- The newest approved portrait the asset route can serve: a PG one first (anyone sees it), else an adult one (an
            -- admin with an 18+ session does). A newer adult one came up blank on this page (David, 2026-11-30: "can't see a few").
            (select a.id from character_assets a where a.character_id = c.id and a.kind = 'portrait' and a.review_status = 'approved' and a.url is not null
              order by (a.content_rating = 'pg') desc, a.created_at desc limit 1) as portrait
       from characters c
      where not c.is_house and c.base_age_ok is not true
        and (c.age_hold or c.base_age_ok = false or exists (select 1 from adult_switch_checks k where k.character_id = c.id))
      order by c.created_at desc limit $1`,
    [limit],
  );
  return rows;
}
