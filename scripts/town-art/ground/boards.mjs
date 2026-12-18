/**
 * Boards: the Docks' quays, the pier and the jetties. Planks lie across the way you walk, and nearly all of them are one
 * timber: a deck that changes colour plank by plank is a barcode. What breaks it is what happens to a deck: a beam over
 * it every few strides, four or five boards side by side where it was mended, shade along the sheds. What people have
 * painted, dropped and rolled across it is in wharf.mjs.
 *
 * Over water a deck ends at a beam on posts, with the dark under the boards below it. The sea's own tiles stay empty (the
 * game moves the water there), so all of that is painted on the deck's last tiles.
 */
import { DOWN, K, cut, hash, nearest, pick } from "./paint.mjs";
import { M, Z, isLamp } from "./plan.mjs";
import { openSea } from "./sea.mjs";
import { trade } from "./wharf.mjs";

const TIMBER = { face: K.s5, seam: K.s4h, end: K.s4, lit: K.s5h, nail: K.s3 };
const DARK = { face: K.s4h, seam: K.s4, end: K.s4, lit: K.s5, nail: K.s3 };
const FRESH = { face: K.s5h, seam: K.s5, end: K.s4, lit: K.s7, nail: K.s3 };
const SILVER = { face: K.stone2, seam: K.stone1h, end: K.stone1h, lit: K.stone2h, nail: K.stone1 };
/** A beam laid over the planks, from its lit side to its dark one. */
const BEAM = [K.s4, K.s7, K.s5, K.s5, K.s4, K.s3];

export function paintBoards(c) {
  const d = (c.decks = decks(c));
  planks(c, d);
  joists(c, d);
  landEdges(c, d);
  fronts(c, d);
  sides(c, d);
  for (const t of d.lamps) bracket(c, d, t);
  trade(c, d);
}

/** Which tiles are deck, and which way their planks lie: across the longer way out of each. */
function decks(c) {
  const { p } = c;
  const { cols, rows } = p;
  const open = (tx, ty) => p.real(tx, ty) && p.letter(tx, ty) === "~";
  // A lamp beside the pier stands on a bracket of its own, out over the water.
  const lamps = p.standing.filter((t) => isLamp(t.name) && t.m === M.board && open(t.tx, t.ty + 1) && (open(t.tx - 1, t.ty) || open(t.tx + 1, t.ty)));
  const is = (tx, ty) => p.real(tx, ty) && p.mat[ty * cols + tx] === M.board && !lamps.some((t) => t.tx === tx && t.ty === ty);
  const sea = (tx, ty) => open(tx, ty) || lamps.some((t) => t.tx === tx && t.ty === ty);
  const lake = (tx, ty) => p.real(tx, ty) && p.mat[ty * cols + tx] === M.lake;
  const upright = new Uint8Array(cols * rows);
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      if (!is(tx, ty)) continue;
      let [x0, x1, y0, y1] = [tx, tx, ty, ty];
      while (is(x0 - 1, ty)) x0--;
      while (is(x1 + 1, ty)) x1++;
      while (is(tx, y0 - 1)) y0--;
      while (is(tx, y1 + 1)) y1++;
      upright[ty * cols + tx] = x1 - x0 >= y1 - y0 ? 1 : 0;
    }
  const up = (tx, ty) => upright[ty * cols + tx];
  /** The harbour's boards have been out in all weathers; the pier's and the park's are kept oiled. */
  const old = (tx, ty) => p.zoneAt(tx, ty) === Z.docks;
  return { is, sea, lake, up, old, lamps };
}

/** Where a deck's beams lie across it: every three to five tiles down a jetty, every four along a quay. */
const beamAt = (a, up, line) => (up ? cut(a, 70, 18, 606, line) : cut(a, 58, 14, 609, line));

function planks(c, d) {
  const { p, w, sheet, hard } = c;
  const px = sheet.c;
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      // Boards run a little way in under the fronts beside them: there they follow the deck they belong to.
      const [X, Y] = d.is(tx, ty) ? [tx, ty] : ([[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => [tx + dx, ty + dy]).find(([a, b]) => d.is(a, b)) ?? [tx, ty]);
      const up = d.is(X, Y) ? d.up(X, Y) : 1;
      const old = d.old(X, Y);
      let line = up ? Y : X; // where this deck begins, across its planks
      while (up ? d.is(X, line - 1) && d.up(X, line - 1) : d.is(line - 1, Y) && !d.up(line - 1, Y)) line--;
      const beams = old || !up;
      for (let y = ty * 16; y < ty * 16 + 16; y++)
        for (let x = tx * 16; x < tx * 16 + 16; x++) {
          const i = y * w + x;
          if (hard[i] !== M.board) continue;
          const a = up ? x : y; // across the planks
          const b = up ? y : x; // along them
          const beam = beams ? a - beamAt(a, up, line).from : 99;
          if (beam < BEAM.length - (up ? 0 : 1)) {
            const bolt = beam === 2 && (b - line * 16) % 18 === 6;
            px[i] = bolt ? K.s2 : BEAM[up ? beam : beam === 4 ? 5 : beam];
            continue;
          }
          const plank = cut(a, 8, 2, 600, up);
          // Mended: a few boards side by side, all cut off at the same joist.
          const job = cut(a, 92, 34, 607, line * 2 + up);
          const middle = job.from + 22 + pick(job.i, line, 36, 610);
          const part = up ? pick(job.i, line, 3, 613) : 0;
          const rel = b - line * 16;
          const mended = pick(job.i, line, 10, 612) < (old ? 7 : 5) && Math.abs(plank.from + plank.len / 2 - middle) < 13 + pick(job.i, line, 8, 611) && (part === 0 || (part === 1 ? rel < 25 : rel >= 25));
          const bb = b + (hash(plank.i, up, 601) & 63);
          const seg = cut(bb, 56, 18, 602, plank.i);
          const end = mended && part ? rel === 25 || rel === 24 : bb === seg.from;
          const nail = mended && part ? rel === 22 || rel === 27 : bb === seg.from + 2;
          const T = mended ? (old ? SILVER : FRESH) : pick(plank.i, seg.i, 9, 603 + up) === 0 ? DARK : TIMBER;
          const u = a - plank.from;
          // Feet have polished the middle of the way; the rest of the grain hardly shows.
          const streak = cut(bb, 17, 8, 604, plank.i);
          const what = pick(streak.i, plank.i, 24, 605);
          let k = T.face;
          if (u === 0) k = T.seam;
          else if (end && u) k = T.end;
          else if (nail && (u === 2 || u === plank.len - 1) && plank.len > 5) k = T.nail;
          else if (u === 1 && what < 4) k = T.lit;
          else if (u === 4 && what === 7 && bb - streak.from < 6) k = T.seam;
          px[i] = k;
        }
      // What stands at the back of the quay keeps the sun off its first boards.
      const wall = up && ty > 0 && (p.letter(tx, ty - 1) === "B" || /^(shed|container)/.test(p.thing(tx, ty - 1)?.name ?? "")) && !/^(shed|container)/.test(p.thing(tx, ty)?.name ?? "") && p.letter(tx, ty) !== "B";
      if (wall && d.is(tx, ty)) for (let x = tx * 16; x < tx * 16 + 16; x++) for (let v = 0; v < 5 + Math.round(c.slow[ty * 16 * w + x] * 1.4); v++) c.shade(x, ty * 16 + v);
    }
}

/** Where planks that lie one way meet planks that lie the other there is a joist under the join. */
function joists(c, d) {
  const { p, w, sheet } = c;
  const px = sheet.c;
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (!d.is(tx, ty)) continue;
      if (d.is(tx, ty + 1) && d.up(tx, ty + 1) !== d.up(tx, ty))
        for (let x = tx * 16; x < tx * 16 + 16; x++) [K.s4, K.s7, K.s5, K.s3].forEach((k, v) => (px[(ty * 16 + 14 + v) * w + x] = k));
      if (d.is(tx + 1, ty) && d.up(tx + 1, ty) !== d.up(tx, ty))
        for (let y = ty * 16; y < ty * 16 + 16; y++) [K.s4, K.s7, K.s5, K.s3].forEach((k, v) => (px[y * w + tx * 16 + 14 + v] = k));
    }
}

/** Where boards stop on grass or paving: a low beam, its face to the south. */
function landEdges(c, d) {
  const { p, w, h, sheet } = c;
  const px = sheet.c;
  const inside = c.mask((m, tx, ty) => d.is(tx, ty));
  const e = nearest(inside, w, h, 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!inside[i] || e.dx[i] === 127) continue;
      const [dx, dy] = [e.dx[i], e.dy[i]];
      const flat = Math.abs(dy) >= Math.abs(dx);
      const n = Math.floor(Math.sqrt(e.d2[i]));
      const to = p.real((x + dx) >> 4, (y + dy) >> 4) ? p.ground((x + dx) >> 4, (y + dy) >> 4) : 0;
      if (to === M.grass && flat && dy > 0) {
        if (n <= 3) px[i] = n === 3 ? K.s7 : n === 2 ? K.s3 : K.s2;
      } else if ((to === M.pave || to === M.path) && n <= 4) px[i] = n === 1 ? K.s3 : n === 4 ? K.s4 : n === 2 ? K.s7 : K.s5;
    }
}

// ---- over the water ----
const FACE = 7; // the row of a deck's last tile where its front begins
/** A deck seen from the water: the lit edge of the beam, its face, the dark under the boards, the waterline. */
const FRONT = [K.s7, K.s5, K.s3, K.s2, K.s0, K.navy, K.navy, K.sea1];
const CORNER = [K.s5, K.s3, K.s2, K.s1, K.s0, K.navy, K.navy, K.sea1];

function fronts(c, d) {
  const { p, w, sheet } = c;
  const px = sheet.c;
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      const south = (x) => d.is(x, ty) && d.sea(x, ty + 1);
      if (!south(tx) || south(tx - 1)) continue;
      let x1 = tx;
      while (south(x1 + 1)) x1++;
      const Y = ty * 16;
      const [from, to] = [tx * 16, x1 * 16 + 16 - (d.sea(x1 + 1, ty) ? INSET : 0)];
      for (let x = from; x < to; x++) {
        const piece = cut(x, 46, 14, 627, ty);
        const row = x === piece.from ? CORNER : FRONT;
        row.forEach((k, v) => (px[(Y + FACE + v) * w + x] = k));
        // The last row belongs to the moving water: the shade on it is broken.
        const i = (Y + 15) * w + x;
        px[i] = c.fine[i] + c.rough[i] * 0.5 > 0.02 ? K.sea2 : K.sea1;
        if (c.fine[i - w] > 0.55) px[i - w] = K.sea1h;
      }
      // Its legs, a stride or so apart.
      for (let x = from + 9 + pick(tx, ty, 8, 625); x < to - 8; x += 19 + pick(x, ty, 14, 626)) leg(c, x, Y + FACE + 1);
    }
}
/** One leg: the light on its left, its foot in a ring of foam. */
function leg(c, x, y) {
  const { sheet } = c;
  for (let v = 0; y + v < ((y >> 4) + 1) * 16; v++) {
    const wet = v > 5;
    [K.s4, K.s3, K.s2, K.s1].forEach((k, u) => sheet.put(x + u, y + v, v === 0 ? [K.s5, K.s4, K.s3, K.s2][u] : wet ? DOWN[k] : k));
  }
  const foot = ((y >> 4) + 1) * 16 - 1;
  for (const u of [-2, -1, 4, 5]) sheet.put(x + u, foot, K.sea4);
  for (const u of [-1, 4]) sheet.put(x + u, foot - 1, K.sea3);
}

const INSET = 2; // a deck over the sea is this much narrower on its right, where its shade lies on the water
/** The beam along a deck's side, from the outside in. */
const SIDE = { west: [K.s2, K.s7, K.s5, K.s4], east: [K.s2, K.s3, K.s5, K.s7, K.s4], north: [K.s2, K.s7, K.s5, K.s4] };

/** The beams down both sides of every pier and jetty and along its far end, the posts on them and the ropes between. */
function sides(c, d) {
  const { p, sheet } = c;
  c.lee = []; // where a deck's shade falls: { x, y0, y1, atSea }, and settleDecks says on what
  const ends = (tx, ty) => d.is(tx, ty) && !d.is(tx, ty - 1) && (d.sea(tx, ty - 1) || d.lake(tx, ty - 1));
  const posts = [];
  for (const dx of [-1, 1])
    for (let tx = 0; tx < p.cols; tx++)
      for (let ty = 0; ty < p.rows; ty++) {
        const wet = (y) => d.is(tx, y) && (d.sea(tx + dx, y) || d.lake(tx + dx, y));
        const side = (y) => d.is(tx, y) && !d.is(tx + dx, y) && p.real(tx + dx, y) && ![M.pave, M.path].includes(p.ground(tx + dx, y));
        if (!side(ty) || side(ty - 1)) continue;
        let y1 = ty;
        while (side(y1 + 1)) y1++;
        const tiles = Array.from({ length: y1 - ty + 1 }, (_, k) => ty + k);
        const inset = dx > 0 && tiles.some((y) => d.sea(tx + 1, y)) ? INSET : 0;
        const low = d.sea(tx, y1 + 1) ? y1 * 16 + FACE : y1 * 16 + 16;
        const outer = dx < 0 ? tx * 16 : tx * 16 + 15 - inset;
        for (let y = ty * 16; y < low; y++) SIDE[dx < 0 ? "west" : "east"].forEach((k, u) => sheet.put(outer - dx * u, y, k));
        if (dx > 0 && tiles.some(wet)) c.lee.push({ x: outer + 1, y0: ty * 16, y1: y1 * 16 + 16, atSea: inset > 0 });
        const water = tiles.filter(wet);
        if (!water.length) {
          ty = y1;
          continue;
        }
        // Posts: at both corners, and between them where the beams lie or every other step or so.
        const x = dx < 0 ? outer : outer - 5;
        const at = [];
        const [top, foot] = [water[0] * 16, water[water.length - 1] * 16];
        if (ends(tx, water[0])) at.push(top);
        for (let y = top + 8; y < foot + 6; y++) {
          const beam = d.up(tx, y >> 4) ? (y - top) % 41 === 40 : y === beamAt(y, 0, across(d, tx, y >> 4)).from;
          if (beam && (!at.length || y - 3 - at[at.length - 1] > 18)) at.push(y - 3);
        }
        if (d.sea(tx, water[water.length - 1] + 1)) {
          while (at.length > 1 && foot + 1 - at[at.length - 1] < 20) at.pop();
          at.push(foot + 1);
        }
        at.forEach((y, k) => posts.push({ x, y, dx, next: at[k + 1], roped: !d.old(tx, y >> 4) && k % 3 < 2 && d.up(tx, y >> 4) }));
        ty = y1;
      }
  // The far end, all of one dark line.
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (!ends(tx, ty)) continue;
      const to = tx * 16 + 16 - (d.sea(tx + 1, ty) ? INSET : 0);
      for (let x = tx * 16; x < to; x++) SIDE.north.forEach((k, v) => v < 3 && sheet.put(x, ty * 16 + v, k));
    }
  for (const q of posts) if (q.roped && q.next) rope(c, q.x + (q.dx < 0 ? 2 : 3), q.y + 5, q.next + 1, -q.dx);
  posts.sort((a, b) => a.y - b.y);
  for (const { x, y } of posts) post(c, x, y);
}
/** The first column of the deck a tile belongs to: what its beams are counted from. */
function across(d, tx, ty) {
  while (d.is(tx - 1, ty) && !d.up(tx - 1, ty)) tx--;
  return tx;
}

/** A square post: the light flat on its top, its side below. */
const POST = [".WWWL.", "WWLLLM", "WLLLMM", "MMDDDd", "MDDDdd", "MDDDdd", "MDDDdb", ".dddb."];
function post(c, x, y) {
  for (let v = 4; v < 9; v++) c.shade(x + 6, y + v);
  c.sheet.stamp(x, y, POST, { W: K.s7, L: K.s5h, M: K.s4, D: K.s3, d: K.s2, b: K.s1 });
}
/** A rope from post to post, hanging in a little towards the deck. */
function rope(c, x, y0, y1, dir) {
  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / (y1 - y0);
    const X = x + dir * Math.round(8 * t * (1 - t));
    c.shade(X + 2, y + 1);
    c.sheet.put(X, y, (y >> 1) & 1 ? K.sand3 : K.s7);
    c.sheet.put(X + 1, y, (y >> 1) & 1 ? K.s4 : K.s3);
  }
}

/** A lamp out over the water: a small platform on two posts, held to the pier by its beam. */
function bracket(c, d, t) {
  const { sheet } = c;
  const [X, Y] = [t.tx * 16, t.ty * 16];
  const pier = d.is(t.tx + 1, t.ty) ? 1 : -1; // which side the pier is on
  for (let y = Y; y < Y + 16; y++) for (let x = X; x < X + 16; x++) sheet.put(x, y, openSea(x, y));
  const [x0, x1] = pier > 0 ? [X + 1, X + 16] : [X - INSET, X + 14];
  for (let x = x0; x < x1; x++) {
    const seam = (x - X) % 5 === 0;
    for (let v = 0; v < 7; v++) sheet.put(x, Y + 4 + v, v === 0 ? K.s7 : v === 6 ? K.s4 : seam ? K.s4h : K.s5);
    sheet.put(x, Y + 11, K.s3);
    sheet.put(x, Y + 12, K.s1);
    sheet.put(x, Y + 13, c.fine[(Y + 13) * c.w + x] > 0.2 ? K.sea1h : K.sea1);
  }
  for (let v = 4; v < 12; v++) sheet.put(pier > 0 ? x0 : x1 - 1, Y + v, pier > 0 ? K.s3 : K.s2);
  if (pier < 0) for (let v = 5; v < 13; v++) sheet.put(x1, Y + v, K.sea1);
  leg(c, X + 3, Y + 11);
  leg(c, X + 9, Y + 11);
}

/** Once the shore and the lake are there: what lies in the shade of each deck, to the right of it. */
export function settleDecks(c) {
  const { w, sheet, beach, water, lake } = c;
  const px = sheet.c;
  for (const { x, y0, y1, atSea } of c.lee)
    for (let y = y0; y < y1; y++) {
      if (atSea) {
        const beside = y * w + x + INSET; // the first pixel past the deck's own tile
        const sand = beach[beside] && !water[beside];
        const drifted = sand && beach[y * w + x - 1]; // the wind has buried the beam here
        for (let u = 0; u < INSET; u++) {
          const i = y * w + x + u;
          px[i] = drifted ? K.sand2 : sand ? (u ? K.sand1 : K.s4) : u && c.fine[i] + c.rough[i] * 0.5 > 0.1 ? K.sea2 : K.sea1;
        }
      } else
        for (let u = 0; u < 3; u++) {
          const i = y * w + x + u;
          if (lake?.[i] && y > y0 + u && (u < 2 || c.fine[i] < 0.2)) px[i] = px[i] === K.sea1 ? K.sea1 : DOWN[px[i]];
        }
    }
}
