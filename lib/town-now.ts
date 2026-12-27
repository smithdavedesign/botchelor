/**
 * Who is where in Heartsease right now (docs/PRDs/walkable-heartsease.md): the walkable town's one read. Not a
 * simulation: nobody moves between visits (in a visitor's browser people step a tile from where they stand and back, on
 * the tiles `stroll` gives them: lib/town-stroll.ts), and no model is called. `townFacts` reads what the site already writes (the
 * town's jobs, the season's cast, tonight's dates, today's tabloid, Swoon's unfollows, the house's scene, who else has
 * taken a place in town), and `townNow` lays one street out from them: pure, the same facts give the same street.
 *
 * The rule every placement keeps: never an ending. A couple whose date airs tonight stand at the venue whatever
 * happened; a bubble is a tabloid headline (which carries none, lib/tabloid.ts) or a line written here. The engine never
 * reads any of this, and nothing a visitor does in town reaches a date, a rose ceremony or a relationship.
 */
import type { Db } from "./db";
import { BOT_ISLAND, botIslandOn } from "./bot-island-config";
import { clipLine } from "./featured-date";
import { latestHouseScene } from "./house-scenes";
import { clientMsg } from "./i18n/translate";
import { shortName } from "./names";
import { portraitPathSql } from "./portrait-sql";
import { characterPortrait, stagePicture, venueBackdrop } from "./portraits";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { isOnSeasonCast, leadAndSuitors } from "./season-cast";
import { seasonStorylines } from "./season-storyline";
import { nightState, resultLine, townNight, type NightState, type TownNight } from "./town-night";
import { sharedStale } from "./shared-cache";
import { NEIGHBOURHOODS, neighbourhoodOfVenue, type Neighbourhood } from "./social/world";
import { soft } from "./soft";
import { unfollowWatch } from "./swoon";
import { ENDING_WORDS, latestTabloidIssue, type StoryAction } from "./tabloid";
import { lookFor, type LookSource } from "./town-looks";
import type { TownRoomView } from "./town-rooms";
import type { Look } from "./town-sprite";
import { TOWN_SPOTS } from "./town";
import {
  HOUSE_SPOT,
  NEWSSTAND_SPOT,
  TOWN_LOCALS,
  TOWN_OPENERS,
  TOWN_STEPOVERS,
  VILLA_SPOT,
  isRaining,
  neighbourhoodOfSlug,
  streetOf,
  townEventOn,
  townHourOf,
  townSlug,
  townWeather,
  type Street,
  type TownEvent,
  type TownPhase,
  type TownWeather,
} from "./town-map";
import { TILE, WALKABLE, tileAt, tileKey, type Facing, type Tile } from "./town-walk";
import { buildWorld, inSight, keptClear, tooClose, type World } from "./town-world";
import { venueBackdropCss, venueName } from "./venues";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** How long after it airs a date still counts as tonight's. */
export const TONIGHT_HOURS = 12;

/** How far back a place remembers its dates. */
export const PLACE_MEMORY_DAYS = 30;

/** The most people from outside the cast shown at one place, and on one street. */
export const RESIDENTS_PER_PLACE = 2;
export const RESIDENTS_PER_STREET = 8;

type Face = {
  id: string;
  name: string;
  portrait: string | null;
  hue: number | null;
  /** How they look as a small figure (lib/town-looks.ts), worked out as the facts are read; left out, it comes from their id and colour. */
  look?: Look;
};

/** A date that airs or aired tonight, public: who and where. Never how it ends. */
export type TownDate = { episode_id: string; a: Face & { house: boolean }; b: Face & { house: boolean }; venue: string; aired: boolean };

/** Someone from outside the cast who has taken a place in town (lib/social/places.ts): a person's or an agent's character. */
export type TownResident = Face & { venue: string; role: "works" | "regular" | "lives"; companion: boolean };

/** Everything a street is laid out from, as of `now`. Plain data: it crosses the shared cache as it is. */
export type TownFacts = {
  now: string;
  /** The house characters with a job in town, public ones only. `locked`: a premium one, not anyone's to text (lib/companion-shared.ts). */
  cast: (Face & { locked?: boolean })[];
  /** Who is on Botchelor's running season (in the house), and its lead. */
  onSeason: string[];
  lead: string | null;
  /** Bot Island's cast while that show runs, else null: they're in the villa. */
  villa: Face[] | null;
  dates: TownDate[];
  /** What happened at each venue lately: a count and the newest few, by the two names. */
  history: Record<string, { count: number; recent: { episode_id: string; names: string }[] }>;
  /** Today's tabloid stories, cut to what the town needs. */
  stories: { headline: string; character_ids: string[]; action: StoryAction }[];
  paper_day: string | null;
  /** Standing unfollows on Swoon: the two keep their distance. */
  apart: { from: string; to: string; from_name: string; to_name: string }[];
  /** This week's race on a lead month: who is up against whom, and who is in danger. */
  race: { id: string; rival: string | null; rival_name: string | null; in_danger: boolean }[];
  /** A show's weekly night the town is thinking about: a ceremony or a recoupling (lib/town-night.ts). */
  night: TownNight | null;
  residents: TownResident[];
  /** The house's latest scene, heard from the gate: two lines of it, and where to read the rest. */
  overheard: { href: string; lines: { name: string; text: string }[] } | null;
  weather: TownWeather;
  event: TownEvent | null;
};

/** One figure standing on a street. */
export type TownFigure = {
  id: string;
  kind: "cast" | "resident" | "local";
  name: string;
  short: string;
  portrait: string | null;
  /** The cut-out that stands on the street (the cast's stage picture), or null for a plain figure in `hue`. */
  figure: string | null;
  hue: number | null;
  /** How they look as a small figure on the map (lib/town-sprite.ts draws it). */
  look: Look;
  place: string;
  x: number;
  /** What they're doing, read after their name. */
  doing: string;
  /** The line over their head, or null. */
  bubble: string | null;
  marker: "paper" | "date" | null;
  /** Whether walking up opens the Companion chat with them (the cast, and anyone else open to it). */
  talk: boolean;
  /** In the show's house or the villa: seen from outside. The cast can still be texted. */
  inside: boolean;
  /** A local's written lines (they aren't a chat), each maybe pointing at someone. */
  lines?: { text: string; about: string | null; about_name: string | null; about_slug: string | null }[];
  /** Who they're keeping away from, by short name. */
  apart_from: string | null;
  /** The first one a newcomer meets: nearest the way in, and they speak first. */
  greets: boolean;
  href: string;
};

export type TownPlaceView = {
  id: string;
  kind: "venue" | "newsstand" | "house" | "villa";
  x: number;
  name: string;
  backdrop: string | null;
  /** The venue's own gradient, behind the picture and in its place where there is none. */
  css: string | null;
  /** Dates that aired here lately. */
  history: { count: number; recent: { episode_id: string; names: string }[] } | null;
  /** Tonight's date here: the marker to watch it. */
  date: { episode_id: string; names: string; aired: boolean } | null;
  /** The house between seasons, or the villa: somewhere to step into. */
  href: string | null;
};

/** The day's story thread (the PRD's "quests, lightly"): the paper, then the person it's about, then one thing to do. */
export type TownQuest = { headline: string; character_id: string; name: string; slug: string; action: StoryAction };

/** A show night as a street shows it. */
export type TownNightView = Pick<TownNight, "kind" | "show" | "at" | "slug" | "vote_href" | "result"> & { state: NightState };

export type TownView = {
  slug: string;
  name: string;
  description: string;
  phase: TownPhase;
  weather: TownWeather;
  event: { name: string; line: string; here: boolean; slug: string } | null;
  /** A show night: its vote open, the town gathering for it, or the morning after (lib/town-night.ts). */
  night: TownNightView | null;
  width: number;
  start: number;
  places: TownPlaceView[];
  figures: TownFigure[];
  exits: Street["exits"];
  quest: TownQuest | null;
  paper: { day: string; headlines: string[] } | null;
  overheard: TownFacts["overheard"];
};

/** Whose newsstand a place's key names ("newsstand:the-front", lib/town-world.ts): its neighbourhood, or null for any other place. */
export const standOf = (place: string): Neighbourhood | null => (place.startsWith(`${NEWSSTAND_SPOT}:`) ? neighbourhoodOfSlug(place.slice(NEWSSTAND_SPOT.length + 1)) : null);

/** A venue's name as a sign: "A late-night diner", without what follows a comma or sits in brackets. */
export const signOf = (venue: string): string => {
  const s = venueName(venue).replace(/\s*\(.*?\)/g, "").split(",")[0].trim();

  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** The same, read mid-sentence: "the late-night diner". */
export const placePhrase = (venue: string): string => {
  if (venue === HOUSE_SPOT) return "the gate of the show's house";

  if (venue === VILLA_SPOT) return "the villa";

  if (standOf(venue)) return "the newsstand";
  const s = signOf(venue);

  return /^(A|An)\s/.test(s) ? `the ${s.replace(/^(A|An)\s/, "")}` : s.charAt(0).toLowerCase() + s.slice(1);
};

/** Where a cast member is at a phase, on any street: their date tonight first (evenings), else the villa, the house (the lead; the season's cast off their hours) or their hours. */
export function whereIs(f: TownFacts, id: string, phase: TownPhase): { place: string; slug: string; doing: string; inside: boolean; date: TownDate | null } | null {
  const night = phase === "evening" || phase === "late";
  const date = night ? (f.dates.find((d) => (d.a.id === id || d.b.id === id) && neighbourhoodOfVenue(d.venue)) ?? null) : null;

  if (date) {
    const other = date.a.id === id ? date.b : date.a;

    return { place: date.venue, slug: townSlug(neighbourhoodOfVenue(date.venue)!), doing: `is at ${placePhrase(date.venue)} with ${shortName(other.name)}`, inside: false, date };
  }

  if (f.villa?.some((v) => v.id === id)) return { place: VILLA_SPOT, slug: "the-front", doing: "is in the villa this month", inside: true, date: null };

  // The season's lead lives up at the house. Everyone else on the season keeps their day job (a classic month casts the
  // whole town, and a town with everybody indoors is no town), and is at the house when they'd otherwise be off.
  if (f.lead === id) return { place: HOUSE_SPOT, slug: "the-heights", doing: "is this season's lead, up at the house", inside: true, date: null };
  const hour = townHourOf(id, phase, isRaining(f.weather));
  const n = hour ? neighbourhoodOfVenue(hour.venue) : null;

  if (hour && n) return { place: hour.venue, slug: townSlug(n), doing: hour.line, inside: false, date: null };

  return f.onSeason.includes(id) ? { place: HOUSE_SPOT, slug: "the-heights", doing: "is in the house this season", inside: true, date: null } : null;
}

/**
 * Whether someone is at a place at a phase, by the place's key: where their day has them, or (a newsstand) whether they
 * are the one who has stepped over to greet whoever arrives there.
 */
export function isAt(f: TownFacts, id: string, place: string, phase: TownPhase): boolean {
  const stand = standOf(place);

  return stand ? townWorld(f, townSlug(stand), phase)!.figures.some((g) => g.id === id && g.place === place) : whereIs(f, id, phase)?.place === place;
}

const safe = (line: string | null | undefined): string | null => (line && !ENDING_WORDS.test(line) ? line : null);

/** A line cut to a bubble: its first sentence, and the second too when the first is only a few words. */
const firstSentence = (s: string): string => {
  const parts = s.split(/(?<=[.!?])\s+/);

  return parts[0].length < 40 && parts[1] ? `${parts[0]} ${parts[1]}` : (parts[0] ?? s);
};

/** The most letters of a headline somebody says aloud: a quote in the paper can be four times as long, and is whole there. */
const SAID_LETTERS = 90;

/** Which lines a show night takes: the house's ceremony, the villa's recoupling, or a recoupling somewhere not yet known. */
type NightKey = "ceremony" | "villa" | "recoupling";

const nightKey = (n: TownNight): NightKey => (n.kind === "ceremony" ? "ceremony" : n.place ? "villa" : "recoupling");
const WHERE: Record<NightKey, string> = { ceremony: "up at the house", villa: "down at the villa", recoupling: "" };

/** What the cast say while the town gathers, when they've nothing of their own to say. */
const CAST_GATHERING: Record<NightKey, string> = {
  ceremony: "Ceremony night up at the house. The whole town is pretending not to watch.",
  villa: "Recoupling night at the villa. The whole town is pretending not to watch.",
  recoupling: "Recoupling night. Everyone's pretending not to care who ends up with who.",
};

/** What the locals say while the town gathers, one after another round the crowd. */
const LOCALS_GATHERING: Record<NightKey, readonly string[]> = {
  ceremony: ["Ceremony night. Somebody's going home.", "I brought a flask and a folding chair. I've done this before.", "If they drag the last name out again I'm climbing the fence."],
  villa: ["Recoupling night. Somebody's sleeping on the daybed.", "I've a list of who should swap. It's laminated.", "You can hear the villa arguing from the end of the pier."],
  recoupling: ["Recoupling night. Nobody's admitting they care.", "I've a list of who should swap. It's laminated.", "Somebody's going home with somebody new tonight."],
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/**
 * A local's first line on a show night: while it gathers, the night's own (every local); while the vote is open and the
 * morning after, every other local brings it up and the rest keep to their own line (null).
 */
function localOnNight(night: TownNight, state: NightState, i: number): string | null {
  const key = nightKey(night);

  if (state === "gathering") return LOCALS_GATHERING[key][i % LOCALS_GATHERING[key].length];

  if (i % 2 === 1) return null;
  const day = DAYS[new Date(night.at).getUTCDay()];

  if (state === "soon") {
    if (key === "ceremony") return `Ceremony's on ${day}. I've a vote and I'm not afraid to use it.`;

    return `${key === "villa" ? "The villa recouples" : "The recoupling's"} on ${day}. I've opinions and a vote.`;
  }

  return night.result ? `Did you see? ${resultLine(night.result)}` : `Long night ${WHERE[key] || "last night"}. I'm still not over it.`;
}

/** Offsets from a place's centre for the first, second, third... figure there: close in, then wider, alternating sides. */
const OFFSETS = [-48, 52, -104, 108, -150, 154] as const;

/**
 * One street, as of the facts, at a time of day. Pure. Returns null for an address that is no neighbourhood.
 */
export function townNow(f: TownFacts, slug: string, phase: TownPhase): TownView | null {
  const street = streetOf(slug, { villa: !!f.villa });

  if (!street) return null;
  const state = nightState(f.night, new Date(f.now));
  const night = state && f.night ? f.night : null;
  /** Where the whole town has gone tonight, when it's gathering somewhere it can stand. */
  const gather = state === "gathering" ? (night?.place ?? null) : null;
  const placeIds = new Set(street.places.map((p) => p.id));
  const byId = new Map<string, Face>([...f.cast, ...(f.villa ?? [])].map((c) => [c.id, c]));
  const storyOf = (id: string) => f.stories.find((s) => s.character_ids.includes(id)) ?? null;
  const apartOf = (id: string) => f.apart.find((u) => u.from === id || u.to === id) ?? null;

  type Draft = Omit<TownFigure, "x" | "greets"> & { edge?: -1 | 1 };

  const drafts: Draft[] = [];

  // The cast: at their date tonight, in the house or the villa, or at their hours.
  const everyone = new Map(byId);

  for (const d of f.dates) for (const side of [d.a, d.b]) if (!everyone.has(side.id)) everyone.set(side.id, side);

  for (const c of everyone.values()) {
    const w = whereIs(f, c.id, phase);
    const house = !!TOWN_SPOTS[c.id] || f.onSeason.includes(c.id);

    // Someone on a date tonight who has no life in town of their own stands at the venue for the evening and nowhere else.
    if (!w || w.slug !== slug || !placeIds.has(w.place)) continue;

    if (!house && !w.date && !f.villa?.some((v) => v.id === c.id)) continue;
    const story = storyOf(c.id);
    const headline = safe(story?.headline);
    const apart = apartOf(c.id);
    const race = f.race.find((r) => r.id === c.id) ?? null;
    const other = w.date ? (w.date.a.id === c.id ? w.date.b : w.date.a) : null;

    const bubble =
      (headline && clipLine(headline, SAID_LETTERS)) ??
      (other ? `Tonight: ${shortName(c.name)} and ${shortName(other.name)}. No, we're not telling you how it goes.` : null) ??
      (state === "gathering" && night?.kind === "ceremony" && w.inside ? "Ceremony tonight. Nobody up here is eating." : null) ??
      (race?.rival_name ? `Everyone says it's me against ${race.rival_name} this week.` : null) ??
      (apart ? `Yes, I saw who unfollowed who. Ask me.` : null) ??
      (state === "gathering" && night ? CAST_GATHERING[nightKey(night)] : null) ??
      (state === "after" && night?.result ? `Did you hear? ${resultLine(night.result)}` : null) ??
      (TOWN_OPENERS[c.id] && !w.inside && TOWN_SPOTS[c.id]?.venue === w.place ? firstSentence(TOWN_OPENERS[c.id]) : null) ??
      (f.event && f.event.slug === slug ? firstSentence(f.event.line) : null);

    const apartName = apart ? (apart.from === c.id ? apart.to_name : apart.from_name) : null;
    drafts.push({
      id: c.id,
      kind: "cast",
      name: c.name,
      short: shortName(c.name),
      portrait: c.portrait,
      figure: stagePicture(c.portrait),
      hue: c.hue,
      look: c.look ?? lookFor({ id: c.id, hue: c.hue }),
      place: w.place,
      doing: w.doing,
      bubble,
      marker: story ? "paper" : w.date ? "date" : null,
      talk: house && !("locked" in c && c.locked),
      inside: w.inside,
      apart_from: apartName ? shortName(apartName) : null,
      href: `/characters/${encodeURIComponent(c.id)}`,
    });
  }

  // People from outside the cast who took a place on this street: a few a place, a few a street.
  const perPlace = new Map<string, number>();
  let residents = 0;

  for (const r of f.residents) {
    // Somebody with a date tonight stands at the date, on whichever street it is (the cast loop above, whereIs): not here as well.
    if (!placeIds.has(r.venue) || drafts.some((d) => d.id === r.id) || whereIs(f, r.id, phase)?.date || residents >= RESIDENTS_PER_STREET) continue;
    const n = perPlace.get(r.venue) ?? 0;

    if (n >= RESIDENTS_PER_PLACE) continue;
    perPlace.set(r.venue, n + 1);
    residents += 1;
    drafts.push({
      id: r.id,
      kind: "resident",
      name: r.name,
      short: shortName(r.name),
      portrait: r.portrait,
      figure: null,
      hue: r.hue,
      look: r.look ?? lookFor({ id: r.id, hue: r.hue }),
      place: r.venue,
      doing: r.role === "works" ? `works at ${placePhrase(r.venue)}` : r.role === "lives" ? `lives by ${placePhrase(r.venue)}` : `is a regular at ${placePhrase(r.venue)}`,
      bubble: null,
      marker: null,
      talk: r.companion,
      inside: false,
      apart_from: null,
      href: `/characters/${encodeURIComponent(r.id)}`,
    });
  }

  // The locals, where their day puts them; on a show night everyone who is out turns out for it, from every street.
  for (const [i, l] of TOWN_LOCALS.entries()) {
    let place = l.where[phase];

    if (!place) continue;

    if (gather) place = gather;

    if (!placeIds.has(place)) continue;
    drafts.push({
      id: l.id,
      kind: "local",
      name: l.name,
      short: l.name,
      portrait: null,
      figure: null,
      hue: l.hue,
      look: lookFor({ id: l.id, hue: l.hue }),
      place,
      doing: l.role,
      bubble: (night && state ? localOnNight(night, state, i) : null) ?? firstSentence(l.lines[0].text),
      marker: null,
      talk: false,
      inside: false,
      lines: l.lines.map((line) => {
        const who = line.about ? byId.get(line.about) : null;
        const w = line.about ? whereIs(f, line.about, phase) : null;

        return { text: line.text, about: who ? who.id : null, about_name: who ? shortName(who.name) : null, about_slug: who && w ? w.slug : null };
      }),
      apart_from: null,
      href: "/town",
    });
  }

  // Two who unfollowed each other, at the same place: one to each end of it.
  for (const u of f.apart) {
    const a = drafts.find((d) => d.id === u.from);
    const b = drafts.find((d) => d.id === u.to);

    if (a && b && a.place === b.place) {
      a.edge = -1;
      b.edge = 1;
    }
  }

  const figures: TownFigure[] = [];

  for (const p of street.places) {
    const here = drafts.filter((d) => d.place === p.id).sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "cast" ? -1 : b.kind === "cast" ? 1 : a.kind.localeCompare(b.kind)));
    let k = 0;

    for (const d of here) {
      const { edge, ...rest } = d;
      const dx = edge ? edge * 112 : OFFSETS[Math.min(k++, OFFSETS.length - 1)];
      figures.push({ ...rest, x: p.x + dx, greets: false });
    }
  }

  // Who a newcomer meets first: the nearest of the cast you can talk to, out on the street.
  const greeter = figures.filter((g) => g.kind === "cast" && g.talk && !g.inside).sort((a, b) => Math.abs(a.x - street.start) - Math.abs(b.x - street.start))[0] ?? figures.filter((g) => g.talk).sort((a, b) => Math.abs(a.x - street.start) - Math.abs(b.x - street.start))[0];

  if (greeter) greeter.greets = true;

  const season = f.onSeason.length > 0;

  const places: TownPlaceView[] = street.places.map((p) => {
    if (p.kind === "newsstand") return { id: p.id, kind: p.kind, x: p.x, name: "Pier Pressure", backdrop: null, css: null, history: null, date: null, href: null };

    if (p.kind === "house") return { id: p.id, kind: p.kind, x: p.x, name: "The house", backdrop: "/cast/house-terrace-v1.webp", css: null, history: null, date: null, href: season ? null : "/house" };

    if (p.kind === "villa") return { id: p.id, kind: p.kind, x: p.x, name: "The villa", backdrop: null, css: null, history: null, date: null, href: `/shows/${BOT_ISLAND.id}` };
    const date = f.dates.find((d) => d.venue === p.id) ?? null;

    return {
      id: p.id,
      kind: p.kind,
      x: p.x,
      name: signOf(p.id),
      backdrop: venueBackdrop(p.id),
      css: venueBackdropCss(p.id),
      history: f.history[p.id] ?? null,
      date: date ? { episode_id: date.episode_id, names: `${shortName(date.a.name)} and ${shortName(date.b.name)}`, aired: date.aired } : null,
      href: null,
    };
  });

  // The day's thread: the first story about someone you can walk up to today, wherever they are.
  let quest: TownQuest | null = null;

  for (const s of f.stories) {
    if (!safe(s.headline)) continue;
    const who = s.character_ids.map((id) => ({ id, face: byId.get(id), w: whereIs(f, id, phase) })).find((x) => x.face && x.w);

    if (who) {
      quest = { headline: s.headline, character_id: who.id, name: shortName(who.face!.name), slug: who.w!.slug, action: s.action };
      break;
    }
  }

  return {
    slug,
    name: street.name,
    description: street.description,
    phase,
    weather: f.weather,
    event: f.event ? { name: f.event.name, line: f.event.line, here: f.event.slug === slug, slug: f.event.slug } : null,
    night: night && state ? { kind: night.kind, show: night.show, at: night.at, slug: night.slug, vote_href: night.vote_href, result: night.result, state } : null,
    width: street.width,
    start: street.start,
    places,
    figures,
    exits: street.exits,
    quest,
    paper: f.paper_day ? { day: f.paper_day, headlines: f.stories.map((s) => s.headline).filter((h) => safe(h)).slice(0, 3) } : null,
    overheard: slug === "the-heights" ? f.overheard : null,
  };
}

/** A place on the walkable map: the street's own view of it, and where its building stands (lib/town-world.ts). */
export type WorldPlaceView = TownPlaceView & { key: string; slug: string; tx: number; ty: number; w: number; h: number; door: Tile };

/**
 * Someone on the walkable map: the street's own view of them, and the tile they stand on. `x`, `y` are its centre in
 * pixels; `place` is the key of the place they are at. `stroll`: the tiles beside theirs they may step to and back, by
 * the way each lies, and the way they look standing there (giveWays; lib/town-stroll.ts walks them). None: they stand.
 */
export type WorldFigure = TownFigure & { slug: string; tx: number; ty: number; y: number; stroll?: { way: Facing; gaze?: Facing }[] };

export type TownWorldView = Omit<TownView, "places" | "figures" | "exits" | "width" | "start" | "event"> & {
  event: { name: string; line: string; slug: string } | null;
  map: Pick<World, "cols" | "rows" | "grid" | "decor" | "districts">;
  places: WorldPlaceView[];
  figures: WorldFigure[];
  /** Where you arrive: the doorstep of the newsstand in the neighbourhood the address names. */
  spawn: Tile;
  /**
   * The time of day's line of whoever greets you (HELLOS), in English, the catalogs' key: the page says it in the
   * visitor's language. It is their bubble when nothing today gives them one of their own; in another language they say
   * it instead of their own (English) line until your first step. Null when nobody greets you.
   */
  hello?: string | null;
  /** Inside one of the rooms you walk into (lib/town-room.ts): the map is the room's, and Leave takes you back out. */
  room?: TownRoomView;
};

/**
 * What the first person you meet says when nothing today gives them a line of their own, by the time of day. Shown by
 * the page, so each is in the catalogs' client half, translated by hand (app/town/TownStreet.tsx says it with t()).
 */
export const HELLOS: Readonly<Record<TownPhase, readonly string[]>> = {
  morning: [clientMsg("You're early. The town isn't speaking yet."), clientMsg("Morning. You're new. Don't read the paper before coffee."), clientMsg("Morning. Nobody's said anything they regret so far.")],
  afternoon: [clientMsg("New face. Good. We were running out."), clientMsg("You look lost. Everyone here started that way."), clientMsg("Afternoon. Walk around. Nobody here minds being stared at.")],
  evening: [clientMsg("You picked the right hour. The signs just came on."), clientMsg("Evening. Say hello to people. They're waiting to be asked."), clientMsg("Good evening to turn up. Everyone's out.")],
  late: [clientMsg("Still up? So is everyone worth meeting."), clientMsg("It's late. People tell the truth around now."), clientMsg("The shops are shut. The people aren't.")],
};

/**
 * Two on a date stand side by side: as near as two people stand without standing in each other (lib/town-world.ts
 * tooClose), two along, two along and a row up or down, or one along and two rows up or down. Where the other stands
 * from the first, nearest first; and the furthest apart two side by side are.
 */
const BESIDE = [[2, 0], [-2, 0], [2, 1], [-2, 1], [2, -1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]] as const;
const SIDE_BY_SIDE = Math.hypot(1, 2);

/** Of some places to stand, the two nearest to each other (`way` 1) or farthest apart (-1). Null when there aren't two. */
function twoOf(spots: readonly Tile[], way: 1 | -1): [Tile, Tile] | null {
  const pairs = spots.flatMap((a, i) => spots.slice(i + 1).map((b) => [a, b] as [Tile, Tile]));
  const apart = ([a, b]: [Tile, Tile]) => way * Math.hypot(a.tx - b.tx, a.ty - b.ty);

  return pairs.sort((p, q) => apart(p) - apart(q))[0] ?? null;
}

/** Whether a walk straight from one tile to another, a step at a time toward it, finds open ground all the way: nothing stands between them. */
function joined(world: World, from: Tile, to: Tile): boolean {
  let at = [from];

  for (let steps = Math.abs(to.tx - from.tx) + Math.abs(to.ty - from.ty); steps > 0; steps--)
    at = at.flatMap((t) =>
      [
        [Math.sign(to.tx - t.tx), 0],
        [0, Math.sign(to.ty - t.ty)],
      ]
        .filter(([dx, dy]) => dx || dy)
        .map(([dx, dy]) => ({ tx: t.tx + dx, ty: t.ty + dy }))
        .filter((next) => WALKABLE.includes(tileAt(world, next.tx, next.ty))),
    );

  return at.some((t) => t.tx === to.tx && t.ty === to.ty);
}

/** The first tile `fits` allows, walking out from `from` over open ground (so never across a fence). */
function nearestOpen(world: World, from: Tile, fits: (t: Tile) => boolean): Tile | null {
  const seen = new Set([tileKey(from.tx, from.ty)]);
  const queue = [from];

  for (const at of queue) {
    if (fits(at)) return at;

    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
      const next = { tx: at.tx + dx, ty: at.ty + dy };

      if (seen.has(tileKey(next.tx, next.ty)) || !WALKABLE.includes(tileAt(world, next.tx, next.ty))) continue;
      seen.add(tileKey(next.tx, next.ty));
      queue.push(next);
    }
  }

  return null;
}

/**
 * The whole town as one map you walk around, as of the facts, at a time of day: every street's places and people
 * (townNow, unchanged) put on the map's buildings and standing spots. `home` is the neighbourhood you arrive in. Pure.
 * `stepOver` false keeps everybody where the hour has them, with nobody walking over to the newsstand to meet you: for a
 * room (lib/town-room.ts), which you arrive in by its own door.
 */
export function townWorld(f: TownFacts, home: string, phase: TownPhase, stepOver = true): TownWorldView | null {
  const first = townNow(f, home, phase);

  if (!first) return null;
  const world = buildWorld({ villa: !!f.villa });
  const spawn = world.districts.find((d) => d.slug === home)!.spawn;
  // Tonight's dates: by day the two are wherever they'd be anyway (whereIs).
  const dates = phase === "evening" || phase === "late" ? f.dates : [];
  const places: WorldPlaceView[] = [];
  const figures: WorldFigure[] = [];
  const onTile = (s: Tile) => ({ tx: s.tx, ty: s.ty, x: (s.tx + 0.5) * TILE, y: (s.ty + 0.5) * TILE });
  const free = (s: Tile) => !figures.some((o) => o.tx === s.tx && o.ty === s.ty);
  /**
   * Ground somebody needs: every place's own, what a place keeps clear (a hatch, a fire), in front of a door and where you
   * arrive; and round a newsstand's places, which whoever steps over to greet you takes once everybody else is stood.
   */
  const needed = new Set<number>();

  for (const b of world.buildings) {
    for (const o of [...b.spots, ...b.inside, ...keptClear(b)]) needed.add(tileKey(o.tx, o.ty));

    for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy <= 2; dy++) needed.add(tileKey(b.door.tx + dx, b.door.ty + dy));

    if (b.kind === "newsstand")
      for (const o of b.spots) for (let dx = -1; dx <= 1; dx++) for (let dy = -2; dy <= 2; dy++) if (tooClose(o, { tx: o.tx + dx, ty: o.ty + dy })) needed.add(tileKey(o.tx + dx, o.ty + dy));
  }

  for (const { spawn: s } of world.districts) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) needed.add(tileKey(s.tx + dx, s.ty + dy));
  const spare = (s: Tile) => free(s) && !needed.has(tileKey(s.tx, s.ty));
  /** Clear of anybody already stood, as the places themselves are spaced (tooClose): a figure is wider than its tile. */
  const clear = (s: Tile) => !figures.some((o) => tooClose(o, s));
  const roomy = (s: Tile) => spare(s) && clear(s);
  /**
   * Whoever finds no place of their own left, in the order they came: stood only once everybody all over town is on
   * theirs, so that nobody stands a tile from a place somebody takes after them.
   */
  const later: (() => void)[] = [];

  for (const d of world.districts) {
    const v = d.slug === home ? first : townNow(f, d.slug, phase)!;

    for (const p of v.places) {
      const b = world.buildings.find((x) => x.slug === d.slug && x.id === p.id);

      if (!b) continue;
      places.push({ ...p, key: b.key, slug: d.slug, tx: b.tx, ty: b.ty, w: b.w, h: b.h, door: b.door, x: (b.tx + b.w / 2) * TILE });
      const waiting = new Set(v.figures.filter((g) => g.place === p.id));

      const put = (g: TownFigure, s: Tile) => {
        waiting.delete(g);
        figures.push({ ...g, greets: false, slug: d.slug, ...onTile(s) });
      };

      /** Behind the gate when they're inside and the place has a yard; otherwise outside. */
      const ground = (g: TownFigure) => (g.inside && b.inside.length ? b.inside : b.spots);
      const from = (g: TownFigure) => (ground(g) === b.inside ? b.inside[0] : b.door);
      // Where every place is taken: on the nearest open ground a tile clear of anybody already there, so two who arrive last
      // don't stand in each other wearing each other's names, and where they are seen (lib/town-world.ts inSight): near
      // the door where there is room, else further out on their own street or the ground between the streets (not across
      // the road in the next neighbourhood's block), else anywhere, and only then where something may hide them. Never
      // nearer for less room. In a yard packed full, the nearest open tile: nobody who is out in town is left off the map.
      const near = (s: Tile) => Math.hypot(s.tx - b.door.tx, s.ty - b.door.ty) <= 4.5;
      const ours = (s: Tile) => !world.districts.some((o) => o.slug !== d.slug && s.tx >= o.x0 && s.tx <= o.x1 && s.ty >= o.y0 && s.ty <= o.y1);
      const roomyInSight = (s: Tile) => roomy(s) && inSight(world, s);
      const out = [(s: Tile) => near(s) && roomyInSight(s), (s: Tile) => ours(s) && roomyInSight(s), roomyInSight, roomy];

      const alone = (g: TownFigure) => {
        const spot = [...out, spare].reduce<Tile | null>((found, fits) => found ?? nearestOpen(world, from(g), fits), null);

        if (spot) put(g, spot);
      };

      // A couple who find no two places side by side: together on the nearest ground with room for both, looked for in the
      // same order as for somebody on their own, either of them on one of the door's own places still free, and nothing
      // standing between the two (BESIDE, joined); else each on their own.
      const together = (a: TownFigure, c: TownFigure) => {
        const own = (s: Tile) => ground(a).some((o) => o.tx === s.tx && o.ty === s.ty) && free(s) && clear(s);

        for (const fits of out) {
          const ok = (s: Tile) => own(s) || fits(s);
          const beside = (s: Tile) => BESIDE.map(([dx, dy]) => ({ tx: s.tx + dx, ty: s.ty + dy })).find((o) => joined(world, s, o) && ok(o));
          const one = nearestOpen(world, from(a), (s) => ok(s) && !!beside(s));

          if (!one) continue;
          const other = beside(one)!;
          put(a, one);
          put(c, other);

          return;
        }

        alone(a);
        alone(c);
      };

      // Two on a date choose first, and stand side by side; then two who are keeping apart, as far apart as it goes.
      for (const [one, other, way] of [...dates.map((t) => [t.a.id, t.b.id, 1] as const), ...f.apart.map((u) => [u.from, u.to, -1] as const)]) {
        const [a, c] = [...waiting].filter((g) => g.id === one || g.id === other);

        if (!a || !c || ground(a) !== ground(c)) continue;
        const two = twoOf(ground(a).filter(free), way);

        if (two && (way === -1 || Math.hypot(two[0].tx - two[1].tx, two[0].ty - two[1].ty) <= SIDE_BY_SIDE)) [a, c].forEach((g, i) => put(g, two[i]));
        else if (way === 1) {
          waiting.delete(a);
          waiting.delete(c);
          later.push(() => together(a, c));
        }
      }

      // Everybody else in the order the street gave, on a place of their own while there is one.
      for (const g of waiting) {
        const own = ground(g).find(free);

        if (own) put(g, own);
        else later.push(() => alone(g));
      }
    }
  }

  for (const go of later) go();
  // Who a newcomer meets first: the nearest of the cast or the locals who is on the screen you arrive on (clear of the
  // hint along its bottom), before others if they have something of their own to say, and one of the cast if they are
  // nearly as near as a local. That screen is the narrowest phone's, upright: eight tiles across with you in the middle,
  // and the camera leans toward whoever greets you by a third of that at most (lib/town-walk.ts leanToward), so five
  // tiles either side is as far as somebody can stand and still be a tile clear of its edge.
  const near = (g: WorldFigure) => Math.hypot(g.tx - spawn.tx, g.ty - spawn.ty) + (g.bubble ? 0 : 4) + (g.talk ? 0 : 4);
  const inView = (g: WorldFigure) => Math.abs(g.tx - spawn.tx) <= 5 && g.ty >= spawn.ty - 5 && g.ty <= spawn.ty + 3;
  const canGreet = (g: WorldFigure) => !g.inside && (g.kind === "cast" ? g.talk : g.kind === "local");
  let greeter: WorldFigure | undefined = figures.filter((g) => canGreet(g) && inView(g)).sort((a, b) => near(a) - near(b))[0];

  if (!greeter && stepOver) {
    // Nobody is on that screen, so somebody has stepped over to the newsstand, and is at the newsstand in all they say
    // and all that is said of them. Somebody who is out in this neighbourhood; else whoever is nearest, a screen away at
    // most; else the nearest there is. Not someone on a date, and not one of two who are keeping to opposite ends of a
    // place while there is anybody else.
    const stand = world.buildings.find((b) => b.slug === home && b.id === NEWSSTAND_SPOT)!;
    const spot = stand.spots.find(free);
    const could = figures.filter((g) => canGreet(g) && !dates.some((d) => d.a.id === g.id || d.b.id === g.id)).sort((a, b) => near(a) - near(b));
    const easy = could.filter((g) => !g.apart_from);
    greeter = spot && (easy.find((g) => g.slug === home) ?? easy.find((g) => Math.hypot(g.tx - spawn.tx, g.ty - spawn.ty) <= 24) ?? could[0]);

    if (spot && greeter) {
      // What they say there is their own: what they had to say already if it is about them or the night (the paper, a
      // rival, the show night), else their line for the newsstand (lib/town-map.ts TOWN_STEPOVERS), and only failing both a
      // hello anyone could say. Never a line about the lane, the stall or the machine they have walked away from, which a
      // local's first line is too.
      const g = greeter;
      const local = TOWN_LOCALS.find((l) => l.id === g.id);
      const left = [TOWN_OPENERS[g.id], f.event?.line, local?.lines[0]?.text].some((s) => !!s && g.bubble === firstSentence(s));
      const here = TOWN_STEPOVERS[g.id] ?? null;
      Object.assign(g, {
        ...onTile(spot),
        slug: home,
        place: stand.key,
        doing: g.kind === "local" ? g.doing : "has stepped over to the newsstand",
        bubble: (left ? null : g.bubble) ?? here,
        ...(g.lines && here ? { lines: [{ text: here, about: null, about_name: null, about_slug: null }, ...g.lines.slice(1)] } : {}),
      });
    }
  }

  const hello = greeter ? HELLOS[phase][greeter.id.length % HELLOS[phase].length] : null;

  if (greeter) {
    greeter.greets = true;
    greeter.bubble ??= hello;
  }

  // Nobody in a crowd gathered for a show night strolls: it's packed.
  giveWays(world, needed, figures, dates, phase === "evening" || phase === "late", first.night?.state === "gathering" ? (f.night?.place ?? null) : null);

  return {
    slug: home,
    name: first.name,
    description: first.description,
    phase,
    weather: f.weather,
    event: first.event ? { name: first.event.name, line: first.event.line, slug: first.event.slug } : null,
    night: first.night,
    map: { cols: world.cols, rows: world.rows, grid: world.grid, decor: world.decor, districts: world.districts },
    places,
    figures,
    spawn,
    quest: first.quest,
    paper: first.paper,
    overheard: f.overheard,
    hello,
  };
}

/** The four tiles beside where somebody stands, by the way each lies. */
const STROLL_WAYS: readonly (readonly [Facing, number, number])[] = [
  ["up", 0, -1],
  ["down", 0, 1],
  ["left", -1, 0],
  ["right", 1, 0],
];

/**
 * The way somebody stood on a tile looks when there is something there to look at: up at a place's front or a thing (a
 * stall, the fountain) whose foot is the row above them, which turns their back to you; after dark, at a lamp beside or
 * above them. None: the street in front, as everybody else.
 */
function gazeAt(world: World, s: Tile, night: boolean): Facing | undefined {
  const above = (r: { tx: number; ty: number; w: number; h: number }) => r.ty + r.h === s.ty && s.tx >= r.tx && s.tx < r.tx + r.w;

  if (world.buildings.some(above) || world.decor.some(above)) return "up";

  if (!night) return undefined;

  return STROLL_WAYS.find(([way, dx, dy]) => way !== "down" && tileAt(world, s.tx + dx, s.ty + dy) === "L")?.[0];
}

/**
 * The tiles beside their own each person may stroll to and back (the page walks them: lib/town-stroll.ts): ground the
 * town could have stood somebody on (open, needed by no place, door or way in, in sight), too close (tooClose) to nobody
 * else's place or tiles, given in the town's own order, so nobody strolling ever meets anybody; and what each looks at
 * there (gazeAt). None for anyone inside, whoever greets you, tonight's two on a date (by their ids alone: whatever
 * became of the date is never read), anyone listed twice, or anyone in a crowd packed at `packed` (a show night's gathering). Only where people stand decides it.
 */
function giveWays(world: World, needed: ReadonlySet<number>, figures: WorldFigure[], dates: readonly TownDate[], night: boolean, packed: string | null = null): void {
  const dating = new Set(dates.flatMap((d) => [d.a.id, d.b.id]));
  const count = new Map<string, number>();

  for (const g of figures) count.set(g.id, (count.get(g.id) ?? 0) + 1);
  const given: Tile[] = [];

  for (const g of figures) {
    if (g.inside || g.greets || g.place === packed || dating.has(g.id) || (count.get(g.id) ?? 0) > 1) continue;
    const beside = STROLL_WAYS.map(([way, dx, dy]) => ({ way, tx: g.tx + dx, ty: g.ty + dy }));
    const open = (s: Tile) => WALKABLE.includes(tileAt(world, s.tx, s.ty)) && !needed.has(tileKey(s.tx, s.ty)) && inSight(world, s);
    const clear = (s: Tile) => figures.every((o) => o === g || !tooClose(o, s)) && given.every((o) => !tooClose(o, s));
    const mine = beside.filter((s) => open(s) && clear(s));
    given.push(...mine);

    if (mine.length === 0) continue;
    g.stroll = mine.map((s) => {
      const gaze = gazeAt(world, s, night);

      return gaze ? { way: s.way, gaze } : { way: s.way };
    });
  }
}

/** Who is out on each street at a phase: the town's front page (/town) and what an agent's `town` call returns. */
export function townOverview(f: TownFacts, phase: TownPhase): { slug: string; name: string; description: string; people: { id: string; name: string; doing: string; place: string; talk: boolean }[]; event: boolean }[] {
  return NEIGHBOURHOODS.map((n) => {
    const slug = townSlug(n);
    const v = townNow(f, slug, phase)!;

    return {
      slug,
      name: n.name,
      description: n.description,
      people: v.figures.filter((g) => g.kind !== "local").map((g) => ({ id: g.id, name: g.name, doing: g.doing, place: placePhrase(g.place), talk: g.talk })),
      event: !!v.event?.here,
    };
  });
}

/**
 * What a character says first when someone walks up to them in town: where they are and what they're doing, in their own
 * written line when they're at their job, then today's headline about them if the paper has one. Written, no model.
 */
export function townOpener(f: TownFacts, characterId: string, place: string): string[] {
  const hour = TOWN_SPOTS[characterId];
  const lines: string[] = [];

  if (place === HOUSE_SPOT) lines.push("You can't come in, we're mid-season and there are cameras in the hedge. Talk to me through the gate. Quickly.");
  else if (standOf(place)) lines.push(TOWN_STEPOVERS[characterId] ?? "I only came over for the paper. Then you turned up looking new, so I'm the welcome committee now. Hello.");
  else if (hour && hour.venue === place && TOWN_OPENERS[characterId]) lines.push(TOWN_OPENERS[characterId]);
  else lines.push(`Oh, hello. You found me at ${placePhrase(place)}. Not many people do.`);
  const story = f.stories.find((s) => s.character_ids.includes(characterId) && safe(s.headline));

  if (story) lines.push(`And before you ask: yes, I've seen the paper. "${story.headline}". They left the best part out.`);

  return lines;
}

/**
 * The line a character's prompt carries while someone is standing with them in town (lib/companion.ts): where the two
 * are, and who else is on the street to send them to (the town's hand-off). Public facts only.
 */
export function townHereLine(f: TownFacts, characterId: string, place: string, phase: TownPhase): string | null {
  const n = place === HOUSE_SPOT ? neighbourhoodOfSlug("the-heights") : (standOf(place) ?? neighbourhoodOfVenue(place));

  if (!n) return null;
  const v = townNow(f, townSlug(n), phase);
  const others = (v?.figures ?? []).filter((g) => g.kind === "cast" && g.id !== characterId && !g.inside).slice(0, 3).map((g) => `${g.short} (${g.doing.replace(/^is /, "")})`);

  return (
    `Right now this person has walked up to you in person at ${placePhrase(place)}, in ${n.name}, Heartsease-on-Sea. Talk as someone standing there with them, here and now, not as someone texting.` +
    (others.length ? ` Also on the street: ${others.join("; ")}. If it fits, send them to go and ask one of them something.` : "")
  );
}

const face = (r: LookSource & { name: string; portrait: string | null; hue: number | null }): Face => ({ id: r.id, name: r.name, portrait: r.portrait ?? characterPortrait(r.id), hue: r.hue, look: lookFor(r) });

/**
 * What a small figure is drawn from, for the character at `alias`: what their own page shows anyone anyway (how they are
 * spoken of, how they look, who, how old and what they are, the look picked for them) and the words their portrait was
 * drawn from, as columns that start with `as`. Their After Dark picks are private, so those never leave the table for
 * this.
 */
export const lookSql = (alias: string, as = ""): string =>
  `${alias}.pronouns as ${as}pronouns, ${alias}.appearance as ${as}appearance, ${alias}.look as ${as}physical, ${alias}.bio as ${as}bio, ${alias}.age as ${as}age, ${alias}.extras->>'kind' as ${as}kind, ` +
  `case when jsonb_typeof(${alias}.extras->'looks') = 'object' then (${alias}.extras->'looks') - 'after_dark' end as ${as}looks`;

export type LookRow = Required<Pick<LookSource, "pronouns" | "appearance" | "physical" | "bio" | "age" | "kind" | "looks">>;

/** A character as the town reads them: who they are, their picture, and what their figure is drawn from. */
type FaceRow = { id: string; name: string; portrait: string | null; hue: number | null } & LookRow;

/** Everything the town is laid out from, read as of `now`. Each source fails soft: a street with less on it, never a 500. */
export async function townFacts(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<TownFacts> {
  const nowIso = now.toISOString();
  const islandOn = botIslandOn(env) && now >= BOT_ISLAND.starts && now < BOT_ISLAND.ends;

  const [castRows, villaRows, dateRows, historyRows, issue, follows, season, residentRows, scene, night] = await Promise.all([
    db
      .query<FaceRow & { locked: boolean }>(`select c.id, c.name, ${portraitPathSql("c")} as portrait, c.avatar_hue as hue, (c.premium_sku is not null) as locked, ${lookSql("c")} from characters c where c.is_house and c.visibility = 'public' order by c.id`)
      .then((r) => r.rows)
      .catch(soft("town: cast", [] as (FaceRow & { locked: boolean })[])),
    // The villa's people are whoever the season actually cast (a reserve standing in, the bombshell once she has walked
    // in), in billing order: the crowd's characters, not the house's, read from their own sheets like a resident's. A
    // sheet that has gone private is not read at all (`shown` false).
    islandOn
      ? db
          .query<FaceRow & { shown: boolean }>(
            `select sc.character_id as id, case when c.visibility = 'public' then c.name end as name, (c.visibility = 'public') as shown,
                    ${portraitPathSql("c")} as portrait, c.avatar_hue as hue, ${lookSql("c")}
               from season_casts sc join show_seasons s on s.id = sc.season_id
               left join characters c on c.id = sc.character_id and c.visibility = 'public'
              where s.show_id = $1 and s.starts_at <= $2 and s.ends_at > $2 and sc.withdrawn_at is null
              order by sc.slot`,
            [BOT_ISLAND.id, nowIso],
          )
          .then((r) => r.rows)
          .catch(soft("town: villa", [] as (FaceRow & { shown: boolean })[]))
      : Promise.resolve([] as (FaceRow & { shown: boolean })[]),
    db
      .query<
        { id: string; venue: string | null; aired: boolean; a: string; a_name: string; a_portrait: string | null; a_hue: number | null; a_house: boolean; b: string; b_name: string; b_portrait: string | null; b_hue: number | null; b_house: boolean } & {
          [K in keyof LookRow as `a_${K}` | `b_${K}`]: LookRow[K];
        }
      >(
        `select e.id, e.setup->>'venue' as venue, (e.revealed_at is not null) as aired,
                ca.id as a, ca.name as a_name, ${portraitPathSql("ca")} as a_portrait, ca.avatar_hue as a_hue, ca.is_house as a_house, ${lookSql("ca", "a_")},
                cb.id as b, cb.name as b_name, ${portraitPathSql("cb")} as b_portrait, cb.avatar_hue as b_hue, cb.is_house as b_house, ${lookSql("cb", "b_")}
           from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
          where e.visibility = 'public' and e.status = 'ready' and ca.visibility = 'public' and cb.visibility = 'public' and (ca.is_house or cb.is_house)
            and ((e.revealed_at is null and e.created_at >= $1) or e.revealed_at >= $2)
            and (select count(*) from reports r where r.episode_id = e.id) < $3
          order by e.revealed_at desc nulls first, e.created_at desc
          limit 6`,
        [new Date(now.getTime() - DAY_MS).toISOString(), new Date(now.getTime() - TONIGHT_HOURS * HOUR_MS).toISOString(), REPORT_HIDE_THRESHOLD],
      )
      .then((r) => r.rows)
      .catch(soft("town: dates", [])),
    db
      .query<{ id: string; venue: string | null; a_name: string; b_name: string }>(
        `select e.id, e.setup->>'venue' as venue, ca.name as a_name, cb.name as b_name
           from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
          where e.visibility = 'public' and e.status = 'ready' and e.revealed_at >= $1 and e.revealed_at <= $2
            and ca.visibility = 'public' and cb.visibility = 'public'
            and (select count(*) from reports r where r.episode_id = e.id) < $3
          order by e.revealed_at desc
          limit 400`,
        [new Date(now.getTime() - PLACE_MEMORY_DAYS * DAY_MS).toISOString(), nowIso, REPORT_HIDE_THRESHOLD],
      )
      .then((r) => r.rows)
      .catch(soft("town: history", [])),
    latestTabloidIssue(db, now).catch(soft("town: tabloid", null)),
    unfollowWatch(db, now).catch(soft("town: swoon", [] as Awaited<ReturnType<typeof unfollowWatch>>)),
    seasonStorylines(db, now).catch(soft("town: storylines", null)),
    db
      .query<FaceRow & { venue: string; role: string; companion: boolean }>(
        `select c.id, c.name, ${portraitPathSql("c")} as portrait, c.avatar_hue as hue, p.venue_id as venue, m.role, c.companion_open as companion, ${lookSql("c")}
           from social_place_members m join social_places p on p.id = m.place_id join characters c on c.id = m.character_id
          where p.venue_id is not null and m.role in ('works', 'regular', 'lives') and m.ended_at is null
            and m.visibility = 'public' and c.visibility = 'public' and not c.is_house
          order by m.updated_at desc, c.id
          limit 80`,
      )
      .then((r) => r.rows)
      .catch(soft("town: residents", [])),
    latestHouseScene(db, now).catch(soft("town: house scene", null)),
    townNight(db, now, env),
  ]);

  const cast = castRows.filter((c) => TOWN_SPOTS[c.id] || isOnSeasonCast(c.id, now)).map((c) => ({ ...face(c), ...(c.locked ? { locked: true } : {}) }));
  const onSeason = cast.filter((c) => isOnSeasonCast(c.id, now)).map((c) => c.id);
  // One whose sheet can't be read (gone private, or the read failed) keeps their name and their place, drawn from their id.
  const named = new Map([...BOT_ISLAND.cast, ...BOT_ISLAND.reserves, ...(BOT_ISLAND.bombshell ? [BOT_ISLAND.bombshell] : [])].map((p) => [p.id, p.name]));

  const villa: Face[] | null = villaRows.length
    ? villaRows.map((r) => (r.shown ? face(r) : { id: r.id, name: named.get(r.id) ?? "An islander", portrait: characterPortrait(r.id), hue: null }))
    : null;

  const history: TownFacts["history"] = {};

  for (const r of historyRows) {
    if (!r.venue) continue;
    const h = (history[r.venue] ??= { count: 0, recent: [] });
    h.count += 1;

    if (h.recent.length < 3) h.recent.push({ episode_id: r.id, names: `${shortName(r.a_name)} and ${shortName(r.b_name)}` });
  }

  const seen = new Set<string>();
  const residents: TownResident[] = [];

  for (const r of residentRows) {
    // One spot a character: where they work before where they're a regular.
    if (seen.has(r.id) || !neighbourhoodOfVenue(r.venue)) continue;
    seen.add(r.id);
    residents.push({ ...face(r), venue: r.venue, role: r.role as TownResident["role"], companion: r.companion });
  }

  const inRace = season?.cast.filter((c) => c.state === "in") ?? [];

  return {
    now: nowIso,
    cast,
    onSeason,
    lead: leadAndSuitors(now)?.lead ?? null,
    villa,
    dates: dateRows.flatMap((d) =>
      d.venue
        ? [
            {
              episode_id: d.id,
              venue: d.venue,
              aired: d.aired,
              a: { ...face({ id: d.a, name: d.a_name, portrait: d.a_portrait, hue: d.a_hue, pronouns: d.a_pronouns, appearance: d.a_appearance, physical: d.a_physical, bio: d.a_bio, age: d.a_age, kind: d.a_kind, looks: d.a_looks }), house: d.a_house },
              b: { ...face({ id: d.b, name: d.b_name, portrait: d.b_portrait, hue: d.b_hue, pronouns: d.b_pronouns, appearance: d.b_appearance, physical: d.b_physical, bio: d.b_bio, age: d.b_age, kind: d.b_kind, looks: d.b_looks }), house: d.b_house },
            },
          ]
        : [],
    ),
    history,
    stories: (issue?.stories ?? []).map((s) => ({ headline: s.headline, character_ids: s.character_ids, action: s.action })),
    paper_day: issue?.day ?? null,
    apart: follows.filter((u) => u.state === "unfollowed").map((u) => ({ from: u.from, to: u.to, from_name: u.from_name, to_name: u.to_name })),
    race: inRace.map((c) => {
      const rival = c.rival_id ? inRace.find((r) => r.character_id === c.rival_id) : null;

      return { id: c.character_id, rival: rival?.character_id ?? null, rival_name: rival ? shortName(rival.name) : null, in_danger: c.in_danger };
    }),
    night,
    residents,
    overheard: scene && scene.lines.length ? { href: `/house?scene=${encodeURIComponent(scene.id)}#scene-${scene.id}`, lines: scene.lines.slice(0, 2).map((l) => ({ name: shortName(l.name), text: l.text })) } : null,
    weather: townWeather(now),
    event: townEventOn(now),
  };
}

/** The facts, shared by every visitor for a minute (lib/shared-cache.ts): a page view reads no table of its own. */
export const sharedTownFacts = (db: Db, now: Date = new Date()): Promise<TownFacts> => sharedStale("town:facts", () => townFacts(db, now), 60_000);

export { NEWSSTAND_SPOT };
