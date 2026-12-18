/** The last look over the sheet: no pixel of land without paint, not a speck of it on the sea's own tiles. */
export function mend(c) {
  const { p, w, sheet } = c;
  const px = sheet.c;
  let todo = [];
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      const sea = p.letter(tx, ty) === "~";
      for (let y = ty * 16; y < ty * 16 + 16; y++)
        for (let x = tx * 16; x < tx * 16 + 16; x++) {
          const i = y * w + x;
          if (sea) px[i] = 0;
          else if (!px[i]) todo.push(i);
        }
    }
  // Whatever is bare takes the colour of the paint beside it.
  for (let round = 0; todo.length && round < 40; round++) {
    const fill = [];
    for (const i of todo) {
      const x = i % w;
      const by = (i >= w && px[i - w]) || (x > 0 && px[i - 1]) || (x < w - 1 && px[i + 1]) || (i < px.length - w && px[i + w]) || 0;
      if (by) fill.push([i, by]);
    }
    for (const [i, by] of fill) px[i] = by;
    todo = todo.filter((i) => !px[i]);
  }
}
