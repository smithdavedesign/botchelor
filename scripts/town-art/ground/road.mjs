/**
 * The lilac roads of Neon Mile and the way across town: a stone kerb with a lit top, a face and a gutter, let down where
 * people cross; a pavement step in front of every door; dashes, zebra crossings, and where the avenues come through a
 * raised table of setts. What happens to a street after that is in street.mjs.
 */
import { DOWN, K, blur, cut, nearest, paving, pick, scatter } from "./paint.mjs";
import { offRoad } from "./coast.mjs";
import { M, Z, isLamp, shadeOf } from "./plan.mjs";
import { happenings, isFree } from "./street.mjs";
import { findTerraces, paintTerraces } from "./terrace.mjs";

/** The kerb's stones from the outside in, by which way the pavement lies: the light comes from the top left. */
const KERB = {
  n: [K.cream, K.stone3, K.stone2, K.stone1, K.road0],
  s: [K.stone2, K.stone3, K.cream, K.road0],
  w: [K.cream, K.stone3, K.stone1, K.road0],
  e: [K.stone2, K.stone3, K.cream, K.road0],
};
/** The kerb let down flat where people cross or a lane comes out. */
const LOW = {
  n: [K.stone3, K.stone2, K.stone1],
  s: [K.stone2, K.stone3, K.stone1],
  w: [K.stone3, K.stone2, K.road0],
  e: [K.stone2, K.stone3, K.road0],
};

export function paintRoad(c) {
  const { p, w, h, sheet, grass } = c;
  const px = sheet.c;
  const tiles = c.mask((m) => m === M.road);
  // A road that reaches the edge of the map runs on under the trees, where the grass has crept in over the end of it.
  const on = Uint8Array.from(tiles);
  const under = new Uint8Array(w * h);
  for (const r of p.roads) {
    if (!r.across) continue;
    for (const [tx, dir] of [[r.x0, -1], [r.x1, 1]]) {
      if (p.real(tx + dir, r.y0) && p.zoneAt(tx + dir, r.y0) !== Z.woods) continue;
      for (let y = r.y0 * 16; y < (r.y1 + 1) * 16; y++)
        for (let k = 0; k < 16; k++) {
          const x = dir < 0 ? tx * 16 - 1 - k : (tx + 1) * 16 + k;
          if (x < 0 || x >= w) continue;
          const i = y * w + x;
          on[i] = 1;
          if (k < 7 + c.rough[i] * 5 + c.fine[i] * 2.5) under[i] = 1;
        }
    }
  }
  const soft = blur(on, w, h, 5, 2);

  // ---- what stands up out of the road: the pavement in front of each door, the pads under street furniture ----
  const raised = new Uint8Array(w * h);
  const slab = (x0, y0, x1, y1, cutBy = 3) => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const ex = Math.min(x - x0, x1 - 1 - x);
        const ey = y1 - 1 - y;
        if (ex + ey < cutBy) continue;
        raised[y * w + x] = 1;
        grass[y * w + x] = 0;
      }
  };
  c.slabs = [];
  for (const d of p.doors) {
    if (d.m !== M.road) continue;
    const box = [d.bx + 1, d.y - 4, d.bx + d.w - 1, d.y + 7];
    slab(...box);
    c.slabs.push(box);
  }
  for (const t of p.standing) {
    if (t.m !== M.grass || p.ground(t.tx, t.ty + t.h) !== M.road || !"dL".includes(p.letter(t.tx, t.ty))) continue;
    // What grows stands in the verge itself: no pad under a hedge.
    if (/^(foodvan|billboard|picnic)/.test(t.name) || shadeOf(t.name)) continue;
    const y = (t.ty + t.h) * 16;
    const box = [t.tx * 16 + (isLamp(t.name) ? 2 : 0), y - 8, (t.tx + t.w) * 16 - (isLamp(t.name) ? 2 : 0), y + 1];
    slab(...box, 0);
    c.slabs.push(box);
  }

  const road = new Uint8Array(w * h);
  // Where it goes down into the sea it narrows between its kerbs to a slip, and the shore runs on past it (coast.mjs).
  for (let i = 0; i < road.length; i++) if (soft[i] > 0.5 && !raised[i] && !offRoad(c, i) && (tiles[i] || under[i] || (!on[i] && c.hard[i] === M.road))) road[i] = 1;
  c.road = road;
  const edge = nearest(road, w, h, 7);

  // ---- the surface ----
  for (let i = 0; i < road.length; i++) {
    if (road[i]) {
      px[i] = K.road1;
      grass[i] = 0;
    } else if (raised[i]) px[i] = K.stone2;
  }
  pavement(c, raised);
  const inRoad = (x, y, far = 0) => x >= 0 && y >= 0 && x < w && y < h && road[y * w + x] && (edge.dx[y * w + x] === 127 || edge.d2[y * w + x] > far * far);
  scatter(0, 0, w, h, 15, 12, 401, (x, y, roll) => {
    if (!inRoad(x, y, 5) || !inRoad(x + 3, y + 1, 5)) return;
    const r = roll();
    if (r < 0.3) sheet.stamp(x, y, roll() < 0.5 ? ["dd"] : ["d.", "dd"], { d: K.road0 });
    else if (r < 0.5) sheet.stamp(x, y, roll() < 0.5 ? ["ll."] : [".ll", "l.."], { l: K.road2 });
    else if (r < 0.58) sheet.stamp(x, y, ["dd.", "..d"], { d: K.road0 });
  });

  // ---- the kerb ----
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!road[i] || edge.dx[i] === 127) continue;
      const dx = edge.dx[i];
      const dy = edge.dy[i];
      const flat = Math.abs(dy) >= Math.abs(dx);
      const side = flat ? (dy < 0 ? "n" : "s") : dx < 0 ? "w" : "e";
      const ox = x + dx;
      const oy = y + dy;
      if (ox < 0 || oy < 0 || ox >= w || oy >= h) continue;
      const outside = c.tile(ox, oy);
      if (!flat && c.zone(ox, oy) === Z.woods) continue; // the road runs on under the trees
      const n = Math.floor(Math.sqrt(edge.d2[i]));
      const lane = !raised[oy * w + ox] && ([M.path, M.flag, M.cobble, M.yard].includes(outside) || c.lowered.some((b) => ox >= b[0] && ox < b[2] && oy >= b[1] && oy < b[3]) || c.landings.some((b) => ox >= b[0] - 3 && ox < b[2] && oy >= b[1] - 1 && oy <= b[3]));
      const row = (lane ? LOW : KERB)[side];
      if (n > row.length) continue;
      let k = row[n - 1];
      const along = flat ? x : y;
      const line = flat ? oy >> 3 : ox >> 3;
      const stone = cut(along, lane ? 5 : 11, lane ? 1 : 4, 410, line);
      const old = pick(stone.i, line, 100, 411);
      if (k !== K.road0) {
        if (along === stone.from) k = DOWN[k];
        else if (old < 6) k = DOWN[k];
      }
      px[i] = k;
    }

  findTerraces(c);
  paintTerraces(c);
  // Nothing is painted on the slip or the tile before it, where a chain hangs across.
  c.avoid = c.coast.slips.map((s) => [0, s.y0, 34, s.y1]);
  crossings(c, inRoad);
  dashes(c, inRoad);
  happenings(c, inRoad);
}

/** The pavement's slabs: pale stone with uneven joints, lit along the top. */
function pavement(c, raised) {
  const { w, h, sheet } = c;
  const px = sheet.c;
  for (let y = 1; y < h; y++)
    for (let x = 1; x < w; x++) {
      const i = y * w + x;
      if (!raised[i]) continue;
      const s = cut(x, 13, 4, 420, (y + 4) >> 4);
      const tone = pick(s.i, (y + 4) >> 4, 10, 421);
      if (x === s.from) px[i] = K.stone1;
      else if (!raised[i - w] || x === s.from + 1) px[i] = K.stone3;
      else if (tone < 3) px[i] = K.stone3;
      else px[i] = K.stone2;
    }
}

/** Zebra bars wherever a lane or an alley meets a road, or a street ends against the square. */
function crossings(c, inRoad) {
  const { p, sheet } = c;
  const bars = (x0, y0, x1, y1, across, salt) => {
    // `across`: people walk north and south, so the bars lie east and west.
    const deep = across ? y1 - y0 : x1 - x0;
    const n = Math.floor((deep + 4) / 8);
    const start = Math.floor((deep - (n * 8 - 4)) / 2);
    for (let b = 0; b < n; b++)
      for (let t = 0; t < 4; t++) {
        const len = across ? x1 - x0 : y1 - y0;
        const from = pick(b, t, 3, salt) === 0 ? 1 : 0;
        const to = len - (pick(b, t, 3, salt + 1) === 0 ? 1 : 0);
        for (let i = from; i < to; i++) {
          const u = start + b * 8 + t;
          const x = across ? x0 + i : x0 + u;
          const y = across ? y0 + u : y0 + i;
          if (!inRoad(x, y, 4)) continue;
          // Worn by feet: a few scuffs through the paint.
          const worn = c.fine[y * c.w + x] + c.rough[y * c.w + x] * 0.6 > 0.86;
          sheet.put(x, y, worn ? K.road2 : t === 3 && across ? K.stone3 : K.cream);
        }
      }
    c.avoid.push([x0 - 3, y0, x1 + 3, y1]);
  };
  const lanes = (r, ty) => {
    const out = [];
    for (let x = r.x0; x <= r.x1; x++) {
      const m = p.real(x, ty) ? p.ground(x, ty) : 0;
      if (!p.isLane(m) || m === M.board) continue;
      let x1 = x;
      while (x1 + 1 <= r.x1 && p.ground(x1 + 1, ty) === m) x1++;
      if (x1 - x < 4) out.push({ x0: x, x1, m });
      x = x1;
    }
    return out;
  };
  const over = []; // where people walk north and south across the road
  for (const r of p.roads) {
    if (!r.across) continue;
    const done = [];
    for (const [ty, side] of [[r.y0 - 1, "n"], [r.y1 + 1, "s"]])
      for (const l of lanes(r, ty)) {
        const wide = l.x1 - l.x0 + 1;
        if (l.m === M.road) {
          // An alley's mouth: the bars lie along the alley.
          if (wide > 2) continue;
          const gy = side === "s" ? ty * 16 + 2 : ty * 16 + 3;
          if (!"r".includes(p.letter(l.x0, ty)) || !"r".includes(p.letter(l.x1, ty))) continue;
          // An alley runs on away from the road: a gap of road between two things on its edge (the picnic tables in
          // front of the food van) is no alley, and bars there lead nowhere.
          const on = side === "s" ? ty + 1 : ty - 1;
          if (!"r".includes(p.letter(l.x0, on)) || !"r".includes(p.letter(l.x1, on))) continue;
          bars(l.x0 * 16 + 4, gy, (l.x1 + 1) * 16 - 4, gy + 11, false, 430 + l.x0);
          continue;
        }
        if (done.some((x) => Math.abs(x - l.x0) < 4)) continue;
        done.push(l.x0);
        const top = r.y0 * 16 + (c.flights.some((f) => f.y === r.y0 * 16 && f.x0 <= l.x0 * 16 && f.x1 > l.x0 * 16) ? 11 : 5);
        const pad = wide > 2 ? 5 : 1;
        over.push({ table: wide > 2, box: [l.x0 * 16 + pad, top, (l.x1 + 1) * 16 - pad, (r.y1 + 1) * 16 - 4], salt: 440 + l.x0 });
      }
    // Where a street ends against a square or a beach across the avenue, people walk straight on.
    const past = p.real(r.x1 + 1, r.y0) ? p.ground(r.x1 + 1, r.y0) : 0;
    if ((past === M.pave || past === M.sand) && r.x1 - r.x0 > 6) bars((r.x1 - 2) * 16 + 5, r.y0 * 16 + 10, (r.x1 + 1) * 16 - 5, (r.y1 + 1) * 16 - 9, false, 450 + r.y0);
  }
  tables(c, over.filter((o) => o.table).map((o) => o.box), inRoad);
  for (const { box, salt } of over) bars(...box, true, salt);
}

/** Where an avenue comes through, the road climbs on to a table of small pale setts, with white teeth on the ramps. */
function tables(c, boxes, inRoad) {
  const { w, h, sheet } = c;
  const mask = new Uint8Array(w * h);
  const RAMP = 7;
  for (const [x0, y0, x1, y1] of boxes)
    for (let y = y0 - 8; y < y1 + 8; y++) for (let x = x0 - RAMP - 4; x < x1 + RAMP + 4; x++) if (inRoad(x, y, 4)) mask[y * w + x] = 1;
  if (!boxes.length) return;
  const floor = paving(mask, w, h, { cw: 7, ch: 6, sett: true, round: 1.6, site: (i, j) => [(i + (j & 1 ? 0.75 : 0.25)) * 7 + pick(i, j, 3, 455) * 0.5, (j + 0.5) * 6 + pick(j, i, 3, 456) * 0.4, 0] });
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const tone = pick(floor.of[i], 1, 12, 457);
    sheet.c[i] = floor.part[i] !== 1 ? K.road1h : tone === 0 ? K.plum4 : tone < 4 ? K.stone1h : K.road2;
  }
  for (const [x0, y0, x1, y1] of boxes) {
    for (const [x, dir] of [[x0 - RAMP - 4, 1], [x1 + RAMP + 3, -1]])
      for (let y = y0 - 8; y < y1 + 8; y++)
        for (let u = 0; u < RAMP + 1; u++) {
          if (!inRoad(x + dir * u, y, 4)) continue;
          // The ramp itself: asphalt, with a tooth every twelve pixels pointing up it.
          const v = Math.abs(((y - y0 + 120) % 12) - 5.5);
          sheet.put(x + dir * u, y, u === RAMP ? K.road0 : v < 4.6 - u * 0.72 ? K.cream : K.road1);
        }
    c.avoid.push([x0 - RAMP - 4, y0 - 8, x1 + RAMP + 4, y1 + 8]);
  }
}

function dashes(c, inRoad) {
  const { p, sheet } = c;
  const runs = p.roads.filter((r) => r.across);
  const dash = (x, y, flat, n) => {
    // Painted by hand, and some of it long ago: one in eight has worn away altogether, another is half gone.
    const old = pick(n, 3, 8, 461);
    if (old === 0) return;
    const long = 10 + pick(n, 4, 5, 462);
    for (let i = 0; i < long; i++)
      for (let t = 0; t < 2; t++) {
        const X = flat ? x + i : x + t;
        const Y = flat ? y + t : y + i;
        if (!inRoad(X, Y, 5)) continue;
        if ((i === 0 || i === long - 1) && pick(n, t, 4, 460) === 0) continue;
        if (c.fine[Y * c.w + X] > (old === 1 ? 0 : 0.72)) continue;
        sheet.put(X, Y, old === 1 ? K.road2 : t ? K.stone3 : K.cream);
      }
  };
  for (const r of p.roads) {
    const twin = runs.filter((o) => o.x0 === r.x0 && o.x1 === r.x1);
    r.back = r.across && twin.length > 2 && twin.some((o) => o.y0 < r.y0) && twin.some((o) => o.y0 > r.y0); // a back street has no line
    if (r.back) continue;
    if (r.across) {
      if (r.y1 - r.y0 < 2) continue;
      const y = ((r.y0 + r.y1 + 1) * 16) / 2 - 1;
      for (let x = r.x0 * 16 + 10; x < (r.x1 + 1) * 16 - 12; x += 32) {
        const box = [x, y, x + 12, y + 2];
        if (isFree(c, box, 4)) dash(x, y, true, x);
      }
    } else if (r.x1 - r.x0 >= 2) {
      const x = ((r.x0 + r.x1 + 1) * 16) / 2 - 1;
      for (let y = r.y0 * 16 + 8; y < (r.y1 + 1) * 16 - 8; y += 32) if (isFree(c, [x, y, x + 2, y + 12], 4)) dash(x, y, false, y);
    }
  }
}
