/**
 * Gardenside's paths: sandy gravel, raked. The gardener's rake has left long grooves down every walk, and feet have worn
 * a paler line from door to door that the rake never quite gets back; a cart has left two ruts either side of the
 * avenue's beds, and pebbles gather where nobody walks. Against the lawn a walk has a kerb and a row of edging stones,
 * and under the trees it has what they drop. Two places have a picture laid in pebbles: the town's flower where the
 * ways cross and two swans below the jetty; and in front of the Ballroom the rake has gone round and round, as a skirt
 * does in a waltz.
 */
import { K, cut, dice, nearest, pick, scatter } from "./paint.mjs";
import { wheel } from "./inlays.mjs";
import { M, shadeOf } from "./plan.mjs";

export function paintGravel(c) {
  const { w, sheet, hard } = c;
  const px = sheet.c;
  const path = new Uint8Array(w * c.h);
  for (let i = 0; i < path.length; i++) if (hard[i] === M.path && !c.grass[i]) path[i] = 1;
  const edge = nearest(path, w, c.h, 12);
  const tread = trodden(c);
  for (let i = 0; i < path.length; i++) if (hard[i] === M.path) px[i] = tread[i] + c.fine[i] * 0.1 > 0.6 ? K.stone3 : K.stone2h;
  const swirls = swirled(c, path);
  raked(c, path, edge, tread, swirls);
  ruts(c, path);
  edging(c, path, edge);
  litter(c, path);
  pebbles(c, path, edge);
  pictures(c);
}

/**
 * The rake's grooves: one every four pixels along the walk, in long strokes that wander a pixel now and then and stop
 * where feet have scuffed them out. Where a walk runs up and down they run up and down with it.
 */
function raked(c, path, edge, tread, swirls) {
  const { p, w, h, sheet } = c;
  const upright = new Uint8Array(p.cols * p.rows);
  for (const s of p.strips(M.path, 3)) if (!s.across) for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) upright[y * p.cols + x] = 1;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!path[i] || tread[i] > 0.3 || swirls[i] || (edge.dx[i] !== 127 && edge.d2[i] < 49)) continue;
      const up = upright[(y >> 4) * p.cols + (x >> 4)];
      const [along, across] = up ? [y, x] : [x, y];
      const stroke = cut(along, 38, 18, up ? 548 : 547, across >> 2);
      if (along - stroke.from > stroke.len * 0.74) continue; // a gap between two strokes
      const wobble = pick(stroke.i, across >> 2, 4, 549) === 0 ? 1 : 0;
      // The groove, and the ridge the rake pushed up beside it on the side the light comes from.
      const row = (across + wobble) % 4;
      if (row === 0) sheet.put(x, y, K.stone2);
      else if (row === 3 && along - stroke.from > 1) sheet.put(x, y, K.stone3);
    }
}

/**
 * Against the lawn: a kerb a pixel wide in the stone's own shade, and inside it a row of edging stones laid end to end,
 * each lit on the side the light comes from.
 */
function edging(c, path, edge) {
  const { w, h, sheet } = c;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!path[i] || edge.dx[i] === 127) continue;
      const [dx, dy] = [edge.dx[i], edge.dy[i]];
      const d = Math.round(Math.sqrt(edge.d2[i]));
      if (d > 5) continue;
      const o = (y + dy) * w + x + dx;
      if (!c.grass[o] || c.tile(x + dx, y + dy) === M.lake) continue;
      const flat = Math.abs(dy) >= Math.abs(dx);
      // Which of the stone's rows is lit: the one nearest the light (top or left).
      const lit = flat ? (dy < 0 ? 2 : 4) : dx < 0 ? 2 : 4;
      const dark = 6 - lit;
      if (d === 1) sheet.put(x, y, K.stone1h);
      else if (d <= 4) {
        const along = flat ? x : y;
        const stone = cut(along, 6, 2, 551, flat ? (y + dy) >> 3 : (x + dx) >> 3);
        sheet.put(x, y, along === stone.from ? K.stone1h : d === lit ? K.stone3 : d === dark ? K.stone2 : K.stone2h);
      } else if (flat && dy < 0) sheet.put(x, y, K.stone2); // the stones' own shade on the gravel below them
    }
}

/** What the trees drop on a walk: leaves, green and gone gold, in a loose drift under each crown. */
function litter(c, path) {
  const { p, w, sheet } = c;
  const lies = (x, y) => x > 0 && y > 0 && x < w - 2 && y < c.h - 2 && path[y * w + x] && path[y * w + x + 1] && sheet.at(x, y) !== K.stone1h;
  const LEAVES = [["gG"], ["g", "G"], ["Gg"], [".y", "h."], ["yh"], ["o."]];
  for (const t of p.standing) {
    const reach = shadeOf(t.name);
    if (!reach || t.name === "tree.blossom" || reach[0] < 12) continue;
    const roll = dice(t.tx, t.ty, 552);
    const [cx, cy] = [t.tx * 16 + 8, t.ty * 16 + 10];
    const fell = [];
    for (let k = 0; k < 26; k++) {
      const x = cx + Math.round((roll() + roll() - 1) * reach[0] * 1.3);
      const y = cy + Math.round((roll() + roll() - 1) * reach[1] * 1.2);
      if (!lies(x, y) || !lies(x, y + 1) || fell.some(([a, b]) => Math.abs(a - x) < 4 && Math.abs(b - y) < 3)) continue;
      fell.push([x, y]);
      sheet.stamp(x, y, LEAVES[Math.floor(roll() * LEAVES.length)], { g: K.leaf3, G: K.leaf2, y: K.honey, h: K.s4, o: K.olive2 }, roll() < 0.5);
    }
  }
}

/**
 * In front of the Ballroom the gardener rakes the gravel round and round, in rings that lean like a floor seen from the
 * door: as if somebody had just spun there. Returns where they lie, so the straight grooves keep out.
 */
function swirled(c, path) {
  const { p, w, h, sheet } = c;
  const out = new Uint8Array(w * h);
  const hall = p.doors.find((d) => d.key === "ballroom_lesson" && d.m === M.path);
  if (!hall) return out;
  const [cx, cy, rx, ry] = [hall.x + 1, hall.y + 29, 32, 14];
  const RINGS = 4;
  const ring = (x, y) => {
    const u = (x + 0.5 - cx) / rx;
    const v = (y + 0.5 - cy) / ry;
    return Math.floor(Math.sqrt(u * u + v * v) * RINGS);
  };
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
    for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || !path[y * w + x]) continue;
      const k = ring(x, y);
      if (k >= RINGS) continue;
      out[y * w + x] = 1;
      // Each ring's groove is the last pixel inside it; the pixel above or left of a groove is the ridge, in the light.
      const groove = k > 0 && (ring(x + 1, y) > k || ring(x - 1, y) > k || ring(x, y + 1) > k || ring(x, y - 1) > k);
      const ridge = !groove && (ring(x, y + 1) > k || ring(x + 1, y) > k) && y < cy;
      if (groove || (k === RINGS - 1 && ring(x, y + 1) >= RINGS)) sheet.put(x, y, K.stone2);
      else if (ridge) sheet.put(x, y, K.stone3);
    }
  return out;
}

/** How much each spot is walked on: 1 in the middle of the line feet take, 0 off it. */
function trodden(c) {
  const { p, w, h, slow } = c;
  const out = new Float32Array(w * h);
  const step = (x, y, half, along) => {
    for (let k = -half; k <= half; k++) {
      const i = along ? Math.round(y + k) * w + Math.round(x) : Math.round(y) * w + Math.round(x + k);
      if (i >= 0 && i < out.length) out[i] = Math.max(out[i], 1 - Math.abs(k) / half);
    }
  };
  for (const s of p.strips(M.path, 8)) {
    if (!s.across || s.y1 - s.y0 < 2) continue;
    const mid = (s.y0 + s.y1 + 1) * 8;
    const line = (x) => mid + 2 + slow[Math.round(mid) * w + Math.max(0, Math.min(w - 1, Math.round(x)))] * 9;
    for (let x = s.x0 * 16; x < (s.x1 + 1) * 16; x++) step(x, line(x), 9, true);
    // From each door two ways curve off to join it, one to either side.
    for (const d of p.doors) {
      if (d.y !== s.y0 * 16 || d.x < s.x0 * 16 || d.x > s.x1 * 16 + 16) continue;
      for (const side of [-1, 1]) {
        const reach = 30 + dice(d.x, d.y, 542 + side)() * 22;
        for (let t = 0; t <= 60; t++) {
          const x = d.x + side * reach * (t / 60) * (t / 60);
          step(x, d.y + (line(x) - d.y) * (t / 60), 7, false);
        }
      }
    }
  }
  return out;
}

/** The avenue's two ruts, one either side of the beds down its middle: long strokes of shade that thin out at both ends. */
function ruts(c, path) {
  const { p, w, sheet, slow } = c;
  for (let tx = 1; tx < p.cols - 1; tx++) {
    let beds = 0;
    for (let ty = 0; ty < p.rows; ty++) if (c.slim(tx, ty) && p.ground(tx - 1, ty) === M.path && p.ground(tx + 1, ty) === M.path) beds++;
    if (beds < 5) continue;
    for (const x0 of [tx * 16 - 11, tx * 16 + 24])
      for (let y = 0; y < c.h; y++) {
        const run = cut(y, 58, 22, 544, x0);
        const end = Math.min(y - run.from, run.from + run.len * 0.72 - y);
        if (end < 0) continue;
        const x = x0 + Math.round(slow[y * w + x0] * 3);
        for (let u = 0; u < (end < 4 ? 1 : 3); u++) if (path[y * w + x + u]) sheet.put(x + u, y, K.stone2);
      }
  }
}

/** Loose stones lie together, half a dozen at a time, where the gravel is in the shade. */
function pebbles(c, path, edge) {
  const { w, h, sheet } = c;
  const ok = (x, y) => x > 0 && y > 0 && x < w - 3 && y < h - 3 && path[y * w + x] === 1 && path[(y + 1) * w + x + 2] === 1;
  const ART = [["ab", "bd"], [".ab", "abd"], ["aab", ".bd"], ["ab"]];
  scatter(0, 0, w, h, 46, 24, 543, (cx, cy, roll) => {
    if (!ok(cx, cy) || edge.dx[cy * w + cx] === 127 || roll() > 0.75) return;
    const n = 5 + Math.floor(roll() * 4);
    const at = [];
    for (let k = 0; k < n * 2 && at.length < n; k++) {
      const x = cx + Math.round((roll() + roll() - 1) * 13);
      const y = cy + Math.round((roll() + roll() - 1) * 6);
      if (!ok(x, y) || at.some(([a, b]) => Math.abs(a - x) < 4 && Math.abs(b - y) < 3)) continue;
      at.push([x, y]);
      sheet.stamp(x, y, ART[Math.floor(roll() * ART.length)], { a: K.cream, b: K.stone2, d: K.stone1 }, roll() < 0.5);
    }
  });
}

// ---- pictures in pebbles ----
/** Two swans, breast to breast, whose necks make a heart. The right one is the left one's mirror image. */
const SWAN = [
  "........www.....",
  ".......wwwww....",
  "......wwc.www...",
  "......ww...wwwo.",
  "......ww...wwoo.",
  "......ww........",
  "......wwc.......",
  ".......wwc......",
  "........wwc.....",
  ".........wwc....",
  "..ww.....wwwc...",
  ".wwwwwwwwwwwwc..",
  "wwwwwwwwwwwwwww.",
  "cwwwssssswwwwwww",
  ".cwwwwwwsssswwww",
  "..ccwwwwwwwwwwc.",
  "....cccccccccc..",
];
function pictures(c) {
  const { p, sheet } = c;
  const isPath = (tx, ty) => p.real(tx, ty) && p.ground(tx, ty) === M.path;
  const can = (x, y) => c.tile(x, y) === M.path && !c.grass[y * c.w + x];
  for (const s of p.strips(M.path, 8)) {
    if (!s.across || s.y1 - s.y0 < 2) continue;
    const cy = (s.y0 + s.y1 + 1) * 8;
    // Where the avenue with its beds crosses the first of the lanes.
    for (let tx = s.x0 + 1; tx < s.x1; tx++)
      if (c.slim(tx, s.y0 - 2) && isPath(tx - 1, s.y0 - 2) && isPath(tx + 1, s.y0 - 2) && s.y0 < p.rows / 3) flower(c, tx * 16 + 8, cy, can);
    // Where a jetty comes down to it.
    for (let tx = s.x0; tx <= s.x1; tx++) {
      if (p.ground(tx, s.y0 - 1) !== M.board || p.ground(tx - 1, s.y0 - 1) === M.board) continue;
      let x1 = tx;
      while (p.ground(x1 + 1, s.y0 - 1) === M.board) x1++;
      const cx = (tx + x1 + 1) * 8;
      wheel(c, cx, cy, [{ to: 22, n: 1, tones: [K.sea3] }, { to: 26.5, n: 34, tones: [K.cream, K.stone3, K.cream, K.sea2] }], { can, flat: 1.22, rim: K.stone1h, joint: K.stone1h });
      for (const [x, y, n] of [[-19, 2, 5], [-15, -6, 5], [9, -8, 6], [13, 1, 6], [-4, -13, 8], [-3, 13, 7]]) sheet.rect(cx + x, cy + y, n, 1, K.sea4);
      for (const right of [0, 1]) sheet.stamp(cx + (right ? 0 : -16), cy - 9, SWAN, { w: K.white, c: K.stone3, s: K.stone2, o: K.orange }, right === 1);
      sheet.stamp(cx - 3, cy - 2, [".pp.pp", "pPPppp", "pppppp", ".pppp.", "..pp.."], { p: K.pink, P: K.pinkP });
    }
  }
}

/** Heartsease, the flower the town is called after: two violet petals over two lilac ones and a pale one, a yellow eye. */
function flower(c, cx, cy, can) {
  wheel(c, cx, cy, [{ to: 18, n: 1, tones: [K.stone3] }, { to: 22.5, n: 28, tones: [K.lilacP, K.cream, K.lilac, K.cream] }], { can, flat: 1.12, rim: K.stone1h, joint: K.stone1h });
  const PETALS = [[-5.5, -5.5, 6.2, 5.6, K.violet, K.lilac], [5.5, -5.5, 6.2, 5.6, K.violet, K.lilac], [-7.6, 2, 5.6, 4.8, K.lilac, K.lilacP], [7.6, 2, 5.6, 4.8, K.lilac, K.lilacP], [0, 6.6, 6.8, 5.8, K.lilacP, K.white]];
  for (const [ox, oy, rx, ry, face, lit] of PETALS)
    for (let y = -8; y <= 8; y++)
      for (let x = -8; x <= 8; x++) {
        const d = ((x + 0.5) * (x + 0.5)) / (rx * rx) + ((y + 0.5) * (y + 0.5)) / (ry * ry);
        if (d >= 1) continue;
        c.sheet.put(cx + Math.round(ox) + x, cy + Math.round(oy) + y, d > 0.74 ? K.plum3 : (x + 2) * (x + 2) + (y + 2) * (y + 2) < 5 ? lit : face);
      }
  c.sheet.stamp(cx - 6, cy - 2, ["v..yyyy..v", ".vvyoohvv.", "..vyhhhv..", ".v..hh..v.", "...v..v...", "...v..v..."], { v: K.plum2, y: K.yellow, o: K.sand3, h: K.honey });
}
