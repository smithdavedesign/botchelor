/**
 * Who can be in a person's after-dark scenes (David, 2026-10-18): the house cast always (every house character since
 * 2026-11-21, David: "add the other 14 house characters to After Dark"; before, this season's only), the show's own agent
 * cast that passed its checks (lib/adult/agent-cast.ts, characters.after_dark_open; 2026-11-04), plus the characters
 * that person has switched on. Each person switches only their own characters and the house characters they bring
 * along; never another person's character, which would put it in explicit scenes without its owner. One person's
 * switches never change anyone else's after dark.
 *
 * Any art style (David, 2026-11-30: "I want any style to be open in after dark"; anime and 2.5D were kept out from
 * 2026-11-13). A drawn character is drawn in their own style, never as a real-looking person (lib/art-style.ts
 * drawnStyleLine), and the same age checks hold every style: the switch-on check, the base-age flag, and the output
 * check's age question on every picture.
 */
import { artStyleFrom, artStyleSql, isDrawnStyle, type DrawnStyle } from "../art-style";
import { knownToSql } from "../brought";
import type { Db } from "../db";
import { baseAgeHoldsSql } from "./base-age";
import { sheetRefusal } from "../franchises";
import { portraitPathSql } from "../portrait-sql";
import { HOUSE_CHARACTERS } from "../house";
import { lastSeasonOn, seasonCastIds, seasonMonth } from "../season-cast";

/**
 * `always`: a house character, always in (no switch). `drawn`: the style they're drawn in when it isn't a photograph
 * (null: photographed). It no longer keeps them out (2026-11-30).
 */
export type Switchable = { id: string; name: string; house: boolean; portrait: string | null; on: boolean; always: boolean; drawn: DrawnStyle | null };

/**
 * The house characters After Dark always has: every house character (lib/house.ts), plus this season's cast for a
 * newcomer who isn't in that roster (Barnaby, whose house look comes through the ledger). Until 2026-11-21 it was this
 * season's cast only, so a house character left After Dark with their season; David asked for all of them.
 */
export function afterDarkHouseIds(now: Date = new Date()): string[] {
  return [...new Set([...seasonCastIds(now), ...HOUSE_CHARACTERS.map((c) => c.id)])];
}

/** The show's own: a house character, or one of the agent cast After Dark opened (lib/adult/agent-cast.ts). SQL on `alias`. */
export const showsOwnSql = (alias: string): string => `(${alias}.is_house or ${alias}.after_dark_open)`;

/** Whether this character is the show's own (showsOwnSql): an admin curates it, as they do the house cast. */
export async function isShowsOwn(db: Db, characterId: string): Promise<boolean> {
  return (await db.query(`select 1 from characters c where c.id = $1 and ${showsOwnSql("c")}`, [characterId])).rows.length > 0;
}

/**
 * Everyone who can be in this person's scenes: the house cast, the agent cast that's open, and the characters they've
 * switched on. Only a character whose portrait now is the one that passed the over-18 check (lib/adult/base-age.ts), or
 * a house one: a switch or an opening without that pass lets nobody in.
 */
export async function eligibleIds(db: Db, ownerId: string): Promise<Set<string>> {
  const { rows } = await db.query<{ id: string }>(
    `select a.character_id as id from adult_switches a join characters c on c.id = a.character_id
      where a.owner_id = $1 and not c.age_hold and ((c.is_house and c.base_age_ok is distinct from false) or ${baseAgeHoldsSql("c")})
     union select c.id from characters c where c.after_dark_open and not c.age_hold and ${baseAgeHoldsSql("c")} and c.visibility <> 'private'`,
    [ownerId],
  );
  return new Set([...afterDarkHouseIds(), ...rows.map((r) => r.id)]);
}

/** Where a character sits in the Studio's picker: the viewer's own, the show's originals (the house cast), the agent cast. */
export type StudioCastGroup = "yours" | "originals" | "agents";
export type StudioCastMember = { id: string; name: string; hue: number | null; portrait: string | null; house: boolean; group: StudioCastGroup };

/**
 * Everyone whose Studio this viewer may open (lib/adult/studio.ts studioAccess; David, 2026-11-30: "We should have
 * access to the originals and agent made characters and ours"): After Dark's own cast for them (eligibleIds), which
 * holds their own switched on, the house cast and the agent cast that's open, and never another creator's. Lean: a name
 * and a face each, for the picker (app/after-dark/studio/StudioCastPicker.tsx), A to Z.
 */
export async function studioCast(db: Db, viewer: string): Promise<StudioCastMember[]> {
  const ids = [...(await eligibleIds(db, viewer))];
  const { rows } = await db.query<{ id: string; name: string; hue: number | null; portrait: string | null; is_house: boolean; mine: boolean }>(
    `select c.id, c.name, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait, c.is_house, c.owner_id is not distinct from $2 as mine
       from characters c
      where c.id = any($1) and (c.owner_id is not distinct from $2 or ${showsOwnSql("c")})
      order by c.name`,
    [ids, viewer],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, hue: r.hue, portrait: r.portrait, house: r.is_house, group: r.mine ? "yours" : r.is_house ? "originals" : "agents" }));
}

/**
 * A pair this person keeps from an earlier cast (#1132; David, 2026-11-01: "keep them playable"): they already have
 * nights of it (a scene with lines or a chapter filed, or a saved night), and one or both of the two are house
 * characters who have since left the season's cast. It stays in their list, marked with the month the cast was, and
 * plays as before. Only that pair: a new pair with someone who left is never offered, and nobody without nights of the
 * pair gets it. A character of their own they switched out isn't kept by this (switching them back in is theirs to do).
 */
export type KeptPair = {
  /** Lower id first, as adult_scenes keeps it. */
  pair: [string, string];
  /** The one(s) of the two no longer in this person's After Dark. */
  gone: string[];
  /** The last season they were on the cast (lib/season-cast.ts lastSeasonOn), when it's known. */
  season: string | null;
  /** "From October's cast". */
  label: string;
};

/** "From October's cast", or, when the month isn't stored, "From a past season's cast". */
export const fromCastLabel = (season: string | null): string => (season ? `From ${seasonMonth(season)}'s cast` : "From a past season's cast");

/** The pairs this person keeps from an earlier cast (KeptPair), or only `pair` (lower id first) when it's given. */
export async function keptPairs(db: Db, ownerId: string, opts: { eligible?: Set<string>; pair?: [string, string] } = {}): Promise<KeptPair[]> {
  const eligible = opts.eligible ?? (await eligibleIds(db, ownerId));
  const [x, y] = opts.pair ?? [null, null];
  const { rows } = await db.query<{ a: string; b: string; a_house: boolean; b_house: boolean }>(
    `with had as (
       select character_a, character_b from adult_scenes
        where owner_id = $1 and (jsonb_array_length(lines) > 0 or chapter > 1) and ($2::text is null or (character_a = $2 and character_b = $3))
       union
       select character_a, character_b from adult_nights where owner_id = $1 and ($2::text is null or (character_a = $2 and character_b = $3))
     )
     select h.character_a as a, h.character_b as b, ${showsOwnSql("ca")} as a_house, ${showsOwnSql("cb")} as b_house
       from had h join characters ca on ca.id = h.character_a join characters cb on cb.id = h.character_b`,
    [ownerId, x, y],
  );
  const kept = rows.flatMap((r) => {
    const gone = [r.a, r.b].filter((id) => !eligible.has(id));
    // Both still in: an ordinary pair. Anyone out who isn't a house character: not kept.
    if (!gone.length || (!eligible.has(r.a) && !r.a_house) || (!eligible.has(r.b) && !r.b_house)) return [];
    return [{ pair: [r.a, r.b] as [string, string], gone }];
  });
  if (!kept.length) return [];
  const seasons = await lastSeasonOn(db, [...new Set(kept.flatMap((k) => k.gone))]);
  return kept.map((k) => {
    // Two who left in different months: the night is from the cast the first of them left with.
    const season = k.gone.map((id) => seasons.get(id)).filter((s): s is string => Boolean(s)).sort()[0] ?? null;
    return { ...k, season, label: fromCastLabel(season) };
  });
}

/**
 * Everyone this person may use After Dark's per-character tools on (a face, the baselines, the presence, the steer):
 * eligibleIds, and the ones who left the cast that they keep a pair with (keptPairs). Never for picking a new pair.
 */
export async function playableIds(db: Db, ownerId: string): Promise<Set<string>> {
  const eligible = await eligibleIds(db, ownerId);
  const kept = await keptPairs(db, ownerId, { eligible });
  return new Set([...eligible, ...kept.flatMap((k) => k.gone)]);
}

/**
 * Why a pair isn't in this person's After Dark, for the scene page to say instead of a bare 404 (#1132): who of the two
 * left the cast (and the season they were last on it), and who of their own is switched out. Null when there's nothing
 * to say: a character that doesn't exist, the same one twice, or another person's character (never named here).
 */
export type PairAbsence = { left: { id: string; name: string; season: string | null }[]; off: { id: string; name: string }[] };

export async function pairAbsence(db: Db, ownerId: string, x: string, y: string): Promise<PairAbsence | null> {
  if (!x || !y || x === y) return null;
  const { rows } = await db.query<{ id: string; name: string; is_house: boolean; owner_id: string | null }>(
    `select c.id, c.name, ${showsOwnSql("c")} as is_house, c.owner_id from characters c where c.id = any($1) and ${knownToSql("c", "$2")}`,
    [[x, y], ownerId],
  );
  const both = [rows.find((r) => r.id === x), rows.find((r) => r.id === y)];
  if (!both[0] || !both[1]) return null;
  const eligible = await eligibleIds(db, ownerId);
  const out = both.filter((c): c is NonNullable<typeof c> => Boolean(c) && !eligible.has(c!.id));
  if (!out.length || out.some((c) => !c.is_house && c.owner_id !== ownerId)) return null;
  const seasons = await lastSeasonOn(db, out.filter((c) => c.is_house).map((c) => c.id));
  return {
    left: out.filter((c) => c.is_house).map((c) => ({ id: c.id, name: c.name, season: seasons.get(c.id) ?? null })),
    off: out.filter((c) => !c.is_house).map((c) => ({ id: c.id, name: c.name })),
  };
}

/** Whether this person may flip this character's switch: their own, or a house character. */
/** Whether this person may switch this character: their own, or a house character. */
export async function mayFlip(db: Db, ownerId: string, characterId: string): Promise<boolean> {
  const c = (await db.query<{ owner_id: string | null; is_house: boolean }>(`select owner_id, is_house from characters where id = $1`, [characterId])).rows[0];
  return Boolean(c && (c.is_house || c.owner_id === ownerId));
}

/**
 * Originals only (lib/franchises.ts, PRD styles-and-storylines phase 5): why a character whose words name a franchise
 * stays out of After Dark, for everyone; null for an original (or no such character).
 */
export async function franchiseOut(db: Db, characterId: string): Promise<string | null> {
  const c = (
    await db.query<{ name: string; bio: string; appearance: string | null; voice: string | null; traits: string[]; want: string; dealbreaker: string; extras: unknown }>(
      `select name, bio, appearance, voice, traits, want, dealbreaker, extras from characters where id = $1`,
      [characterId],
    )
  ).rows[0];
  return c ? sheetRefusal(c, "After Dark") : null;
}

/** Held out of After Dark until the automated age check passes (characters.age_hold, lib/catalog-import.ts). */
export async function ageHeld(db: Db, characterId: string): Promise<boolean> {
  return (await db.query(`select 1 from characters where id = $1 and age_hold`, [characterId])).rows.length > 0;
}

/** Whether the over-18 check passed the portrait they have now (lib/adult/base-age.ts), or they're one of the house cast. */
async function baseAgePassed(db: Db, characterId: string): Promise<boolean> {
  return (await db.query(`select 1 from characters c where c.id = $1 and (c.is_house or ${baseAgeHoldsSql("c")})`, [characterId])).rows.length > 0;
}

/** Turns a switch on or off. On only for a character the over-18 check passed (baseAgePassed): ask switchAgeCheck first. */
export async function setAdultSwitch(db: Db, ownerId: string, characterId: string, on: boolean): Promise<boolean> {
  if (on && (await franchiseOut(db, characterId))) return false;
  if (!(await mayFlip(db, ownerId, characterId))) return false;
  if (on && (await ageHeld(db, characterId))) return false;
  if (on && !(await baseAgePassed(db, characterId))) return false;
  if (on) await db.query(`insert into adult_switches (owner_id, character_id) values ($1, $2) on conflict do nothing`, [ownerId, characterId]);
  else await db.query(`delete from adult_switches where owner_id = $1 and character_id = $2`, [ownerId, characterId]);
  return true;
}

/** The person's own characters and the house characters they've dated, with each switch. */
export async function listSwitchable(db: Db, ownerId: string): Promise<Switchable[]> {
  const always = new Set(afterDarkHouseIds());
  const { rows } = await db.query<{ id: string; name: string; is_house: boolean; portrait: string | null; on: boolean; style: string }>(
    `with mine as (select id from characters where owner_id = $1),
          dated as (
            select case when e.character_a in (select id from mine) then e.character_b else e.character_a end as id
              from episodes e
             where e.status = 'ready' and (e.character_a in (select id from mine) or e.character_b in (select id from mine))
          )
     select c.id, c.name, c.is_house, ${portraitPathSql("c")} as portrait, exists (select 1 from adult_switches a where a.owner_id = $1 and a.character_id = c.id) as on,
            ${artStyleSql("c")} as style
       from characters c
      where c.id in (select id from mine) or (c.is_house and c.id in (select id from dated))
      order by c.is_house, c.name`,
    [ownerId],
  );
  return rows.map((r) => {
    const style = artStyleFrom(r.style);
    const drawn = isDrawnStyle(style) ? style : null;
    return { id: r.id, name: r.name, house: r.is_house, portrait: r.portrait, on: r.on || always.has(r.id), always: always.has(r.id), drawn };
  });
}
