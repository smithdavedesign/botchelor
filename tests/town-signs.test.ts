import { describe, expect, it } from "vitest";
import art from "@/lib/town-art.json";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { TOWN_SIGNS, layNames, placeWords, signLetter, signWidth, wordsBetween, type NamedBody, type ScreenBox } from "@/lib/town-signs";
import { buildWorld } from "@/lib/town-world";
import { viewScale } from "@/lib/town-walk";
import { venue } from "@/lib/venues";

describe("the signs on the town's buildings (lib/town-signs.ts)", () => {
  const venues = buildWorld({ villa: true }).buildings.filter((b) => b.kind === "venue");

  it("has one for every venue that stands in town, short enough for a board, and none for anywhere else", () => {
    expect(Object.keys(TOWN_SIGNS).sort()).toEqual(["newsstand", ...venues.map((b) => b.id)].sort());
    for (const [id, sign] of Object.entries(TOWN_SIGNS)) {
      if (id !== "newsstand") expect(venue(id).id, "an unknown venue falls back to another").toBe(id);
      expect(sign.split(" ").length, sign).toBeLessThanOrEqual(2);
      expect(sign.length, sign).toBeLessThanOrEqual(14);
    }
    expect(new Set(Object.values(TOWN_SIGNS)).size).toBe(Object.keys(TOWN_SIGNS).length);
  });

  // Measured in a browser from the font's own file, the letter gap included: "Arcade" 41.7, "Mystery dinner" 91.6.
  it("knows how wide its words are", () => {
    expect(signWidth("Arcade")).toBe(43);
    expect(Math.abs(signWidth("Mystery dinner") - 91.6)).toBeLessThan(2);
    expect(Math.abs(signWidth("Climbing wall") - 70.1)).toBeLessThan(2);
    // A Japanese or Korean letter is the system's, as wide as it is high (11.06 of the font's pixels), and the gap the
    // stylesheet puts after every letter comes after it too.
    expect(signWidth("カフェ")).toBeCloseTo(3 * 11.06 * 1.047, 1);
    expect(signWidth("")).toBe(0);
  });

  const DESK = [viewScale(1440, 900, 1), 1] as const;
  const PHONE = [viewScale(390, 844, 3), 3] as const;

  it("writes as big as the board lets it, in whole screen pixels, never coarser than the art", () => {
    // A laptop's art pixel is four screen pixels, a phone's seven (a CSS pixel is three of them). A board is given by its
    // whole width, two art pixels at each end its own edge.
    expect(signLetter("Arcade", 72, 11, ...DESK)).toBe(4);
    expect(signLetter("Arcade", 72, 11, ...PHONE)).toBe(7 / 3);
    // Longer words, or a lower board: smaller letters, still whole pixels.
    expect(signLetter("Mystery dinner", 80, 11, ...DESK)).toBe(3);
    expect(signLetter("Mystery dinner", 80, 11, ...PHONE)).toBe(5 / 3);
    expect(signLetter("Arcade", 72, 5, ...DESK)).toBe(2);
    // The newsstand's board is 28 wide.
    expect(signLetter("News", 28, 9, ...DESK)).toBe(3);
    // A Japanese or Korean letter is taller than a capital: on the same low board it is smaller.
    expect(signLetter("新聞", 28, 9, ...DESK)).toBe(3);
    expect(signLetter("カフェ", 60, 11, ...DESK)).toBe(3);
    expect(signLetter("", 44, 11, ...DESK)).toBe(4);
  });

  it("keeps a name whole before it keeps it big, and one that is too long for any size readable", () => {
    const LAPTOP = [viewScale(1366, 641, 1), 1] as const;
    // On a small laptop an art pixel is three of the screen's. "Diarios" is 42 of the font's pixels: between the edges of
    // the newsstand's board it would have to be one screen pixel to each, so it is written from side to side at two.
    expect(signLetter("Diarios", 28, 11, ...LAPTOP)).toBe(2);
    expect(signWidth("Diarios") * 2).toBeLessThanOrEqual(28 * 3);
    // A window the size of a phone with a desk monitor's coarse pixels: an art pixel is two of them, and "Haunted house"
    // at two would be cut to "Haunted h". At one it is whole.
    const COARSE = [viewScale(390, 844, 1), 1] as const;
    expect(COARSE[0] * 3).toBe(2);
    expect(signLetter("Haunted house", 76, 11, ...COARSE)).toBe(1);
    expect(signLetter("News", 28, 11, ...COARSE)).toBe(1);
    expect(signLetter("Arcade", 72, 11, ...COARSE)).toBe(2);
    // A small window zoomed to 110%: the screen has eleven pixels to ten of the page's, and an art pixel is two of them.
    // The smallest size there is one of the screen's own pixels, not two: at two "News" was wider than its board, and
    // 58 more names in one language or another.
    const ZOOMED = [viewScale(430, 450, 1.1), 1.1] as const;
    expect(ZOOMED[0] * 3 * 1.1).toBeCloseTo(2, 9);
    expect(signLetter("News", 28, 11, ...ZOOMED)).toBeCloseTo(1 / 1.1, 9);
    expect(signWidth("News") / 1.1).toBeLessThanOrEqual(28 * ZOOMED[0] * 3);
    // Too long for the board at any size: at the size that reads, and the page cuts it short.
    expect(signLetter("Ein sehr langes Schild für ein kleines Brett", 44, 11, ...DESK)).toBe(2);
    expect(signLetter("Ein sehr langes Schild für ein kleines Brett", 44, 11, ...PHONE)).toBe(4 / 3);
  });

  // The boards as the art has them (lib/town-art.json): how wide and how high, in art pixels, two at each end their own edge.
  const BOARDS = art.signs as unknown as Record<string, [x: number, y: number, w: number, h: number, ink: string]>;
  const boardOf = (id: string) => BOARDS[id === "newsstand" ? "b.newsstand" : `b.${id}`];
  /**
   * Windows people have, by width, height and the screen's pixels to a CSS one: where an art pixel is 2, 3, 4, 5, 6, 7
   * and 8 of the screen's. The last is a small window zoomed to 110%, where a pixel of the screen is less than one of
   * the page's.
   */
  const WINDOWS = [
    [1440, 900, 1],
    [390, 844, 3],
    [1366, 641, 1],
    [1280, 720, 1],
    [412, 785, 2.625],
    [384, 722, 2.8125],
    [412, 780, 1.75],
    [360, 664, 3],
    [375, 553, 2],
    [320, 640, 2],
    [844, 390, 3],
    [1280, 593, 1.5],
    [1536, 730, 1.25],
    [1440, 789, 2],
    [683, 320, 2],
    [1600, 1000, 0.9],
    [390, 844, 1],
    [500, 400, 1],
    [430, 450, 1.1],
  ] as const;

  it("has a board in the art for every sign, wide enough for a long name", () => {
    for (const id of Object.keys(TOWN_SIGNS)) expect(boardOf(id), id).toBeTruthy();
    for (const b of venues) expect(boardOf(b.id)[2], b.id).toBeGreaterThanOrEqual(b.w >= 7 ? 92 : 72);
  });

  it("writes every sign whole on its board in every language, on every window: none is cut short", () => {
    const cut: string[] = [];
    const small: string[] = [];
    const finer: string[] = [];
    for (const [id, words] of Object.entries(TOWN_SIGNS)) {
      const [, , wide, tall] = boardOf(id);
      for (const [lang, sign] of [["en", words], ...Object.entries(CATALOGS).map(([l, c]) => [l, c.client[words]])]) {
        expect(sign, `${words} has no ${lang}`).toBeTruthy();
        for (const [w, h, dpr] of WINDOWS) {
          const scale = viewScale(w, h, dpr);
          const letter = signLetter(sign, wide, tall, scale, dpr);
          // The page cuts what is wider than the whole board.
          if (signWidth(sign) * letter > wide * scale * 3 + 0.001) cut.push(`${lang} "${sign}" at ${w}x${h}@${dpr}`);
          // Always whole pixels of the screen, and one of them at least to one of the font's.
          expect(Math.abs(letter * Math.min(dpr, 3) - Math.round(letter * Math.min(dpr, 3))), sign).toBeLessThan(1e-9);
          expect(letter * Math.min(dpr, 3), `${sign} at ${w}x${h}@${dpr}`).toBeGreaterThanOrEqual(1 - 1e-9);
          // Under one CSS pixel to one of the font's only where the screen's own pixel is the smaller one and nothing
          // bigger fits: the small window zoomed to 110%.
          if (letter < 1 - 1e-9) finer.push(`${w}x${h}@${dpr}`);
          // Under seven and a half CSS pixels to a capital only where an art pixel is two of a plain screen's: a small
          // window on a desk, never a phone or a laptop's whole screen.
          if (letter * 7 < 7.5) small.push(`${w}x${h}@${dpr}`);
        }
      }
    }
    expect(cut).toEqual([]);
    expect([...new Set(finer)]).toEqual(["430x450@1.1"]);
    expect([...new Set(small)].sort()).toEqual(["390x844@1", "430x450@1.1", "500x400@1"]);
  });
});

// The judges found what somebody said lying over the boards round them ("News" cut in half, the first venue's name hidden
// but for its last letters), and names lying on whoever stood in front, the pink one of who you met included.
describe("what somebody says and people's names, laid out against the boards and each other (lib/town-signs.ts)", () => {
  // Words 200 wide and 60 tall at the widest, 168 by 75 a line narrower; over the head of somebody at x 300, its foot at
  // 160. The tail keeps 18 in from either side.
  const tries = [
    { width: 200, w: 200, h: 60 },
    { width: 168, w: 168, h: 75 },
  ];
  const over = { tries, tail: 300, margin: 18, left: 12, right: 1428, foot: 160, top: 0 };
  const board = (left: number, right: number): ScreenBox => ({ left, right, top: 110, bottom: 130 });

  it("slides the words along their rail, nearest first, until they miss every board, the tail still under them", () => {
    expect(placeWords({ ...over, boards: [] })).toEqual({ width: 200, shift: 0, clear: true, lift: 0, under: false });
    // A board's end under their left side: 30 to the right clears it.
    expect(placeWords({ ...over, boards: [board(180, 230)] })).toEqual({ width: 200, shift: 30, clear: true, lift: 0, under: false });
  });

  it("narrows them a line where the window's side stops the slide", () => {
    // The window ends at 420: 200 wide they can't get past the board's end at 230, 168 wide they can.
    expect(placeWords({ ...over, right: 420, boards: [board(180, 230)] })).toEqual({ width: 168, shift: 14, clear: true, lift: 0, under: false });
  });

  // The smallest phone, 320 by 453, at Neon Mile's west end: the map's box starts about 100 in from the window's side, and
  // cuts off whatever is past its own. Whoever greeted you said "on't come out for / t anyone", kept inside the window only.
  it("keeps them inside the map's box as well as the window: 12 in from the window's sides, 2 art pixels in from the box's", () => {
    // An art pixel of 2.5: their outline is one, and one of the map shows past it.
    expect(wordsBetween({ left: 0, right: 320 }, { left: 100, right: 2000 }, 0, 12, 5)).toEqual({ left: 105, right: 308 });
    // The box's side just inside the window's: the window's, where their own sticky place keeps them anyway.
    expect(wordsBetween({ left: 0, right: 320 }, { left: 4, right: 2000 }, 0, 12, 5)).toEqual({ left: 12, right: 308 });
    // The window less the chat beside the map, where the box goes on under it.
    expect(wordsBetween({ left: 0, right: 1440 }, { left: -800, right: 3000 }, 360, 12, 5)).toEqual({ left: 12, right: 1068 });
    // The map's east end inside the window.
    expect(wordsBetween({ left: 0, right: 1920 }, { left: -500, right: 1700 }, 0, 12, 5)).toEqual({ left: 12, right: 1695 });
  });

  // The lead's own look at that phone, before the first step: Wally at the newsstand, his words' foot at 131.24, the bar's
  // foot at 56 and 6 under it (the camera can raise them 4 more there, before your feet come to the pad), you at 160, the
  // pad's four arrows, and the line that everyone here is an AI beside it. The words as the page lays them out (letters of
  // 1.5px, five letters' padding a side, lines 1.18 times 11.06 letters high, whole words to a line in the town font's own
  // widths), at the widths it tries (app/town/TownStreet.tsx tell).
  const greeting = "I don't come out for just anyone. Don't spread it around.";
  const laidOut = (width: number) => {
    const lines: string[] = [];
    for (const word of greeting.split(" ")) {
      const last = lines.at(-1);
      if (last !== undefined && signWidth(`${last} ${word}`) * 1.5 + 15 <= width) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return { width, w: lines.length > 1 ? width : signWidth(lines[0]) * 1.5 + 15, h: lines.length * 1.18 * 11.06 * 1.5 + 10.5 };
  };
  const widest = Math.min(150 * 1.5, 0.46 * 320);
  const tried = (left: number, right: number) =>
    [widest, widest * 0.84, widest * 0.7, widest * 0.58, widest * 1.3, widest * 1.65, right - left].filter((w, i, all) => w >= 60 * 1.5 && w <= right - left && all.indexOf(w) === i).map(laidOut);
  const mine: ScreenBox = { left: 137.5, top: 241, right: 182.5, bottom: 336 };
  const pad: ScreenBox[] = [
    { left: 60, top: 297, right: 108, bottom: 345 },
    { left: 12, top: 345, right: 60, bottom: 393 },
    { left: 108, top: 345, right: 156, bottom: 393 },
    { left: 60, top: 393, right: 108, bottom: 441 },
  ];
  const bar: ScreenBox[] = [
    { left: 8, top: 8, right: 144, bottom: 56 },
    { left: 180, top: 8, right: 312, bottom: 56 },
  ];
  const tips: ScreenBox = { left: 168, top: 376, right: 308, bottom: 441 };
  const wally = { tail: 280.5, margin: 15, foot: 131.24, top: 58, boards: [], lift: 19.58, under: { top: 266, bottom: 453, keep: [...bar, ...pad, tips], you: mine } };
  const boxOf = (pick: ReturnType<typeof placeWords>) => {
    const t = laidOut(pick.width);
    const left = wally.tail + pick.shift - t.w / 2;
    const top = pick.under ? wally.under.top : wally.foot - pick.lift - t.h;
    return [left, top, left + t.w, top + t.h].map((n) => Math.round(n * 10) / 10);
  };

  it("says a greeting whole over its speaker's head on the smallest phone, where the map's box starts 100 in", () => {
    // Kept to the window alone, as the lead's look measured it: [65, 62, 308, 131], three lines, its first 35px cut off.
    const kept = placeWords({ ...wally, left: 12, right: 308, tries: tried(12, 308) });
    expect(boxOf(kept)).toEqual([65.1, 62, 308, 131.2]);
    // Kept to the box too: 203 across for a first line 198 long, three lines under the bar, nothing past the box's side.
    const { left, right } = wordsBetween({ left: 0, right: 320 }, { left: 100, right: 2860 }, 0, 12, 5);
    const pick = placeWords({ ...wally, left, right, tries: tried(left, right) });
    expect(pick).toEqual({ width: 203, shift: -74, clear: true, lift: 0, under: false });
    expect(boxOf(pick)).toEqual([105, 62, 308, 131.2]);
  });

  it("hangs it over you, read whole, rather than up under the bar, where over their head it can't be", () => {
    // Twelve in from the box's side, 196 across: the first line didn't go, and in four lines or more over Wally's head it
    // went up under the bar ("I don't come" hidden). Under his feet it lies on you, and on nothing over the map.
    const pick = placeWords({ ...wally, left: 112, right: 308, tries: tried(112, 308) });
    expect(pick).toMatchObject({ width: widest, clear: true, lift: 0, under: true });
    expect(boxOf(pick)).toEqual([160.8, 266, 308, 374.4]);
    // On you only where nothing else can be read whole: over their head, the board's word whole, before that.
    const you = { left: 250, right: 350, top: 240, bottom: 300 };
    expect(placeWords({ ...over, boards: [board(290, 310)], under: { top: 230, bottom: 600, keep: [], you } })).toEqual({ width: 200, shift: 0, clear: false, lift: 0, under: false });
    // On you, off a board's letters as anywhere else: slid along until they miss them.
    const low = { left: 380, right: 420, top: 250, bottom: 270 };
    expect(placeWords({ ...over, top: 120, boards: [low], under: { top: 230, bottom: 600, keep: [], you } })).toEqual({ width: 200, shift: -20, clear: true, lift: 0, under: true });
  });

  it("puts them where the fewest of their rows are out of sight, where they can be read whole nowhere", () => {
    // The line that everyone here is an AI two rows taller: five lines under Wally's feet end in its top two rows, where
    // over his head even four lines went fourteen rows up under the bar.
    const taller = placeWords({ ...wally, left: 112, right: 308, tries: tried(112, 308), under: { ...wally.under, keep: [...bar, ...pad, { ...tips, top: 372 }] } });
    expect(taller).toMatchObject({ width: widest, under: true });
    expect(boxOf(taller)).toEqual([160.8, 266, 308, 374.4]);
    // Hung behind the card of who you walked up to, all but their first line would be lost: up under the bar they lose two
    // rows.
    const card = { left: 0, top: 240, right: 1000, bottom: 400 };
    expect(placeWords({ ...over, top: 102, boards: [], under: { top: 230, bottom: 600, keep: [card] } })).toMatchObject({ width: 200, shift: 0, under: false });
  });

  it("moves them along their rail as far as keeping between the sides took, so the page puts them where it measured", () => {
    // Somebody at 150, 50 in from the map box's side at 100, the words kept 5 in from it: 141 wide over their head they
    // would start at 79.5. Their own sticky place keeps them to the window, not to the box: the page moves them all the way.
    const near = { tries: [{ width: 141, w: 141, h: 60 }], tail: 150, margin: 18, left: 105, right: 308, foot: 160, top: 0, boards: [] };
    const west = placeWords(near);
    expect(west).toEqual({ width: 141, shift: 25.5, clear: true, lift: 0, under: false });
    expect(near.tail + west.shift - 141 / 2).toBe(105);
    // And at the other side: 300 in, they would end at 370.5, past 308.
    const east = placeWords({ ...near, tail: 300 });
    expect(east.shift).toBe(-62.5);
    expect(300 + east.shift + 141 / 2).toBe(308);
  });

  it("covers a board's whole word when nothing is clear, never half of one", () => {
    // A board under the middle wherever they go, and one whose word they would cut in half over the speaker's head.
    const pick = placeWords({ ...over, boards: [board(290, 310), board(380, 420)] });
    expect(pick).toEqual({ width: 200, shift: -20, clear: false, lift: 0, under: false });
  });

  it("lifts them a line, the tail drawn out to the speaker's head, where sliding and narrowing leave them on a board", () => {
    // A board's letters just over the speaker's head, wider than the words can slide: a line (25) higher they miss it.
    const low = { left: 150, right: 450, top: 140, bottom: 158 };
    expect(placeWords({ ...over, boards: [low] }).clear).toBe(false);
    expect(placeWords({ ...over, boards: [low], lift: 25 })).toEqual({ width: 200, shift: 0, clear: true, lift: 25, under: false });
    // Not where the bar would cut them off.
    expect(placeWords({ ...over, top: 90, boards: [low], lift: 25 }).lift).toBe(0);
  });

  it("hangs them under the speaker's feet, tail up, where over their head nothing is clear, or they can't be read whole", () => {
    const hang = { top: 230, bottom: 600, keep: [] as ScreenBox[] };
    expect(placeWords({ ...over, boards: [board(290, 310)], under: hang })).toEqual({ width: 200, shift: 0, clear: true, lift: 0, under: true });
    // Over their head they would be cut off by the window's top (the bar's foot at 120).
    expect(placeWords({ ...over, top: 120, boards: [], under: hang })).toEqual({ width: 200, shift: 0, clear: true, lift: 0, under: true });
    // Never on you, or on what stands across the window's foot: over their head, the board's word whole, instead.
    const you = { left: 250, right: 350, top: 240, bottom: 300 };
    expect(placeWords({ ...over, boards: [board(290, 310)], under: { ...hang, keep: [you] } })).toEqual({ width: 200, shift: 0, clear: false, lift: 0, under: false });
    // Nor past the window's foot.
    expect(placeWords({ ...over, boards: [board(290, 310)], under: { ...hang, bottom: 280 } }).under).toBe(false);
  });

  // People 54 wide and 114 tall, their feet 6 up from their picture's foot; names 40 by 33, 3 under it.
  const screen: ScreenBox = { left: 0, top: 0, right: 1000, bottom: 800 };
  const person = (x: number, feet: number, more: Partial<NamedBody> = {}): NamedBody => ({ body: { left: x - 27, right: x + 27, top: feet - 108, bottom: feet + 6 }, feet, w: 40, h: 33, gap: 3, ...more });
  const lay = (people: NamedBody[], o: Partial<Parameters<typeof layNames>[1]> = {}) => layNames(people, { screen, glass: [], words: [], others: [], apart: 3.5, ...o });

  it("puts a name that would lie on somebody standing lower over its owner's head, and fades it with no room there", () => {
    expect(lay([person(500, 300), person(500, 360)])).toEqual(["up", "down"]);
    // You, lower on the screen, count as somebody.
    const you = { body: { left: 473, right: 527, top: 252, bottom: 366 }, feet: 360 };
    expect(lay([person(500, 300)], { others: [you] })).toEqual(["up"]);
    // The bar over their head.
    expect(lay([person(500, 300), person(500, 360)], { glass: [{ left: 0, top: 0, right: 1000, bottom: 200 }] })).toEqual(["gone", "down"]);
    // A phone's pad under their feet, its up arrow where the name would be: over their head.
    expect(lay([person(500, 300)], { glass: [{ left: 470, top: 310, right: 530, bottom: 370 }] })).toEqual(["up"]);
  });

  it("keeps the nearer person's name of two too close together, and sends the other up", () => {
    expect(lay([person(500, 300), person(540, 302)])).toEqual(["up", "down"]);
    // Further apart than 3.5 pixels, both stay.
    expect(lay([person(500, 300), person(545, 302)])).toEqual(["down", "down"]);
  });

  it("shows a name only while its owner's feet are on the screen, and never in what somebody says", () => {
    expect(lay([person(500, 820)])).toEqual(["gone"]);
    expect(lay([person(1020, 300)])).toEqual(["gone"]);
    const words = [{ left: 450, top: 305, right: 550, bottom: 360 }];
    expect(lay([person(500, 300)], { words })).toEqual(["up"]);
    // Their words over their head: their name never goes there.
    expect(lay([person(500, 300, { speaking: true })], { words })).toEqual(["gone"]);
  });

  it("never fades the pink name of who is in reach: it goes over their head off somebody's body, and stays put with no room there", () => {
    const you = { body: { left: 473, right: 527, top: 252, bottom: 366 }, feet: 360 };
    expect(lay([person(500, 300, { near: true })], { others: [you] })).toEqual(["up"]);
    expect(lay([person(500, 300, { near: true })], { others: [you], glass: [{ left: 0, top: 0, right: 1000, bottom: 200 }] })).toEqual(["down"]);
    // Laid out first: the other of two too close goes up.
    expect(lay([person(540, 302), person(500, 300, { near: true })])).toEqual(["up", "down"]);
  });
});
