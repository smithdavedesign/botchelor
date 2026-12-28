import type { Sharp } from "sharp";
import { faceIn } from "./face-finder";
import { headSquare, LOOK_WIDTH, type Square } from "./head-square";

/**
 * Small copies of pictures, made a few at a time. A browser opening /graph asked for 56 portrait thumbs at once, each
 * decoded from a multi-MB PNG on the request, and the show's one replica stalled for minutes (the audit, 2026-10-31);
 * the assets route and After Dark's media route both resize through here and keep what they made.
 */
const RESIZES_AT_ONCE = 3;
let resizing = 0;
const waiting: (() => void)[] = [];
export async function withResizeSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (resizing >= RESIZES_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  resizing++;
  try {
    return await fn();
  } finally {
    resizing--;
    waiting.shift()?.();
  }
}

/**
 * A WebP copy at `width`, in the picture's own shape, or null: sharp (installed with Next) unavailable or failing. A
 * failure never breaks the picture, it just sends the full one.
 */
export async function resizedWebp(bytes: Buffer, width: number): Promise<Buffer | null> {
  try {
    const { default: sharp } = await import("sharp");
    return await withResizeSlot(() => sharp(bytes).resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
  } catch {
    return null;
  }
}

/** A picture this much taller than wide is a portrait, whose square is cut around the head. */
const TALL = 1.1;

/** The square around the head of a tall picture (lib/head-square.ts), or null for one that isn't tall. */
async function headCut(sharp: typeof import("sharp").default, bytes: Buffer, width: number): Promise<Square | null> {
  const picture = await sharp(bytes).metadata();
  if (picture.height < picture.width * TALL) return null;
  const { data, info } = await sharp(bytes)
    .resize(LOOK_WIDTH, Math.round((picture.height / picture.width) * LOOK_WIDTH), { fit: "fill" })
    .removeAlpha()
    .toColourspace("srgb")
    // Without it a picture's grain is a person on every row.
    .blur(1)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const look = { data, width: info.width, height: info.height };

  return headSquare(look, picture, width, await faceIn(look));
}

/**
 * What a square of a character's face `width` pixels wide is resized from: the part of the picture around the head, or
 * the picture as it is when it isn't taller than wide. Called in a resize slot.
 */
export async function aroundHead(bytes: Buffer, width: number): Promise<Sharp> {
  const { default: sharp } = await import("sharp");
  const cut = await headCut(sharp, bytes, width);
  return cut ? sharp(bytes).extract({ left: cut.left, top: cut.top, width: cut.size, height: cut.size }) : sharp(bytes);
}

/** A character's face as a square WebP at `width`, their whole head in it (a picture that isn't tall is cut in the middle), or null as resizedWebp's. */
export async function faceWebp(bytes: Buffer, width: number): Promise<Buffer | null> {
  try {
    return await withResizeSlot(async () => (await aroundHead(bytes, width)).resize({ width, height: width, fit: "cover", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
  } catch {
    return null;
  }
}

/** The widths a route hands out (anything asked for rounds up to the next; more than the last gets the last). */
export const THUMB_WIDTHS = [320, 640, 960] as const;
export function thumbWidth(asked: string | null): number | null {
  const n = Number(asked);
  if (!asked || !Number.isFinite(n) || n <= 0) return null;
  return THUMB_WIDTHS.find((w) => w >= n) ?? THUMB_WIDTHS[THUMB_WIDTHS.length - 1];
}
