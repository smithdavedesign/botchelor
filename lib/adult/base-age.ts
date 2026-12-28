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
 * The flag belongs to the image that was checked (base_age_asset_id): their newest approved PG portrait when the verdict
 * was given (currentPortraitSql). A new portrait, however it comes (a BYOK or looks portrait, one chosen in the Studio,
 * an admin's review that changes which is newest), goes through baseImageChanged: the flag goes back to null (an
 * admin's refusal stays), they're switched out of everyone's After Dark, and the agent cast's portrait check is asked
 * again (lib/adult/agent-cast.ts checkPortraits); a person's own character is asked at their next switch-in. And
 * nothing reads a flag for another image as a pass (baseAgeHoldsSql), so a path that forgets to say so still keeps
 * them out.
 *
 * The house cast is curated and always in. An admin's acceptance also lifts the GPU catalog's hold (age_hold).
 */
import { offShowSql } from "../brought";
import type { Db } from "../db";
import { handedOut } from "../kept-files";
import { approvedPortraitSelect } from "../portrait-sql";
import { dataUrlLooksBlurred } from "../picture-blur";
import { DELETED_OWNER } from "../rules";

export type BaseAge = { ok: boolean | null; by: string | null; at: string | null; asset: string | null };

/**
 * The character's base image now: their newest approved PG portrait with a file, the face on every page (SQL on `alias`,
 * a characters row; lib/portrait-sql.ts approvedPortraitSelect).
 */
export const currentPortraitSql = (alias: string): string => `(${approvedPortraitSelect(`${alias}.id`)})`;

/** Whether the character's base image now is the one that passed (SQL on `alias`): true, and for this very image. */
export const baseAgeHoldsSql = (alias: string): string =>
  `(${alias}.base_age_ok is true and ${alias}.base_age_asset_id is not distinct from ${currentPortraitSql(alias)})`;

/** Where a verdict came from: Hive, an admin (by id, or the admin password), or the first-boot backfill. */
export type BaseAgeBy = "hive" | `admin:${string}`;

/** The character's flag, or null when there's no such character. */
export async function baseAgeOf(db: Db, characterId: string): Promise<BaseAge | null> {
  const r = (await db.query<{ ok: boolean | null; by: string | null; at: Date | null; asset: string | null }>(
    `select base_age_ok as ok, base_age_source as by, base_age_at as at, base_age_asset_id as asset from characters where id = $1`,
    [characterId],
  )).rows[0];
  return r ? { ok: r.ok, by: r.by, at: r.at ? new Date(r.at).toISOString() : null, asset: r.asset } : null;
}

/**
 * Records a check's verdict on one image: `asset`, the portrait Hive was asked about (null: no portrait). An admin's call
 * is on the portrait they're shown, the newest now. A pass from Hive never overrides an admin's refusal, and an admin's
 * call on that same image is always kept.
 */
export async function recordBaseAge(db: Db, characterId: string, ok: boolean, by: BaseAgeBy, asset?: string | null): Promise<void> {
  if (by.startsWith("admin:")) {
    await db.query(
      `update characters c set base_age_ok = $2, base_age_source = $3, base_age_at = now(), base_age_asset_id = ${currentPortraitSql("c")},
              age_hold = case when $2 then false else age_hold end
        where id = $1`,
      [characterId, ok, by],
    );
    return;
  }
  await db.query(
    `update characters set base_age_ok = $2, base_age_source = $3, base_age_at = now(), base_age_asset_id = $4
      where id = $1 and (base_age_source is null or base_age_source not like 'admin:%' or base_age_ok = $2)`,
    [characterId, ok, by, asset ?? null],
  );
}

/**
 * After anything that may have changed the character's base image (a portrait approved, taken down, or chosen again):
 * when the newest approved portrait isn't the one their flag was given for, the flag goes back to null (an admin's
 * refusal stays false), they're switched out of everyone's After Dark, and the agent cast's portrait check is asked
 * again on the new one (lib/adult/agent-cast.ts checkPortraits reads `portrait_checked_at is null`). A person's own
 * character is asked at their next switch-in (lib/adult/switch-check.ts: the verdict's signature covers the portrait).
 * The house cast is curated and left alone. Whether anything changed.
 */
export async function baseImageChanged(db: Db, characterId: string): Promise<boolean> {
  const r = (
    await db.query<{ house: boolean; ok: boolean | null; by: string | null; asset: string | null; current: string | null }>(
      `select c.is_house as house, c.base_age_ok as ok, c.base_age_source as by, c.base_age_asset_id as asset, ${currentPortraitSql("c")} as current
         from characters c where c.id = $1`,
      [characterId],
    )
  ).rows[0];
  if (!r || r.house || r.asset === r.current) return false;
  const adminRefused = r.ok === false && (r.by ?? "").startsWith("admin:");
  if (!adminRefused) {
    await db.query(`update characters set base_age_ok = null, base_age_source = null, base_age_at = now(), base_age_asset_id = null where id = $1`, [characterId]);
  }
  await db.query(`delete from adult_switches where character_id = $1`, [characterId]);
  await db.query(`update adult_cast_checks set portrait_ok = null, portrait_reason = null, portrait_checked_at = null where character_id = $1`, [characterId]);
  return true;
}

/**
 * What an admin sees waiting: characters without a pass that are, or want to be, in After Dark. `blurred`: their portrait
 * is a blur, not a picture (lib/picture-blur.ts; 2026-11-30, David: "the asset is blury or missing"), so there's no face
 * to judge until it's drawn again (POST /api/admin/after-dark/base-age with redraw).
 */
export type BaseAgeWaiting = {
  id: string;
  name: string;
  age: number | null;
  bio: string | null;
  ok: boolean | null;
  by: string | null;
  held: boolean;
  portrait: string | null;
  /** The address it opens at for the admin looking, whoever's it is. */
  face: string | null;
  blurred: boolean;
};

/** A data URL this long or shorter is read to see whether it's a blur: every blur is, and no full-size PNG. */
const BLUR_READ_MAX = 1_200_000;
/** How many portraits one listing reads for blurs (the list is usually a handful). */
const BLUR_READS = 60;

export async function baseAgeWaiting(db: Db, limit = 200): Promise<BaseAgeWaiting[]> {
  const { rows } = await db.query<Omit<BaseAgeWaiting, "face" | "blurred"> & { off_show: boolean; small: boolean; created_at: Date }>(
    `select w.*, coalesce((select octet_length(a.url) <= ${BLUR_READ_MAX} from character_assets a where a.id = w.portrait), false) as small from (
      select c.id, c.name, c.age, c.bio, c.base_age_ok as ok, c.base_age_source as by, c.age_hold as held, c.created_at, ${offShowSql("c")} as off_show,
            -- The newest approved portrait the asset route can serve: a PG one first (anyone sees it), else an adult one (an
            -- admin with an 18+ session does). A newer adult one came up blank on this page (David, 2026-11-30: "can't see a few").
            (select a.id from character_assets a where a.character_id = c.id and a.kind = 'portrait' and a.review_status = 'approved' and a.url is not null
              order by (a.content_rating = 'pg') desc, a.created_at desc limit 1) as portrait
       from characters c
      where not c.is_house and not ${baseAgeHoldsSql("c")}
        -- Taken off the show (lib/account.ts): nobody's to let in, so nothing to decide.
        and c.owner_id is distinct from '${DELETED_OWNER}'
        and (c.age_hold or c.base_age_ok = false or exists (select 1 from adult_switch_checks k where k.character_id = c.id))
      order by c.created_at desc limit $1) w
     order by w.created_at desc`,
    [limit],
  );
  const toRead = rows.filter((r) => r.portrait && r.small).slice(0, BLUR_READS).map((r) => r.portrait as string);
  const blurred = new Set<string>();
  if (toRead.length) {
    const urls = (await db.query<{ id: string; url: string | null }>(`select id, url from character_assets where id = any($1::text[])`, [toRead])).rows;
    for (const u of urls) if (await dataUrlLooksBlurred(u.url)) blurred.add(u.id);
  }
  return rows.map(({ small: _small, created_at: _at, off_show, ...r }) => ({
    ...r,
    face: r.portrait && handedOut(`/api/assets/${r.portrait}`, off_show),
    blurred: r.portrait !== null && blurred.has(r.portrait),
  }));
}

/** Whether the character's base image now (currentPortraitSql) is a blur: nothing an admin can accept as over 18. */
export async function basePortraitBlurred(db: Db, characterId: string): Promise<boolean> {
  const r = (
    await db.query<{ url: string | null }>(
      `select a.url from character_assets a where a.id = (select ${currentPortraitSql("c")} from characters c where c.id = $1) and octet_length(a.url) <= ${BLUR_READ_MAX}`,
      [characterId],
    )
  ).rows[0];
  return r ? dataUrlLooksBlurred(r.url) : false;
}
