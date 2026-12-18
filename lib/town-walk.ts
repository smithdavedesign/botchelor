/**
 * The walkable town's game core (docs/PRDs/walkable-heartsease.md): the map as a grid of tiles, what can be walked on,
 * how a walker moves and slides along walls, the way from one tile to another, where the camera looks and who you are
 * close enough to talk to. Pure and a leaf (no imports, no clock, no drawing), so the browser loads none of the server's
 * code, the same step gives the same result every time, and all of it is tested without a screen (tests/town-walk.test.ts).
 *
 * The page's loop (app/town/TownGame.ts) calls `stepWalker` in fixed steps and hands what it returns to whatever draws.
 */

/** One tile's side, in the world's own pixels. */
export const TILE = 48;
/** The picture is drawn on a 16-pixel grid: three world pixels to one art pixel. */
export const ART_TILE = 16;
/**
 * The most device pixels to one CSS pixel the picture is drawn at (app/town/TownWorldScene.ts): past this a sharper
 * canvas costs a phone more than it shows.
 */
export const MAX_DENSITY = 3;
/** The fewest: a page zoomed out on a plain screen has less than one, and its pixels still have to be counted whole. */
export const MIN_DENSITY = 0.25;
/** The loop's fixed step, in seconds: movement is the same at any frame rate. */
export const FIXED_STEP = 1 / 60;
/** Walking speed, in tiles a second. */
export const WALK_TILES_PER_SECOND = 4.6;
/** Half the size of a walker's feet, in tiles: what touches walls. Narrower than a tile, so doorways and gaps are easy. */
export const FEET = { halfW: 0.28, halfH: 0.18 } as const;
/** How close (in tiles) you stand to someone before the Talk prompt shows; further for someone behind a gate. */
export const TALK_REACH = 1.5;
export const TALK_REACH_INSIDE = 2.6;

/**
 * The ground, a letter a tile. Walkable: g grass, f flowers, r road, c cobbles, p paving, s sand, w boardwalk.
 * Solid: ~ sea, l lake, t tree, h fence, G gate, B building, L lamp, d anything else that stands there (lib/town-world.ts decor).
 */
export const WALKABLE = "gfrcpsw";

export type WorldMap = { cols: number; rows: number; grid: string[] };
export type Tile = { tx: number; ty: number };
export type Facing = "up" | "down" | "left" | "right";
export type Walker = { x: number; y: number; facing: Facing; moving: boolean };

export const tileKey = (tx: number, ty: number): number => ty * 1000 + tx;
export const tileAt = (m: WorldMap, tx: number, ty: number): string => (tx < 0 || ty < 0 || tx >= m.cols || ty >= m.rows ? "~" : m.grid[ty][tx]);
/** Whether a tile can be stood on: walkable ground with nobody standing there. */
export const openTile = (m: WorldMap, blocked: ReadonlySet<number>, tx: number, ty: number): boolean => WALKABLE.includes(tileAt(m, tx, ty)) && !blocked.has(tileKey(tx, ty));
export const tileOf = (x: number, y: number): Tile => ({ tx: Math.floor(x / TILE), ty: Math.floor(y / TILE) });
export const centreOf = (t: Tile): { x: number; y: number } => ({ x: (t.tx + 0.5) * TILE, y: (t.ty + 0.5) * TILE });

/** Whether a walker's feet, centred at a point (in pixels), fit there. */
export function fits(m: WorldMap, blocked: ReadonlySet<number>, x: number, y: number): boolean {
  const x0 = Math.floor((x - FEET.halfW * TILE) / TILE);
  const x1 = Math.floor((x + FEET.halfW * TILE - 0.001) / TILE);
  const y0 = Math.floor((y - FEET.halfH * TILE) / TILE);
  const y1 = Math.floor((y + FEET.halfH * TILE - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (!openTile(m, blocked, tx, ty)) return false;
  return true;
}

/**
 * One fixed step of walking. `dir` is where the input points (any length; it is normalised, so a diagonal is no
 * faster). Each axis moves on its own, so a walker pressed into a wall at an angle slides along it instead of sticking.
 * One walking straight at a gap and caught on its corner steps over toward the middle of it: feet are half a tile wide,
 * and nobody lines them up by hand.
 */
export function stepWalker(w: Walker, dir: { dx: number; dy: number }, dt: number, m: WorldMap, blocked: ReadonlySet<number>): Walker {
  const len = Math.hypot(dir.dx, dir.dy);
  if (len < 0.01) return w.moving ? { ...w, moving: false } : w;
  const nx = dir.dx / len;
  const ny = dir.dy / len;
  const dist = WALK_TILES_PER_SECOND * TILE * dt * Math.min(1, len);
  let { x, y } = w;
  const tryX = x + nx * dist;
  if (fits(m, blocked, tryX, y)) x = tryX;
  const tryY = y + ny * dist;
  if (fits(m, blocked, x, tryY)) y = tryY;
  const at = tileOf(x, y);
  if (x === w.x && y === w.y && (nx === 0 || ny === 0) && openTile(m, blocked, at.tx + nx, at.ty + ny)) {
    const mid = centreOf(at);
    if (nx === 0) x += Math.max(-dist, Math.min(dist, mid.x - x));
    else y += Math.max(-dist, Math.min(dist, mid.y - y));
  }
  const facing: Facing = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? "right" : "left") : ny > 0 ? "down" : "up";
  return { x, y, facing, moving: x !== w.x || y !== w.y };
}

const STEPS: readonly [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/**
 * The shortest way over open tiles from one tile to another, four ways (no cutting corners), as the tiles after the
 * first. When the goal can't be stood on or reached (a person, a building, someone behind a gate), the way leads to the
 * reachable tile nearest to it. Null only when the start itself is closed in.
 */
export function findPath(m: WorldMap, blocked: ReadonlySet<number>, from: Tile, to: Tile): Tile[] | null {
  const start = tileKey(from.tx, from.ty);
  const came = new Map<number, number>([[start, -1]]);
  const queue: Tile[] = [from];
  let best = from;
  let bestD = Math.hypot(from.tx - to.tx, from.ty - to.ty);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const d = Math.hypot(cur.tx - to.tx, cur.ty - to.ty);
    if (d < bestD) {
      bestD = d;
      best = cur;
    }
    if (d === 0) break;
    for (const [dx, dy] of STEPS) {
      const tx = cur.tx + dx;
      const ty = cur.ty + dy;
      const k = tileKey(tx, ty);
      if (came.has(k) || !openTile(m, blocked, tx, ty)) continue;
      came.set(k, tileKey(cur.tx, cur.ty));
      queue.push({ tx, ty });
    }
  }
  const path: Tile[] = [];
  let k = tileKey(best.tx, best.ty);
  while (k !== start && k !== -1) {
    path.push({ tx: k % 1000, ty: Math.floor(k / 1000) });
    k = came.get(k) ?? -1;
  }
  return path.reverse();
}

/**
 * The way up to somebody: to the tile on their left or their right, whichever is nearer. People here are taller than a
 * tile, so stopping right below someone would hide them behind you. Where neither side can be stood on, or the way
 * round to it is a long one, the nearest tile there is.
 */
export function findPathBeside(m: WorldMap, blocked: ReadonlySet<number>, from: Tile, to: Tile): Tile[] | null {
  const straight = findPath(m, blocked, from, to);
  if (!straight) return null;
  let best: Tile[] | null = null;
  for (const tx of [to.tx - 1, to.tx + 1]) {
    if (!openTile(m, blocked, tx, to.ty)) continue;
    const way = findPath(m, blocked, from, { tx, ty: to.ty }) ?? [];
    const end = way[way.length - 1] ?? from;
    if (end.tx === tx && end.ty === to.ty && way.length <= straight.length + 3 && (!best || way.length < best.length)) best = way;
  }
  return best ?? straight;
}

/**
 * Where the input points while following a path: toward the next tile's centre, dropping tiles as they are reached.
 * Returns the direction and what is left of the path (empty once there).
 */
export function followPath(w: Pick<Walker, "x" | "y">, path: Tile[]): { dir: { dx: number; dy: number }; rest: Tile[] } {
  let rest = path;
  while (rest.length) {
    const c = centreOf(rest[0]);
    const dx = c.x - w.x;
    const dy = c.y - w.y;
    // Close enough to this tile's centre: on to the next. The last one is walked right onto.
    if (Math.hypot(dx, dy) <= (rest.length > 1 ? 6 : 2)) {
      rest = rest.slice(1);
      continue;
    }
    // Slower over the last few pixels, so the step doesn't overshoot and jitter.
    const near = Math.hypot(dx, dy) / (WALK_TILES_PER_SECOND * TILE * FIXED_STEP);
    const scale = rest.length === 1 && near < 1 ? near : 1;
    const len = Math.hypot(dx, dy);
    return { dir: { dx: (dx / len) * scale, dy: (dy / len) * scale }, rest };
  }
  return { dir: { dx: 0, dy: 0 }, rest };
}

/** How much of the map above your feet the camera tries to show: a building with its roof, seen from its doorstep. */
const SEE_ABOVE = 8.75 * TILE;

/**
 * Where the camera's top-left corner sits to keep your feet in the middle of the view, without showing past the map's
 * edge. In a window too low to show a building whole from its door, your feet stand lower than the middle: by what is
 * missing, and by a seventh of the window at most, so there is still street in front of you. `west` is how far past the
 * map's west side it may look, in world pixels: what a phone's pad covers of that corner when the phone is on its side,
 * so that arriving at the west end you stand beside the pad. Beyond the map there is only sea.
 */
export function cameraFor(x: number, y: number, viewW: number, viewH: number, m: WorldMap, west = 0): { x: number; y: number } {
  const maxX = Math.max(0, m.cols * TILE - viewW);
  const maxY = Math.max(0, m.rows * TILE - viewH);
  const above = viewH / 2 + Math.min(viewH / 7, Math.max(0, SEE_ABOVE - viewH / 2));
  return { x: Math.min(maxX, Math.max(0 - west, x - viewW / 2)), y: Math.min(maxY, Math.max(0, y - above)) };
}

/**
 * The camera moved sideways just far enough to have somebody in the view too, a tile clear of its side: whoever greets
 * you as you arrive stands about five tiles off, and with you in the middle a narrow phone's window ended before them.
 * For someone out of sight above or below, or so far off that it would push you to the other side, it stays as it was.
 */
export function leanToward(cam: { x: number; y: number }, who: { x: number; y: number }, viewW: number, viewH: number, m: WorldMap, west = 0): { x: number; y: number } {
  const lean = Math.max(0, who.x + TILE - (cam.x + viewW)) - Math.max(0, cam.x + TILE - who.x);
  if (Math.abs(lean) > viewW / 3 || who.y < cam.y || who.y > cam.y + viewH) return cam;
  return { x: Math.min(Math.max(0, m.cols * TILE - viewW), Math.max(0 - west, cam.x + lean)), y: cam.y };
}

/**
 * The camera raised just far enough to have all of what somebody says in the view. `above` is how much has to be clear
 * over their feet (at `y`): their figure, the words over their head and the bar across the window's top, in world
 * pixels. Never so far that your own feet (at `youY`) come within `floor` of the view's foot: then the top of their
 * words goes before you do. A camera that shows it all already stays as it was.
 */
export function raiseFor(cam: { x: number; y: number }, speech: { y: number; above: number }, youY: number, viewH: number, floor: number): { x: number; y: number } {
  const y = Math.max(0, speech.y - speech.above, youY - viewH + floor);
  return y < cam.y ? { x: cam.x, y } : cam;
}

/**
 * How far above the foot of the view your feet have to keep for nothing standing across that foot to lie over you (the
 * first-run hint, the card of who you have walked up to), in the screen's pixels as the page measures them: the top of
 * the highest box that reaches into where you stand, `beside` either side of the middle, and `under` more, for what is
 * drawn below your feet. A box with no size is put away. Zero when nothing reaches you.
 */
export function floorUnder(boxes: Iterable<{ left: number; top: number; right: number; width: number; height: number }>, middle: number, beside: number, foot: number, under: number): number {
  let floor = 0;
  for (const b of boxes) if (b.width > 0 && b.height > 0 && b.left < middle + beside && b.right > middle - beside) floor = Math.max(floor, foot - b.top + under);
  return floor;
}

/**
 * How much the world is enlarged on screen, in CSS pixels to one world pixel: about 13 tiles across the shorter side
 * of the view, snapped so that one art pixel covers a whole number of device pixels (crisp at any screen density).
 * A screen denser than the picture is drawn at (MAX_DENSITY) counts as that dense: the snap is to the pixels the
 * picture really has, so its art pixels stay all one size when the browser stretches it the rest of the way.
 */
export function viewScale(viewW: number, viewH: number, dpr: number): number {
  const density = Math.max(MIN_DENSITY, Math.min(MAX_DENSITY, dpr || 1));
  const tile = Math.max(36, Math.min(76, Math.min(viewW, viewH) / 13));
  const devicePerArt = Math.max(2, Math.round((tile / ART_TILE) * density));
  return devicePerArt / density / (TILE / ART_TILE);
}

/**
 * How many of the canvas's own pixels one art pixel is drawn with (app/town/TownWorldScene.ts): as many as the screen
 * has for it (`full`), or half of that for each time the picture was found too slow, and never fewer than two. Always
 * a whole number, so when the browser enlarges the canvas the rest of the way every art pixel stays the same size.
 */
export const canvasPerArt = (full: number, halvings: number): number => Math.max(2, Math.round(full) >> halvings);

/**
 * How big the town's small words are (names, what people say): CSS pixels to one pixel of the town's pixel font
 * (app/ux/town.css). About half an art pixel, but a whole number of the screen's own, so the letters are as crisp as the
 * picture, and never so small on a phone that they can't be read. `scale` is viewScale's.
 */
export function letterScale(scale: number, dpr: number): number {
  const density = Math.max(MIN_DENSITY, dpr || 1);
  const half = Math.floor((scale * (TILE / ART_TILE) * density) / 2 + 0.01);
  return Math.max(half, Math.ceil(1.25 * density - 0.01)) / density;
}

/** The camera eased toward where it should be: quick when far, gentle when close, the same at any frame rate. */
export function easeCamera(cam: { x: number; y: number }, want: { x: number; y: number }, dt: number): { x: number; y: number } {
  const k = 1 - Math.exp(-dt * 9);
  const x = cam.x + (want.x - cam.x) * k;
  const y = cam.y + (want.y - cam.y) * k;
  return { x: Math.abs(want.x - x) < 0.5 ? want.x : x, y: Math.abs(want.y - y) < 0.5 ? want.y : y };
}

export type Reachable = { id: string; x: number; y: number; inside?: boolean };
export type DoorSpot = { key: string; tx: number; ty: number };

/**
 * What the action button does where you stand: talk to the nearest person in reach (the one you face wins a tie), or
 * go into the place whose doorstep you are on. Null when there is nothing in reach.
 */
export function inReach(w: Walker, people: readonly Reachable[], doors: readonly DoorSpot[]): { kind: "person"; id: string } | { kind: "door"; key: string } | null {
  const ahead = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[w.facing];
  let best: { id: string; score: number } | null = null;
  for (const p of people) {
    const dx = (p.x - w.x) / TILE;
    const dy = (p.y - w.y) / TILE;
    const d = Math.hypot(dx, dy);
    if (d > (p.inside ? TALK_REACH_INSIDE : TALK_REACH)) continue;
    // Facing them counts for a lot: of two people in reach, the one you look at, even if the other is a little nearer.
    const score = d - 0.9 * ((dx * ahead[0] + dy * ahead[1]) / (d || 1));
    if (!best || score < best.score) best = { id: p.id, score };
  }
  if (best) return { kind: "person", id: best.id };
  const here = tileOf(w.x, w.y);
  const door = doors.find((d) => d.tx === here.tx && d.ty === here.ty);
  return door ? { kind: "door", key: door.key } : null;
}

/** The loop's clock: how many fixed steps to run for the time that passed, never more than a few (a tab that was away). */
export function stepsFor(carry: number, elapsed: number): { steps: number; carry: number } {
  const total = carry + Math.min(elapsed, 0.25);
  const steps = Math.floor(total / FIXED_STEP + 1e-9);
  return { steps, carry: Math.max(0, total - steps * FIXED_STEP) };
}

/** A direction held on the phone's pad, and the finger (the browser's pointer) holding it. */
export type PadHold = { id: number; dx: number; dy: number };

/**
 * The phone's pad under more than one finger. Its four buttons once shared one direction, set by any press and cleared
 * by any lift: with a thumb on one and a finger on another, lifting either stopped you though the other still held.
 * Who holds what is a list, the newest press last: a press adds its finger (in place of whatever that finger held
 * before), a lift takes it out, and the pad points where the newest finger still down does. Each returns a new list.
 */
export const padPress = (held: readonly PadHold[], press: PadHold): PadHold[] => [...held.filter((h) => h.id !== press.id), press];
export const padLift = (held: readonly PadHold[], id: number): PadHold[] => held.filter((h) => h.id !== id);
export function padPoints(held: readonly PadHold[]): { dx: number; dy: number } {
  const newest = held[held.length - 1];
  return newest ? { dx: newest.dx, dy: newest.dy } : { dx: 0, dy: 0 };
}

/** The neighbourhood a tile is in: its block, or the nearest one for the roads, the beach and the pier. */
export function districtAt<D extends { x0: number; y0: number; x1: number; y1: number }>(districts: readonly D[], t: Tile): D {
  let best = districts[0];
  let bestD = Infinity;
  for (const d of districts) {
    const dx = t.tx < d.x0 ? d.x0 - t.tx : t.tx > d.x1 ? t.tx - d.x1 : 0;
    const dy = t.ty < d.y0 ? d.y0 - t.ty : t.ty > d.y1 ? t.ty - d.y1 : 0;
    if (dx + dy < bestD) {
      bestD = dx + dy;
      best = d;
    }
  }
  return best;
}

/** Which way to face to look at a point from where you stand: along whichever axis it is further off. */
export function facingToward(w: Pick<Walker, "x" | "y">, x: number, y: number): Facing {
  const dx = x - w.x;
  const dy = y - w.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}
