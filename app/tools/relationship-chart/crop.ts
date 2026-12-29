/** Somebody's picture, cut to the square that goes on their face. All of it on this device. */
import type { Point } from "@/lib/relationship-chart/model";

/** The square: its middle, in the picture's own pixels, and how much closer than the whole picture it is. */
export type Cut = Point & { zoom: number };

type Size = Pick<HTMLImageElement, "naturalWidth" | "naturalHeight">;

/** The cut picture's side, in pixels: sharp on a chart of one, and a few dozen kilobytes. */
const SIDE = 480;

export const CLOSEST = 4;

export const sideOf = ({ naturalWidth, naturalHeight }: Size, { zoom }: Cut): number => Math.min(naturalWidth, naturalHeight) / zoom;

/** Never past the picture's edge. */
export function heldTo(size: Size, cut: Cut): Cut {
  const half = sideOf(size, cut) / 2;
  const held = (at: number, most: number) => Math.max(half, Math.min(most - half, at));

  return { ...cut, x: held(cut.x, size.naturalWidth), y: held(cut.y, size.naturalHeight) };
}

/** A face in a tall drawing is nearly always near its top. */
export const firstCut = ({ naturalWidth: w, naturalHeight: h }: Size): Cut => ({ x: w / 2, y: h > w * 1.1 ? Math.min(h / 2, w / 2 + (h - w) * 0.12) : h / 2, zoom: 1 });

/** The square as a small JPEG, or null when the browser shows the picture and won't let it be read. */
export function cutOut(image: HTMLImageElement, cut: Cut): string | null {
  const side = sideOf(image, cut);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const ctx = canvas.getContext("2d")!;
  // A drawing with nothing behind it goes on white, not on a JPEG's black.
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, cut.x - side / 2, cut.y - side / 2, side, side, 0, 0, SIDE, SIDE);

  try {
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return null;
  }
}

/** A file somebody picked, open, with the first square of it. Null when it's no picture this browser knows. */
export async function pictureIn(file: File): Promise<{ image: HTMLImageElement; first: string } | null> {
  const image = new Image();
  image.src = URL.createObjectURL(file);

  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(image.src);

    return null;
  }

  const first = cutOut(image, firstCut(image));

  return first === null ? null : { image, first };
}
