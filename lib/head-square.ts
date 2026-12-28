/**
 * Where to cut a square out of a portrait so the whole head is in it, and little else.
 *
 * A made character's portrait is taller than it's wide, and one from the looks builder shows most of the body, so the
 * square from its middle that every list and chat showed cut heads off at the eyes (2026-12-28).
 *
 * The square goes around the face when lib/face-finder.ts finds one. When it doesn't, the picture is read by its outline:
 * behind nearly every portrait is a plain backdrop, so the person is whatever isn't the colour at the two edges of the
 * same row, and the head is the top of that shape. With scenery behind them there is no such shape, and the square is the
 * top of the picture: a portrait's head is near it.
 */
import type { Face } from "./face-finder";

/** A small copy of the picture: three bytes a pixel (red, green, blue), row by row. */
export type Pixels = { data: Uint8Array; width: number; height: number };
/** A square inside the picture, in its own pixels. */
export type Square = { left: number; top: number; size: number };

/** How wide a copy the head is looked for in. */
export const LOOK_WIDTH = 160;

/** How much of the row, from each edge, is read as backdrop. */
const EDGE = 0.06;
/** How far apart two colours are (0 to 255) when one is the person and the other the backdrop. */
const APART = 22;
/** An edge this far from the row above's isn't the backdrop any more (a shoulder reached it): the row above's is kept. */
const EDGE_JUMP = 14;
/** The square's side, in faces (brows to chin): room for hair, a hat and the shoulders' start. */
const FACES_WIDE = 2.2;
/** The square's side, in heads. */
const HEADS_WIDE = 2.15;
/** How far down the head the square's middle is. */
const HEAD_MIDDLE = 0.66;

type Colour = readonly [number, number, number];
/** From the first to the last pixel of a row that isn't backdrop. */
type Row = { width: number; middle: number };

const sorted = (xs: readonly number[]): number[] => [...xs].sort((a, b) => a - b);
const median = (xs: readonly number[]): number => sorted(xs)[xs.length >> 1];
/** Wider than four fifths of them. */
const wide = (xs: readonly number[]): number => sorted(xs)[Math.floor(xs.length * 0.8)];

/** How different two colours look: green counts most and red least, as to the eye. */
const apart = (a: Colour, b: Colour): number => Math.sqrt((2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2) / 9);

/** The person's shape, row by row. */
function shapeOf({ data, width, height }: Pixels): Row[] {
  const at = (x: number, y: number): Colour => {
    const i = (y * width + x) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const edge = Math.round(width * EDGE);
  const colourFrom = (x: number, y: number): Colour => {
    const channel = (c: 0 | 1 | 2) => median(Array.from({ length: edge }, (_, k) => at(x + k, y)[c]));
    return [channel(0), channel(1), channel(2)];
  };

  let left = colourFrom(0, 0);
  let right = colourFrom(width - edge, 0);
  return Array.from({ length: height }, (_, y) => {
    const l = colourFrom(0, y);
    const r = colourFrom(width - edge, y);
    if (apart(l, left) < EDGE_JUMP) left = l;
    if (apart(r, right) < EDGE_JUMP) right = r;
    // First to last, not how many: a fair face on a cream wall is only its hair's two sides. Three in a row, so a speck isn't one.
    let first = -1;
    let last = -1;
    let run = 0;
    for (let x = 0; x < width; x++) {
      const k = x / (width - 1);
      const backdrop: Colour = [left[0] * (1 - k) + right[0] * k, left[1] * (1 - k) + right[1] * k, left[2] * (1 - k) + right[2] * k];
      run = apart(at(x, y), backdrop) > APART ? run + 1 : 0;
      if (run < 3) continue;
      if (first < 0) first = x - 2;
      last = x;
    }
    return first < 0 ? { width: 0, middle: width / 2 } : { width: last - first + 1, middle: (first + last) / 2 };
  });
}

/** The head at the top of the shape: where it starts, how tall and wide it is and its middle, in the small copy's pixels. */
function headOf(rows: readonly Row[], width: number): { top: number; tall: number; wide: number; middle: number } | null {
  const top = rows.findIndex((_, y) => y + 3 < rows.length && rows.slice(y, y + 4).every((r) => r.width >= width * 0.05));
  if (top < 0) return null;
  // Hair the colour of the wall leaves gaps: a row is as wide as the widest of its neighbours.
  const smooth = rows.map((_, y) => Math.max(...rows.slice(Math.max(top, y - 4), y + 5).map((r) => r.width)));
  // Going down from its top, a head ends where it's a quarter taller than wide. Its width is read below the crown and
  // above the shoulders.
  for (let tall = 12; top + tall < rows.length; tall++) {
    const across = wide(smooth.slice(top + Math.round(tall * 0.3), top + Math.round(tall * 0.8)));
    if (tall < 1.25 * across) continue;
    const middle = median(rows.slice(top + Math.round(tall * 0.2), top + Math.round(tall * 0.8)).map((r) => r.middle));
    return { top, tall, wide: across, middle };
  }
  return null;
}

/**
 * The square to cut from a tall picture for a copy `width` pixels wide, from a small copy of it: around the face, else
 * around the head, else the top of the picture. Never less of the picture than the copy has pixels, so a big card isn't a
 * blown-up crop.
 */
export function headSquare(look: Pixels, picture: { width: number; height: number }, width: number, face: Face | null = null): Square {
  const side = Math.min(picture.width, picture.height);
  const around = (x: number, y: number, across: number): Square => {
    const size = Math.min(side, Math.max(width, Math.round(across)));
    const inside = (middle: number, room: number) => Math.max(0, Math.min(room - size, Math.round(middle - size / 2)));

    return { left: inside(x, picture.width), top: inside(y, picture.height), size };
  };

  if (face) return around(face.x * picture.width, face.y * picture.width, face.size * FACES_WIDE * picture.width);

  const head = headOf(shapeOf(look), look.width);
  // A shape too wide, too thin or too far to one side to be a head is scenery.
  if (!head || head.wide < look.width * 0.08 || head.wide > look.width * 0.62 || head.middle < look.width * 0.25 || head.middle > look.width * 0.75) {
    return { left: 0, top: 0, size: side };
  }

  const scale = picture.width / look.width;

  return around(head.middle * scale, (head.top + head.tall * HEAD_MIDDLE) * scale, head.tall * HEADS_WIDE * scale);
}
