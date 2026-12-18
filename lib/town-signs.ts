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
/**
 * A Japanese or Korean letter, which the font doesn't have: the system's, as wide as it is high (11.06 of the font's
 * pixels), and the gap the stylesheet puts after every letter comes after it too (0.047em, app/ux/town.css).
 */
const FULL = 11.58;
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

/** What a board keeps clear at each end of the words where it can, in art pixels: its own edge. */
export const SIGN_EDGE = 2;
/**
 * CSS pixels to one of the font's on a sign. `LEAST` is the smallest it is written at by choice, as for names and
 * speech (lib/town-walk.ts letterScale): a capital is seven of the font's pixels high, and under nine of the page's it
 * is hard work. `FEWEST` is the smallest there is, for a name that would otherwise be cut short: a sign stands still,
 * and whole and small beats half a word. It is taken to the nearest whole pixel of the screen, one at least, not the
 * next one up: in a window zoomed to 110% the next one up is two, as many as an art pixel has there, so no name that
 * needed the smallest size could have it and all of them were cut.
 */
const LEAST = 1.25;
const FEWEST = 1;

/**
 * How big a sign is written on its board: CSS pixels to one of the font's pixels. A whole number of the screen's own, so
 * the letters are as crisp as the picture, and never coarser than the art. As big as fits between the board's edges;
 * where that would be hard to read, as big as fits the board from side to side; smaller still only to keep the name
 * whole. Words too long for any of that are written at the size that reads, and cut short by the page. `wide` and `tall`
 * are the board in art pixels; `scale` and `dpr` are the map's (lib/town-walk.ts viewScale).
 */
export function signLetter(words: string, wide: number, tall: number, scale: number, dpr: number): number {
  const density = Math.max(MIN_DENSITY, Math.min(MAX_DENSITY, dpr || 1));
  const art = Math.round(scale * (TILE / ART_TILE) * density);
  const width = Math.max(1, signWidth(words));
  const line = [...words].some(isFull) ? FULL_LINE : LINE;
  const least = Math.ceil(LEAST * density - 0.01);
  const fewest = Math.max(1, Math.round(FEWEST * density));
  const inside = Math.floor(((wide - 2 * SIGN_EDGE) * art) / width);
  const across = inside >= least ? inside : Math.floor((wide * art) / width);
  const fits = Math.min(art, across, Math.floor((tall * art) / line));
  return (fits >= fewest ? fits : least) / density;
}
