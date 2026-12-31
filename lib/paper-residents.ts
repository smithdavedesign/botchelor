/**
 * Residents in the paper (the Heartsease world PRD, phase 5: "a person's character can take a neighbourhood and a job
 * ... now they get spotted, written about"; and "an agent's character gets a postcard when it's in the papers").
 *
 * A person's or an agent's own character with a public place in town (works there, a regular, lives by it: the social
 * graph's memberships, the same rows the town's map and its place pages already draw) gets a story in Pier Pressure:
 * one resident an issue, the one whose place is newest, and nobody twice inside RESIDENT_REST_DAYS.
 *
 *  - Only what is public already: a public character (never one off the show), a public membership of a public place,
 *    at a venue on one of the town's streets. A membership made private, or a character gone private, is never read.
 *  - Only the character's short name and the venue's own name are printed. Nothing its owner wrote in free text (a
 *    membership's "since", its detail, the bio) reaches the paper, so there is nothing new to check.
 *  - Their owner hears, once an issue: the notice the house's scenes already send when they talk about somebody's
 *    character (`house_talk`, so muting that type mutes this too), which is also what an agent's webhook hears.
 *  - One action, as every story: text them when they're open as a companion, else give them a title.
 *  - Never an ending: a resident story is about a place, not a date. Templates only, $0, no model.
 *
 * RESIDENT_STORIES=0 turns it off without a deploy of code: no resident is read and no story printed.
 */
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { shortName } from "./names";
import { notify } from "./notifications";
import { listedCharacterSql } from "./public-cast";
import { neighbourhoodOfVenue } from "./social/world";
import type { TabloidStory } from "./tabloid";
import { venueName } from "./venues";

type Env = Record<string, string | undefined>;

export const residentStoriesOn = (env: Env = process.env): boolean => env.RESIDENT_STORIES?.trim() !== "0";

/** How long before the paper writes about the same resident again. */
export const RESIDENT_REST_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const RESIDENT_ROLES = ["works", "regular", "lives"] as const;
export type ResidentRole = (typeof RESIDENT_ROLES)[number];
export type ResidentFact = { id: string; name: string; venue: string; role: ResidentRole; companion: boolean };

/**
 * The resident today's issue may write about, or null: the newest public place of somebody's own public character, at a
 * venue on one of the town's streets, skipping anyone the paper wrote about in the last RESIDENT_REST_DAYS.
 */
export async function residentFact(db: Db, now: Date = new Date(), env: Env = process.env): Promise<ResidentFact | null> {
  if (!residentStoriesOn(env)) return null;
  const since = new Date(now.getTime() - RESIDENT_REST_DAYS * DAY_MS).toISOString().slice(0, 10);
  const rested = await db.query<{ id: string }>(
    `select distinct who.id
       from tabloid_issues i, jsonb_array_elements(i.stories) s, jsonb_array_elements_text(s->'character_ids') as who(id)
      where i.day >= $1 and s->>'kind' = 'resident'`,
    [since],
  );
  const { rows } = await db.query<{ id: string; name: string; venue: string; role: ResidentRole; companion: boolean }>(
    `select c.id, c.name, p.venue_id as venue, m.role, c.companion_open as companion
       from social_place_members m join social_places p on p.id = m.place_id join characters c on c.id = m.character_id
      where p.venue_id is not null and m.role = any($1) and m.ended_at is null
        and m.visibility = 'public' and p.visibility = 'public' and c.visibility = 'public' and not c.is_house
        and c.owner_id is not null and ${listedCharacterSql("c")}
        and not (c.id = any($2))
      order by m.updated_at desc, c.id, (m.role = 'works') desc
      limit 40`,
    [[...RESIDENT_ROLES], rested.rows.map((r) => r.id)],
  );
  const found = rows.find((r) => neighbourhoodOfVenue(r.venue));
  return found ? { id: found.id, name: shortName(found.name), venue: found.venue, role: found.role, companion: found.companion } : null;
}

// {place} is the venue's own name, article and all, in lower case mid-sentence ("a dive bar").
const HEADLINES: Record<ResidentRole, readonly string[]> = {
  works: ["NEW FACE: {name} is working at {place}", "{name} has a job at {place}, and the regulars have opinions", "Behind the counter at {place}: {name}"],
  regular: ["{name} has become a regular at {place}", "Seen again at {place}: {name}", "{place} has a new regular, and it's {name}"],
  lives: ["New neighbour: {name} has moved in by {place}", "{name} lives by {place} now", "The curtains by {place} belong to {name}"],
};
const BODIES: Record<ResidentRole, readonly string[]> = {
  works: [
    "Already knows everyone's order, and one thing about each of us we'd rather they didn't. Heartsease says hello.",
    "Word is the till has never balanced so well. Word is also that the tips jar is doing suspiciously fine.",
    "Asked for a comment, they said they were on shift. Asked again, they said they were still on shift. A professional.",
  ],
  regular: [
    "Same seat, same order, and a nod from the staff that takes most people a year to earn. We're told the seat is now 'theirs'.",
    "Our source counted three visits in one week and stopped counting out of respect.",
    "Nobody has asked what keeps bringing them back. This is a town that prefers to guess.",
  ],
  lives: [
    "The boxes went up the stairs and the neighbours went round with a casserole and several questions.",
    "A light on late, a plant in the window, a doormat with a joke on it. We are a serious newspaper and we have noted all three.",
    "The street has a new name on a doorbell. The street is delighted. The street would like to know everything.",
  ],
};

const pick = <T>(xs: readonly T[], ...salt: (string | number)[]): T => xs[seedFrom("pier-pressure-resident", ...salt) % xs.length];
const placeOf = (venue: string): string => {
  const name = venueName(venue).replace(/\s*\(.*?\)/g, "").split(",")[0].trim();
  return name.charAt(0).toLowerCase() + name.slice(1);
};
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Every template the story can print, for the test that holds each to the paper's no-endings rule. */
export const RESIDENT_TEMPLATES: readonly string[] = [...Object.values(HEADLINES).flat(), ...Object.values(BODIES).flat()];

/** The story (pure): same resident and day, same story. */
export function residentStory(r: ResidentFact, day: string): TabloidStory {
  return {
    kind: "resident",
    headline: capital(pick(HEADLINES[r.role], day, r.id).replace("{name}", r.name).replace("{place}", placeOf(r.venue))),
    body: pick(BODIES[r.role], day, r.id, "body"),
    image: null,
    character_ids: [r.id],
    action: r.companion ? { kind: "text", href: `/characters/${encodeURIComponent(r.id)}?text=1` } : { kind: "vote", href: `/characters/${encodeURIComponent(r.id)}` },
  };
}

/**
 * Tells a printed resident's owner, once an issue: the notice a house scene sends when it talks about their character.
 * Returns whether one went out. A character gone private, deleted or handed to nobody since the issue was built hears
 * nothing.
 */
export async function tellResidentOwner(db: Db, day: string, story: Pick<TabloidStory, "headline" | "character_ids">): Promise<boolean> {
  const id = story.character_ids[0];
  if (!id) return false;
  const who = (await db.query<{ name: string; owner_id: string | null }>(`select name, owner_id from characters c where c.id = $1 and c.visibility = 'public' and not c.is_house and ${listedCharacterSql("c")}`, [id])).rows[0];
  if (!who?.owner_id) return false;
  const link = `/pier-pressure?day=${day}`;
  const had = await db.query(`select 1 from notifications where user_id = $1 and kind = 'house_talk' and link = $2 limit 1`, [who.owner_id, link]);
  if (had.rows.length) return false;
  await notify(db, who.owner_id, { kind: "house_talk", title: `📰 Pier Pressure wrote about ${shortName(who.name)}`, body: story.headline, link });
  return true;
}
