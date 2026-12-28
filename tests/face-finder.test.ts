// The face finder (lib/face-finder.ts): the square of a portrait in every list and chat is cut around what it finds.
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Face, faceIn } from "@/lib/face-finder";
import { LOOK_WIDTH, type Pixels } from "@/lib/head-square";
import { faceWebp } from "@/lib/thumbs";
import { type Colour, paint, WALL } from "./drawn-person";

const castPicture = (name: string): Promise<Buffer> => readFile(`public/cast/house-${name}-v5.webp`);

/** The small copy a picture's face is looked for in, as lib/thumbs.ts makes it. */
async function lookAt(picture: Buffer): Promise<Pixels> {
  const { width, height } = await sharp(picture).metadata();
  const small = sharp(picture).resize(LOOK_WIDTH, Math.round((height / width) * LOOK_WIDTH), { fit: "fill" }).removeAlpha().blur(1);
  const { data, info } = await small.raw().toBuffer({ resolveWithObject: true });

  return { data, width: info.width, height: info.height };
}

/** Somebody from the cast far away, as the looks builder draws people: a third of the width, near the top of a plain picture. */
async function farAway(name: string, at: { left: number; top: number }): Promise<Buffer> {
  const wall = { r: WALL[0], g: WALL[1], b: WALL[2] };
  const person = await sharp(await castPicture(name)).resize({ width: 270 }).png().toBuffer();

  return sharp({ create: { width: 800, height: 1000, channels: 3, background: wall } }).composite([{ input: person, ...at }]).png().toBuffer();
}

const near = (face: Face | null, x: number, y: number, within: number): boolean => face !== null && Math.hypot(face.x - x, face.y - y) < within;

describe("the face in a portrait", () => {
  it("is found in the cast's own pictures, photographs and drawings", async () => {
    for (const name of ["dex", "imogen", "kaz", "marisol", "odalys", "teo", "vesper", "wally"]) {
      const face = await faceIn(await lookAt(await castPicture(name)));

      expect(near(face, 0.5, 0.44, 0.12), `${name} ${JSON.stringify(face)}`).toBe(true);
      expect(face!.size, name).toBeGreaterThan(0.3);
      expect(face!.size, name).toBeLessThan(0.6);
    }
  });

  it("is found small and to one side, and fills the square cut around it", async () => {
    for (const left of [180, 340]) {
      const picture = await farAway("teo", { left, top: 40 });
      const face = await faceIn(await lookAt(picture));
      // Teo's face is at (0.50, 0.41) of his own picture, 0.38 of its width across.
      const [x, y] = [(left + 0.5 * 270) / 800, (40 + 0.41 * 270) / 800];

      expect(near(face, x, y, 0.03), `${left} ${JSON.stringify(face)}`).toBe(true);

      const square = await faceIn(await lookAt((await faceWebp(picture, 128))!));

      expect(near(square, 0.5, 0.5, 0.12), `${left} ${JSON.stringify(square)}`).toBe(true);
      expect(square!.size).toBeGreaterThan(0.35);
    }
  });

  it("isn't seen in a bare wall, stripes or a busy street", async () => {
    const stripes = (_x: number, y: number): Colour => (y % 24 < 12 ? [30, 30, 40] : WALL);
    const street = (x: number, y: number): Colour => [(x * 53 + y * 97) % 256, (x * 151 + y * 31) % 256, (x * 17 + y * 211) % 256];

    for (const [what, colour] of Object.entries({ wall: () => WALL, stripes, street })) {
      expect(await faceIn(paint(LOOK_WIDTH, 200, colour)), what).toBeNull();
    }
  });
});

describe("without the trees' file", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("finds no face and says why once, and the picture is still cut", async () => {
    const picture = await farAway("teo", { left: 260, top: 40 });

    vi.resetModules();

    const finder = await import("@/lib/face-finder");
    const thumbs = await import("@/lib/thumbs");
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.spyOn(process, "cwd").mockReturnValue("/nowhere");
    expect(await finder.faceIn(await lookAt(picture))).toBeNull();
    expect((await sharp((await thumbs.faceWebp(picture, 128))!).metadata()).width).toBe(128);
    expect(said).toHaveBeenCalledTimes(1);
  });
});
