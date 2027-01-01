/**
 * The shared reunion in the paper (the Heartsease world PRD, phase 3; David, 2026-12-31, asked which piece to build
 * next: "Reunion in the paper"). While the reunion's vote is open (lib/shared-reunion.ts: three days before the other
 * show's season ends), Pier Pressure runs one story a day about it: a pair who will face each other, a different pair
 * each day, and the ballot as the story's one action.
 *
 *  - Never an ending, of a date or of either show: it names two people who have a seat, and every cast member has one
 *    (a suitor a ceremony sent home included), so who is named says nothing about who is still in.
 *  - Front-page news for the days it runs, after the villa's own story: three days a season are few enough to keep.
 *  - Only the pair's short names and the other show's title are printed. Templates, $0, no model, no table.
 *  - REUNION_STORIES=0 prints none; so does SHARED_REUNION=0, which opens no reunion to print.
 */
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { shortName } from "./names";
import { PRODUCER } from "./producer-leak";
import { listedCharacterSql } from "./public-cast";
import { REUNION_PATH, sharedReunionOn } from "./shared-reunion-shared";
import type { TabloidStory } from "./tabloid";

type Env = Record<string, string | undefined>;

export const reunionStoriesOn = (env: Env = process.env): boolean => env.REUNION_STORIES?.trim() !== "0";

const DAY_MS = 24 * 60 * 60 * 1000;

type Sat = { id: string; name: string };
/** A pair with a seat on the night, the other show's title, and how many nights away it is (0: tonight). */
export type ReunionFact = { home: Sat; island: Sat; show: string; nights: number };

const midnight = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/**
 * How many nights until the couch fills (pure). It airs as the other show's season ends, which is the morning after
 * that show's last night (UTC), so the night is the day before: the paper says "tonight" on the last day of the vote.
 */
export const nightsUntil = (airs: Date, now: Date): number => Math.max(0, Math.round((midnight(new Date(airs.getTime() - DAY_MS)) - midnight(now)) / DAY_MS));

/** Which pair the day's story is about (pure): the day's number walks the couch, so three days name three pairs. */
export const pairOfTheDay = <T>(pairs: readonly T[], day: string): T => pairs[Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS) % pairs.length];

/**
 * The open reunion as the paper may print it, or null: no reunion open at `now`, either switch off, or nobody on the
 * couch who is still public and listed. A pair with someone who has gone private is passed over, as its own page does.
 */
export async function reunionFact(db: Db, now: Date, env: Env = process.env): Promise<ReunionFact | null> {
  if (!reunionStoriesOn(env) || !sharedReunionOn(env)) return null;
  const row = (
    await db.query<{ airs_at: string | Date; pairs: { botchelor: Sat; island: Sat }[]; title: string }>(
      `select r.airs_at, r.pairs, w.title from shared_reunions r join show_seasons s on s.id = r.season_id join shows w on w.id = s.show_id
        where r.answers is null and r.opens_at <= $1 and r.airs_at > $1 order by r.airs_at limit 1`,
      [now.toISOString()],
    )
  ).rows[0];
  if (!row) return null;
  const ids = row.pairs.flatMap((p) => [p.botchelor.id, p.island.id]);
  const seen = await db.query<Sat>(`select c.id, c.name from characters c where c.id = any($1) and c.visibility = 'public' and ${listedCharacterSql("c")}`, [ids]);
  const nameOf = new Map(seen.rows.map((c) => [c.id, c.name]));
  const seated = row.pairs.filter((p) => nameOf.has(p.botchelor.id) && nameOf.has(p.island.id));
  if (!seated.length) return null;
  const p = pairOfTheDay(seated, now.toISOString().slice(0, 10));
  return {
    home: { id: p.botchelor.id, name: shortName(nameOf.get(p.botchelor.id)!) },
    island: { id: p.island.id, name: shortName(nameOf.get(p.island.id)!) },
    show: row.title,
    nights: nightsUntil(new Date(row.airs_at), now),
  };
}

/** {a} sits for Botchelor, {b} for the other show. */
const HEADLINES: readonly string[] = ["REUNION: {a} faces {b} across the couch", "{a} and the villa's {b}: the town picks the question", "One couch, two shows: {a} sits opposite {b}"];
/** {show} is the other show's title; {when} is "tonight", "tomorrow night" or "in 2 nights"; {When} starts a sentence. */
const BODIES: readonly string[] = [
  "Botchelor's cast and {show}'s sit down together {when}, a pair to a couch and one question a pair. Which question is the town's to pick. The ballot is open until the cameras are.",
  `{When} the two casts share one room for the first time. Each pair is asked one thing, and the town chooses what. ${PRODUCER.name} has promised there will be no follow-up questions. Nobody believes ${PRODUCER.name}.`,
  "Gull, our photographer, has been told it is two sofas and no shouting, and is bringing the long lens anyway. The couch fills {when}. Until then, what the two of them get asked is up to you.",
];

/** Every template the story can print, for the test that holds each to the paper's no-endings rule. */
export const REUNION_STORY_TEMPLATES: readonly string[] = [...HEADLINES, ...BODIES];

const when = (nights: number): string => (nights <= 0 ? "tonight" : nights === 1 ? "tomorrow night" : `in ${nights} nights`);

/** The story (pure): same pair, night and day, same story. Its one action is the ballot. */
export function reunionStory(f: ReunionFact, day: string): TabloidStory {
  const w = when(f.nights);
  return {
    kind: "reunion",
    headline: HEADLINES[seedFrom("pier-pressure-reunion", day) % HEADLINES.length].replace("{a}", f.home.name).replace("{b}", f.island.name),
    body: BODIES[seedFrom("pier-pressure-reunion", day, "body") % BODIES.length].replace("{show}", f.show).replace("{when}", w).replace("{When}", w.charAt(0).toUpperCase() + w.slice(1)),
    image: null,
    character_ids: [f.home.id, f.island.id],
    action: { kind: "vote", href: REUNION_PATH },
  };
}
