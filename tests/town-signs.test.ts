import { describe, expect, it } from "vitest";
import art from "@/lib/town-art.json";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { TOWN_SIGNS, signLetter, signWidth } from "@/lib/town-signs";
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
