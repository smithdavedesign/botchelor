import sharp from "sharp";
import type { Pixels } from "@/lib/head-square";

/**
 * Someone drawn point by point, whose hair is one colour and chin another, so a test can tell whether a cut-out of the
 * picture has their whole head in it (tests/head-square.test.ts, tests/og.test.ts).
 */
export type Colour = readonly [number, number, number];
export const WALL: Colour = [214, 205, 190];
export const HAIR: Colour = [200, 30, 30];
export const SKIN: Colour = [226, 178, 148];
export const BEARD: Colour = [30, 150, 50];
const COAT: Colour = [40, 60, 140];

export function paint(width: number, height: number, colour: (x: number, y: number) => Colour): Pixels {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(colour(x, y), (y * width + x) * 3);
  return { data, width, height };
}

/** A head's middle, width and height. */
export type Head = { x: number; y: number; wide: number; tall: number };

/** Someone in front of a wall: an oval head, red on top and green at the chin, on shoulders and a coat down to the picture's end. */
export const person = (head: Head, wall: (x: number, y: number) => Colour = () => WALL) => (x: number, y: number): Colour => {
  const dx = (x - head.x) / (head.wide / 2);
  const dy = (y - head.y) / (head.tall / 2);
  if (dx * dx + dy * dy <= 1) return dy < -0.5 ? HAIR : dy > 0.5 ? BEARD : SKIN;
  const neck = head.y + head.tall * 0.45;
  if (y > neck && Math.abs(x - head.x) < (y > neck + head.tall * 0.2 ? head.wide * 1.2 : head.wide * 0.3)) return COAT;
  return wall(x, y);
};

export const encoded = ({ data, width, height }: Pixels): Promise<Buffer> => sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();

/** A made character's portrait: most of the body, the head small and near the top. */
export const fullLength = (): Promise<Buffer> => encoded(paint(800, 1000, person({ x: 400, y: 160, wide: 120, tall: 160 })));

/** How much of a picture (0 to 1) is about this colour. */
export async function share(picture: Buffer, colour: Colour): Promise<number> {
  const { data, info } = await sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (let i = 0; i < data.length; i += 3) if (colour.every((c, k) => Math.abs(data[i + k] - c) < 40)) n++;
  return n / (info.width * info.height);
}
