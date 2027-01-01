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
  // White and blue like its outside (buildings/the_villa.mjs), on pale boards, with the sea through its windows.
  villa: { floor: "boards", base: "stone3", fleck: ["stone2"], wall: "cream", wallDark: "stone3", trim: "blue", hang: "sea" },
  // A basement: dark boards, a wall the night blue of its outside (buildings/jazz_bar.mjs), a brass rail, gold records.
  jazz: { floor: "boards", base: "s2", fleck: ["s1"], wall: "navy", wallDark: "ink", trim: "honey", hang: "records" },
  // The inside of the barrel it is outside (buildings/dive_bar.mjs): its staves for a wall, an iron hoop across them, scuffed boards.
  dive: { floor: "boards", base: "s3", fleck: ["s2"], wall: "s1", wallDark: "s0", trim: "slate1", hang: "barrel" },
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

/** A villa's floor: pale boards half a tile wide running across the room, their ends a step darker, never two in line. */
function boards(s, x0, y0, w, h, look) {
  s.rect(x0, y0, w, h, K[look.base]);
  const seam = K[look.fleck[0]];

  for (let y = 0; y < h; y += 8) {
    s.rect(x0, y0 + y + 7, w, 1, seam);
    // Where two boards meet end to end: every 56 pixels, each row starting somewhere else.

    for (let x = (Math.floor(y / 8) * 23) % 56; x < w; x += 56) s.rect(x0 + x, y0 + y, 1, 7, seam);
  }
}

/**
 * A rug on a villa's floor, under the sofa and the table in front of it: pink, with a paler band inside its edge and its
 * corners off. Part of the ground, so people walk on it.
 */
function rug(s, x, y, w, h) {
  const onRug = (i, j, inset) => {
    const [a, b] = [Math.min(i - inset, w - 1 - inset - i), Math.min(j - inset, h - 1 - inset - j)];

    return a >= 0 && b >= 0 && a + b >= 3;
  };

  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!onRug(i, j, 0)) continue;
      s.put(x + i, y + j, onRug(i, j, 3) && !onRug(i, j, 5) ? K.pinkP : onRug(i, j, 5) ? K.pinkL : K.pink);
    }
  }
}

/** A window onto the sea, two tiles wide: a blue frame, the sky paling down to the horizon, the water, and a sail. */
function seaWindow(s, x, sail) {
  s.rect(x, 6, 28, 19, K.ink);
  s.rect(x + 1, 7, 26, 17, K.blue);
  s.rect(x + 2, 8, 24, 15, K.blueL);
  s.rect(x + 2, 13, 24, 4, K.lilacP);
  s.rect(x + 2, 16, 24, 1, K.white);
  s.rect(x + 2, 17, 24, 6, K.sea2);
  s.rect(x + 2, 17, 24, 1, K.sea3);

  for (const [i, j, n] of [[4, 19, 4], [15, 21, 5], [19, 19, 3]]) s.rect(x + 2 + i, j, n, 1, K.sea4);

  if (sail) {
    // a small boat on the horizon, its sail the town's pink
    s.rect(x + 9, 16, 5, 1, K.s1);
    s.rect(x + 11, 11, 1, 5, K.s1);

    for (let j = 0; j < 4; j++) s.rect(x + 12, 12 + j, 1 + j, 1, K.pink);
  }
  // the bar down the middle and the sill

  s.rect(x + 13, 8, 2, 15, K.blue);
  s.rect(x - 1, 24, 30, 2, K.white);
  s.rect(x - 1, 26, 30, 1, K.stone2);
}

/** The board on a villa's wall that says who is with whom: four pairs of faces on cork, a heart between each two. */
function couplesBoard(s, x) {
  s.rect(x, 6, 28, 19, K.ink);
  s.rect(x + 1, 7, 26, 17, K.s2);
  s.rect(x + 2, 8, 24, 15, K.s5);
  const faces = ["pink", "sea2", "yellow", "violet", "orange", "g2", "blue", "terra2"];

  for (let n = 0; n < 4; n++) {
    const [px, py] = [x + 3 + (n % 2) * 12, 10 + Math.floor(n / 2) * 7];
    s.rect(px, py, 3, 4, K[faces[n * 2]]);
    s.rect(px + 7, py, 3, 4, K[faces[n * 2 + 1]]);
    s.stamp(px + 4, py + 1, ["b.b", "bbb", ".b."], { b: K.berry });
  }
}

/** A gold record in a dark frame, a tile wide, with a brass plate under it saying whose it was. */
function goldRecord(s, x, label) {
  s.rect(x - 1, 7, 14, 18, K.ink);
  s.rect(x, 8, 12, 16, K.plum1);
  // the disc: six rows of gold, rounder than square, with its label and the hole

  for (const [j, from, n] of [[10, 3, 6], [11, 2, 8], [12, 1, 10], [13, 1, 10], [14, 1, 10], [15, 1, 10], [16, 2, 8], [17, 3, 6]]) s.rect(x + from, j, n, 1, K.honey);
  s.rect(x + 3, 11, 3, 1, K.yellow);
  s.rect(x + 2, 12, 2, 1, K.yellow);
  s.rect(x + 5, 13, 2, 2, K[label]);
  s.rect(x + 3, 21, 6, 1, K.honey);
}

/** A shelf of bottles on the wall, `w` pixels long from `x`: thirteen of them, no two alike, and a brass strip under the board. */
function bottleShelf(s, x, w) {
  const glass = ["leaf2", "honey", "berry", "sea3", "white", "terra2", "leaf1", "yellow", "violet", "sea2", "pinkL", "honey", "leaf2"];

  for (const [n, k] of glass.entries()) {
    const bx = x + 3 + Math.round((n * (w - 8)) / (glass.length - 1));
    const h = 8 + ((n * 5) % 3);
    s.rect(bx, 21 - (h - 2), 3, h - 2, K[k]);
    s.rect(bx + 1, 21 - h, 1, 2, K[k]);
    s.put(bx, 21 - (h - 3), K.white);
  }

  s.rect(x + 1, 21, w - 2, 1, K.s5);
  s.rect(x + 1, 22, w - 2, 1, K.s3);
  s.rect(x + 1, 23, w - 2, 1, K.honey);
}

/** The quiz's scores in chalk, two tiles wide: four teams, a dot of each one's colour, and the rounds they have won. One of them wins every round. */
function scoreBoard(s, x) {
  s.rect(x, 6, 28, 19, K.ink);
  s.rect(x + 1, 7, 26, 17, K.s4);
  s.rect(x + 2, 8, 24, 15, K.coal);

  for (const [n, [team, won]] of [["pink", 7], ["sea3", 3], ["yellow", 2], ["lilac", 1]].entries()) {
    const y = 10 + n * 3;

    s.rect(x + 4, y, 2, 2, K[team]);

    // a stroke a round, a gap after every fifth
    for (let i = 0; i < won; i++) s.rect(x + 8 + i * 2 + (i >= 5 ? 1 : 0), y, 1, 2, i % 2 ? K.stone3 : K.white);
  }
}

/** The answer sheet that came fourth, in a gold frame, a tile wide: lines of pencil, and what the quizmaster thought of them in red. */
function framedSheet(s, x) {
  s.rect(x - 1, 8, 14, 17, K.ink);
  s.rect(x, 9, 12, 15, K.honey);
  s.rect(x + 1, 10, 10, 13, K.cream);

  for (const [y, n] of [[12, 6], [14, 5], [16, 6], [18, 4]]) s.rect(x + 3, y, n, 1, K.stone2);
  s.rect(x + 3, 20, 3, 1, K.berry);
  s.put(x + 8, 19, K.berry);
  s.put(x + 7, 20, K.berry);
}

/** A dartboard, a tile wide: its rings, the bull, and one dart nowhere near it. */
function dartboard(s, x) {
  const [cx, cy] = [x + 6, 15];

  for (let j = -7; j <= 7; j++) {
    for (let i = -7; i <= 7; i++) {
      const r = Math.hypot(i, j);

      if (r > 6.6) continue;
      // outside in: the dark rim, a pale ring, green, pale again, and the red in the middle
      s.put(cx + i, cy + j, r > 5.6 ? K.ink : r > 4.4 ? K.cream : r > 3.2 ? K.leaf1 : r > 1.4 ? K.cream : K.berry);
    }
  }

  for (const [i, j] of [[0, -5], [0, 5], [-5, 0], [5, 0]]) s.put(cx + i, cy + j, K.coal);
  s.put(cx + 3, cy - 4, K.yellow);
  s.put(cx + 4, cy - 5, K.pink);
  s.put(cx + 5, cy - 6, K.pink);
}

/** The cup the quiz is played for, on a little shelf, a tile wide. It has been won by the same team every week. */
function quizCup(s, x) {
  s.rect(x + 3, 12, 6, 5, K.honey);
  s.rect(x + 3, 12, 6, 1, K.yellow);
  s.put(x + 4, 13, K.white);
  s.put(x + 2, 13, K.honey);
  s.put(x + 2, 14, K.honey);
  s.put(x + 9, 13, K.honey);
  s.put(x + 9, 14, K.honey);
  s.rect(x + 5, 17, 2, 2, K.honey);
  s.rect(x + 4, 19, 4, 2, K.s0);
  s.rect(x, 21, 12, 1, K.s5);
  s.rect(x, 22, 12, 1, K.s3);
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
  } else if (look.hang === "sea") {
    // Where nothing stands against the wall: a window onto the sea at each end of the clear stretch, and the board
    // that says who is with whom between them.
    const clear = [];

    for (let tx = 1; tx < room.cols - 1; tx++) if (room.grid[2][tx] === "i") clear.push(tx);

    if (clear.length >= 6) {
      seaWindow(s, clear[0] * T + 2, true);
      seaWindow(s, (clear.at(-1) - 1) * T + 2, false);
      couplesBoard(s, Math.round(((clear[0] + clear.at(-1) + 1) * T) / 2) - 14);
    }
  } else if (look.hang === "records") {
    // The bottles on the wall behind the bar, and a gold record on each clear tile of wall beside them.
    const bar = room.decor.find((d) => d.kind === "in.jazzbar");
    const labels = ["berry", "sea2", "violet"];
    let n = 0;

    if (bar) bottleShelf(s, bar.tx * T, bar.w * T);

    for (let tx = 1; tx < room.cols - 1; tx++) {
      if (room.grid[2][tx] === "i" && !(bar && tx >= bar.tx && tx < bar.tx + bar.w)) goldRecord(s, tx * T + 2, labels[n++ % labels.length]);
    }
  } else if (look.hang === "barrel") {
    // Staves, with an iron hoop across them and its rivets. Bottles behind the near end of the bar (the neon over the
    // far end is the bar's own picture), the scores over the quiz desk, and on the clear wall between them the sheet
    // that came fourth, a dartboard and the cup.
    for (let x = 7; x < w; x += 8) s.rect(x, 5, 1, 21, K.s0);
    s.rect(0, 8, w, 2, K.slate1);
    s.rect(0, 8, w, 1, K.slate2);

    for (let x = 4; x < w; x += 16) s.put(x, 9, K.slate4);
    const bar = room.decor.find((d) => d.kind === "in.divebar");
    const desk = room.decor.find((d) => d.kind === "in.quizdesk");
    const clear = [];

    for (let tx = 1; tx < room.cols - 1; tx++) if (room.grid[2][tx] === "i" && !(desk && tx >= desk.tx && tx < desk.tx + desk.w)) clear.push(tx);

    if (bar) bottleShelf(s, bar.tx * T, 3 * T);

    if (desk) scoreBoard(s, desk.tx * T + 2);
    [framedSheet, null, dartboard, null, quizCup].forEach((hang, n) => hang && clear[n] !== undefined && hang(s, clear[n] * T + 2));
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
  else if (look.floor === "boards") boards(s, 0, 2 * T, w, h - 2 * T, look);
  else checker(s, 0, 2 * T, w, h - 2 * T, look);
  // A villa's rug lies under its sofa and the table in front of it, a tile out on each side.
  const sofa = room.decor.find((d) => d.kind === "in.sofa");

  if (sofa) rug(s, (sofa.tx - 1) * T + 4, sofa.ty * T + 6, (sofa.w + 2) * T - 8, 3 * T - 10);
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
