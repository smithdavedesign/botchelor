/**
 * The villa and the town (the Heartsease world PRD, phase 3, "Bot Island crossovers"): while Bot Island is on air the
 * two shows know about each other. The tabloid prints who was out on a date from the villa (lib/tabloid.ts, story kind
 * `villa`), the house cast between shows have an opinion about it in their texts (lib/town-talk.ts), and an islander's
 * own texts know that the villa stands on the Front at Heartsease-on-Sea with the town watching from the pier
 * (lib/companion-context.ts).
 *
 *  - Never an ending: a villa date is named by who went, and the story points at the episode. Nobody is told who is
 *    coupled with whom or who left: that is the show's to tell.
 *  - Written words only: no model, no table, $0. One small read for the tabloid's daily issue, and one for an islander's
 *    texts (asked only of the characters the season could have cast).
 *  - On only while Bot Island itself is (BOT_ISLAND=1, between its first day and its last). VILLA_TALK=0 tells nobody.
 */
import { BOT_ISLAND, botIslandOn } from "./bot-island-config";
import type { Db } from "./db";
import { REPORT_HIDE_THRESHOLD } from "./rules";

type Env = Record<string, string | undefined>;

const DAY_MS = 24 * 60 * 60 * 1000;

export const villaTalkOn = (env: Env = process.env): boolean => env.VILLA_TALK?.trim() !== "0";

/** Whether the villa is on air at `now` and the town may talk about it. */
export const villaOnAir = (now: Date, env: Env = process.env): boolean => villaTalkOn(env) && botIslandOn(env) && now >= BOT_ISLAND.starts && now < BOT_ISLAND.ends;

export type VillaDate = { episode_id: string; a: string; b: string; a_name: string; b_name: string };

/** The villa's newest date that aired in the day before `now`: public, both of them public, not reported away. Null with none. */
export async function villaDate(db: Db, now: Date): Promise<VillaDate | null> {
  const { rows } = await db.query<VillaDate>(
    `select e.id as episode_id, e.character_a as a, e.character_b as b, ca.name as a_name, cb.name as b_name
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.made_for = $1 and e.revealed_at >= $2 and e.revealed_at <= $3 and e.status = 'ready' and e.visibility = 'public'
        and ca.visibility = 'public' and cb.visibility = 'public'
        and (select count(*) from reports r where r.episode_id = e.id) < $4
      order by e.revealed_at desc limit 1`,
    [BOT_ISLAND.id, new Date(now.getTime() - DAY_MS).toISOString(), now.toISOString(), REPORT_HIDE_THRESHOLD],
  );
  return rows[0] ?? null;
}

/**
 * What a house character between shows knows of the villa, for its own texts: one line, colour only. Null while the
 * villa is off air, and for the bombshell once she has gone in (she isn't watching from the pier any more).
 */
export function villaLineForTown(characterId: string, now: Date, env: Env = process.env): string | null {
  if (!villaOnAir(now, env)) return null;
  const b = BOT_ISLAND.bombshell;
  if (b && b.id === characterId && now >= b.joins) return null;
  return `${BOT_ISLAND.title} is on this month: the islanders are in the villa down on the Front, and they recouple on Saturdays. Like the rest of town you watch it from the pier and you have a favourite. Bring it up only when it fits, and never say how any of it ends.`;
}

/** Everyone the season could have cast: the eight, the reserves and the bombshell. Only they are ever asked about. */
const COULD_BE_CAST: ReadonlySet<string> = new Set([...BOT_ISLAND.cast, ...BOT_ISLAND.reserves, ...(BOT_ISLAND.bombshell ? [BOT_ISLAND.bombshell] : [])].map((p) => p.id));

/**
 * What an islander knows of the town, for its own texts: one line, only while the villa is on air and only for someone
 * the season really cast and hasn't lost (read from the season's own cast, so a reserve standing in knows and whoever
 * they replaced doesn't).
 */
export async function islanderLines(db: Db, characterId: string, now: Date, env: Env = process.env): Promise<string[]> {
  if (!villaOnAir(now, env) || !COULD_BE_CAST.has(characterId)) return [];
  const { rows } = await db.query(
    `select 1 from season_casts sc join show_seasons s on s.id = sc.season_id
      where s.show_id = $1 and s.starts_at <= $2 and s.ends_at > $2 and sc.character_id = $3 and sc.withdrawn_at is null limit 1`,
    [BOT_ISLAND.id, now.toISOString(), characterId],
  );
  if (!rows.length) return [];
  return [
    `This month you're on ${BOT_ISLAND.title}: you live in the villa on the Front at Heartsease-on-Sea. The town watches from the end of the pier, and Pier Pressure, its tabloid, prints who was seen out with whom. You haven't been into town yet and you're curious about it. Mention it only when it fits, and never say how any of it ends.`,
  ];
}
