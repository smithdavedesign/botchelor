/**
 * A page for every place (the Heartsease world PRD, phase 2): /heartsease/<slug>, one for each of the town's six
 * neighbourhoods. Who lives and works there, the locals, the calendar's days on that street, its landmarks, the dates
 * held there lately and what the paper says about its people today. A page to read and to be found by; the street to
 * walk is /town/<slug> (lib/town-now.ts).
 *
 *  - Built from the town's own facts (lib/town-now.ts sharedTownFacts, kept a minute), so a view reads no table of its
 *    own and calls no model.
 *  - Never an ending: a date held here is named by who and where, and links to its episode. A landmark's history is
 *    town legend about nobody in particular, written once; none is about a date that aired.
 *  - PLACE_PAGES=0 closes the pages and takes their links away.
 */
import { shortName } from "./names";
import type { Neighbourhood } from "./social/world";
import type { StoryAction } from "./tabloid";
import { TOWN_SPOTS } from "./town";
import { townDay, townDayOn } from "./town-day";
import { neighbourhoodOfSlug, TOWN_EVENTS, TOWN_LOCALS, TOWN_SLUGS, townOn } from "./town-map";
import type { TownFacts } from "./town-now";
import { placeParts, venueName } from "./venues";

type Env = Record<string, string | undefined>;

export const placePagesOn = (env: Env = process.env): boolean => env.PLACE_PAGES?.trim() !== "0";

export const placePath = (slug: string): string => `/heartsease/${slug}`;
/** Every place's page, for the sitemap and the strip. */
export const PLACE_PATHS: readonly string[] = TOWN_SLUGS.map(placePath);

/** A landmark with a history (the PRD: "the town remembers what happened in it"): at a date venue, so it has dates of its own. */
export type Landmark = { id: string; slug: string; venue: string; name: string; lore: string };

export const LANDMARKS: readonly Landmark[] = [
  { id: "last-bench", slug: "the-front", venue: "pier_at_night", name: "The last bench on the pier", lore: "Town legend says three couples have broken up on it. The council repaints it every spring, and people keep sitting down." },
  { id: "sunset-table", slug: "the-front", venue: "rooftop_bar", name: "The sunset table", lore: "The one table that faces west. The bar charges extra for it and has never once had it empty at seven." },
  { id: "row-g", slug: "old-town", venue: "old_cinema", name: "Row G", lore: "The one-screen cinema's only double seat. Nobody books it. Somebody is always in it by the trailers." },
  { id: "back-room", slug: "old-town", venue: "late_bookshop", name: "The bookshop's back room", lore: "Said to be haunted. The owner says it's the boiler, and has never gone in after ten to check." },
  { id: "booth-four", slug: "neon-mile", venue: "karaoke_booth", name: "Booth four and the cursed song", lore: "One song on the list has never been finished by two people who walked in together. The owner won't say which. It's still on the list." },
  { id: "corner-booth", slug: "neon-mile", venue: "late_night_diner", name: "The diner's corner booth", lore: "Open till four, and the booth by the window has seen every kind of three o'clock conversation. The night cook keeps the count." },
  { id: "the-clue", slug: "the-docks", venue: "escape_room", name: "The clue that never works", lore: "Everyone blames the last clue in the escape room. Couples have been found still arguing about it at closing time." },
  { id: "swan-seven", slug: "gardenside", venue: "swan_pedalo", name: "Swan number seven", lore: "The fast one. It is never the swan you're given, and everyone on the lake knows who has it." },
  { id: "the-gate", slug: "the-heights", venue: "stargazing_hill", name: "The gate on the hill", lore: "As close as anyone gets to the show's house while a season is on. They say you can hear plenty from there." },
];

/** The street the show's house stands on (lib/town-map.ts puts HOUSE_SPOT there). */
const HOUSE_SLUG = "the-heights";

type Face = { id: string; name: string; portrait: string | null; hue: number | null };

export type PlacePage = {
  slug: string;
  name: string;
  description: string;
  /** Today's weather in words, and what's on when it is on this street. Null with TOWN_DAY=0. */
  today: { sky: string; happening: { name: string; line: string } | null } | null;
  /** The house characters whose spot is here: what they do, and whether they're away on this season's show. */
  cast: (Face & { short: string; line: string; away: boolean })[];
  /** On The Heights only: who is up at the show's house this season (its gate is on this street). */
  house: Face[];
  /** People's and agents' characters who took a place here (lib/social/places.ts). */
  residents: (Face & { role: "works" | "regular" | "lives"; place: string })[];
  locals: { id: string; name: string; role: string; line: string }[];
  calendar: { id: string; name: string; line: string; from: [number, number]; to: [number, number] }[];
  landmarks: { id: string; name: string; lore: string; place: string; dates: number }[];
  /** Where dates were held here lately (the town's memory, lib/town-now.ts PLACE_MEMORY_DAYS), busiest first. */
  venues: { id: string; name: string; dates: number; recent: { episode_id: string; names: string }[] }[];
  /** Dates here tonight: who, where, and whether it has aired. */
  tonight: { episode_id: string; names: string; place: string; aired: boolean }[];
  /** Today's paper about the people here, each with its one action. */
  gossip: { headline: string; action: StoryAction }[];
  /** Whether the street can be walked (TOWN=0: no). */
  walk: boolean;
  others: { slug: string; name: string }[];
};

const stripped = (name: string): string => name.replace(/\s*\(.*?\)/g, "").split(",")[0].trim();
/** A venue's short name, as a list says it. */
const placeName = (venue: string): string => stripped(venueName(venue));
/** The same name inside a sentence ("at a laundromat at midnight"): a venue's name brings its own article, capital and all. */
const placeInline = (venue: string): string => {
  const name = placeName(venue);
  return name.charAt(0).toLowerCase() + name.slice(1);
};

/** How many of a place's people a page names, and of a street's: the walkable town's own limits (lib/town-now.ts RESIDENTS_PER_PLACE, RESIDENTS_PER_STREET). */
export const PLACE_RESIDENTS_PER_VENUE = 2;
export const PLACE_RESIDENTS_MAX = 8;

/** What a place's page reads of the town's facts. */
export type PlaceFacts = Pick<TownFacts, "cast" | "onSeason" | "history" | "residents" | "dates" | "stories">;
/** The town with nothing known (the facts couldn't be read): the page still has the place's own words. */
export const NO_FACTS: PlaceFacts = { cast: [], onSeason: [], history: {}, residents: [], dates: [], stories: [] };

/** A neighbourhood's page, from the town's facts as of `now` (pure). Null for an address that isn't a neighbourhood. */
export function placePage(f: PlaceFacts, slug: string, now: Date, env: Env = process.env): PlacePage | null {
  const n: Neighbourhood | null = neighbourhoodOfSlug(slug);
  if (!n) return null;
  const here = (venue: string | null | undefined): string | null => {
    const id = placeParts(venue).id;
    return id && n.venues.includes(id) ? id : null;
  };
  const day = townDayOn(env) ? townDay(now) : null;
  const cast = f.cast.flatMap((c) => {
    const spot = TOWN_SPOTS[c.id];
    return spot && here(spot.venue) ? [{ id: c.id, name: c.name, portrait: c.portrait, hue: c.hue, short: shortName(c.name), line: spot.line, away: f.onSeason.includes(c.id) }] : [];
  });
  const ids = new Set(cast.map((c) => c.id));
  // People's characters with a place here, the newest first as the town's facts have them: as many as the street itself
  // would draw (two to a venue, eight in all), so a busy bar's regulars don't run down the page.
  const residents: PlacePage["residents"] = [];
  const perVenue = new Map<string, number>();
  for (const r of f.residents) {
    const id = here(r.venue);
    if (!id || residents.length >= PLACE_RESIDENTS_MAX || (perVenue.get(id) ?? 0) >= PLACE_RESIDENTS_PER_VENUE) continue;
    perVenue.set(id, (perVenue.get(id) ?? 0) + 1);
    residents.push({ id: r.id, name: r.name, portrait: r.portrait, hue: r.hue, role: r.role, place: placeInline(r.venue) });
  }
  // The town's memory is kept by the venue as the date wrote it ("karaoke_booth@the back booth"): added up by the venue itself.
  const held = new Map<string, { dates: number; recent: { episode_id: string; names: string }[] }>();
  for (const [venue, h] of Object.entries(f.history)) {
    const id = here(venue);
    if (!id) continue;
    const v = held.get(id) ?? { dates: 0, recent: [] };
    v.dates += h.count;
    v.recent = [...v.recent, ...h.recent].slice(0, 3);
    held.set(id, v);
  }
  return {
    slug,
    name: n.name,
    description: n.description,
    today: day ? { sky: day.sky, happening: day.happening?.slug === slug ? { name: day.happening.name, line: day.happening.line } : null } : null,
    cast,
    house: slug === HOUSE_SLUG ? f.cast.flatMap((c) => (f.onSeason.includes(c.id) ? [{ id: c.id, name: c.name, portrait: c.portrait, hue: c.hue }] : [])) : [],
    residents,
    locals: TOWN_LOCALS.flatMap((l) => (Object.values(l.where).some((v) => here(v)) ? [{ id: l.id, name: l.name, role: l.role, line: l.lines[0].text }] : [])),
    calendar: TOWN_EVENTS.flatMap((e) => (e.slug === slug ? [{ id: e.id, name: e.name, line: e.line, from: e.from, to: e.to }] : [])),
    landmarks: LANDMARKS.flatMap((l) => (l.slug === slug ? [{ id: l.id, name: l.name, lore: l.lore, place: placeName(l.venue), dates: held.get(l.venue)?.dates ?? 0 }] : [])),
    venues: [...held.entries()].map(([id, v]) => ({ id, name: placeName(id), ...v })).sort((a, b) => b.dates - a.dates || a.name.localeCompare(b.name)),
    tonight: f.dates.flatMap((d) => (here(d.venue) ? [{ episode_id: d.episode_id, names: `${shortName(d.a.name)} and ${shortName(d.b.name)}`, place: placeInline(d.venue), aired: d.aired }] : [])),
    gossip: f.stories.filter((s) => s.character_ids.some((id) => ids.has(id))).map((s) => ({ headline: s.headline, action: s.action })),
    walk: townOn(env),
    others: TOWN_SLUGS.flatMap((s) => (s === slug ? [] : [{ slug: s, name: neighbourhoodOfSlug(s)!.name }])),
  };
}

/** How many dates are on tonight in each neighbourhood, for the town strip (pure). */
export function tonightBySlug(f: Pick<TownFacts, "dates">): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(TOWN_SLUGS.map((s) => [s, 0]));
  for (const d of f.dates) {
    const id = placeParts(d.venue).id;
    const slug = TOWN_SLUGS.find((s) => id !== null && neighbourhoodOfSlug(s)!.venues.includes(id));
    if (slug) counts[slug] += 1;
  }
  return counts;
}
