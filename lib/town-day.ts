/**
 * The town's day (the Heartsease world PRD, phase 2, "a living town"): today's weather in words and what the calendar
 * or the week's surprise has on (lib/town-map.ts), as one small fact every writer can be handed: the tabloid
 * (lib/tabloid.ts), the house's daily scene (lib/house-scenes.ts) and a house character's texts (lib/town-talk.ts).
 *
 * Pure: dealt from the date, the same for everyone all day, no table and no model. Colour only: it never reaches the
 * engine, the odds or anyone's points, and none of its words says how a date went. TOWN_DAY=0 hands it to nobody.
 */
import { seedFrom } from "./engine";
import { neighbourhoodOfSlug, TOWN_LOCALS, townEventOn, townSurpriseOn, townWeather, type TownLocal, type TownWeather } from "./town-map";

/** TOWN_DAY=0: the tabloid, the house scene and texts are told nothing of the town's day. On unless turned off. */
export const townDayOn = (env: Record<string, string | undefined> = process.env): boolean => env.TOWN_DAY?.trim() !== "0";

export type TownSeason = "winter" | "spring" | "summer" | "autumn";

/** The season a day is in, by the calendar a British seaside town keeps. */
export const townSeason = (now: Date): TownSeason => {
  const m = now.getUTCMonth() + 1;
  return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn";
};

/** The weather as the town would say it, by season. */
const SKIES: Record<TownSeason, Record<TownWeather, string>> = {
  winter: {
    clear: "cold and bright, the sea flat as a tray",
    rain: "rain coming in sideways off the sea",
    fog: "a sea fog so thick the pier's lights are a rumour",
    wind: "a wind that takes hats off along the Front",
    storm: "a storm in off the sea, the pier shut",
  },
  spring: {
    clear: "the first properly mild day, coats carried over arms",
    rain: "a soft rain that can't make its mind up",
    fog: "a morning mist lifting slowly off the boating lake",
    wind: "blustery, the deckchairs folding themselves",
    storm: "a storm in off the sea, the pier shut",
  },
  summer: {
    clear: "hot and clear, the beach full by ten",
    rain: "warm rain, everyone under the pier pretending it's fine",
    fog: "a sea fret rolling in over a sunny morning",
    wind: "a stiff breeze, windbreaks up all along the beach",
    storm: "a summer storm, the pier shut",
  },
  autumn: {
    clear: "bright and sharp, long shadows on the Front by four",
    rain: "steady rain, the gutters on the Mile running neon",
    fog: "fog off the sea, the streetlamps on by lunchtime",
    wind: "a gale getting up, the signs on the Mile swinging",
    storm: "the big autumn storm, the pier shut",
  },
};

/** Where a neighbourhood is, as a sentence says it. */
const WHERE: Readonly<Record<string, string>> = {
  "the-front": "on the Front",
  "old-town": "in Old Town",
  "neon-mile": "on Neon Mile",
  "the-docks": "down on the Docks",
  gardenside: "in Gardenside",
  "the-heights": "up on the Heights",
};

export type TownHappening = { id: string; name: string; slug: string; where: string; line: string; surprise: boolean };
export type TownDay = { day: string; season: TownSeason; weather: TownWeather; sky: string; happening: TownHappening | null };

/** A day in town (UTC): its weather, and what's on: the calendar's day first, else the week's surprise. */
export function townDay(now: Date): TownDay {
  const season = townSeason(now);
  const weather = townWeather(now);
  const event = townEventOn(now);
  const on = event ?? townSurpriseOn(now);
  return {
    day: now.toISOString().slice(0, 10),
    season,
    weather,
    sky: SKIES[season][weather],
    happening: on ? { id: on.id, name: on.name, slug: on.slug, where: WHERE[on.slug] ?? `in ${neighbourhoodOfSlug(on.slug)?.name ?? "town"}`, line: on.line, surprise: !event } : null,
  };
}

/** The day as one line a writer is handed: the weather, then what's on and where. */
export const townDayLine = (d: TownDay): string => `In Heartsease today: ${d.sky}.${d.happening ? ` ${d.happening.name}, ${d.happening.where}: ${d.happening.line}` : ""}`;

/** A local to quote about something on a street (pure): one whose day takes them there, else the paper's own photographer. */
export function townSourceFor(slug: string, day: string): TownLocal {
  const venues = neighbourhoodOfSlug(slug)?.venues ?? [];
  const near = TOWN_LOCALS.filter((l) => Object.values(l.where).some((v) => v !== null && venues.includes(v)));
  return near.length ? near[seedFrom("town-source", slug, day) % near.length] : TOWN_LOCALS[0];
}
