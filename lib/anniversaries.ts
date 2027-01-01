/**
 * First-date anniversaries (the Heartsease world PRD, phase 4, deep time; docs/next-moves, F12: "couples have
 * anniversaries of their first date. The town notices who remembers and who forgets"; David, 2027-01-01, asked which
 * piece to build next: "Reunion in the paper" "and aniverrsary").
 *
 * On the day of the month a couple's first date aired, a month to a year on, the town marks it. Pier Pressure prints
 * who remembered and who did not (lib/tabloid.ts, story kind `anniversary`), and each of the two is told its own side
 * for its texts (lib/town-talk.ts). Nothing in Heartsease is a year old before October 2027, so it counts in months,
 * as "on this day" does (lib/on-this-day.ts).
 *
 *  - A couple is what the site already shows in public: a pair whose public stage is one a viewer would call together
 *    (TOGETHER_STAGES, lib/relationship-stages.ts; their pair page and the Constellation say so). The anniversary is of
 *    the first date of theirs that aired in public, with one of the house cast in it.
 *  - Never an ending: it says how long ago and who remembered, never how any date went. The paper's one action is a
 *    text to whoever forgot, or the first date's episode when nobody did.
 *  - The show stays unspoiled (lib/show-spoilers.ts): never a date a show made (`made_for`), and never a pair who were
 *    a season's lead and one of that season's cast, whatever their stage says.
 *  - Who forgot is dealt from the pair and the count, so it is the same all day, in the paper and in both their texts.
 *    Only the house's own characters ever forget: somebody's own character always remembered.
 *  - No model, no table, $0: one small read a day for the paper, one for a character's texts. ANNIVERSARIES=0 marks none.
 */
import { datePhotoPath } from "./companion-shared";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { shortName } from "./names";
import { agoWords, daysBack, throwbackPlace } from "./on-this-day";
import { listedCharacterSql } from "./public-cast";
import { TOGETHER_STAGES } from "./relationship-stages";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import type { TabloidStory } from "./tabloid";

type Env = Record<string, string | undefined>;

export const anniversariesOn = (env: Env = process.env): boolean => env.ANNIVERSARIES?.trim() !== "0";

/** A couple's first date, `months` months ago today: who they are, which of them is the house's, and where it was. */
export type Anniversary = {
  months: number;
  episode_id: string;
  a: string;
  b: string;
  a_name: string;
  b_name: string;
  a_house: boolean;
  b_house: boolean;
  venue: string | null;
};

/** The longest-standing anniversary today: anyone's with one of the house cast, or one character's own. */
async function anniversary(db: Db, now: Date, characterId: string | null): Promise<Anniversary | null> {
  const days = daysBack(now);
  if (!days.length) return null;
  const pairOf = (p: string) => `((${p}.character_a = e.character_a and ${p}.character_b = e.character_b) or (${p}.character_a = e.character_b and ${p}.character_b = e.character_a))`;
  const { rows } = await db.query<Anniversary>(
    `select d.months, e.id as episode_id, e.character_a as a, e.character_b as b, ca.name as a_name, cb.name as b_name,
            ca.is_house as a_house, cb.is_house as b_house, e.setup->>'venue' as venue
       from unnest($1::timestamptz[], $2::int[]) as d(day, months)
       join episodes e on e.revealed_at >= d.day and e.revealed_at < d.day + interval '1 day'
       join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
       join relationships r on ${pairOf("r")}
      where e.status = 'ready' and e.visibility = 'public' and e.made_for is null
        and ca.visibility = 'public' and cb.visibility = 'public' and (ca.is_house or cb.is_house)
        and ${listedCharacterSql("ca")} and ${listedCharacterSql("cb")}
        and (select count(*) from reports rp where rp.episode_id = e.id) < $3
        and coalesce(r.public_shown_stage, r.public_stage) = any($4)
        and not exists (select 1 from episodes p where ${pairOf("p")} and p.status = 'ready' and p.visibility = 'public' and p.revealed_at < e.revealed_at)
        and not exists (select 1 from season_leads sl join season_casts sc on sc.season_id = sl.season_id
                         where (sl.character_id = e.character_a and sc.character_id = e.character_b) or (sl.character_id = e.character_b and sc.character_id = e.character_a))
        and ($5::text is null or e.character_a = $5 or e.character_b = $5)
      order by d.months desc, (ca.is_house and cb.is_house) desc, r.public_dates desc, e.revealed_at, e.id
      limit 1`,
    [days.map((x) => `${x.day}T00:00:00Z`), days.map((x) => x.months), REPORT_HIDE_THRESHOLD, [...TOGETHER_STAGES], characterId],
  );
  return rows[0] ?? null;
}

/** The paper's anniversary for `now`: null with ANNIVERSARIES=0 or no couple's first date on this day in the year before. */
export const townAnniversary = (db: Db, now: Date, env: Env = process.env): Promise<Anniversary | null> => (anniversariesOn(env) ? anniversary(db, now, null) : Promise.resolve(null));

/** A character's own anniversary today, for its texts. */
export const anniversaryOf = (db: Db, characterId: string, now: Date, env: Env = process.env): Promise<Anniversary | null> =>
  anniversariesOn(env) ? anniversary(db, now, characterId) : Promise.resolve(null);

/**
 * Who remembered (pure): dealt from the pair and the count, a third of the time nobody forgot, else one of them did.
 * Only a house character can be the one: with one of the house in the pair, it is that one or nobody.
 */
export function remembered(x: Pick<Anniversary, "a" | "b" | "a_house" | "b_house" | "months">): { a: boolean; b: boolean } {
  // By id, not by which of them the date's row lists first, so the pair reads the same either way round.
  const [lo, hi] = [x.a, x.b].sort();
  const house = [x.a_house ? x.a : null, x.b_house ? x.b : null].filter((id): id is string => id !== null).sort();
  const deal = seedFrom("anniversary", lo, hi, x.months) % 3;
  const forgot = deal === 0 || !house.length ? null : house[(deal - 1) % house.length];
  return { a: forgot !== x.a, b: forgot !== x.b };
}

/** "A month", "Three months", "A year". */
export const sinceWords = (months: number): string => agoWords(months).replace(/ ago$/, "");
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** {since} is "Three months", {since_l} "three months"; {r} remembered and {f} forgot; {at} is " at a karaoke booth" or nothing. */
const FORGOT_HEADLINES: readonly string[] = ["{since} today: {r} remembered. {f} did not.", "ANNIVERSARY: {since_l} since {r} and {f}'s first date. Ask {f} what day it is.", "{f} forgot. {r} did not. It has been {since_l}."];
const FORGOT_BODIES: readonly string[] = [
  "{since} ago today the two of them had their first date{at}. {r} has had it in the diary for a week. {f} found out from this newspaper. You're welcome, {f}.",
  "Gull, our photographer, still has the picture from their first date{at}, {since_l} ago today. {r} has a frame for it. {f} was seen this morning buying flowers at speed.",
  'The town keeps count even when half a couple does not. {since} ago today{at}: their first date. {r} knew. {f} is said to be "on it".',
];
/** Nobody forgot: {a} and {b} in the date's own order. */
const BOTH_HEADLINES: readonly string[] = ["{since} today: {a} and {b} both remembered", "ANNIVERSARY: {a} and {b}, {since_l} on"];
const BOTH_BODIES: readonly string[] = [
  "{since} ago today the two of them had their first date{at}, and both had it in the diary. The town finds this suspicious. Gull still has the photo.",
  "Their first date{at} aired {since_l} ago today. Neither needed reminding, which is a first for this town. The episode is still up.",
];

/** Every template an anniversary can print, for the test that holds each to the paper's no-endings rule. */
export const ANNIVERSARY_TEMPLATES: readonly string[] = [...FORGOT_HEADLINES, ...FORGOT_BODIES, ...BOTH_HEADLINES, ...BOTH_BODIES];

/**
 * The story (pure): same couple, count and day, same story. With someone who forgot, the one action is a text to them;
 * with nobody, the first date's episode. The picture is that date's own snapshot, which never shows an ending.
 */
export function anniversaryStory(x: Anniversary, day: string): TabloidStory {
  const who = remembered(x);
  const [a, b] = [shortName(x.a_name), shortName(x.b_name)];
  const since = sinceWords(x.months);
  const place = throwbackPlace(x.venue);
  const forgot = !who.a ? { id: x.a, name: a, other: b } : !who.b ? { id: x.b, name: b, other: a } : null;
  const deal = <T>(xs: readonly T[], salt: string): T => xs[seedFrom("pier-pressure-anniversary", day, x.episode_id, salt) % xs.length];
  const fill = (s: string) =>
    s
      .replaceAll("{since}", since)
      .replaceAll("{since_l}", lower(since))
      .replaceAll("{at}", place ? ` at ${place}` : "")
      .replaceAll("{r}", forgot?.other ?? a)
      .replaceAll("{f}", forgot?.name ?? b)
      .replaceAll("{a}", a)
      .replaceAll("{b}", b);
  return {
    kind: "anniversary",
    headline: fill(deal(forgot ? FORGOT_HEADLINES : BOTH_HEADLINES, "headline")),
    body: fill(deal(forgot ? FORGOT_BODIES : BOTH_BODIES, "body")),
    image: datePhotoPath(x.episode_id),
    character_ids: [x.a, x.b],
    action: forgot ? { kind: "text", href: `/characters/${encodeURIComponent(forgot.id)}?text=1` } : { kind: "watch", href: `/episodes/${encodeURIComponent(x.episode_id)}` },
  };
}

/** What a character is told of its own anniversary, for its texts (pure): how long, with whom, and whether it remembered. Never how the date went. */
export function anniversaryLine(x: Anniversary, characterId: string): string {
  const mine = characterId === x.a;
  const partner = shortName(mine ? x.b_name : x.a_name);
  const who = remembered(x);
  const [me, them] = mine ? [who.a, who.b] : [who.b, who.a];
  const place = throwbackPlace(x.venue);
  const side = !me
    ? "You forgot, and the town noticed before you did. You're making it up to them in your own way."
    : them
      ? "You both remembered."
      : `You remembered. ${partner} forgot, and you haven't decided how much to mind.`;
  return `Today is ${lower(sinceWords(x.months))} since your first date with ${partner}${place ? ` at ${place}` : ""}. It aired, so the town keeps count. ${side} Bring it up only when it fits, and how that date went stays under the show's rule about who has watched it.`;
}
