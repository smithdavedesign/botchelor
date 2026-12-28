/**
 * Reading the show kit's shots (lib/show-shots.ts) for a page: which are current, as addresses. Kept apart from the
 * drawing so the pages' queries (lib/game.ts, lib/watch.ts, lib/ceremony.ts) don't load the checker or the image code.
 */
import { knownToSql } from "./brought";
import { showStyleSql } from "./portrait-sql";
import type { Db } from "./db";
import { PORTRAIT_VERSION } from "./portraits";
import { MOMENTS, SHOTS, type Shot, type ShotUrls } from "./show-shots-shared";

export const shotUrl = (id: string): string => `/api/shots/${encodeURIComponent(id)}.webp`;

/**
 * The moments (a new scene, not an edit of the portrait: lib/show-shots-shared.ts MOMENTS) show only once the vision check said
 * they're still the person in the portrait (2026-12-09: Teo's rose shot on /watch was a woman). Until then, the portrait.
 */
const MOMENT_LIST = MOMENTS.map((s) => `'${s}'`).join(", ");

/**
 * The aliases the shot reads use: names no page query uses, so an outer query's `c.id` or `a.id` handed to shotsJsonSql
 * is the outer row's. 2026-12-11: they were `s`, `c` and `a`, so the Botchelor card's `shotsJsonSql("c.id")` (lib/ceremony.ts)
 * compared the inner character with itself and took every character's rose: Teo's card showed somebody else's (a bald
 * man in a uniform; on 2026-12-09 a woman in a red top). The watch rooms' `a.id` named the portrait asset instead, so a
 * room never showed shots at all. The tests only ever had one character's shots, so they couldn't see it.
 */
const S = "shot_row";
const C = "shot_char";
const A = "shot_portrait";

/** A house character's current portrait file as a shot's portrait_key (lib/portraits.ts characterPortrait). */
const CURRENT_STATIC = `'static:/cast/' || ${C}.id || '-${PORTRAIT_VERSION}.webp'`;

/**
 * The ready shots of a character's current portrait and style: the joins and the condition. Only the current file's: a
 * house character's shots from an older static file (the batch deletes them only when it next draws for that character)
 * show another face, so until the current file's shot is ready the page shows the portrait.
 */
const CURRENT_SHOTS = `
       from show_shots ${S}
       join characters ${C} on ${C}.id = ${S}.character_id
       left join lateral (
         select id from character_assets
          where character_id = ${C}.id and kind = 'portrait' and review_status = 'approved' and content_rating = 'pg' and url is not null
          order by created_at desc limit 1
       ) ${A} on true
      where ${S}.status = 'ready'
        and ${S}.style = ${showStyleSql(C)}
        and (${S}.portrait_key = ${A}.id or (${A}.id is null and ${S}.portrait_key = ${CURRENT_STATIC}))
        and (${S}.same_checked or ${S}.shot not in (${MOMENT_LIST}))`;

/** One row per character and shot, the newest: never left to how jsonb_object_agg treats a repeated key. */
const NEWEST_FIRST = `${S}.character_id, ${S}.shot, ${S}.created_at desc, ${S}.id`;

/**
 * SQL: one character's ready shots as {shot: id}, or null, for a query that already has their id (`idExpr`, the outer
 * row's). `viewer` (a text expression) where they may be off the show and somebody else's: null then, as their portrait.
 */
export const shotsJsonSql = (idExpr: string, viewer?: string): string =>
  `(select jsonb_object_agg(k.shot, k.id) from (select distinct on (${S}.character_id, ${S}.shot) ${S}.id, ${S}.shot ${CURRENT_SHOTS} and ${S}.character_id = ${idExpr}${viewer ? ` and ${knownToSql(C, viewer)}` : ""} order by ${NEWEST_FIRST}) k)`;

/** {shot: id} as a row's shots column has it, as the page's addresses. */
export function shotUrlsOf(ids: Record<string, string> | null | undefined): ShotUrls | null {
  if (!ids) return null;
  const out: ShotUrls = {};
  for (const [shot, id] of Object.entries(ids)) if ((SHOTS as readonly string[]).includes(shot)) out[shot as Shot] = shotUrl(id);
  return Object.keys(out).length ? out : null;
}

/** The ready shots of each character's current portrait and style, for a page: one query. */
export async function shotsFor(db: Db, characterIds: readonly string[]): Promise<Record<string, ShotUrls>> {
  const ids = [...new Set(characterIds.filter(Boolean))];
  if (!ids.length) return {};
  const { rows } = await db.query<{ id: string; character_id: string; shot: Shot }>(`select distinct on (${S}.character_id, ${S}.shot) ${S}.id, ${S}.character_id, ${S}.shot ${CURRENT_SHOTS} and ${S}.character_id = any($1::text[]) order by ${NEWEST_FIRST}`, [ids]);
  const out: Record<string, ShotUrls> = {};
  for (const r of rows) (out[r.character_id] ??= {})[r.shot] = shotUrl(r.id);
  return out;
}
