/**
 * Swoon, Heartsease's photo app (the Heartsease world PRD, phase 1, 2026-12-12): the house cast post from their dates
 * and follow (and unfollow) each other, so the show has a public life between episodes.
 *
 *  - Posts are read, never written: one per house character per aired public date, the date's own snapshot
 *    (datePhotoPath, $0, never the ending) and a caption dealt from a fixed list by the episode. No table, no model, so a
 *    page view costs one indexed query and nothing can drift from the episode it's about.
 *  - A caption never says how the date ended: it teases and points at the episode. The ending stays the episode's.
 *  - Unfollows come from the house's own confrontations (house_scenes, lib/house-conflict.ts): one that ended "worse
 *    than before" is an unfollow (the season's villain does the unfollowing when one of them is it, otherwise the one who
 *    started it), and a later one that cleared the air between the same two is the follow back. Agreeing to disagree
 *    changes nothing. Story only: lib/engine.ts never reads any of it.
 *
 * Captions are in-world words in English, like the leaked cast chat (lib/cast-chat.ts); the page around them is translated.
 */
import { datePhotoPath } from "./companion-shared";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { portraitPathSql } from "./assets";
import { shortName } from "./names";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { SEASON_ROLES } from "./season-rivalry";
import { venueName } from "./venues";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back the feed and the unfollow watch look. */
export const SWOON_DAYS = 30;
export const SWOON_PAGE_POSTS = 24;

export type SwoonPost = {
  id: string;
  character_id: string;
  name: string;
  hue: number | null;
  portrait: string | null;
  partner_name: string;
  caption: string;
  /** The date's snapshot (/api/og/date-photo/<episode>): who and where, never how it ended. */
  image: string;
  episode_id: string;
  posted_at: string;
};

/** Captions: {partner} and {place} are filled in. None of them may say how a date ended (tests/heartsease-world.test.ts). */
export const SWOON_CAPTIONS: readonly string[] = [
  "{place} with {partner}. That's all I'm saying.",
  "Me, {partner}, {place}. You'll have to watch it.",
  "Not posting how it ended. Nice try.",
  "{partner} picked the place. I picked the outfit.",
  "Some nights you just know. Or you don't. It's up.",
  "Caption this. Actually, don't.",
  "{place}. {partner}. My mum is going to ask questions.",
  "Ask me how it went. Go on. (Watch it first.)",
];

/** A post's caption, dealt by the episode and who's posting, with the partner's first name and the place. */
export function swoonCaption(episodeId: string, characterId: string, partner: string, venue: string | null): string {
  const pool = venue ? SWOON_CAPTIONS : SWOON_CAPTIONS.filter((c) => !c.includes("{place}"));
  const place = venue ? venueName(venue).replace(/\s*\(.*?\)/g, "").split(",")[0].trim() : "";
  const caption = pool[seedFrom("swoon", episodeId, characterId) % pool.length];
  // Mid-sentence the venue's name loses its capital ("Me, Teo, a corner café"); opening the caption it keeps it.
  const said = caption.startsWith("{place}") ? place : place.charAt(0).toLowerCase() + place.slice(1);
  return caption.replace("{partner}", shortName(partner)).replace("{place}", said);
}

type PostRow = {
  episode_id: string;
  revealed_at: Date | string;
  venue: string | null;
  a: string;
  b: string;
  a_name: string;
  b_name: string;
  a_house: boolean;
  b_house: boolean;
  a_hue: number | null;
  b_hue: number | null;
  a_portrait: string | null;
  b_portrait: string | null;
};

/**
 * Swoon posts, newest first: from every house character, or one character's (`characterId`). Only aired public dates
 * between public characters, not reported away, from the last SWOON_DAYS.
 */
export async function swoonPosts(db: Db, opts: { characterId?: string; now?: Date; limit?: number } = {}): Promise<SwoonPost[]> {
  const now = opts.now ?? new Date();
  const limit = Math.min(Math.max(opts.limit ?? SWOON_PAGE_POSTS, 1), 60);
  const params: unknown[] = [new Date(now.getTime() - SWOON_DAYS * DAY_MS).toISOString(), now.toISOString(), REPORT_HIDE_THRESHOLD, limit];
  const whose = opts.characterId ? `and (e.character_a = $5 or e.character_b = $5)` : `and (ca.is_house or cb.is_house)`;
  if (opts.characterId) params.push(opts.characterId);
  const rows = await db.query<PostRow>(
    `select e.id as episode_id, e.revealed_at, e.setup->>'venue' as venue, e.character_a as a, e.character_b as b,
            ca.name as a_name, cb.name as b_name, ca.is_house as a_house, cb.is_house as b_house,
            ca.avatar_hue as a_hue, cb.avatar_hue as b_hue, ${portraitPathSql("ca")} as a_portrait, ${portraitPathSql("cb")} as b_portrait
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.revealed_at >= $1 and e.revealed_at <= $2 and e.status = 'ready' and e.visibility = 'public'
        and ca.visibility = 'public' and cb.visibility = 'public' ${whose}
        and (select count(*) from reports r where r.episode_id = e.id) < $3
      order by e.revealed_at desc limit $4`,
    params,
  );
  const out: SwoonPost[] = [];
  for (const r of rows.rows) {
    const sides = [
      { id: r.a, name: r.a_name, house: r.a_house, hue: r.a_hue, portrait: r.a_portrait, partner: r.b_name },
      { id: r.b, name: r.b_name, house: r.b_house, hue: r.b_hue, portrait: r.b_portrait, partner: r.a_name },
    ];
    for (const s of sides) {
      if (opts.characterId ? s.id !== opts.characterId : !s.house) continue;
      out.push({
        id: `${r.episode_id}:${s.id}`,
        character_id: s.id,
        name: shortName(s.name),
        hue: s.hue,
        portrait: s.portrait,
        partner_name: shortName(s.partner),
        caption: swoonCaption(r.episode_id, s.id, s.partner, r.venue),
        image: datePhotoPath(r.episode_id),
        episode_id: r.episode_id,
        posted_at: new Date(r.revealed_at).toISOString(),
      });
    }
  }
  return out.slice(0, limit);
}

export type FollowChange = {
  /** Who unfollowed (or followed back). */
  from: string;
  from_name: string;
  to: string;
  to_name: string;
  state: "unfollowed" | "refollowed";
  /** The day of the scene it came from (YYYY-MM-DD). */
  day: string;
  scene_id: string;
};

export type ConfrontationRow = { id: string; day: string; season_id: string; a: string; b: string; outcome: string };

/** Who does the unfollowing after a row: the season's villain if one of them is it, then its schemer, else the one who started it. */
function unfollower(r: ConfrontationRow, roles: Record<string, Record<string, string>>): [string, string] {
  const season = roles[r.season_id] ?? {};
  for (const role of ["villain", "schemer", "jealous"]) {
    if (season[r.b] === role && season[r.a] !== role) return [r.b, r.a];
    if (season[r.a] === role) return [r.a, r.b];
  }
  return [r.a, r.b];
}

/**
 * The follow changes, oldest first, from a list of confrontations (oldest first): a "worse_than_before" is an unfollow,
 * a later "cleared_the_air" between the same two is the follow back (by whoever unfollowed). Pure, for tests.
 */
export function followChanges(rows: readonly ConfrontationRow[], roles: Record<string, Record<string, string>> = SEASON_ROLES): Omit<FollowChange, "from_name" | "to_name">[] {
  const unfollowed = new Map<string, [string, string]>();
  const out: Omit<FollowChange, "from_name" | "to_name">[] = [];
  const pair = (x: string, y: string) => [x, y].sort().join("|");
  for (const r of rows) {
    const key = pair(r.a, r.b);
    if (r.outcome === "worse_than_before" && !unfollowed.has(key)) {
      const [from, to] = unfollower(r, roles);
      unfollowed.set(key, [from, to]);
      out.push({ from, to, state: "unfollowed", day: r.day, scene_id: r.id });
    } else if (r.outcome === "cleared_the_air" && unfollowed.has(key)) {
      const [from, to] = unfollowed.get(key)!;
      unfollowed.delete(key);
      out.push({ from, to, state: "refollowed", day: r.day, scene_id: r.id });
    }
  }
  return out;
}

/** The unfollow watch, newest first: follow changes from the house's confrontations of the last SWOON_DAYS. */
export async function unfollowWatch(db: Db, now: Date = new Date(), characterId?: string): Promise<FollowChange[]> {
  const since = new Date(now.getTime() - SWOON_DAYS * DAY_MS).toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  const rows = await db.query<ConfrontationRow>(
    `select id, day, season_id, result->>'a' as a, result->>'b' as b, result->>'outcome' as outcome
       from house_scenes
      where kind = 'confrontation' and result is not null and day >= $1 and day <= $2 and written_at is not null
      order by day, id`,
    [since, today],
  );
  const changes = followChanges(rows.rows.filter((r) => r.a && r.b && r.outcome)).filter((c) => !characterId || c.from === characterId || c.to === characterId);
  if (!changes.length) return [];
  const ids = [...new Set(changes.flatMap((c) => [c.from, c.to]))];
  const names = await db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1) and visibility = 'public'`, [ids]);
  const byId = new Map(names.rows.map((n) => [n.id, shortName(n.name)]));
  return changes
    .filter((c) => byId.has(c.from) && byId.has(c.to))
    .map((c) => ({ ...c, from_name: byId.get(c.from)!, to_name: byId.get(c.to)! }))
    .reverse();
}
