/**
 * What ground lies where, read off the map before a pixel is painted: the ground of every tile (under a tree, a lamp, a
 * fence, a building or a bench: the ground that belongs there), its neighbourhood, the doorsteps, and the places where
 * the painter breaks a long edge: crossings, steps down to the sand, ways across a verge.
 */
export const M = { sea: 0, grass: 1, road: 2, cobble: 3, pave: 4, flag: 5, path: 6, board: 7, sand: 8, lake: 9, yard: 10, shingle: 11 };
/** The neighbourhoods, by number. `woods` is the edge of the map. */
export const Z = { front: 0, old: 1, neon: 2, docks: 3, garden: 4, heights: 5, woods: 6 };
const ZONE = { "the-front": Z.front, "old-town": Z.old, "neon-mile": Z.neon, "the-docks": Z.docks, gardenside: Z.garden, "the-heights": Z.heights };
const PAVING = { [Z.front]: M.pave, [Z.garden]: M.path, [Z.heights]: M.flag, [Z.neon]: M.pave, [Z.docks]: M.pave, [Z.old]: M.flag, [Z.woods]: M.path };
const PLAIN = { g: M.grass, f: M.grass, r: M.road, c: M.cobble, w: M.board, s: M.sand, l: M.lake };
/** Things that stand on the green even beside a lane. Everything else out of doors stands on the lane's own ground. */
const ON_GRASS = /^(home|trailer|bandstand|flowerbed|picnic|gnome|well|billboard|foodvan|telescope|topiary|hedge|tree|stump)/;
/** Parked on the green with its wheels on the lane: the row of it the lane runs on through, either side, is the lane's. */
const WHEELS = /^(trailer|foodvan)/;

/** A street lamp of any kind: the town's, the Mile's, the quay's, the pier's (lib/town-light.ts). */
export { isLamp } from "../../../lib/town-light.ts";
/** Whatever has a crown over a trunk, by the name of its picture: the trees, the pines, the palms, the cypress. */
export const isTree = (name) => /^(tree|pine|palm|cypress)/.test(name);
/**
 * How far the shade of something that grows reaches on a lawn, to each side and up and down, by the name of its picture
 * (lib/town-things.ts deals them out); null for anything that does not grow. The big leafy trees throw the most, a pine
 * a narrow one, and a street tree, a cypress or a bush hardly more than its own foot.
 */
export function shadeOf(name) {
  if (/^(fern|stump|grass)/.test(name)) return [7, 3];
  if (/^(bush|hedge)/.test(name)) return [9, 4];
  if (/^(tree\.street|tree\.3|cypress)/.test(name)) return [10, 5];
  if (name.startsWith("pine")) return [13, 7];
  if (name.startsWith("palm")) return [12, 6];
  if (name === "tree.old") return [21, 11];
  return name.startsWith("tree") ? [19, 10] : null;
}

export function plan(world) {
  const { cols, rows, grid } = world;
  const things = (world.things ?? []).filter((t) => t.name !== "b.the_villa");
  // The villa only stands while its season runs and the ground is painted once for the whole year, so to the painter it
  // isn't there: its plot is grass, with no path to a door that comes and goes.
  const buildings = (world.buildings ?? []).filter((b) => b.kind !== "villa" && b.key !== "the_villa");
  const districts = world.districts ?? [];
  const letter = (tx, ty) => grid[Math.max(0, Math.min(rows - 1, ty))][Math.max(0, Math.min(cols - 1, tx))];
  const real = (tx, ty) => tx >= 0 && ty >= 0 && tx < cols && ty < rows;

  const covered = new Map();
  for (const t of things) for (let y = t.ty; y < t.ty + t.h; y++) for (let x = t.tx; x < t.tx + t.w; x++) covered.set(y * 1000 + x, t);
  const thing = (tx, ty) => covered.get(ty * 1000 + tx) ?? null;

  // ---- neighbourhoods ----
  const zone = new Uint8Array(cols * rows);
  const off = (d, x, y) => Math.max(d.x0 - x, 0, x - d.x1) + Math.max(d.y0 - y, 0, y - d.y1);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let best = null;
      let far = 1e9;
      for (const d of districts) {
        const o = off(d, x, y);
        // A path between two neighbourhoods belongs to the park or to the Front, whichever is the nearer of them.
        const gain = letter(x, y) === "p" && o > 0 && o <= 3 && (d.slug === "gardenside" || d.slug === "the-front") ? 10 : 0;
        if (o - gain < far) {
          far = o - gain;
          best = d;
        }
      }
      zone[y * cols + x] = best ? (ZONE[best.slug] ?? Z.garden) : Z.garden;
      if (far > 0 && letter(x, y) === "t") zone[y * cols + x] = Z.woods;
    }
  const zoneAt = (tx, ty) => zone[Math.max(0, Math.min(rows - 1, ty)) * cols + Math.max(0, Math.min(cols - 1, tx))];

  // ---- the ground of each tile ----
  const mat = new Uint8Array(cols * rows);
  const known = (tx, ty) => {
    if (!real(tx, ty)) return 0;
    const c = letter(tx, ty);
    return c === "p" ? PAVING[zoneAt(tx, ty)] : (PLAIN[c] ?? 0);
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) mat[y * cols + x] = known(x, y);
  const set = (tx, ty, m) => {
    if (real(tx, ty)) mat[ty * cols + tx] = m;
  };
  /** The grounds round a box of tiles, counted: [ground, how many], most first. */
  const round = (x0, y0, w, h, below = true) => {
    const n = new Array(10).fill(0);
    for (let x = x0; x < x0 + w; x++) {
      n[known(x, y0 - 1)]++;
      if (below) n[known(x, y0 + h)]++;
    }
    for (let y = y0; y < y0 + h; y++) {
      n[known(x0 - 1, y)]++;
      n[known(x0 + w, y)]++;
    }
    n[0] = 0;
    return n;
  };
  const most = (n, only = null) => {
    let best = 0;
    for (let m = 1; m < n.length; m++) if ((!only || only.includes(m)) && n[m] > (best ? n[best] : 0)) best = m;
    return best;
  };
  const LANES = [M.road, M.cobble, M.pave, M.flag, M.path, M.board, M.sand];
  /** Standing in a road, not beside it: the road runs on past it above and below (an alley), or either side (a chain across one). */
  const inAlley = (t) => (known(t.tx, t.ty - 1) === M.road && known(t.tx, t.ty + t.h) === M.road) || (known(t.tx - 1, t.ty) === M.road && known(t.tx + t.w, t.ty) === M.road);
  const standing = [];
  for (const t of things) {
    // A building counts as one even where the map leaves its plot open (one that comes and goes with the season).
    const c = t.name.startsWith("b.") ? "B" : letter(t.tx, t.ty);
    if (c === "~" || c === "l") continue;
    let m;
    if (c === "B") {
      // A building stands on grass, except on a pier or a beach (its lane in front says nothing about that), or out on a
      // square with paving on every side of it (the Front's kiosk): there it stands on the paving.
      const n = round(t.tx, t.ty, t.w, t.h, false);
      const top = most(n, [M.sand, M.board]);
      const lane = most(n, [M.pave, M.flag, M.path, M.cobble]);
      m = top && n[top] > n[M.grass] && n[top] >= t.w ? top : lane && !n[M.grass] && n[lane] >= t.w + t.h ? lane : M.grass;
    } else if (c === "t") {
      const n = round(t.tx, t.ty, 1, 1);
      m = n[M.grass] || zoneAt(t.tx, t.ty) === Z.woods ? M.grass : most(n) || M.grass;
      if (![M.sand, M.pave, M.board].includes(m)) m = M.grass;
    } else if (c === "L") {
      const side = round(t.tx, t.ty, 1, 1, false);
      m = side[M.sand] ? M.sand : most(side) || most(round(t.tx, t.ty, 1, 1)) || M.grass;
      if (m === M.road && !inAlley(t)) m = M.grass;
    } else if (c === "h") m = t.name.startsWith("rail") ? (most(round(t.tx, t.ty, 1, 1), [M.pave, M.flag, M.path]) || M.pave) : M.grass;
    else if (c === "G") m = known(t.tx, t.ty + 1) || known(t.tx, t.ty - 1) || M.flag;
    else {
      const n = round(t.tx, t.ty, t.w, t.h);
      m = ON_GRASS.test(t.name) && (n[M.grass] || t.name === "picnic") ? M.grass : most(n, LANES) || M.grass;
      if (m === M.road && !inAlley(t)) m = M.grass; // beside the road things stand on a pad of their own (road.mjs)
      if (t.name.startsWith("container") && zoneAt(t.tx, t.ty) === Z.docks) m = M.board; // the containers' yard
    }
    standing.push({ ...t, m });
    for (let y = t.ty; y < t.ty + t.h; y++) {
      const side = known(t.tx - 1, y);
      const row = WHEELS.test(t.name) && side === known(t.tx + t.w, y) && [M.cobble, M.pave, M.flag, M.path, M.board].includes(side) ? side : m;
      for (let x = t.tx; x < t.tx + t.w; x++) if (!known(x, y)) set(x, y, row);
    }
  }
  // Anything still without a ground (a letter nothing stands on): its neighbours', or grass.
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      if (!mat[y * cols + x] && letter(x, y) !== "~") {
        const below = letter(x, y) === "h" && letter(x, y + 1) === "s";
        set(x, y, below ? M.pave : "tB".includes(letter(x, y)) ? M.grass : most(round(x, y, 1, 1)) || M.grass);
      }
  // A way across a verge: where the railing has its gap, or an alley comes out on the far side of a lane, and one row of
  // grass is all that lies between that and the road. Without it a verge is one green stripe across the whole town.
  const links = [];
  // A road that runs off the map's west edge goes down into the sea as a slip (coast.mjs): no way across the verge lands
  // on its head, where a chain hangs across it, so its crossing stops a tile short.
  const atSlip = (tx, ty) => tx < 2 && (letter(0, ty - 1) === "r" || letter(0, ty + 1) === "r");
  const free = (tx, ty) => "gf".includes(letter(tx, ty)) && !atSlip(tx, ty);
  const way = (x0, x1, y, m) => {
    for (let x = x0; x <= x1; x++) set(x, y, m);
    links.push({ x0, x1, y, m });
  };
  for (let y = 1; y < rows - 1; y++)
    for (let x = 1; x < cols - 2; x++) {
      if (!free(x, y) || !free(x + 1, y)) continue;
      const here = (tx, ty) => mat[ty * cols + tx];
      const [up, down] = [here(x, y - 1), here(x, y + 1)];
      if (here(x + 1, y - 1) !== up || here(x + 1, y + 1) !== down) continue;
      const lane = up === M.road ? down : down === M.road ? up : 0;
      if (!lane || [M.grass, M.road, M.lake, M.sand].includes(lane)) continue;
      const dir = up === M.road ? 1 : -1;
      if (links.some((l) => l.y === y && Math.abs(l.x0 - x) < 12)) continue;
      // Follow the lane away from the road to where it ends: a gap in a fence or between two fronts, two tiles wide.
      let yy = y + dir;
      while (real(x, yy + dir) && here(x, yy) === lane && here(x + 1, yy) === lane && here(x - 1, yy) === lane && here(x + 2, yy) === lane && !"hB".includes(letter(x - 1, yy))) yy += dir;
      const gap = here(x, yy) === lane && here(x + 1, yy) === lane && "hBdL".includes(letter(x - 1, yy)) && "hBdL".includes(letter(x + 2, yy)) && !"hBL".includes(letter(x, yy)) && !"hBL".includes(letter(x + 1, yy));
      if (gap && Math.abs(yy - y) < 7) way(x, x + 1, y, lane);
    }
  // And one in line with a door, where no lane and no other way comes near.
  for (const b of buildings) {
    const x = b.door.tx;
    let y = b.door.ty;
    const lane = real(x, y) ? mat[y * cols + x] : 0;
    if (!lane || lane === M.road || lane === M.grass || lane === M.sand) continue;
    while (real(x, y + 1) && mat[y * cols + x] === lane) y++;
    const slip = atSlip(x, y);
    if ((!free(x, y) && !slip) || !real(x, y + 1) || mat[(y + 1) * cols + x] !== M.road) continue;
    const from = slip ? (free(2, y) && free(3, y) ? 2 : -1) : free(x + 1, y) ? x : free(x - 1, y) ? x - 1 : -1;
    if (from < 0) continue;
    let near = links.some((l) => l.y === y && Math.abs(l.x0 - x) < 10);
    for (let i = x - 10; i <= x + 11; i++) if (real(i, y) && mat[y * cols + i] !== M.grass) near = true;
    if (!near) way(from, from + 1, y, lane);
  }
  // ---- Neon Mile's yards: the gaps between its houses are paved, and so is the lot where the food van stands ----
  const yards = [];
  const green = (tx, ty) => real(tx, ty) && mat[ty * cols + tx] === M.grass && zoneAt(tx, ty) === Z.neon;
  const bare = (tx, ty) => green(tx, ty) && letter(tx, ty) !== "B";
  const pave = (x0, y0, x1, y1, lot) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (green(x, y)) set(x, y, M.yard);
    yards.push({ x0, y0, x1, y1, lot });
  };
  for (let y = 1; y < rows; y++)
    for (let x = 1; x < cols; x++) {
      if (!bare(x, y) || letter(x - 1, y) !== "B") continue;
      let x1 = x;
      while (bare(x1 + 1, y)) x1++;
      if (x1 - x > 2 || letter(x1 + 1, y) !== "B") continue;
      const clear = (ty) => {
        for (let tx = x; tx <= x1; tx++) if (!bare(tx, ty)) return false;
        return true;
      };
      let [y0, y1] = [y, y];
      while (clear(y0 - 1)) y0--;
      while (clear(y1 + 1)) y1++;
      pave(x, y0, x1, y1, false);
    }
  const seen = new Set();
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (!green(x, y) || seen.has(y * cols + x)) continue;
      const patch = [[x, y]];
      seen.add(y * cols + x);
      for (const [a, b] of patch)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (b + dy) * cols + a + dx;
          if (!green(a + dx, b + dy) || seen.has(k)) continue;
          seen.add(k);
          patch.push([a + dx, b + dy]);
        }
      if (patch.length < 20 || patch.some(([a, b]) => letter(a, b) === "B")) continue;
      const [xs, ys] = [patch.map((q) => q[0]), patch.map((q) => q[1])];
      // Its first row stays green: that is where the hedge is.
      pave(Math.min(...xs), Math.min(...ys) + 1, Math.max(...xs), Math.max(...ys), true);
      // Its tables stand out on the road's edge, and the lot's paving runs on under them: between two of them too, so
      // they stand on one forecourt and not on pads on the asphalt.
      const foot = Math.max(...ys);
      const lot = (x) => real(x, foot) && mat[foot * cols + x] === M.yard;
      const gaps = [];
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
        if (mat[foot * cols + x] !== M.road || mat[(foot - 1) * cols + x] !== M.yard) continue;
        let [a, b] = [x - 1, x + 1];
        while (a > x - 3 && real(a, foot) && mat[foot * cols + a] === M.road) a--;
        while (b < x + 3 && real(b, foot) && mat[foot * cols + b] === M.road) b++;
        if (lot(a) && lot(b)) gaps.push(x);
      }
      for (const x of gaps) set(x, foot, M.yard);
    }
  for (const t of standing) if (t.m === M.grass && mat[(t.ty + t.h - 1) * cols + t.tx] === M.yard) t.m = M.yard;

  const at = (tx, ty) => mat[Math.max(0, Math.min(rows - 1, ty)) * cols + Math.max(0, Math.min(cols - 1, tx))];
  const ground = (tx, ty) => (real(tx, ty) ? mat[ty * cols + tx] : at(tx, ty));

  // ---- doorsteps ---- (a stand two tiles wide has a counter, not a door: its step lies before the whole of it)
  const doors = buildings.map((b) => ({ key: b.key, kind: b.kind, x: b.w > 2 ? b.door.tx * 16 + 8 : b.tx * 16 + b.w * 8, y: b.door.ty * 16, w: b.w * 16, bx: b.tx * 16, zone: zoneAt(b.door.tx, b.door.ty), m: ground(b.door.tx, b.door.ty), under: ground(b.tx, b.ty), open: letter(b.tx, b.ty) === "B" && letter(b.tx + b.w - 1, b.ty + b.h - 1) === "B" }));

  // ---- long straight ways, as boxes of tiles ----
  const isLane = (m) => [M.road, M.cobble, M.pave, M.flag, M.path, M.board].includes(m);
  /** Every straight run of one ground at least `least` tiles long, full width: { across (east-west), x0, y0, x1, y1 }. */
  const strips = (m, least = 8) => {
    const out = [];
    const seen = new Uint8Array(cols * rows);
    const mine = (x, y) => real(x, y) && ground(x, y) === m;
    const take = (across, x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) seen[y * cols + x] = 1;
      out.push({ across, x0, y0, x1, y1 });
    };
    const full = (x0, x1, y) => {
      for (let x = x0; x <= x1; x++) if (!mine(x, y)) return false;
      return true;
    };
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        if (!mine(x, y) || seen[y * cols + x]) continue;
        let x1 = x;
        while (mine(x1 + 1, y)) x1++;
        if (x1 - x + 1 < least) continue;
        let y1 = y;
        while (full(x, x1, y1 + 1)) y1++;
        take(true, x, y, x1, y1);
      }
    const free = (x, y) => mine(x, y) && !seen[y * cols + x];
    for (let x = 0; x < cols; x++)
      for (let y = 0; y < rows; y++) {
        if (!free(x, y) || free(x - 1, y)) continue;
        let x1 = x;
        while (free(x1 + 1, y)) x1++;
        let y1 = y;
        while (full(x, x1, y1 + 1) && free(x, y1 + 1)) y1++;
        take(false, x, y, x1, y1);
      }
    return out;
  };
  const roads = strips(M.road);

  return { world, cols, rows, w: cols * 16, h: rows * 16, letter, real, thing, things, standing, zoneAt, ground, mat, doors, roads, strips, links, yards, isLane, buildings };
}
