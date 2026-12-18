/**
 * The walkable town's loop and input (docs/PRDs/walkable-heartsease.md): one place that reads the keys, the phone
 * pad and a tapped destination, moves your figure in fixed steps (lib/town-walk.ts decides how), eases the camera
 * after you and says who is in reach. It draws nothing: whatever draws (TownWorldScene.ts, PixiJS) is handed the state
 * each frame, and without it the page's own elements are moved instead, so the town works when the picture can't start.
 *
 * The camera is the street's own scroll position, so the page's buttons move with the map for free, a finger can drag
 * the map to look around, and walking brings the camera back.
 */
import {
  FIXED_STEP,
  TILE,
  cameraFor,
  centreOf,
  districtAt,
  easeCamera,
  facingToward,
  findPath,
  findPathBeside,
  fits,
  followPath,
  inReach,
  leanToward,
  raiseFor,
  stepWalker,
  stepsFor,
  tileKey,
  tileOf,
  type DoorSpot,
  type Facing,
  type Reachable,
  type Tile,
  type Walker,
  type WorldMap,
} from "@/lib/town-walk";

/** Someone else on the map: where their feet are, in world pixels, and which way they look. */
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
  people: (Reachable & Tile)[];
  doors: DoorSpot[];
  /** Who speaks first as you arrive: until your first step the camera has them in the view as well. */
  greeter?: { x: number; y: number } | null;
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
  const viewW = () => Math.max(1, (stage.clientWidth - insets.right) / k);
  const viewH = () => Math.max(1, (stage.clientHeight - insets.bottom) / k);
  let moved = false;
  /**
   * Where the camera belongs: you in the middle of what the panels leave and, until your first step, whoever greets you
   * in the view too; then raised as far as it takes to show all of what somebody is saying, your feet never nearer the
   * foot of what is left than half a tile, nor than the page says something stands there (the speech's `floor`).
   *
   * Only for somebody whose feet are in the view as it is: back where you last stood, whoever greets you may be rows
   * away, and room made for words out of sight stood you at the window's foot for nothing. And with less motion asked
   * for, only while you stand: the camera is set, not eased, so room made as you walked past somebody was a cut of the
   * whole picture in the middle of a step, and another as you left.
   */
  const home = (you: { x: number; y: number } = walker) => {
    const at = cameraFor(you.x, you.y, viewW(), viewH(), world.map, west / k);
    const leant = world.greeter && !moved ? leanToward(at, world.greeter, viewW(), viewH(), world.map, west / k) : at;
    if (!speech || (calm && walker.moving)) return leant;
    if (speech.x < leant.x || speech.x > leant.x + viewW() || speech.y < leant.y || speech.y > leant.y + viewH()) return leant;
    return raiseFor(leant, { y: speech.y, above: speech.above / k }, you.y, viewH(), Math.max(TILE / 2, (speech.floor ?? 0) / k));
  };
  let cam = home();
  let following = true;
  /** Where the map was last asked to scroll to, and where the browser then was. */
  let askedLeft = -1;
  let askedTop = -1;
  let setLeft = -1;
  let setTop = -1;
  /** How far the map could scroll when that was last looked at: it changes with the window, the scale and a panel. */
  let roomX = -1;
  let roomY = -1;
  let reach: Reach = null;
  let drawer: GameDrawer | null = null;
  let raf = 0;
  let last = 0;
  let carry = 0;
  let clock = 0;
  let dead = false;
  let wasMoving = false;

  const reachKey = (r: Reach): string | null => (r ? (r.kind === "person" ? r.id : `door:${r.key}`) : null);
  const look = () => {
    const next = inReach(walker, world.people, world.doors);
    // Whoever you walk up to turns to you, and away again when you go.
    for (const p of people) p.facing = next?.kind === "person" && next.id === p.id ? facingToward(p, walker.x, walker.y) : "down";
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
  const show = (dt: number) => {
    you.style.transform = `translate(${(shown.x * k).toFixed(1)}px, ${(shown.y * k).toFixed(1)}px)`;
    you.dataset.facing = walker.facing;
    if (walker.moving !== wasMoving || !walker.moving) {
      you.dataset.x = String(Math.round(walker.x));
      you.dataset.y = String(Math.round(walker.y));
      you.dataset.moving = walker.moving ? "1" : "0";
    }
    if (!drawer) return;
    try {
      drawer.draw(snapshot(), dt);
    } catch (e) {
      drawer = null;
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
    }
    const part = Math.min(1, carry / FIXED_STEP);
    shown = { x: before.x + (walker.x - before.x) * part, y: before.y + (walker.y - before.y) * part };
    clock += elapsed;
    if (walker.moving || wasMoving) look();
    if (wasMoving && !walker.moving) {
      // Stopped beside somebody: you turn to them, as they turned to you.
      const near = reach?.kind === "person" ? reach.id : null;
      const them = near ? world.people.find((p) => p.id === near) : undefined;
      if (them) walker = { ...walker, facing: facingToward(walker, them.x, them.y) };
      opts.onStop(walker.x, walker.y);
    }
    if (following) {
      const want = home(shown);
      cam = calm ? want : easeCamera(cam, want, Math.min(elapsed, 0.1));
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
      world = w;
      people = passers();
      blocked = new Set(w.people.map((p) => tileKey(p.tx, p.ty)));
      if (!fits(world.map, blocked, walker.x, walker.y)) {
        walker = { ...walker, ...nearestFree(walker.x, walker.y) };
        before = walker;
        shown = { x: walker.x, y: walker.y };
      }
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
