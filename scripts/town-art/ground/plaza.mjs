/**
 * The Front's paving: pale slabs in two sizes laid like a pinwheel, so that no joint runs on, with a pink ribbon round
 * every edge. Round the fountain lies a mosaic, and from it three ribbons of pink check and shells run out to wherever
 * people come from: the crossing, the pier and the avenue. Where the square is widest there is a dance floor.
 */
import { K, angle, hash, nearest, pick } from "./paint.mjs";
import { wheel } from "./inlays.mjs";
import { M } from "./plan.mjs";

export function paintPlaza(c) {
  const big = slabs(c);
  ribbon(c);
  landings(c);
  ways(c);
  mosaic(c);
  danceFloor(c);
  carve(c, big);
}

// Two slabs, a big one [A, AY] and one half its size each way [B, BY], that turn about each other. Moved by (A, BY) or by
// (-B, AY) the pattern falls on itself, and so it does every PX pixels across and every PY down.
const [A, AY, B, BY] = [24, 18, 12, 9];
const [PX, PY] = [2 * A + B, 2 * AY + BY];
const PLAN = (() => {
  const out = new Array(PX * PY);
  for (let y = 0; y < PY; y++)
    for (let x = 0; x < PX; x++)
      for (let i = -3; i < 6; i++)
        for (let j = -3; j < 6; j++) {
          const [u, v] = [x - i * A + j * B, y - i * BY - j * AY];
          if (u >= 0 && v >= 0 && u < A && v < AY) out[y * PX + x] = { u, v, w: A, h: AY };
          else if (u >= A && v >= 0 && u < A + B && v < BY) out[y * PX + x] = { u: u - A, v, w: B, h: BY };
        }
  return out;
})();

/** The slab a pixel is in: how far into it (u, v) and how big it is (w, h). */
export const slabAt = (x, y) => PLAN[(y % PY) * PX + (x % PX)];

/** Every joint closed, every slab a tone of its own and the tones close together. Returns the middles of the big pale ones. */
function slabs(c) {
  const { w, h, sheet, hard } = c;
  const px = sheet.c;
  const big = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (hard[i] !== M.pave) continue;
      const s = slabAt(x, y);
      const roll = hash(x - s.u, y - s.v, 510);
      const tone = roll % 10;
      if (s.u === s.w - 1 || s.v === s.h - 1) {
        px[i] = K.stone2;
        continue;
      }
      px[i] = s.w === A ? (tone < 3 ? K.cream : K.stone3) : tone < 3 ? K.stone2h : tone < 5 ? K.cream : K.stone3;
      // A corner has chipped off, now and then.
      const chip = (roll >>> 8) % 11 === 0 && s.w === A;
      if (chip && s.w - 2 - s.u + s.h - 2 - s.v < 3) px[i] = K.stone2h;
      if (s.u === s.w >> 1 && s.v === s.h >> 1 && s.w === A) big.push([x, y]);
    }
  return big;
}

/** The pink and cream ribbon that runs round the Front's paving wherever it meets grass or a road. */
function ribbon(c) {
  const { w, h, sheet, hard } = c;
  const px = sheet.c;
  const inside = c.mask((m) => m !== M.grass && m !== M.road);
  const e = nearest(inside, w, h, 11);
  const worn = (a, b) => pick(a, b, 100, 520) < 7;
  for (let i = 0; i < px.length; i++) {
    if (hard[i] !== M.pave || e.dx[i] === 127) continue;
    const n = Math.floor(Math.sqrt(e.d2[i]));
    if (n > 8 || n < 1) continue;
    const x = i % w;
    const y = (i - x) / w;
    const flat = Math.abs(e.dy[i]) >= Math.abs(e.dx[i]);
    const a = flat ? x : y;
    if (c.keep.some((b) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3])) continue;
    if (n === 1 || n === 8) px[i] = K.stone2;
    else {
      const row = n < 5 ? 0 : 1;
      const col = Math.floor(a / 4);
      px[i] = worn(col, row + (flat ? y >> 5 : x >> 5) * 7) ? K.stone3 : (col + row) & 1 ? K.pinkP : K.white;
      if ((col + row) & 1 && pick(col, row, 9, 521) === 0) px[i] = K.pinkL;
    }
  }
}

/** On a few of the slabs somebody with a chisel has left a mark: hearts mostly, worn almost flat. */
const CARVED = [
  [".dd.dd.", "d..d..d", "d.....d", ".d...d.", "..d.d..", "...d..."],
  ["...dd.dd...", "..d..d..d.d", "..d.....ddd", "...d...ddd.", ".d..d.d....", "ddd..d....."],
  [".dd.dd.....", "d..d..d.d..", "d...dd.d.d.", ".d.d..d...d", "..dd......d", "....d....d.", ".....d..d..", "......dd..."],
  ["...d...", "...d...", "..dld..", "ddl.ldd", "..dld..", "...d...", "...d..."],
];
function carve(c, big) {
  const { sheet, hard, w, h } = c;
  for (const [x, y] of big) {
    if (pick(x, y, 11, 516) > 0) continue;
    const art = CARVED[pick(x, y, 9, 517) % CARVED.length];
    const X = x - (art[0].length >> 1) - 1;
    const Y = y - (art.length >> 1);
    const plain = (a, b) => a > 0 && b > 0 && a < w && b < h && hard[b * w + a] === M.pave && !c.still[b * w + a] && [K.cream, K.stone3].includes(sheet.at(a, b));
    if (![[X - 1, Y], [X + art[0].length, Y], [X - 1, Y + art.length - 1], [X + art[0].length, Y + art.length - 1], [x, y], [x, y + 20]].every(([a, b]) => plain(a, b))) continue;
    if (c.clear(X - 2, Y - 2, X + 13, Y + 10) && c.lawn[Math.max(0, Y - 6) * w + X + 4] < 0.1) sheet.stamp(X, Y, art, { d: K.stone2, l: K.white });
  }
}

/** The paving where a crossing lands: pink slabs with studs, so you can tell them with your feet. */
function landings(c) {
  for (const [x0, y0, x1, y1] of c.landings)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const u = x - x0;
        const v = y - y0;
        const rim = v === 0 || y === y1 - 1 || x === x1 - 1;
        const slab = v % 11 === 10;
        const stud = u % 4 > 1 && (v % 11) % 4 > 0 && (v % 11) % 4 < 3 && x < x1 - 1;
        c.sheet.put(x, y, rim || slab ? K.stone2 : stud ? ((v % 11) % 4 === 1 ? K.white : K.plum4) : K.pinkP);
      }
}

// ---- the ways to the fountain ----
const fountain = (c) => {
  const f = c.p.things.find((t) => t.name.startsWith("fountain"));
  return f ? { cx: f.tx * 16 + f.w * 8, cy: f.ty * 16 + f.h * 8 + 2, rx: f.w * 8 + 42, ry: f.h * 8 + 32 } : null;
};
const SHELL = ["..PwP..", "PwPwPwP", "PwPwPwP", "PwPwPwP", ".PwPwP.", "..PPP..", "..ppp.."];
const WIDE = 9; // half a way's width

/** From the mosaic to the crossing in the west, to the pier in the south and to the avenue in the east. */
function ways(c) {
  const f = fountain(c);
  if (!f) return;
  const { p } = c;
  const paved = (x, y) => p.real(x >> 4, y >> 4) && p.ground(x >> 4, y >> 4) === M.pave;
  const west = c.landings.filter((b) => b[0] < f.cx && b[3] < f.cy).sort((a, b) => b[3] - a[3])[0];
  if (west) {
    const y = (west[1] + west[3]) / 2;
    ribbonAlong(c, [west[2] - 1, y], [f.cx - f.rx - 4, y - 2], [f.cx - f.rx * 0.74, f.cy - f.ry * 0.66]);
  }
  let x = f.cx + f.rx;
  while (paved(x, f.cy)) x += 16;
  const avenue = Math.floor(x / 16) * 16 - 24; // the middle of the avenue on the far side of the square
  if (avenue > f.cx + f.rx + 32) {
    ribbonAlong(c, [f.cx + f.rx - 1, f.cy + 6], [(f.cx + f.rx + avenue) / 2, f.cy + 6], [avenue - 18, f.cy + 6]);
    wheel(c, avenue, f.cy + 6, [{ to: 5, n: 1, tones: [K.pinkL] }, { to: 11, n: 10, tones: [K.white, K.pinkP] }, { to: 18, n: 20, tones: [K.cream, K.stone3] }], { flat: 1.16, joint: K.stone2 });
  }
  let y = f.cy + f.ry;
  while (paved(f.cx, y)) y++;
  if (y - f.cy - f.ry > 4) ribbonAlong(c, [f.cx, f.cy + f.ry - 1], [f.cx, y - 6], [f.cx, y]);
}

/** A ribbon along a curve from `a` to `z` that leaves `a` towards `m`: pink check, a band of cream with shells, pink check. */
function ribbonAlong(c, a, m, z) {
  const { sheet, w, hard } = c;
  const at = (t, k) => (1 - t) * (1 - t) * a[k] + 2 * t * (1 - t) * m[k] + t * t * z[k];
  // The curve as a string of points, each with how far along it lies and which way the curve runs there.
  const line = [];
  let [x0, y0] = a;
  let far = 0;
  for (let i = 1; i <= 160; i++) {
    const [x, y] = [at(i / 160, 0), at(i / 160, 1)];
    const long = Math.sqrt((x - x0) * (x - x0) + (y - y0) * (y - y0)) || 0.001;
    line.push({ x: (x + x0) / 2, y: (y + y0) / 2, far: far + long / 2, dx: (x - x0) / long, dy: (y - y0) / long });
    far += long;
    [x0, y0] = [x, y];
  }
  const span = (k) => [Math.floor(Math.min(...line.map((q) => q[k])) - WIDE - 1), Math.ceil(Math.max(...line.map((q) => q[k])) + WIDE + 1)];
  const [left, right] = span("x");
  const [top, low] = span("y");
  for (let y = top; y <= low; y++)
    for (let x = left; x <= right; x++) {
      if (hard[y * w + x] !== M.pave) continue;
      let [near, d2] = [null, 1e9];
      for (const q of line) {
        const d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y);
        if (d < d2) [near, d2] = [q, d];
      }
      const [ox, oy] = [x - near.x, y - near.y];
      const along = near.far + ox * near.dx + oy * near.dy;
      const off = oy * near.dx - ox * near.dy;
      const out = Math.round(Math.abs(off));
      if (out > WIDE || along < 0 || along > far) continue;
      const square = (Math.floor(along / 4) + (off > 0 ? 1 : 0)) & 1;
      sheet.put(x, y, out === WIDE || out === 5 ? K.stone2 : out > 5 ? (square ? K.pinkP : K.white) : K.cream);
      c.still[y * w + x] = 1;
    }
  const n = Math.max(1, Math.round(far / 28));
  for (let k = 0; k < n; k++) {
    const q = line[Math.floor(((k + 0.5) / n) * line.length)];
    sheet.stamp(Math.round(q.x) - 3, Math.round(q.y) - 3, SHELL, { w: K.white, P: K.pinkL, p: K.plum4 });
  }
}

/** The soles of a pair of shoes seen from above, toes up. On tiptoe there are no heels. */
const SOLES = [".ddd..ddd..", "ddddd.ddddd", "ddddd.ddddd", "dddd...dddd", ".ddd...ddd.", "...........", ".ddd...ddd.", ".ddd...ddd."];
const [FLOOR, DEPTH] = [98, 40];
/**
 * A dance floor let into the square behind the fountain, with the first three steps two people take: a long way apart,
 * nearer, and then toe to toe, one of them on tiptoe.
 */
function danceFloor(c) {
  const f = fountain(c);
  if (!f) return;
  const { p, sheet } = c;
  const x0 = f.cx - FLOOR / 2;
  const y0 = f.cy - f.ry - DEPTH - 2;
  for (const y of [y0 - 4, y0 + DEPTH]) for (const x of [x0 - 6, x0 + FLOOR + 6]) if (c.tile(x, y) !== M.pave) return;
  if (p.things.some((t) => t.tx * 16 < x0 + FLOOR && (t.tx + t.w) * 16 > x0 && t.ty * 16 < y0 + DEPTH && (t.ty + t.h) * 16 > y0)) return;
  for (let y = 0; y < DEPTH; y++)
    for (let x = 0; x < FLOOR; x++) {
      const [ex, ey] = [Math.min(x, FLOOR - 1 - x), Math.min(y, DEPTH - 1 - y)];
      const deep = Math.min(ex, ey, ex + ey - 4);
      if (deep < 0) continue;
      const check = ((x >> 2) + (y >> 2)) & 1;
      sheet.put(x0 + x, y0 + y, deep === 0 || deep === 4 ? K.stone2 : deep < 4 ? (check ? K.pinkP : K.white) : K.cream);
      c.still[(y0 + y) * c.w + x0 + x] = 1;
    }
  const pair = (x, y, art, colour) => sheet.stamp(x0 + x, y0 + y, art, { d: colour });
  const down = [...SOLES].reverse();
  [[12, 6, 26], [39, 8, 23]].forEach(([x, hers, his]) => {
    pair(x, hers, down, K.lilac);
    pair(x, his, SOLES, K.pinkL);
  });
  pair(68, 12, down, K.lilac);
  pair(68, 21, SOLES.slice(0, 5), K.pinkL);
  sheet.stamp(x0 + 83, y0 + 17, [".p.p.", "ppppp", "ppppp", ".ppp.", "..p.."], { p: K.pink });
  // A dotted line leads from one to the next.
  for (const y of [13, 27]) for (const x of [26, 30, 34, 54, 58, 62]) sheet.rect(x0 + x, y0 + y + (y < 20 ? x >> 5 : -(x >> 5)), 2, 1, K.stone2);
}

/** Underfoot round the fountain: a pavement mosaic of rolling waves inside a pink ribbon, four hearts set in it. */
function mosaic(c) {
  const { sheet } = c;
  const f = fountain(c);
  if (!f) return;
  const { cx, cy, rx, ry } = f;
  const [WAVES, RAYS, HUB] = [20, 32, 17]; // every fifth wave makes room for a heart
  // The ring is seen at a slant: distances are measured from the middle of a pixel as if the circle lay flat.
  const flat = (y) => ((y + 0.5) * rx) / ry;
  const far = (x, y) => Math.sqrt((x + 0.5) * (x + 0.5) + flat(y) * flat(y));
  /** The last pixels inside a circle: a line one pixel wide with no corners in it. */
  const line = (x, y, r) => far(x, y) <= r && (far(x - 1, y) > r || far(x + 1, y) > r || far(x, y - 1) > r || far(x, y + 1) > r);
  const ray = (x, y) => Math.floor((angle(x + 0.5, flat(y)) * RAYS) / 360);
  for (let y = -ry; y < ry; y++)
    for (let x = -rx; x < rx; x++) {
      const X = cx + x;
      const Y = cy + y;
      const r = far(x, y);
      if (r > rx || c.tile(X, Y) !== M.pave) continue;
      const deep = rx - r;
      const a = angle(x + 0.5, flat(y));
      let k;
      if ([rx, rx - 8, rx - 24, HUB].some((at) => line(x, y, at))) k = K.stone1;
      else if (deep < 8) k = (Math.floor((a * 80) / 360) + (deep < 4.4 ? 0 : 1)) & 1 ? K.pinkL : K.white;
      else if (deep < 24) {
        // Rolling waves: each a curl that climbs from left to right and falls over.
        const n = Math.floor((a * WAVES) / 360 + 0.5);
        const t = (a * WAVES) / 360 + 0.5 - n;
        const v = (deep - 8) / 16; // 0 at the outer line, 1 at the inner
        const crest = t < 0.62 ? (t / 0.62) * (t / 0.62) * 0.78 : 0.78 * (1 - (t - 0.62) / 0.38);
        const curl = (t - 0.6) * (t - 0.6) * 9 + (v - 0.62) * (v - 0.62) * 7;
        k = v < crest * 0.9 + 0.12 ? (v > crest * 0.9 - 0.06 ? K.sea4 : K.sea3) : K.cream;
        if (curl < 0.17) k = curl < 0.035 ? K.sea4 : K.sea3;
        if (n % 5 === 0) k = K.cream;
      } else if (r > HUB) {
        const n = ray(x, y);
        const seam = n !== (Math.abs(x + 0.5) > Math.abs(y + 0.5) ? ray(x, y - 1) : ray(x - 1, y));
        k = seam ? K.stone2 : n & 1 ? K.cream : K.stone3;
      } else k = K.cream;
      sheet.put(X, Y, k);
      c.still[Y * c.w + X] = 1;
    }
  // A heart in a medallion at each point of the compass (at the corners stand the lamps and the benches), as deep as the
  // band of waves, so that its rim and the two lines are one.
  const LEG = { p: K.pink, P: K.pinkL, d: K.berry };
  const EVEN = [".pp..pp.", "pPPppppp", "pPpppppp", "pppppppd", ".pppppd.", "..pppd..", "...pd..."];
  const ODD = [".pp.pp.", "pPPpppp", "pPppppp", "ppppppd", ".ppppd.", "..ppd..", "...d..."];
  const medal = (x0, y0, mw, mh, art) => {
    const oval = (x, y) => ((x + 0.5 - mw / 2) * (x + 0.5 - mw / 2)) / (mw * mw) + ((y + 0.5 - mh / 2) * (y + 0.5 - mh / 2)) / (mh * mh) <= 0.25;
    for (let y = 0; y < mh; y++)
      for (let x = 0; x < mw; x++) if (oval(x, y)) sheet.put(cx + x0 + x, cy + y0 + y, oval(x - 1, y) && oval(x + 1, y) && oval(x, y - 1) && oval(x, y + 1) ? K.cream : K.stone1);
    sheet.stamp(cx + x0 + ((mw - art[0].length) >> 1), cy + y0 + ((mh - art.length + 1) >> 1), art, LEG);
  };
  const first = (at, r) => {
    let i = -rx;
    while (at(i) > r) i++;
    return i;
  };
  const [top, low] = [rx - 8, rx - 24].map((r) => first((y) => far(0, y), r));
  const [left, right] = [rx - 8, rx - 24].map((r) => first((x) => far(x, 0), r));
  const [deepY, deepX] = [low - top + 1, right - left + 1];
  medal(-8, top, 16, deepY, EVEN);
  medal(-8, -top - deepY, 16, deepY, EVEN);
  medal(left, -7, deepX, 14, ODD);
  medal(-left - deepX, -7, deepX, 14, ODD);
  const BIG = ["..ppp....ppp..", ".pPPpp..ppppp.", "pPPppppppppppp", "pPpppppppppppd", "ppppppppppppdd", ".ppppppppppdd.", "..ppppppppdd..", "...ppppppdd...", "....ppppdd....", ".....ppdd.....", "......dd......"];
  sheet.stamp(cx - 7, cy - 5, BIG, LEG);
}
