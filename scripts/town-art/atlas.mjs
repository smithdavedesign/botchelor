/**
 * Where each picture sits on the atlas, the one sheet of sprites the game loads (docs/town-art.md). A small shelf
 * packer: the pictures in rows, tallest first, each row as tall as its first picture. It reads only names and sizes
 * and sorts them itself, so the same pictures give the same layout on every machine, whatever order they arrive in.
 */

/** One transparent pixel round every picture, so a neighbour never shows at its edge when the game enlarges it. */
const PAD = 1;
/** The sheet's width: the first of these the pictures fit in. A power of two, as graphics cards like best. */
const WIDTHS = [1024, 2048];
/** The most either side may be. Old phones stop at 4096; half of that leaves room and keeps the download small. */
const MAX_SIDE = 2048;

/** By height, tallest first, then by name: letter by letter, never by the machine's language rules. */
const tallestFirst = (a, b) => b.h - a.h || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * The layout for these pictures: the sheet's size, and each picture's top-left corner on it by name.
 * Throws when a name is used twice or the pictures do not fit in 2048 by 2048.
 *
 * @param {ReadonlyArray<{ name: string, w: number, h: number }>} items
 * @returns {{ w: number, h: number, at: Record<string, [number, number]> }}
 */
export function packAtlas(items) {
  const order = [...items].sort(tallestFirst);
  const names = new Set();
  for (const it of order) {
    if (names.has(it.name)) throw new Error(`town art: two pictures are named "${it.name}"`);
    names.add(it.name);
  }
  for (const width of WIDTHS) {
    /** @type {Record<string, [number, number]>} */
    const at = {};
    let x = 0;
    let y = 0;
    let shelf = 0;
    let fits = true;
    for (const it of order) {
      const w = it.w + PAD * 2;
      if (w > width) {
        fits = false;
        break;
      }
      // This row is full: the next one starts under it.
      if (x + w > width) {
        y += shelf;
        x = 0;
        shelf = 0;
      }
      // The first picture in a row is its tallest, so it sets the row's height.
      if (!shelf) shelf = it.h + PAD * 2;
      at[it.name] = [x + PAD, y + PAD];
      x += w;
    }
    if (fits && y + shelf <= MAX_SIDE) return { w: width, h: Math.max(1, y + shelf), at };
  }
  throw new Error(`town art: the pictures (${items.length}) do not fit on one sheet of ${MAX_SIDE} by ${MAX_SIDE}: make some smaller, or split the atlas in two`);
}
