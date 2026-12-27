/**
 * The walkable town's loop and input (docs/PRDs/walkable-heartsease.md): one place that reads the keys, the phone
 * pad and a tapped destination, moves your figure in fixed steps (lib/town-walk.ts decides how), eases the camera
 * after you, says who is in reach and which way everybody standing looks, and, once you have walked, walks people a tile
 * from where they stand and back (lib/town-stroll.ts): never near you, so who is in reach, the camera and walking up read
 * where people stand, nothing else. It draws nothing: whatever draws
 * (TownWorldScene.ts, PixiJS) is handed the state each frame, and without it the page's own elements are moved instead,
 * so the town works when the picture can't start.
 *
 * The camera is the street's own scroll position, so the page's buttons move with the map for free, a finger can drag
 * the map to look around, and walking brings the camera back.
 */
import { seeded } from "@/lib/town-scene-plan";
import { away, homeTown, makeTown, ruled, stepTown, type Mood, type Stroller, type Town, type Way } from "@/lib/town-stroll";
import {
  FIXED_STEP,
  TILE,
  cameraFor,
  centreOf,
  districtAt,
  doorCamera,
  easeCamera,
  facingToward,
  findPath,
  findPathBeside,
  firstCamera,
  fits,
  floorAt,
  followPath,
  inReach,
  raiseFor,
  stepWalker,
  stepsFor,
  tileKey,
  tileOf,
  type DoorSpot,
  type Facing,
  type Front,
  type Over,
  type Reachable,
  type Tile,
  type Walker,
  type WorldMap,
} from "@/lib/town-walk";

/**
 * Someone else on the map: where to draw their feet (where they stand, or between the last two steps of a stroll), in
 * world pixels, which way they look (the loop's `face`, or their stroll's) and whether they walk.
 */
export type Passer = { id: string; x: number; y: number; facing: Facing; moving: boolean };

/** Your own x and y are where to DRAW you: between the loop's last two steps, so a walk is smooth at any frame rate. */
export type GameState = Walker & {
  /** The camera's top-left corner, in world pixels. */
  camX: number;
  camY: number;
  /** The view's size on screen, in CSS pixels. */
  viewW: number;
  viewH: number;
  /** How much the world is enlarged on screen: CSS pixels to one world pixel (lib/town-walk.ts viewScale). */
  scale: number;
  clock: number;
  goal: { x: number; y: number } | null;
  reach: string | null;
  people: readonly Passer[];
  /** Whether you have walked anywhere on this visit. */
  moved: boolean;
};

export type GameWorld = {
  map: WorldMap & { districts: readonly { x0: number; y0: number; x1: number; y1: number; spawn: Tile }[] };
  /**
   * Everyone standing, in the town's own order (lib/town-now.ts townWorld), which at each place lists tonight's two on a
   * date first: of three side by side, those two face each other (`sideBySide`). `stroll`: the tiles beside theirs they
   * may step to and back (lib/town-now.ts giveWays).
   */
  people: (Reachable & Tile & { stroll?: readonly Way[] })[];
  /** The hour and the sky (the view's phase and weather): how often people stroll (lib/town-stroll.ts HOURS, SKIES). */
  mood?: Mood | null;
  /** Each place's doorstep, and the picture of its front: standing there, the camera looks up at it (doorCamera). */
  doors: (DoorSpot & { front?: Front | null })[];
  /** Who speaks first as you arrive: until your first step the camera has them in the view as well, and they look at you. */
  greeter?: { id: string; x: number; y: number } | null;
  /** What the street you arrive in is about (its best building's picture): until your first step the camera looks up at it (firstCamera). */
  sight?: Front | null;
};

export type Reach = { kind: "person"; id: string } | { kind: "door"; key: string } | null;

export type GameDrawer = { draw(state: GameState, dt: number): void };

/** What somebody is saying, as the camera needs it (GameHandle's setSpeech). */
export type Speech = { x: number; y: number; above: number; floor?: number };

export type GameHandle = {
  setWorld(world: GameWorld): void;
  /** Walk to a point on the map (a tap), or as near as the ground allows. */
  walkTo(x: number, y: number, then?: () => void): void;
  /** Walk to a tile that may not be free (a doorstep): to it, or to the nearest free tile. */
  walkToTile(t: Tile, then?: () => void): void;
  /** Walk up to somebody: beside them, where neither of you hides the other. If the town moves them on your way, on to where they are. */
  walkUpTo(id: string, then?: () => void): void;
  /** The phone pad: a direction held, or 0,0 on release. */
  setPad(dx: number, dy: number): void;
  setDrawer(drawer: GameDrawer | null): void;
  /** How much the world is enlarged on screen (CSS pixels to one world pixel). The page's own elements follow `--town-k`. */
  setScale(scale: number): void;
  /** How much of the view a panel covers, in CSS pixels: the camera keeps you in the middle of what is left. */
  setInsets(insets: { right?: number; bottom?: number }): void;
  /**
   * How much wider than the map its box is on the west side, in CSS pixels: what a phone's pad covers of that corner when
   * the phone is on its side. The camera may look that far past the map's west edge, so you stand beside the pad there.
   */
  setWest(px: number): void;
  /**
   * Somebody is saying something over the map: where their feet are (the map's own pixels) and how much has to be clear
   * above them for all of it to show (CSS pixels). The camera makes that room while they speak. Null when nobody is.
   * `floor` is how far above the foot of what the panels leave your own feet have to stay, in CSS pixels: up to the top
   * of whatever stands across the middle of it (the first-run hint, the card of who you have walked up to). Never less
   * than half a tile, which is what it is when left out.
   */
  setSpeech(speech: Speech | null): void;
  /**
   * What lies over the view, in CSS pixels, for the camera to keep clear of: how far down from its top the bar reaches
   * (`ceiling`), and what stands across its foot (`over`: each across from `left` to `right`, counted from the view's west
   * side, its top `rise` above the foot of what the panels leave). Your feet keep above whatever of it reaches where the
   * camera puts you (lib/town-walk.ts floorAt), and a building looked up at keeps its roof under the bar.
   */
  setRoom(room: { ceiling: number; over: readonly Over[] }): void;
  state(): GameState;
  destroy(): void;
};

type Opts = {
  /** The scrolling element: its scroll position is the camera, and it takes the keys. */
  stage: HTMLElement;
  /** Your figure in the page, moved here every frame (and what a test reads). */
  you: HTMLElement;
  world: GameWorld;
  /** CSS pixels to one world pixel when the loop starts (lib/town-walk.ts viewScale). */
  scale: number;
  start: { x: number; y: number };
  /**
   * What lies over the map's edges as the loop starts (GameHandle's setInsets and setWest): the first camera already
   * has you in the middle of what is left. Told only afterwards, it opened as if a phone's pad took no room and slid
   * to its place.
   */
  insets?: { right?: number; bottom?: number };
  west?: number;
  /** The visitor asked for less motion: the camera steps instead of gliding. */
  calm: boolean;
  onReach(reach: Reach): void;
  /** The action key (Enter, Space, E) was pressed. */
  onAction(): void;
  /** You stopped: where, so the page can remember it. */
  onStop(x: number, y: number): void;
  onFirstMove(): void;
  /** The picture failed while drawing: it is asked for no more frames, and the page shows its own map again. */
  onLost(error: unknown): void;
};

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
};

/** How near you come, in tiles, before somebody standing turns to look at you. */
const NOTICED = 4;

/**
 * How far apart along a row, in tiles, two standing are still side by side. The map never stands two people on touching
 * tiles (lib/town-world.ts tooClose keeps a tile of ground between any two places): the nearest two can be is two tiles
 * apart, as a couple on a date and the House's yard stand, and the commonest two at a place stand either side of its door, four apart.
 */
const SIDE_BY_SIDE = 4;

/** Somebody standing on their own looks about: a glance to one side every 5 to 9 seconds (start to start), held 1.5 to 2.5. */
const GLANCE_EVERY = [5, 9] as const;
const GLANCE_FOR = [1.5, 2.5] as const;

/** How far off, in tiles, the nearest person is still somebody a glance goes to. */
const GLANCE_REACH = 6;

type Placed = Reachable & Tile;

/**
 * Who stands side by side with whom: two in one row at most SIDE_BY_SIDE tiles apart, on the same side of a fence, and
 * nobody in the row between them. Each person once: the nearest two first, and of two pairs as near, the one the town
 * lists first (GameWorld's `people`), so of three in a row two tiles apart, the two on a date face each other and the third looks about.
 */
function sideBySide(people: readonly Placed[]): Map<string, Placed> {
  const pairs: { a: Placed; b: Placed; apart: number; first: number; second: number }[] = [];
  people.forEach((a, i) =>
    people.forEach((b, j) => {
      const apart = Math.abs(b.tx - a.tx);

      if (j <= i || b.ty !== a.ty || apart < 1 || apart > SIDE_BY_SIDE || Boolean(b.inside) !== Boolean(a.inside)) return;

      // Somebody between the two is who each of them is beside.
      if (people.some((c) => c.ty === a.ty && Math.min(a.tx, b.tx) < c.tx && c.tx < Math.max(a.tx, b.tx))) return;
      pairs.push({ a, b, apart, first: i, second: j });
    }),
  );
  pairs.sort((p, q) => p.apart - q.apart || p.first - q.first || p.second - q.second);
  const out = new Map<string, Placed>();

  for (const { a, b } of pairs) {
    if (out.has(a.id) || out.has(b.id)) continue;
    out.set(a.id, b);
    out.set(b.id, a);
  }

  return out;
}

/** Where (the x of the feet) each person's nearest neighbour stands, when one is within GLANCE_REACH tiles and not straight above or below. */
function neighbours(people: readonly Placed[]): Map<string, number> {
  const out = new Map<string, number>();

  for (const a of people) {
    let best = (GLANCE_REACH * TILE) ** 2;

    for (const b of people) {
      const d = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;

      if (b.id === a.id || b.x === a.x || d >= best) continue;
      best = d;
      out.set(a.id, b.x);
    }
  }

  return out;
}

/**
 * Toward a point, as facingToward has it, but still the way they already look while that is nearly as near: walked
 * past on a staircase of tiles (paths go four ways), somebody watching you turns once, not at every stair.
 */
function turnedTo(was: Facing, from: { x: number; y: number }, x: number, y: number): Facing {
  const dx = x - from.x;
  const dy = y - from.y;
  const side = Math.abs(dx) * 1.25;
  const along = Math.abs(dy) * 1.25;
  const still = was === "left" ? dx < 0 && side >= Math.abs(dy) : was === "right" ? dx > 0 && side >= Math.abs(dy) : was === "up" ? dy < 0 && along >= Math.abs(dx) : dy > 0 && along >= Math.abs(dx);

  return still ? was : facingToward(from, x, y);
}

/**
 * One person's looking about, on the loop's clock: the glance they are in or will take next (from `at` until `until`),
 * whether it goes to the nearest person or the `way` it goes otherwise (up or down the street), and their own dice.
 */
type Glance = { dice: () => number; at: number; until: number; toward: boolean; way: "left" | "right" };

export function createGame(opts: Opts): GameHandle {
  const { stage, you, calm } = opts;
  let world = opts.world;
  let blocked = new Set<number>(world.people.map((p) => tileKey(p.tx, p.ty)));
  let walker: Walker = { x: opts.start.x, y: opts.start.y, facing: "down", moving: false };

  /** The free tile nearest to a spot that can't be stood on (the map changed, someone stands there), from that part of town's way in. */
  const nearestFree = (x: number, y: number): { x: number; y: number } => {
    const t = tileOf(x, y);
    const { spawn } = districtAt(world.map.districts, t);
    const way = findPath(world.map, blocked, spawn, t) ?? [];

    return centreOf(way[way.length - 1] ?? spawn);
  };

  if (!fits(world.map, blocked, walker.x, walker.y)) walker = { ...walker, ...nearestFree(walker.x, walker.y) };
  /** Where you stood one step ago: you are drawn between there and where you are. */
  let before: Pick<Walker, "x" | "y"> = walker;
  let shown = { x: walker.x, y: walker.y };
  const passers = (): Passer[] => world.people.map((p) => ({ id: p.id, x: p.x, y: p.y, facing: "down", moving: false }));
  let people = passers();
  /** Who stands beside whom, and where each one's nearest neighbour is: they only change with the world. */
  let beside = sideBySide(world.people);
  let nearest = neighbours(world.people);
  /** Everybody's looking about, by id: kept when the hour changes, so the town doesn't all look round at once. */
  const glances = new Map<string, Glance>();
  const held = new Set<string>();
  let pad = { dx: 0, dy: 0 };
  let path: Tile[] = [];
  let goal: { x: number; y: number } | null = null;
  let arrive: (() => void) | null = null;
  /** Who you were last sent to: while there is a goal, you are on your way to them. */
  let toward: string | null = null;
  /** What you were walking up to: on arriving beside it, you turn to face it. */
  let facePoint: { x: number; y: number } | null = null;
  // Everything in here is in world pixels. The screen is `k` times that: the scroll position, the view's size and
  // where your own element sits are converted at the edges, and nowhere else.
  let k = opts.scale > 0 ? opts.scale : 1;
  let insets = { right: Math.max(0, opts.insets?.right ?? 0), bottom: Math.max(0, opts.insets?.bottom ?? 0) };
  /** What the map's box has west of the map itself, in CSS pixels; and who is speaking. */
  let west = Math.max(0, opts.west ?? 0);
  let speech: Speech | null = null;
  /** What lies over the view (setRoom), in CSS pixels. */
  let room: { ceiling: number; over: readonly Over[] } = { ceiling: 0, over: [] };
  const viewW = () => Math.max(1, (stage.clientWidth - insets.right) / k);
  const viewH = () => Math.max(1, (stage.clientHeight - insets.bottom) / k);
  let moved = false;
  /**
   * Where the camera belongs: until your first step, where firstCamera has it (you in the middle of what the panels
   * leave, whoever greets you in the view too, and the street's best building looked up at); after it, you in the middle.
   * Standing on a doorstep it looks up at the front you face (doorCamera), and standing anywhere your feet keep above
   * whatever stands across the view's foot where you are (`room`), and so do the feet of whoever you stand beside: on a
   * short window the card of who you met stands beside the pad, where they may stand over it and you not, or a row
   * nearer the foot than you. Then raised as far as it takes to show all of what somebody is saying, your feet never
   * nearer that foot than the same floor, nor than the speech's own `floor`, and theirs never nearer than their floor.
   *
   * Only for somebody whose feet are in the view as it is: back where you last stood, whoever greets you may be rows
   * away, and room made for words out of sight stood you at the window's foot for nothing. And with less motion asked
   * for, only while you stand: the camera is set, not eased, so room made as you walked past somebody was a cut of the
   * whole picture in the middle of a step, and another as you left.
   */
  /** Who is in reach of you, as the loop last worked it out: somebody, a door, or nobody. */
  let reach: Reach = null;

  const home = (you: { x: number; y: number } = walker) => {
    const over = room.over.map((b) => ({ left: b.left / k, right: b.right / k, rise: b.rise / k }));
    const look = { west: west / k, ceiling: room.ceiling / k, over };
    let at = moved ? cameraFor(you.x, you.y, viewW(), viewH(), world.map, west / k) : firstCamera(you, viewW(), viewH(), world.map, { ...look, greeter: world.greeter, sight: world.sight });
    const near = reach;
    const beside = !walker.moving && near?.kind === "person" ? world.people.find((p) => p.id === near.id) : undefined;
    const kept = beside ? [you, beside] : [you];

    if (!walker.moving) {
      const here = tileOf(walker.x, walker.y);
      const door = world.doors.find((d) => d.tx === here.tx && d.ty === here.ty);

      if (door) at = doorCamera(at, you, door.front ?? null, viewW(), viewH(), world.map, look);
      const most = Math.max(0, world.map.rows * TILE - viewH());

      for (const p of kept) at = { x: at.x, y: Math.max(at.y, Math.min(most, p.y - viewH() + floorAt(over, p.x - at.x))) };
    }

    if (!speech || (calm && walker.moving)) return at;

    if (speech.x < at.x || speech.x > at.x + viewW() || speech.y < at.y || speech.y > at.y + viewH()) return at;
    // The lowest feet the view must keep clear of its foot, each by its own floor: yours, and theirs beside you.
    const lowest = Math.max(you.y + Math.max(floorAt(over, you.x - at.x), (speech.floor ?? 0) / k), ...(beside ? [beside.y + floorAt(over, beside.x - at.x)] : []));

    return raiseFor(at, { y: speech.y, above: speech.above / k }, lowest, viewH(), 0);
  };

  let cam = home();
  let following = true;
  /** The street's best building came into the world before your first step: the camera is there at once, not eased. */
  let jump = false;
  /** Where the map was last asked to scroll to, and where the browser then was. */
  let askedLeft = -1;
  let askedTop = -1;
  let setLeft = -1;
  let setTop = -1;
  /** How far the map could scroll when that was last looked at: it changes with the window, the scale and a panel. */
  let roomX = -1;
  let roomY = -1;
  let drawer: GameDrawer | null = null;
  /** Who may stroll, from the world's people (lib/town-now.ts giveWays). */
  const strollersOf = (w: GameWorld): Stroller[] => w.people.flatMap((p) => (p.stroll?.length ? [{ id: p.id, x: p.x, y: p.y, ways: p.stroll }] : []));
  let town: Town = makeTown(strollersOf(world), walker, null, world.mood);
  /** Each stroller's rules and each person's Passer, by id: face() asks the one, the frame copies into the other. */
  let rules = new Map(town.folk.map((s) => [s.id, s]));
  let byId = new Map(people.map((p) => [p.id, p]));
  /** Each stroller's button as last written (the element, and "dx,dy,walking"); the buttons by id; who left the town at a new view. */
  const written = new Map<string, { el: HTMLElement; said: string }>();
  let buttons = new Map<string, HTMLElement>();
  let lookedFor = -1;
  let gone: string[] = [];
  /** People stroll once you have walked, over the picture, unless less motion is asked for. */
  const strolling = () => moved && drawer !== null && !calm;
  let raf = 0;
  let last = 0;
  let carry = 0;
  let clock = 0;
  let dead = false;
  let wasMoving = false;

  const reachKey = (r: Reach): string | null => (r ? (r.kind === "person" ? r.id : `door:${r.key}`) : null);

  /**
   * Where somebody's glance goes now: to one side while they are in one, else to the front (`front`: down, or what they
   * stand a tile out to look at).
   */
  const glancing = (p: Passer, front: Facing = "down"): Facing => {
    let g = glances.get(p.id);

    if (!g) {
      const dice = seeded(`glance:${p.id}`);
      // The first two seconds after they come into the town at the soonest, the street's spread over the seven after:
      // the street you arrive in is seen as it stands first, and never looks round all at once.
      const at = clock + 2 + dice() * (GLANCE_EVERY[1] - 2);
      g = { dice, at, until: at + GLANCE_FOR[0] + dice() * (GLANCE_FOR[1] - GLANCE_FOR[0]), toward: dice() < 0.65, way: dice() < 0.5 ? "left" : "right" };
      glances.set(p.id, g);
    }

    while (clock >= g.until) {
      g.at += GLANCE_EVERY[0] + g.dice() * (GLANCE_EVERY[1] - GLANCE_EVERY[0]);
      g.until = g.at + GLANCE_FOR[0] + g.dice() * (GLANCE_FOR[1] - GLANCE_FOR[0]);
      g.toward = g.dice() < 0.65;
      g.way = g.dice() < 0.5 ? "left" : "right";
    }

    if (clock < g.at) return front;
    const other = nearest.get(p.id);

    return other !== undefined && g.toward ? (other > p.x ? "right" : "left") : g.way;
  };

  /**
   * Which way everybody standing looks. Whoever is in reach looks at you, as ever, and so does whoever greets you, until
   * your first step: their words are to you. Then, unless less motion is asked for: anybody within NOTICED tiles of you
   * turns to you; two side by side face each other; and everybody else looks to the front, with a glance to one side now
   * and then (to the nearest person, or up or down the street). With less motion asked for, everybody else keeps to the front.
   * Somebody walking a stroll, turned to go or just come looks the way the stroll has them; standing a tile out, at what
   * they came to, with a glance aside now and then; and whoever stands beside somebody who has stepped out no longer
   * faces the empty place.
   */
  const face = (r: Reach) => {
    const talking = r?.kind === "person" ? r.id : null;
    const greets = moved ? null : (world.greeter?.id ?? null);
    const seen = (NOTICED * TILE) ** 2;

    for (const p of people) {
      const s = rules.get(p.id);

      // Walking a stroll, turned to go or just come: the way the stroll has them (the frame copies it).
      if (s && ruled(s)) continue;

      if (p.id === talking || p.id === greets) p.facing = facingToward(p, walker.x, walker.y);
      else if (calm) p.facing = "down";
      else if ((p.x - walker.x) ** 2 + (p.y - walker.y) ** 2 <= seen) p.facing = turnedTo(p.facing, p, walker.x, walker.y);
      else {
        // A tile out on a stroll they look at what they came to (a window, a stall, a lamp), not at whoever they stand beside at home.
        const out = s !== undefined && away(s);
        const other = out ? undefined : beside.get(p.id);
        const theirs = other ? rules.get(other.id) : undefined;
        const there = other !== undefined && !(theirs && (away(theirs) || ruled(theirs)));
        p.facing = other && there ? (other.x > p.x ? "right" : "left") : glancing(p, s?.gaze ?? "down");
      }
    }
  };

  const look = () => {
    const next = inReach(walker, world.people, world.doors);
    // Whoever you walk up to turns to you, and away again when you go.
    face(next);

    if (reachKey(next) !== reachKey(reach)) {
      reach = next;
      opts.onReach(reach);
    }
  };

  /**
   * Put the camera (world pixels) where the screen scrolls to. What is kept is where the browser really went: it stops
   * at the map's edge (a panel closing takes its strip of room away mid-glide), and a scroll it cut short must not be
   * read below as a finger's drag, which would leave the camera where it stopped.
   */
  const scrollTo = (x: number, y: number) => {
    askedLeft = onScreen(x) + west;
    askedTop = onScreen(y);
    stage.scrollLeft = askedLeft;
    stage.scrollTop = askedTop;
    setLeft = stage.scrollLeft;
    setTop = stage.scrollTop;
  };

  /**
   * The map's box has changed size since it was last looked at (the window, the scale, a panel opening or closing beside
   * it): the browser may have moved the scroll to fit, so the camera goes on from where that left it. Says whether it had.
   */
  const refit = (): boolean => {
    const x = stage.scrollWidth - stage.clientWidth;
    const y = stage.scrollHeight - stage.clientHeight;

    if (x === roomX && y === roomY) return false;
    roomX = x;
    roomY = y;
    setLeft = stage.scrollLeft;
    setTop = stage.scrollTop;
    cam = { x: (setLeft - west) / k, y: setTop / k };

    return true;
  };

  /** World pixels as a scroll position: on one of the screen's own pixels, which on a dense screen are finer than CSS ones. */
  const onScreen = (px: number): number => {
    const d = Math.max(1, window.devicePixelRatio || 1);

    return Math.round(px * k * d) / d;
  };

  // A browser that rounds a scroll to whole CSS pixels puts the buttons that little bit off; the picture still gets the
  // camera's own place, so a walk doesn't judder.
  const seenFrom = (want: number, scrolled: number): number => (following && Math.abs(want * k - scrolled) < 1 ? want : scrolled / k);
  /** The map's own west edge is `west` into its box: the scroll position counts from the box's. */
  const scrolledX = () => stage.scrollLeft - west;

  const snapshot = (): GameState => ({
    ...walker,
    ...shown,
    camX: seenFrom(cam.x, scrolledX()),
    camY: seenFrom(cam.y, stage.scrollTop),
    viewW: stage.clientWidth,
    viewH: stage.clientHeight,
    scale: k,
    clock,
    goal,
    reach: reachKey(reach),
    people,
    moved,
  });

  /** The button that is somebody's now: React may have put up another one. Looked for again at most once a frame. */
  const buttonOf = (id: string): HTMLElement | undefined => {
    let el = buttons.get(id);

    if ((!el || !el.isConnected) && lookedFor !== clock) {
      lookedFor = clock;
      buttons = new Map([...stage.querySelectorAll<HTMLElement>("button.town-figure[data-figure]")].map((b) => [b.dataset.figure ?? "", b]));
      el = buttons.get(id);
    }

    return el;
  };

  const put = (el: HTMLElement, dx: number, dy: number, walking: boolean) => {
    if (dx || dy) {
      el.style.setProperty("--town-dx", String(dx));
      el.style.setProperty("--town-dy", String(dy));
    } else {
      el.style.removeProperty("--town-dx");
      el.style.removeProperty("--town-dy");
    }

    if (walking) el.dataset.walking = "";
    else delete el.dataset.walking;
  };

  /**
   * Each stroller's button goes with them (app/ux/town.css: `--town-dx`, `--town-dy`, how far from where they stand in
   * world pixels; `data-walking` while they walk), written only when it changes, to the button there is now; and the
   * stage's `data-strolls` counts the walks that ended while people stroll, for the page to lay the names out again.
   * With nobody who strolls and nothing written, no element is touched, the stage included.
   */
  const writeStrolls = () => {
    if (!town.folk.length && !written.size && !gone.length) return;

    for (const s of town.folk) {
      const p = byId.get(s.id);
      const dx = p ? Math.round((p.x - s.hx) * 10) / 10 : 0;
      const dy = p ? Math.round((p.y - s.hy) * 10) / 10 : 0;
      const walking = Boolean(p?.moving) && (dx !== 0 || dy !== 0);
      const said = dx || dy ? `${dx},${dy},${walking}` : "";
      const was = written.get(s.id);

      if (!said && !was) continue;
      const el = buttonOf(s.id);

      if (was && was.el !== el) put(was.el, 0, 0, false);

      if (!el) {
        written.delete(s.id);
        continue;
      }

      if (was?.el === el && was.said === said) continue;
      put(el, dx, dy, walking);

      if (said) written.set(s.id, { el, said });
      else written.delete(s.id);
    }

    for (const id of gone) {
      const was = written.get(id);

      if (was) put(was.el, 0, 0, false);
      written.delete(id);
    }

    gone = [];
    const count = strolling() ? String(town.ended) : undefined;

    if (stage.dataset.strolls !== count) {
      if (count === undefined) delete stage.dataset.strolls;
      else stage.dataset.strolls = count;
    }
  };

  const show = (dt: number) => {
    you.style.transform = `translate(${(shown.x * k).toFixed(1)}px, ${(shown.y * k).toFixed(1)}px)`;
    you.dataset.facing = walker.facing;

    if (walker.moving !== wasMoving || !walker.moving) {
      you.dataset.x = String(Math.round(walker.x));
      you.dataset.y = String(Math.round(walker.y));
      you.dataset.moving = walker.moving ? "1" : "0";
    }

    writeStrolls();

    if (!drawer) return;

    try {
      drawer.draw(snapshot(), dt);
    } catch (e) {
      drawer = null;
      homeTown(town);
      opts.onLost(e);
    }
  };

  const input = (): { dx: number; dy: number } => {
    let dx = pad.dx;
    let dy = pad.dy;

    for (const key of held) {
      const v = KEYS[key];

      if (v) {
        dx += v[0];
        dy += v[1];
      }
    }

    return { dx, dy };
  };

  const step = () => {
    let dir = input();

    if (dir.dx || dir.dy) {
      // A hand on the keys or the pad takes over from a tapped destination.
      path = [];
      goal = null;
      arrive = null;
    } else if (path.length) {
      const f = followPath(walker, path);
      path = f.rest;
      dir = f.dir;

      if (!path.length) {
        goal = null;
        const then = arrive;
        arrive = null;
        walker = { ...walker, moving: false };

        if (facePoint && Math.hypot(facePoint.x - walker.x, facePoint.y - walker.y) > 8) walker = { ...walker, facing: facingToward(walker, facePoint.x, facePoint.y) };
        facePoint = null;
        look();
        then?.();
      }
    }

    const was = walker;
    walker = stepWalker(walker, dir, FIXED_STEP, world.map, blocked);

    // Walked into something on the way (someone stepped out since the path was made): stop rather than push.
    if (path.length && !walker.moving && (dir.dx || dir.dy)) {
      path = [];
      goal = null;
      const then = arrive;
      arrive = null;
      then?.();
    }

    if (walker !== was && walker.moving) {
      following = true;

      if (!moved) {
        moved = true;
        opts.onFirstMove();
      }
    }
  };

  const frame = (now: number) => {
    if (dead) return;
    const elapsed = last ? (now - last) / 1000 : FIXED_STEP;
    last = now;
    const run = stepsFor(carry, elapsed);
    carry = run.carry;

    for (let i = 0; i < run.steps; i++) {
      before = walker;
      step();

      if (strolling()) stepTown(town, walker, goal && toward ? toward : null);
    }

    const part = Math.min(1, carry / FIXED_STEP);
    shown = { x: before.x + (walker.x - before.x) * part, y: before.y + (walker.y - before.y) * part };

    // Everybody who strolls is drawn between their last two steps, as you are, and faces the way the stroll has them while
    // it does. Drawn between two different points is walking, the step a walk ends on included.
    for (const s of town.folk) {
      const p = byId.get(s.id);

      if (!p) continue;
      p.x = s.wasX + (s.x - s.wasX) * part;
      p.y = s.wasY + (s.y - s.wasY) * part;
      p.moving = s.moving || s.x !== s.wasX || s.y !== s.wasY;

      if (ruled(s)) p.facing = s.facing;
    }

    clock += elapsed;

    if (walker.moving || wasMoving) look();
    // Standing still, the town still looks about (a glance now and then), unless less motion is asked for.
    else if (!calm) face(reach);

    if (wasMoving && !walker.moving) {
      // Stopped beside somebody: you turn to them, as they turned to you.
      const near = reach?.kind === "person" ? reach.id : null;
      const them = near ? world.people.find((p) => p.id === near) : undefined;

      if (them) walker = { ...walker, facing: facingToward(walker, them.x, them.y) };
      opts.onStop(walker.x, walker.y);
    }

    if (following) {
      const want = home(shown);
      cam = calm || jump ? want : easeCamera(cam, want, Math.min(elapsed, 0.1));
      jump = false;
      const x = onScreen(cam.x) + west;
      const y = onScreen(cam.y);

      // Off by as much as `onScroll` takes for a finger's drag, and no less: a slow drag would be put back every frame.
      if (x !== askedLeft || y !== askedTop || Math.abs(x - stage.scrollLeft) > 2 || Math.abs(y - stage.scrollTop) > 2) scrollTo(cam.x, cam.y);
    }

    // A box that changed without a scroll is noticed here: left for the next scroll, that one would pass for the browser's
    // own, and whoever made it (a finger, the Tab key) would be pulled back.
    refit();
    show(elapsed);
    wasMoving = walker.moving;
    raf = requestAnimationFrame(frame);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Keys pressed on a button inside the map are that button's own.
    const onButton = e.target instanceof HTMLElement && e.target !== stage && e.target.closest("button, a");
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    if (KEYS[key]) {
      e.preventDefault();
      held.add(key);
    } else if (!onButton && (key === "Enter" || key === " " || key === "e")) {
      e.preventDefault();

      if (!e.repeat) opts.onAction();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  };

  const letGo = () => {
    held.clear();
    pad = { dx: 0, dy: 0 };
  };

  // A finger dragged the map: the camera is theirs until they walk again.
  const onScroll = () => {
    // Unless the map's box has just changed size: then it was the browser, fitting the scroll to the new one.
    if (refit()) return;

    if (Math.abs(stage.scrollLeft - setLeft) > 2 || Math.abs(stage.scrollTop - setTop) > 2) {
      following = false;
      cam = { x: scrolledX() / k, y: stage.scrollTop / k };
    }
  };

  // A tab that isn't looked at doesn't run; coming back doesn't jump.
  const onVisible = () => {
    cancelAnimationFrame(raf);
    letGo();

    if (!document.hidden && !dead) {
      last = 0;
      // The picture may be gone from a tab nobody looked at, and it is only drawn when something in it changes.
      show(0);
      raf = requestAnimationFrame(frame);
    }
  };

  stage.addEventListener("keydown", onKeyDown);
  stage.addEventListener("keyup", onKeyUp);
  stage.addEventListener("blur", letGo, true);
  stage.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVisible);
  scrollTo(cam.x, cam.y);
  look();
  show(0);
  raf = requestAnimationFrame(frame);

  const go = (to: Tile, then?: () => void, way = findPath) => {
    const found = way(world.map, blocked, tileOf(walker.x, walker.y), to);
    held.clear();
    toward = null;
    following = true;
    facePoint = centreOf(to);

    if (!found || !found.length) {
      if (Math.hypot(facePoint.x - walker.x, facePoint.y - walker.y) > 8) walker = { ...walker, facing: facingToward(walker, facePoint.x, facePoint.y) };
      facePoint = null;
      look();
      path = [];
      goal = null;
      arrive = null;
      then?.();

      return;
    }

    path = found;
    goal = centreOf(found[found.length - 1]);
    arrive = then ?? null;
  };

  const walkUpTo = (id: string, then?: () => void) => {
    const them = world.people.find((p) => p.id === id);

    if (!them) {
      // Gone home: nobody to walk to, and nothing to open there.
      path = [];
      goal = null;
      arrive = null;

      return;
    }

    go(them, then, findPathBeside);
    toward = id;
  };

  return {
    setWorld(w) {
      // Known once its picture is (the scene's), the street's best building is looked at from the first frame it shows.
      if (!moved && !world.sight && w.sight) jump = true;
      world = w;
      people = passers();
      byId = new Map(people.map((p) => [p.id, p]));
      beside = sideBySide(w.people);
      nearest = neighbours(w.people);
      blocked = new Set(w.people.map((p) => tileKey(p.tx, p.ty)));

      if (!fits(world.map, blocked, walker.x, walker.y)) {
        walker = { ...walker, ...nearestFree(walker.x, walker.y) };
        before = walker;
        shown = { x: walker.x, y: walker.y };
      }

      // Whoever strolls on in the new view keeps where they are; whoever no longer strolls has their button put back.
      const next = makeTown(strollersOf(w), walker, town, w.mood);
      const kept = new Set(next.folk.map((s) => s.id));
      gone.push(...[...written.keys()].filter((id) => !kept.has(id)));
      town = next;
      rules = new Map(town.folk.map((s) => [s.id, s]));
      look();

      // The town changed its hour while you were on your way to somebody: they may stand somewhere else now.
      if (goal && toward) walkUpTo(toward, arrive ?? undefined);
    },
    walkTo(x, y, then) {
      go(tileOf(Math.max(0, Math.min(world.map.cols * TILE - 1, x)), Math.max(0, Math.min(world.map.rows * TILE - 1, y))), then);
    },
    walkToTile(t, then) {
      go(t, then);
    },
    walkUpTo,
    setPad(dx, dy) {
      pad = { dx, dy };
    },
    setDrawer(d) {
      drawer = d;

      if (!d) homeTown(town);
    },
    setScale(next) {
      if (!(next > 0) || next === k) return;
      k = next;
      // The same spot stays under you: no easing across a change of size.
      following = true;
      cam = home();
      scrollTo(cam.x, cam.y);
      show(0);
    },
    setInsets(next) {
      const right = Math.max(0, next.right ?? 0);
      const bottom = Math.max(0, next.bottom ?? 0);

      if (right === insets.right && bottom === insets.bottom) return;
      insets = { right, bottom };
      following = true;
    },
    setWest(px) {
      const next = Math.max(0, px);

      if (next === west) return;
      west = next;
      // The map's box has changed with it, and the same spot stays under you: as for a change of scale.
      following = true;
      cam = home();
      scrollTo(cam.x, cam.y);
      show(0);
    },
    setSpeech(next) {
      speech = next;
    },
    setRoom(next) {
      room = { ceiling: Math.max(0, next.ceiling), over: next.over };
    },
    state: snapshot,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      stage.removeEventListener("keydown", onKeyDown);
      stage.removeEventListener("keyup", onKeyUp);
      stage.removeEventListener("blur", letGo, true);
      stage.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisible);
    },
  };
}
