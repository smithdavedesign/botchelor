import { describe, expect, it } from "vitest";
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
    expect(signWidth("カフェ")).toBe(33);
    expect(signWidth("")).toBe(0);
  });

  const DESK = [viewScale(1440, 900, 1), 1] as const;
  const PHONE = [viewScale(390, 844, 3), 3] as const;

  it("writes as big as the board lets it, in whole screen pixels, never coarser than the art", () => {
    // A laptop's art pixel is four screen pixels, a phone's seven (a CSS pixel is three of them).
    expect(signLetter("Arcade", 68, 11, ...DESK)).toBe(4);
    expect(signLetter("Arcade", 68, 11, ...PHONE)).toBe(7 / 3);
    // Longer words, or a lower board: smaller letters, still whole pixels.
    expect(signLetter("Mystery dinner", 76, 11, ...DESK)).toBe(3);
    expect(signLetter("Mystery dinner", 76, 11, ...PHONE)).toBe(5 / 3);
    expect(signLetter("Arcade", 68, 5, ...DESK)).toBe(2);
    // The newsstand's board is 28 wide, two of them its edges.
    expect(signLetter("News", 24, 9, ...DESK)).toBe(3);
    // A Japanese or Korean letter is taller than a capital: on the same low board it is smaller.
    expect(signLetter("新聞", 24, 9, ...DESK)).toBe(3);
    expect(signLetter("カフェ", 56, 11, ...DESK)).toBe(3);
    // Never too small to read, whatever the words: the page cuts them short.
    expect(signLetter("Ein sehr langes Schild für ein kleines Brett", 40, 11, ...DESK)).toBe(2);
    expect(signLetter("", 40, 11, ...DESK)).toBe(4);
  });

  it("fits every sign on its building's board in every language, on a laptop and on a phone", () => {
    // What scripts/town-art draws: 60 art pixels of board on a venue five tiles wide, 72 on one of seven, 28 on a
    // newsstand, two at each end the board's own edge.
    const tiles = new Map(buildWorld({ villa: true }).buildings.map((b) => [b.id, b.w]));
    const room = (id: string) => (id === "newsstand" ? 24 : tiles.get(id)! >= 7 ? 68 : 56);
    for (const [id, words] of Object.entries(TOWN_SIGNS)) {
      for (const [lang, sign] of [["en", words], ...Object.entries(CATALOGS).map(([l, c]) => [l, c.client[words]])]) {
        expect(sign, `${words} has no ${lang}`).toBeTruthy();
        for (const [scale, dpr] of [DESK, PHONE]) expect(signWidth(sign) * signLetter(sign, room(id), 11, scale, dpr), `${lang}: ${sign}`).toBeLessThanOrEqual(room(id) * scale * 3 + 0.001);
      }
    }
  });
});
