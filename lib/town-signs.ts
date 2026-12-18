/**
 * What the sign on each building of the walkable town says (app/town/TownStreet.tsx; docs/town-art.md): a word or two,
 * where the venue's own name is a sentence ("An escape room with a broken clue"). The art leaves every sign board blank
 * and the page writes on it, so a sign is text like any other: translated, read out and never misspelt in a picture.
 * The house and the villa go by the names they have there. Browser-safe.
 */
import type { Locale } from "./i18n/locales";
import { clientMsg, type T } from "./i18n/translate";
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

/** The places you walk out onto, not into: there the action button says "Go onto the pier". */
const ONTO: ReadonlySet<string> = new Set(["pier_at_night", "ice_rink", "swan_pedalo"]);
/**
 * An article a sign starts with, written small where the action button puts the sign mid-sentence: "Go onto the pier",
 * "Entrar en el muelle", "Aller sur la jetée", "Ir até o píer". Not German, which says the place first ("Die Seebrücke
 * betreten"): it keeps the sign as it is.
 */
const ARTICLE: Partial<Record<Locale, RegExp>> = { en: /^(A|An|The) /, es: /^(El|La|Los|Las) /, fr: /^(Le |La |Les |L')/, pt: /^(O|A|Os|As) / };
const GO_INTO = clientMsg("Go into {place}");
const GO_ONTO = clientMsg("Go onto {place}");

/**
 * What the action button says at a place's door (app/town/TownStreet.tsx), in the visitor's language: in, or onto where
 * you walk out on something (ONTO), and the words on its sign (`sign`, as the board has them) mid-sentence, as German
 * always had them ("Eisbahn betreten", never "An ice rink betreten"), with an article small (ARTICLE). Portuguese folds
 * "em" into the article that follows it: "Entrar na casa", never "Entrar em a casa" ("até" folds into nothing: "Ir até o
 * píer").
 */
export function doorLabel(locale: Locale, t: T, place: { id: string; sign: string }): string {
  const article = ARTICLE[locale];
  const sign = article ? place.sign.replace(article, (a) => a.toLowerCase()) : place.sign;
  const words = t(ONTO.has(place.id) ? GO_ONTO : GO_INTO, { place: sign });
  return locale === "pt" ? words.replace(/\bem (o|a|os|as) /, "n$1 ") : words;
}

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

/** A box on the screen, in CSS pixels. */
export type ScreenBox = { left: number; top: number; right: number; bottom: number };

/**
 * The two sides what somebody says keeps between on the screen (placeWords `left` and `right`): `space` in from the
 * window's, less the strip a panel beside the map covers (`inset`), as the box's own sticky place keeps it (app/ux/town.css
 * .town-bubble); and `edge` in from the map's own box, which cuts off whatever is past its sides (.town-world): the art
 * pixel of outline the words wear outside their box, and one of the picture past it. Where the box starts further in
 * than the window (a touch screen under 500px tall, at the map's west end: --town-room-west), words kept to the window
 * alone lost their first letters ("on't come out for"); kept `space` from the box as well, on the smallest phone the
 * greeting's first line was two pixels too long for the room left, and in five lines it went up under the bar. Its top
 * and its foot cut nothing off: the box reaches past the bar and the foot of the view, which the words keep inside.
 */
export function wordsBetween(frame: { left: number; right: number }, map: { left: number; right: number }, inset: number, space: number, edge: number): { left: number; right: number } {
  return { left: Math.max(frame.left + space, map.left + edge), right: Math.min(frame.right - inset - space, map.right - edge) };
}

/** What somebody says, laid out one way: as wide as `width` lets it be, `shift` along its rail from over their head. */
export type WordsTry = {
  width: number;
  /** How wide and how tall it comes out at that width (its lines are as long as its words let them be). */
  w: number;
  h: number;
};

/**
 * Where what somebody says goes over the map (app/town/TownStreet.tsx), so that it lies on no sign board's letters: the
 * names on the boards are as much the town as what is said, and a word cut in half by a speech box reads as neither.
 *
 * Each of `tries` is one width the page laid the words out at, and how big they came out: the widest it would have them
 * first, then narrower ones (a line more each) and wider ones (a line fewer). For each, the box slides along its rail
 * from right over the speaker's head (`tail`, the middle of them on the screen), nearest first, while the tail still
 * comes out of it `margin` in from its side, and stays between `left` and `right` (wordsBetween: the window's sides and
 * the map box's). Its foot is `foot`, a little above their head; its top has to come out at or under `top` (the bar,
 * less how far the camera could still raise them).
 *
 * Lifted a line (`lift`, its tail drawn out to their head), its foot is that much higher.
 *
 * Hung under their feet instead (`under`, its tail turned up), its top is `under.top`, and it has to end at or over
 * `under.bottom` (the window's foot), lie on none of `under.keep` (the bar, and whatever stands across the foot of the
 * view: the hint, the pad, the card of who you walked up to), and miss you (`under.you`).
 *
 * Over their head, then lifted a line, then under their feet: the first place that misses every board in `boards` is it;
 * failing that, the first that covers each board it touches whole (a whole word hidden, never half of one); failing that,
 * the first that can be read whole (over their head under the bar, or under their feet). Where none can, the same again
 * hung over you: read whole, your picture under them for as long as they are said. Failing even that, wherever the
 * fewest rows of them are out of sight (up under the bar, under what lies over the view's foot, past the window's foot),
 * the first of those: on the smallest phone, a greeting too long for three lines over its speaker's head went up under
 * the bar, its first line hidden, with room under their feet.
 * Returns which try, the shift, whether it is clear of the boards, how far it is lifted, and whether it hangs under their
 * feet. The shift is the whole way along the rail, what keeping it between the sides took included: the box's own
 * sticky place keeps it to the window's sides only, and a box left to the map's would be cut off by it.
 */
export function placeWords(o: {
  tries: readonly WordsTry[];
  tail: number;
  margin: number;
  left: number;
  right: number;
  foot: number;
  top: number;
  boards: readonly ScreenBox[];
  lift?: number;
  under?: { top: number; bottom: number; keep: readonly ScreenBox[]; you?: ScreenBox };
}): { width: number; shift: number; clear: boolean; lift: number; under: boolean } {
  type Place = { t: WordsTry; shift: number; box: ScreenBox; lift: number; under: boolean };
  const at = (t: WordsTry, shift: number, lift: number, under: boolean): ScreenBox => {
    const left = Math.max(o.left, Math.min(o.right - t.w, o.tail + shift - t.w / 2));
    const top = under && o.under ? o.under.top : o.foot - lift - t.h;
    return { left, right: left + t.w, top, bottom: top + t.h };
  };
  const touches = (a: ScreenBox, b: ScreenBox): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const whole = (a: ScreenBox, b: ScreenBox): boolean => a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom;
  const places: Place[] = [];
  const ways: [lift: number, under: boolean][] = [[0, false], ...(o.lift ? [[o.lift, false] as [number, boolean]] : []), ...(o.under ? [[0, true] as [number, boolean]] : [])];
  for (const [lift, under] of ways) {
    for (const t of o.tries) {
      const most = Math.max(0, t.w / 2 - o.margin);
      // Nearest first, a pixel at a time each way: the tail always under the box.
      for (let s = 0; s <= most; s += 1) for (const shift of s === 0 ? [0] : [-s, s]) places.push({ t, shift, box: at(t, shift, lift, under), lift, under });
    }
  }
  /** Read whole where it is: over their head under the bar, or hung over the window's foot on nothing over the view. */
  const readable = (p: Place): boolean => (p.under && o.under ? p.box.bottom <= o.under.bottom && !o.under.keep.some((k) => touches(p.box, k)) : p.box.top >= o.top);
  const you = o.under?.you;
  const fits = (p: Place): boolean => readable(p) && !(p.under && you !== undefined && touches(p.box, you));
  /** How many rows of a place's pixels have words out of sight in them: up under the bar, or hung under what lies over the view or past the window's foot. */
  const hidden = (p: Place): number => {
    if (!p.under || !o.under) return Math.max(0, o.top - p.box.top);
    const out = [...o.under.keep.filter((k) => touches(p.box, k)), { ...p.box, top: Math.max(p.box.top, o.under.bottom) }]
      .map((k): [number, number] => [Math.max(p.box.top, k.top), Math.min(p.box.bottom, k.bottom)])
      .sort((a, b) => a[0] - b[0]);
    let rows = 0;
    let below = -Infinity;
    for (const [from, to] of out) {
      rows += Math.max(0, to - Math.max(from, below));
      below = Math.max(below, to);
    }
    return rows;
  };
  /** How far along its rail a place has the words: its shift, and as far again as it was moved to keep between the sides. */
  const along = (p: Place): number => p.shift + (p.box.left - (o.tail + p.shift - p.t.w / 2));
  const said = (p: Place, clear: boolean) => ({ width: p.t.width, shift: along(p), clear, lift: p.lift, under: p.under });
  for (const ok of [fits, readable]) {
    const clear = places.find((p) => ok(p) && !o.boards.some((b) => touches(p.box, b)));
    if (clear) return said(clear, true);
    const chosen = places.find((p) => ok(p) && o.boards.every((b) => !touches(p.box, b) || whole(p.box, b))) ?? places.find(ok);
    if (chosen) return said(chosen, false);
  }
  let least: Place | undefined;
  let fewest = Infinity;
  for (const p of places) {
    const rows = hidden(p);
    if (rows < fewest) {
      least = p;
      fewest = rows;
    }
  }
  if (!least) return { width: 0, shift: 0, clear: false, lift: 0, under: false };
  const box = least.box;
  return said(least, !o.boards.some((b) => touches(box, b)));
}

/** Somebody on the screen, for laying out the names under people's feet (layNames). */
export type NamedBody = {
  /** Their picture's box on the screen; their feet are `feet` down it. */
  body: ScreenBox;
  feet: number;
  /** How wide and tall their name is, and how far it keeps from their head or their feet. */
  w: number;
  h: number;
  gap: number;
  /** The one in reach: their pink name never fades (it still goes over their head off somebody's body). */
  near?: boolean;
  /** Speaking, the words over their head: their name never goes there. (With the words hung under their feet, it does.) */
  speaking?: boolean;
};

/**
 * Where each name goes (app/town/TownStreet.tsx): under its owner's feet ("down"), over their head ("up"), or faded out
 * ("gone") until it is clear again. Laid out after the people, the nearest (lowest on the screen) first, so the nearer of
 * two people keeps theirs:
 *
 * - a name that would lie on the body of somebody standing lower on the screen (`others`: you, by your feet) goes over its
 *   owner's head; with no room there, it goes;
 * - of two names nearer each other than `apart`, the nearer person's stays and the other goes up, or goes;
 * - a name shows only while its owner's feet are on the screen (`screen`), and never under the bar or over the card of
 *   who you have walked up to (`glass`), nor in what somebody is saying (`words`);
 * - the pink name of the one in reach always stays: over its owner's head off a body, else under their feet.
 */
export function layNames(people: readonly NamedBody[], o: { screen: ScreenBox; glass: readonly ScreenBox[]; words: readonly ScreenBox[]; others: readonly { body: ScreenBox; feet: number }[]; apart: number }): ("down" | "up" | "gone")[] {
  const hits = (a: ScreenBox, b: ScreenBox, slack = 0): boolean => a.left - slack < b.right && a.right + slack > b.left && a.top - slack < b.bottom && a.bottom + slack > b.top;
  const bodies = [...people.map((p) => ({ body: p.body, feet: p.feet })), ...o.others];
  const out: ("down" | "up" | "gone")[] = people.map(() => "gone");
  const placed: ScreenBox[] = [];
  const order = people.map((_, i) => i).sort((a, b) => Number(people[b].near ?? false) - Number(people[a].near ?? false) || people[b].feet - people[a].feet);
  for (const i of order) {
    const p = people[i];
    const x = (p.body.left + p.body.right) / 2;
    const footOn = p.feet >= o.screen.top && p.feet <= o.screen.bottom && x >= o.screen.left && x <= o.screen.right;
    if (!footOn) continue;
    const down = { left: x - p.w / 2, right: x + p.w / 2, top: p.body.bottom + p.gap, bottom: p.body.bottom + p.gap + p.h };
    const up = { left: x - p.w / 2, right: x + p.w / 2, top: p.body.top - p.gap - p.h, bottom: p.body.top - p.gap };
    const free = (box: ScreenBox): boolean =>
      box.top >= o.screen.top &&
      box.bottom <= o.screen.bottom &&
      !o.glass.some((g) => hits(box, g)) &&
      !o.words.some((w) => hits(box, w)) &&
      !bodies.some((b) => b.body !== p.body && b.feet > p.feet && hits(box, b.body)) &&
      !placed.some((n) => hits(box, n, o.apart));
    // The pink name of the one in reach never fades: over their head if it would lie on somebody, else where it is.
    const where = free(down) ? "down" : !p.speaking && free(up) ? "up" : p.near ? "down" : "gone";
    out[i] = where;
    if (where !== "gone") placed.push(where === "up" ? up : down);
  }
  return out;
}
