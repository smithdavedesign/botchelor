/**
 * What the sign on each building of the walkable town says (app/town/TownStreet.tsx; docs/town-art.md): a word or two,
 * where the venue's own name is a sentence ("An escape room with a broken clue"). The art leaves every sign board blank
 * and the page writes on it, so a sign is text like any other: translated, read out and never misspelt in a picture.
 * The house and the villa go by the names they have there. Browser-safe.
 */
import { clientMsg } from "./i18n/translate";
import { ART_TILE, MAX_DENSITY, MIN_DENSITY, TILE } from "./town-walk";

/** By venue id (lib/venues.ts), one for every venue that stands in town (tests/town-signs.test.ts), and the newsstands' small board. */
export const TOWN_SIGNS: Readonly<Record<string, string>> = {
  newsstand: clientMsg("News"),
  corner_cafe: clientMsg("Café"),
  late_bookshop: clientMsg("Bookshop"),
  old_cinema: clientMsg("Cinema"),
  jazz_bar: clientMsg("Jazz bar"),
  museum_night: clientMsg("Museum"),
  haunted_house: clientMsg("Haunted house"),
  murder_mystery: clientMsg("Mystery dinner"),
  tasting_menu: clientMsg("Tasting menu"),
  pottery_class: clientMsg("Pottery"),
  retro_arcade: clientMsg("Arcade"),
  karaoke_booth: clientMsg("Karaoke"),
  nightclub: clientMsg("Nightclub"),
  silent_disco: clientMsg("Silent disco"),
  comedy_club: clientMsg("Comedy club"),
  dive_bar: clientMsg("Dive bar"),
  bowling_alley: clientMsg("Bowling"),
  late_night_diner: clientMsg("Diner"),
  laundromat: clientMsg("Laundromat"),
  night_market: clientMsg("Night market"),
  climbing_wall: clientMsg("Climbing wall"),
  escape_room: clientMsg("Escape room"),
  flat_pack: clientMsg("Flat-pack maze"),
  paintball: clientMsg("Paintball"),
  cooking_class: clientMsg("Cooking class"),
  botanic_park: clientMsg("Botanic park"),
  goat_yoga: clientMsg("Goat yoga"),
  ballroom_lesson: clientMsg("Ballroom"),
  swan_pedalo: clientMsg("Swan boats"),
  ice_rink: clientMsg("Ice rink"),
  stargazing_hill: clientMsg("Observatory"),
  rooftop_bar: clientMsg("Rooftop bar"),
  surf_lesson: clientMsg("Surf school"),
  night_beach: clientMsg("Beach hut"),
  pier_at_night: clientMsg("The pier"),
};

/**
 * How wide the town's pixel font sets each letter, the gap after it included, in the font's own pixels (Pixelify Sans
 * at the size app/ux/town.css gives it, where all of these are whole numbers). Nearly every letter is 7 wide.
 */
const WIDTHS: readonly (readonly [letters: string, width: number])[] = [
  [" il.,:;!'’|·íìîïıİÍÌÎÏ", 3],
  ["-()", 4],
  ["I1", 5],
  ["j", 6],
  ["at&#áàâãäå", 8],
  ["MWmw", 9],
  ["æœÆŒ", 13],
];
/** A Japanese or Korean letter, which the font doesn't have: the system's, as wide as it is high. */
const FULL = 11;
const isFull = (c: string): boolean => c > "⺀";

/** How wide some words are in the town's pixel font, in its own pixels. */
export function signWidth(words: string): number {
  let w = 0;
  for (const c of words) w += isFull(c) ? FULL : (WIDTHS.find(([letters]) => letters.includes(c))?.[1] ?? 7);
  return w;
}

/** How high a line of words stands in the font's own pixels, with a little clear above and below: a capital is 7, a Japanese or Korean letter 11. */
const LINE = 9;
const FULL_LINE = 12;

/**
 * How big a sign is written on its board: CSS pixels to one of the font's pixels. A whole number of the screen's own, so
 * the letters are as crisp as the picture; as many as the words and the board allow, never coarser than the art, and
 * never so few that they can't be read (words that still don't fit are cut short by the page). `room` and `tall` are the
 * board's inside in art pixels; `scale` and `dpr` are the map's (lib/town-walk.ts viewScale).
 */
export function signLetter(words: string, room: number, tall: number, scale: number, dpr: number): number {
  const density = Math.max(MIN_DENSITY, Math.min(MAX_DENSITY, dpr || 1));
  const art = Math.round(scale * (TILE / ART_TILE) * density);
  const line = [...words].some(isFull) ? FULL_LINE : LINE;
  const fits = Math.min(art, Math.floor((room * art) / Math.max(1, signWidth(words))), Math.floor((tall * art) / line));
  return Math.max(fits, Math.ceil(1.25 * density - 0.01)) / density;
}
