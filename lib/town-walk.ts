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
/**
 * How close (in tiles) you stand to someone before the Talk prompt shows; further for someone behind a gate. Walked up
 * to, you stop two tiles off (findPathBeside), with about a tile of clear ground between the two of you: in reach.
 */
export const TALK_REACH = 2.2;
export const TALK_REACH_INSIDE = 2.6;
/** Half as wide as a person is drawn, in world pixels: nine of the picture's own pixels either side of the feet. */
export const HALF_BODY = (9 * TILE) / 16;
/** How far below the feet a person is drawn, in world pixels: the shadow in the picture, the foot of the plain map's figure. */
export const UNDER_FEET = TILE / 4;

/**
 * The ground, a letter a tile. Walkable: g grass, f flowers, r road, c cobbles, p paving, s sand, w boardwalk, i a
 * room's floor (lib/town-rooms.ts). Solid: ~ sea, l lake, t tree, h fence, G gate, B building, L lamp, W a room's wall,
 * d anything else that stands there (lib/town-world.ts decor).
 */
export const WALKABLE = "gfrcpswi";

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
 * The way up to somebody: to the tile two to their left or two to their right, whichever is nearer, so the two of you
 * stand with about a tile of clear ground between your outlines (a person is drawn a tile and a bit wide): one tile off,
 * the two pictures touched. People here are taller than a tile, so stopping right below someone would hide them behind
 * you. Two off only with clear ground between, and nobody right above or below it or the spot: from two off, they would
 * be nearer to talk to than the one you came for (inReach). Where neither of those will do, the tile right beside them;
 * where neither side can be stood on, or the way round to it is a long one, the nearest tile there is. Never one
 * somebody stands on (`blocked`).
 */
export function findPathBeside(m: WorldMap, blocked: ReadonlySet<number>, from: Tile, to: Tile): Tile[] | null {
  const straight = findPath(m, blocked, from, to);
  if (!straight) return null;
  /** Nobody right above or below a tile of their row. */
  const alone = (tx: number) => !blocked.has(tileKey(tx, to.ty - 1)) && !blocked.has(tileKey(tx, to.ty + 1));
  for (const off of [2, 1]) {
    let best: Tile[] | null = null;
    for (const side of [-1, 1]) {
      const tx = to.tx + side * off;
      // Two off, only with clear ground between: never with somebody else, a lamp or a fence between the two of you, nor
      // with somebody a row up or down from there or from where you stop, who would be in reach before them.
      if (!openTile(m, blocked, tx, to.ty) || (off === 2 && !(openTile(m, blocked, to.tx + side, to.ty) && alone(tx) && alone(to.tx + side)))) continue;
      const way = findPath(m, blocked, from, { tx, ty: to.ty }) ?? [];
      const end = way[way.length - 1] ?? from;
      if (end.tx === tx && end.ty === to.ty && way.length <= straight.length + 3 + off && (!best || way.length < best.length)) best = way;
    }
    if (best) return best;
  }
  return straight;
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
 * Given where you stand (`you`), never so far that you would come within a tile of the view's side: by the map's edge
 * you are not in the view's middle, and a third of a narrow phone's window took you off it.
 */
export function leanToward(cam: { x: number; y: number }, who: { x: number; y: number }, viewW: number, viewH: number, m: WorldMap, west = 0, you?: { x: number }): { x: number; y: number } {
  const lean = Math.max(0, who.x + TILE - (cam.x + viewW)) - Math.max(0, cam.x + TILE - who.x);
  if (Math.abs(lean) > viewW / 3 || who.y < cam.y || who.y > cam.y + viewH) return cam;
  let x = cam.x + lean;
  if (you) x = Math.min(you.x - TILE, Math.max(you.x + TILE - viewW, x));
  return { x: Math.min(Math.max(0, m.cols * TILE - viewW), Math.max(0 - west, x)), y: cam.y };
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
 * Something standing across the foot of the view (the first-run hint, the card of who you have walked up to, the action
 * button, a phone's pad), in world pixels: from `left` to `right` across the view, counted from its west side, and its
 * top `rise` above the view's foot.
 */
export type Over = { left: number; right: number; rise: number };

/**
 * How far above the view's foot your feet have to keep, in world pixels, standing `x` from the view's west side, for
 * nothing standing across that foot to lie over you: the top of the highest of `over` that reaches into where you are
 * drawn, and your shadow under your feet. Never less than half a tile. Tested where the camera puts you, not across the
 * middle of the view: by a map's edge, or leant toward whoever greets you, you stand off the middle.
 */
export function floorAt(over: readonly Over[], x: number): number {
  let floor = TILE / 2;
  for (const b of over) if (b.right > b.left && b.left < x + HALF_BODY && b.right > x - HALF_BODY) floor = Math.max(floor, b.rise + UNDER_FEET);
  return floor;
}

/** The picture of a building, in world pixels: its two sides and the top of its roof. */
export type Front = { left: number; right: number; top: number };

/** Who the camera has to keep in the view while it looks at something: each a tile clear of the view's sides, and their feet above the floor. */
type Kept = { x: number; y: number };

/**
 * The camera turned to have a building's picture in the view, as far as it can without losing anyone `keep` names: sideways
 * as little as brings the picture's two sides in (its middle, for one wider than the view), then up until its roof is
 * under the bar (`ceiling`), or until `feet` of the view's height is above your feet, whichever is higher; never so far
 * that anyone kept comes nearer the view's foot than the floor (`over`), nor past the map's top. Only ever up: a camera
 * that shows it already stays as it was. A picture out of the view even then is not looked at.
 */
function lookAt(cam: { x: number; y: number }, front: Front, keep: readonly Kept[], viewW: number, viewH: number, m: WorldMap, west: number, ceiling: number, over: readonly Over[], feet = 0): { x: number; y: number } {
  const maxX = Math.max(0, m.cols * TILE - viewW);
  let least = -west;
  let most = maxX;
  for (const p of keep) {
    least = Math.max(least, p.x + TILE - viewW);
    most = Math.min(most, p.x - TILE);
  }
  let x = cam.x;
  if (front.right - front.left > viewW) x = (front.left + front.right - viewW) / 2;
  else if (front.left < x) x = front.left;
  else if (front.right > x + viewW) x = front.right - viewW;
  x = least <= most ? Math.min(most, Math.max(least, x)) : cam.x;
  if (front.right <= x || front.left >= x + viewW) return cam;
  // The highest the camera may go: the map's top, and everyone kept above the floor.
  let lowest = 0;
  for (const p of keep) lowest = Math.max(lowest, p.y - viewH + floorAt(over, p.x - x));
  let y = front.top - ceiling;
  // A roof that would still be more than a quarter of the view above the bar (a window too short for it): not worth
  // standing you at the foot of the view for.
  if (y < lowest - viewH / 4) y = Infinity;
  if (feet > 0 && keep[0]) y = Math.min(y, keep[0].y - feet * viewH);
  if (!Number.isFinite(y)) return cam;
  y = Math.max(lowest, y);
  return y < cam.y ? { x, y } : { x, y: cam.y };
}

/** What the first camera of a visit has to know, in world pixels (firstCamera). */
export type FirstLook = {
  /** How far past the map's west edge the camera may look (cameraFor's `west`). */
  west?: number;
  /** Whoever greets you as you arrive: in the view too (leanToward). */
  greeter?: { x: number; y: number } | null;
  /** What the street is about: the picture of its best building, the one nearest the way in (the House, in the Heights). */
  sight?: Front | null;
  /** How much of the view's top the bar covers. */
  ceiling?: number;
  /** What stands across the view's foot (floorAt). */
  over?: readonly Over[];
};

/**
 * Where the camera is as you arrive in a street, until your first step: you in the middle of the view (cameraFor), moved
 * sideways to have whoever greets you in it too (leanToward), then looking up at what the street is about, its best
 * building whole above you where the window allows: in the Heights the House's heart window and roof over your head, you
 * and whoever greets you still in the view, your feet above whatever stands across its foot (on a phone, that puts you in
 * its lower third). The page's loop (app/town/TownGame.ts) calls this for every frame before your first step, and the
 * map's own tests call it to see who is on the screen you arrive on.
 */
export function firstCamera(you: { x: number; y: number }, viewW: number, viewH: number, m: WorldMap, look: FirstLook = {}): { x: number; y: number } {
  const west = look.west ?? 0;
  const at = cameraFor(you.x, you.y, viewW, viewH, m, west);
  const greeter = look.greeter ?? null;
  const leant = greeter ? leanToward(at, greeter, viewW, viewH, m, west, you) : at;
  if (!look.sight) return leant;
  // Whoever greets you stays in the view only if the lean had them in it.
  const kept = greeter && greeter.x >= leant.x && greeter.x <= leant.x + viewW && greeter.y >= leant.y && greeter.y <= leant.y + viewH ? [you, greeter] : [you];
  return lookAt(leant, look.sight, kept, viewW, viewH, m, west, look.ceiling ?? 0, look.over ?? []);
}

/**
 * The camera while you stand on a doorstep: raised so your feet are about three quarters of the way down the view, or
 * lower still where that brings the whole front you face into it, its roof under the bar; never so far that your feet
 * come nearer its foot than whatever stands there (`over`), and sideways only as far as the front's sides need. At the
 * House's gate on a laptop that is the whole House over you. Without a front, only the three quarters.
 */
export function doorCamera(cam: { x: number; y: number }, you: { x: number; y: number }, front: Front | null, viewW: number, viewH: number, m: WorldMap, look: { west?: number; ceiling?: number; over?: readonly Over[] } = {}): { x: number; y: number } {
  // No picture to look at: a front no wider than you and with no roof, so only the three quarters count.
  return lookAt(cam, front ?? { left: you.x, right: you.x, top: Infinity }, [you], viewW, viewH, m, look.west ?? 0, look.ceiling ?? 0, look.over ?? [], 3 / 4);
}

/** A window this wide or wider, wider than tall and worked with a mouse or a trackpad, is a laptop's or a desk's: it shows more town (viewScale). */
export const LAPTOP_WIDTH = 1000;

/**
 * How much the world is enlarged on screen, in CSS pixels to one world pixel: about 13 tiles across the shorter side
 * of the view, snapped so that one art pixel covers a whole number of device pixels (crisp at any screen density).
 * A screen denser than the picture is drawn at (MAX_DENSITY) counts as that dense: the snap is to the pixels the
 * picture really has, so its art pixels stay all one size when the browser stretches it the rest of the way.
 *
 * A laptop's or a desk's window (`fine`: a mouse or a trackpad and no touch screen, wider than tall, at least
 * LAPTOP_WIDTH wide) shows more of the town: about thirty tiles across, never fewer than thirteen down, an art pixel
 * still a whole number of the screen's (three of them from 1280 to 1680 wide, four at 1920). Phones, tablets and touch
 * screens keep the rule above.
 *
 * Inside a room (`fit`, its size in tiles, walls included: lib/town-rooms.ts), never smaller than the room with a tile
 * round it and the bar's and the hint's room above and below: a room is small, and drawn as small as the street it
 * was a speck in the dark on a desk's screen.
 */
export function viewScale(viewW: number, viewH: number, dpr: number, fine = false, fit?: { cols: number; rows: number }): number {
  const density = Math.max(MIN_DENSITY, Math.min(MAX_DENSITY, dpr || 1));
  let devicePerArt: number;
  if (fine && viewW > viewH && viewW >= LAPTOP_WIDTH) {
    // As many device pixels to an art pixel as leave twenty-six tiles and a bit across, the most that leaves thirteen down.
    const across = Math.floor((viewW * density) / (26.4 * ART_TILE));
    const down = Math.floor((viewH * density) / (13 * ART_TILE));
    devicePerArt = Math.max(2, Math.min(across, down));
  } else {
    const tile = Math.max(36, Math.min(76, Math.min(viewW, viewH) / 13));
    devicePerArt = Math.max(2, Math.round((tile / ART_TILE) * density));
  }
  if (fit) devicePerArt = Math.max(devicePerArt, Math.min(Math.floor((viewW * density) / ((fit.cols + 2) * ART_TILE)), Math.floor((viewH * density) / ((fit.rows + 4) * ART_TILE))));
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

/** A doorstep, and which way its door is from it: up the street (the default), down from a room's mat. */
export type DoorSpot = { key: string; tx: number; ty: number; toward?: Facing };

/**
 * What the action button does where you stand: talk to the nearest person in reach (the one you face wins a tie), or
 * go into the place whose doorstep you are on. On a doorstep with somebody in reach, what you face has the button:
 * turned to the door it is the door's, unless they are inside it (the show's house, seen through its gate), and
 * turned any other way it is theirs. A place's people stand round its door, so without this a busy door never offered
 * the way in. Null when there is nothing in reach.
 */
export function inReach(w: Walker, people: readonly Reachable[], doors: readonly DoorSpot[]): { kind: "person"; id: string } | { kind: "door"; key: string } | null {
  const ahead = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[w.facing];
  let best: { id: string; score: number } | null = null;
  // The nearest of those inside a place: who you are looking at through its door.
  let within: { id: string; score: number } | null = null;
  for (const p of people) {
    const dx = (p.x - w.x) / TILE;
    const dy = (p.y - w.y) / TILE;
    const d = Math.hypot(dx, dy);
    if (d > (p.inside ? TALK_REACH_INSIDE : TALK_REACH)) continue;
    // Facing them counts for a lot: of two people in reach, the one you look at, even if the other is a little nearer.
    const score = d - 0.9 * ((dx * ahead[0] + dy * ahead[1]) / (d || 1));
    if (!best || score < best.score) best = { id: p.id, score };

    if (p.inside && (!within || score < within.score)) within = { id: p.id, score };
  }
  const here = tileOf(w.x, w.y);
  const door = doors.find((d) => d.tx === here.tx && d.ty === here.ty);

  if (door && w.facing === (door.toward ?? "up")) return within ? { kind: "person", id: within.id } : { kind: "door", key: door.key };

  if (best) return { kind: "person", id: best.id };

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
