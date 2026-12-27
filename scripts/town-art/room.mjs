/**
 * The ground of a room you walk into (lib/town-rooms.ts): its floor, its walls and its doorway, painted as one picture
 * at 16 art pixels a tile like the street's (ground.mjs). Seen from above at the street's three-quarter angle, the back
 * wall is the two rows across the top; the side and front walls show only their tops. All of it is this show's own.
 */
import { K, Sheet, chance, pick } from "./ground/paint.mjs";
import { P } from "./palette.mjs";
import { Pix } from "./pix.mjs";

const T = 16;

/** What each room is made of: the floor's two colours and how they're laid, the wall, its trim and what hangs on it. */
const LOOK = {
  arcade: { floor: "carpet", base: "plum1", fleck: ["pink", "sea3", "yellow", "lilac"], wall: "violet", wallDark: "plum2", trim: "pink", hang: "posters" },
  diner: { floor: "checker", base: "cream", fleck: ["stone1"], wall: "sea3", wallDark: "sea2", trim: "slate4", hang: "chrome" },
};

/** An arcade's carpet: a dark ground with small bright shapes scattered over it, never two touching. */
function carpet(s, x0, y0, w, h, look) {
  s.rect(x0, y0, w, h, K[look.base]);
  for (let y = y0 + 1; y < y0 + h - 1; y += 4) {
    for (let x = x0 + 1; x < x0 + w - 1; x += 4) {
      if (chance(x, y, 11) > 0.15) continue;
      const k = K[look.fleck[pick(x, y, look.fleck.length, 12)]];
      const dx = pick(x, y, 2, 13);
      const dy = pick(x, y, 2, 14);
      // A dot, a dash or a little zigzag.
      const shape = pick(x, y, 3, 15);
      s.put(x + dx, y + dy, k);
      if (shape >= 1) s.put(x + dx + 1, y + dy, k);
      if (shape === 2) s.put(x + dx + 1, y + dy + 1, k);
    }
  }
}

/** A diner's floor: squares of 8 art pixels, half a tile, with a thin line of grout. */
function checker(s, x0, y0, w, h, look) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dark = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 1;
      s.put(x0 + x, y0 + y, K[dark ? look.fleck[0] : look.base]);
    }
  }
}

/** The back wall, two rows tall: a dark band at the top, the wall, a trim line, a skirting board, and what hangs on it. */
function backWall(s, look, room) {
  const w = room.cols * T;
  s.rect(0, 0, w, 2 * T, K[look.wall]);
  s.rect(0, 0, w, 3, K.ink);
  s.rect(0, 3, w, 2, K[look.wallDark]);
  s.rect(0, 2 * T - 6, w, 1, K[look.trim]);
  s.rect(0, 2 * T - 5, w, 4, K.s1);
  s.rect(0, 2 * T - 1, w, 1, K.ink);
  if (look.hang === "posters") {
    // Framed posters, each in its own two colours, only where nothing stands against the wall to hide them.
    const inks = [
      ["pink", "pinkP"],
      ["sea2", "sea4"],
      ["honey", "yellow"],
    ];
    const clear = [];
    for (let tx = 1; tx < room.cols - 1; tx++) if (room.grid[2][tx] === "i") clear.push(tx);
    for (const [n, tx] of clear.entries()) {
      const x = tx * T + 2;
      const [a, b] = inks[n % inks.length];
      s.rect(x - 1, 8, 14, 17, K.ink);
      s.rect(x, 9, 12, 15, K[b]);
      s.rect(x + 2, 11, 8, 7, K[a]);
      s.rect(x + 2, 20, 8, 1, K[a]);
      s.rect(x + 3, 22, 6, 1, K[a]);
    }
  } else {
    // A chrome strip along the wall, and a clock over the counter.
    s.rect(0, 14, w, 2, K.slate4);
    s.rect(0, 16, w, 1, K.slate2);
    const cx = 3 * T;
    s.rect(cx - 5, 4, 10, 9, K.ink);
    s.rect(cx - 4, 5, 8, 7, K.white);
    s.put(cx, 6, K.ink);
    s.put(cx, 7, K.ink);
    s.put(cx + 1, 8, K.ink);
  }
}

/** The top of a wall seen from above: a thick dark band with a lighter lip on the side facing the room. */
function wallTop(s, x, y, w, h, lip) {
  s.rect(x, y, w, h, K.plum1);
  if (lip === "right") s.rect(x + w - 2, y, 2, h, K.plum3);
  if (lip === "left") s.rect(x, y, 2, h, K.plum3);
  if (lip === "up") s.rect(x, y, w, 2, K.plum3);
}

/** The room alone, its walls included, with everything measured from its own top-left tile. */
function paint(room) {
  const look = LOOK[room.id];
  const w = room.cols * T;
  const h = room.rows * T;
  const s = new Sheet(w, h);
  // The floor everywhere first: the walls and the doorway are painted over it.
  if (look.floor === "carpet") carpet(s, 0, 2 * T, w, h - 2 * T, look);
  else checker(s, 0, 2 * T, w, h - 2 * T, look);
  // The back wall's shadow on the floor under it: three rows a step darker.
  for (let y = 2 * T; y < 2 * T + 3; y++) for (let x = 0; x < w; x++) s.darken(x, y);
  backWall(s, look, room);
  wallTop(s, 0, 2 * T, T / 2, h - 2 * T, "right");
  wallTop(s, w - T / 2, 2 * T, T / 2, h - 2 * T, "left");
  wallTop(s, 0, h - T / 2, w, T / 2, "up");

  // The doorway: a gap in the front wall onto the street's lilac road, and the mat inside it.
  const door = room.decor.find((d) => d.kind === "doorway");
  if (door) {
    s.rect(door.tx * T, h - T / 2, T, T / 2, K.road1);
    s.rect(door.tx * T - 1, h - T / 2, 1, T / 2, K.ink);
    s.rect(door.tx * T + T, h - T / 2, 1, T / 2, K.ink);
  }
  const m = room.mat;
  s.rect(m.tx * T + 1, m.ty * T + 3, T - 2, T - 5, K.berry);
  for (let x = m.tx * T + 3; x < m.tx * T + T - 3; x += 3) s.rect(x, m.ty * T + 5, 1, T - 9, K.honey);
  return s.toPix();
}

/**
 * A room's whole ground: the room in the middle of its field (lib/town-rooms.ts ROOM_FIELD), and the dark all round it,
 * which is what a window wider than the room shows past its walls.
 */
export function drawRoomGround(room) {
  const { tx, ty, cols, rows } = room.inner;
  const own = {
    id: room.id,
    cols,
    rows,
    grid: room.grid.slice(ty, ty + rows).map((r) => r.slice(tx, tx + cols)),
    decor: room.decor.map((d) => ({ ...d, tx: d.tx - tx, ty: d.ty - ty })),
    mat: { tx: room.mat.tx - tx, ty: room.mat.ty - ty },
  };
  const out = new Pix(room.cols * T, room.rows * T, P.ink);
  out.blit(paint(own), tx * T, ty * T);
  return out;
}
