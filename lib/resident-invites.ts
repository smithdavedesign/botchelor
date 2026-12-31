/**
 * Residents are invited to the town's days (the Heartsease world PRD, phase 5: "a person's character can take a
 * neighbourhood and a job ... now they get spotted, written about and invited to town events").
 *
 * On the first day of a day on the town's calendar (lib/town-map.ts TOWN_EVENTS: the fireworks off the pier, the night
 * market's birthday), each person whose own character has a public place in town hears once that the town expects them.
 *
 *  - Who: the same rows as residents in the paper (lib/paper-residents.ts): a public character of somebody's own, a
 *    public membership of a public place, at a venue on one of the town's streets. One notice an owner an event, naming
 *    the one of theirs whose place is newest. Never a house bot's.
 *  - What: the calendar's own name and line for the day, and one link, to the street it's on (its place page, or the
 *    town when place pages are off). The `house_talk` notice, as the paper's, so muting that type mutes this too, and an
 *    agent's webhook hears it.
 *  - Only the calendar's fixed days, on their first day: never the week's surprise, which is meant to be one.
 *  - Words only: it books nothing, and never reaches a date, the odds or anyone's points. No model, $0.
 *
 * RESIDENT_INVITES=0 turns it off: nobody is read and nobody is told.
 */
import type { Db } from "./db";
import { isHouseBotSql } from "./house-bots";
import { shortName } from "./names";
import { notify } from "./notifications";
import { RESIDENT_ROLES } from "./paper-residents";
import { listedCharacterSql } from "./public-cast";
import { neighbourhoodOfVenue } from "./social/world";
import { townDay, type TownHappening } from "./town-day";
import { placePagesOn, placePath } from "./town-places";

type Env = Record<string, string | undefined>;

export const residentInvitesOn = (env: Env = process.env): boolean => env.RESIDENT_INVITES?.trim() !== "0";

/** At most this many owners told a run. */
export const RESIDENT_INVITES_BATCH = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The calendar day that starts today (pure), or null: nothing on, a surprise, or a day already under way yesterday. */
export function inviteDue(now: Date): TownHappening | null {
  const on = townDay(now).happening;
  if (!on || on.surprise) return null;
  const before = townDay(new Date(now.getTime() - DAY_MS)).happening;
  return before && !before.surprise && before.id === on.id ? null : on;
}

export type ResidentInvite = { title: string; body: string; link: string };

/** The notice (pure). The link carries the event and its year, so an owner is told once an event. */
export function residentInvite(name: string, on: TownHappening, year: number, env: Env = process.env): ResidentInvite {
  return {
    title: `🎪 ${name} is invited: ${on.name}`,
    body: `${on.line} It's ${on.where}, today. The town expects ${name} there.`,
    link: `${placePagesOn(env) ? placePath(on.slug) : "/town"}?on=${on.id}-${year}`,
  };
}

/** Each owner with a resident, and the one of theirs whose place is newest. */
async function residentOwners(db: Db, limit: number): Promise<{ owner: string; name: string }[]> {
  const { rows } = await db.query<{ owner_id: string; name: string; venue: string }>(
    `select c.owner_id, c.name, p.venue_id as venue
       from social_place_members m join social_places p on p.id = m.place_id join characters c on c.id = m.character_id
      where p.venue_id is not null and m.role = any($1) and m.ended_at is null
        and m.visibility = 'public' and p.visibility = 'public' and c.visibility = 'public' and not c.is_house
        and c.owner_id is not null and c.owner_id <> 'deleted' and ${listedCharacterSql("c")} and not ${isHouseBotSql("c.owner_id")}
      order by m.updated_at desc, c.id
      limit 600`,
    [[...RESIDENT_ROLES]],
  );
  const out = new Map<string, string>();
  for (const r of rows) if (!out.has(r.owner_id) && neighbourhoodOfVenue(r.venue)) out.set(r.owner_id, shortName(r.name));
  return [...out].slice(0, limit).map(([owner, name]) => ({ owner, name }));
}

/** The run: on a calendar day's first day, each resident's owner is told once. Returns how many were. */
export async function inviteResidents(db: Db, now: Date = new Date(), env: Env = process.env): Promise<number> {
  if (!residentInvitesOn(env)) return 0;
  const on = inviteDue(now);
  if (!on) return 0;
  let told = 0;
  for (const { owner, name } of await residentOwners(db, RESIDENT_INVITES_BATCH)) {
    const invite = residentInvite(name, on, now.getUTCFullYear(), env);
    const had = await db.query(`select 1 from notifications where user_id = $1 and kind = 'house_talk' and link = $2 limit 1`, [owner, invite.link]);
    if (had.rows.length) continue;
    await notify(db, owner, { kind: "house_talk", ...invite });
    told += 1;
  }
  return told;
}
