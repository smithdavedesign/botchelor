// The square every list, chat and message shows of a made character has the whole head in it (lib/head-square.ts,
// lib/thumbs.ts faceWebp). It was cut from the middle of a tall picture, so heads were cut off at the eyes (2026-12-28).
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { headSquare, LOOK_WIDTH, type Square } from "@/lib/head-square";
import { faceWebp, resizedWebp } from "@/lib/thumbs";
import { BEARD, type Colour, encoded, fullLength, HAIR, type Head, paint, person, share, SKIN, WALL } from "./drawn-person";

/** The square for someone standing in a small copy of an 800 × 1000 picture. */
const PICTURE = { width: 800, height: 1000 };
const SCALE = PICTURE.width / LOOK_WIDTH;
const squareOf = (head: Head, wall?: (x: number, y: number) => Colour, width = 128): Square =>
  headSquare(paint(LOOK_WIDTH, 200, person(head, wall)), PICTURE, width);
const holds = (s: Square, head: Head): boolean =>
  s.left <= (head.x - head.wide / 2) * SCALE &&
  s.left + s.size >= (head.x + head.wide / 2) * SCALE &&
  s.top <= (head.y - head.tall / 2) * SCALE &&
  s.top + s.size >= (head.y + head.tall / 2) * SCALE;
const inside = (s: Square): boolean => s.left >= 0 && s.top >= 0 && s.left + s.size <= PICTURE.width && s.top + s.size <= PICTURE.height;

/** Most of the body in the picture, as the looks builder draws them: the head is small and near the top. */
const FAR: Head = { x: 80, y: 32, wide: 24, tall: 32 };

describe("the square around a head", () => {
  it("has the whole head in it, close up, where the middle of the picture has none of it", () => {
    const s = squareOf(FAR);
    expect(inside(s)).toBe(true);
    expect(holds(s, FAR)).toBe(true);
    expect(s.size).toBeLessThan(PICTURE.width * 0.6);
    // The old square: 100 px in from the top and the bottom.
    expect(holds({ left: 0, top: 100, size: 800 }, FAR)).toBe(false);
  });

  it("follows someone who stands to one side", () => {
    for (const x of [58, 104]) {
      const head = { ...FAR, x };
      const s = squareOf(head);
      expect(inside(s) && holds(s, head), String(x)).toBe(true);
      expect(Math.abs(s.left + s.size / 2 - x * SCALE), String(x)).toBeLessThan(40);
    }
  });

  it("isn't put off by a wall that gets darker across and down, or by a speck on it", () => {
    const shaded = (x: number, y: number): Colour => {
      const k = 1 - x / 500 - y / 600;
      return x === 20 && y < 60 ? [20, 20, 20] : [WALL[0] * k, WALL[1] * k, WALL[2] * k];
    };
    const s = squareOf(FAR, shaded);
    expect(holds(s, FAR)).toBe(true);
    expect(s.size).toBeLessThan(PICTURE.width * 0.6);
  });

  it("stays in the picture when the head touches its top", () => {
    const head = { ...FAR, y: 16 };
    const s = squareOf(head);
    expect(s.top).toBe(0);
    expect(inside(s) && holds(s, head)).toBe(true);
  });

  it("takes the whole width for a close-up, whose head is most of it", () => {
    const head: Head = { x: 80, y: 84, wide: 76, tall: 104 };
    const s = squareOf(head);
    expect(s.size).toBe(PICTURE.width);
    expect(holds(s, head)).toBe(true);
  });

  it("never takes less of the picture than the copy has pixels", () => {
    expect(squareOf(FAR, undefined, 128).size).toBeLessThan(384);
    expect(squareOf(FAR, undefined, 384).size).toBe(384);
    const big = squareOf(FAR, undefined, 640);
    expect(big.size).toBe(640);
    expect(inside(big) && holds(big, FAR)).toBe(true);
    expect(squareOf(FAR, undefined, 4000).size).toBe(PICTURE.width);
  });

  it("goes around the face when there is one, whatever the outline says", () => {
    const look = paint(LOOK_WIDTH, 200, person(FAR));
    // A face 200 px across with its middle at (480, 400), in a picture 800 px wide.
    const face = { x: 0.6, y: 0.5, size: 0.25 };
    expect(headSquare(look, PICTURE, 128, face)).toEqual({ left: 260, top: 180, size: 440 });
    // Near an edge it stays in the picture, and a big copy still gets as much of it as it has pixels.
    expect(headSquare(look, PICTURE, 128, { ...face, y: 0.15 })).toEqual({ left: 260, top: 0, size: 440 });
    expect(headSquare(look, PICTURE, 640, face)).toEqual({ left: 160, top: 80, size: 640 });
    expect(headSquare(look, PICTURE, 128, { ...face, size: 0.7 })).toEqual({ left: 0, top: 0, size: 800 });
  });

  it("is the top of the picture when no one stands out from what's behind them", () => {
    const top = { left: 0, top: 0, size: PICTURE.width };
    expect(headSquare(paint(LOOK_WIDTH, 200, () => WALL), PICTURE, 128)).toEqual(top);
    // A busy street: every point another colour, the same picture each time.
    const street = (x: number, y: number): Colour => [(x * 53 + y * 97) % 256, (x * 151 + y * 31) % 256, (x * 17 + y * 211) % 256];
    expect(headSquare(paint(LOOK_WIDTH, 200, street), PICTURE, 128)).toEqual(top);
  });
});

const sizeOf = async (picture: Buffer) => {
  const { width, height, format } = await sharp(picture).metadata();
  return { width, height, format };
};

describe("faceWebp", () => {
  it("keeps the hair and the chin of a tall portrait, large enough to see", async () => {
    const face = (await faceWebp(await fullLength(), 256))!;
    expect(await sizeOf(face)).toEqual({ width: 256, height: 256, format: "webp" });
    expect(await share(face, HAIR)).toBeGreaterThan(0.02);
    expect(await share(face, BEARD)).toBeGreaterThan(0.02);
    expect(await share(face, SKIN)).toBeGreaterThan(0.08);
  });

  it("cuts a square or a wide picture in the middle", async () => {
    const wide = await encoded(paint(900, 300, (x) => (x < 300 ? HAIR : x < 600 ? SKIN : BEARD)));
    const face = (await faceWebp(wide, 128))!;
    expect(await sizeOf(face)).toEqual({ width: 128, height: 128, format: "webp" });
    expect(await share(face, SKIN)).toBeGreaterThan(0.95);
  });

  it("never makes a picture bigger than it was, and is null for what isn't a picture", async () => {
    const small = await encoded(paint(100, 130, person({ x: 50, y: 30, wide: 20, tall: 26 })));
    expect((await sizeOf((await faceWebp(small, 384))!)).width).toBeLessThanOrEqual(100);
    expect(await faceWebp(Buffer.from("not a picture"), 128)).toBeNull();
  });

  it("leaves the whole picture to resizedWebp, in its own shape", async () => {
    expect(await sizeOf((await resizedWebp(await fullLength(), 400))!)).toEqual({ width: 400, height: 500, format: "webp" });
  });
});
