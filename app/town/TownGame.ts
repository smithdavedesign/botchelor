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
  easeCamera,
  facingToward,
  findPath,
  fits,
  followPath,
  inReach,
  stepWalker,
  stepsFor,
  tileKey,
  tileOf,
  type DoorSpot,
  type Reachable,
  type Tile,
  type Walker,
  type WorldMap,
} from "@/lib/town-walk";

export type GameState = Walker & { camX: number; camY: number; viewW: number; viewH: number; clock: number; goal: { x: number; y: number } | null; reach: string | null };
export type GameWorld = { map: WorldMap; people: (Reachable & Tile)[]; doors: DoorSpot[] };
export type Reach = { kind: "person"; id: string } | { kind: "door"; key: string } | null;
export type GameDrawer = { draw(state: GameState, dt: number): void };

export type GameHandle = {
  setWorld(world: GameWorld): void;
  /** Walk to a point on the map (a tap), or as near as the ground allows. */
  walkTo(x: number, y: number, then?: () => void): void;
  /** Walk up to a tile that may not be free (a person, a doorstep): to it, or to the nearest free tile beside it. */
  walkToTile(t: Tile, then?: () => void): void;
  /** The phone pad: a direction held, or 0,0 on release. */
  setPad(dx: number, dy: number): void;
  setDrawer(drawer: GameDrawer | null): void;
  state(): GameState;
  destroy(): void;
};

type Opts = {
  /** The scrolling element: its scroll position is the camera, and it takes the keys. */
  stage: HTMLElement;
  /** Your figure in the page, moved here every frame (and what a test reads). */
  you: HTMLElement;
  world: GameWorld;
  start: { x: number; y: number };
  /** The visitor asked for less motion: the camera steps instead of gliding. */
  calm: boolean;
  onReach(reach: Reach): void;
  /** The action key (Enter, Space, E) was pressed. */
  onAction(): void;
  /** You stopped: where, so the page can remember it. */
  onStop(x: number, y: number): void;
  onFirstMove(): void;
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
  // A start inside something (the map changed since it was saved): the nearest free tile instead.
  if (!fits(world.map, blocked, walker.x, walker.y)) {
    const t = tileOf(walker.x, walker.y);
    const path = findPath(world.map, new Set(), { tx: 23, ty: 20 }, t) ?? [];
    const c = centreOf(path[path.length - 1] ?? { tx: 23, ty: 20 });
    walker = { ...walker, x: c.x, y: c.y };
  }
  const held = new Set<string>();
  let pad = { dx: 0, dy: 0 };
  let path: Tile[] = [];
  let goal: { x: number; y: number } | null = null;
  let arrive: (() => void) | null = null;
  /** What you were walking up to: on arriving beside it, you turn to face it. */
  let facePoint: { x: number; y: number } | null = null;
  let cam = cameraFor(walker.x, walker.y, stage.clientWidth, stage.clientHeight, world.map);
  let following = true;
  let setLeft = -1;
  let setTop = -1;
  let reach: Reach = null;
  let drawer: GameDrawer | null = null;
  let raf = 0;
  let last = 0;
  let carry = 0;
  let clock = 0;
  let moved = false;
  let dead = false;
  let wasMoving = false;

  const reachKey = (r: Reach): string | null => (r ? (r.kind === "person" ? r.id : `door:${r.key}`) : null);
  const look = () => {
    const next = inReach(walker, world.people, world.doors);
    if (reachKey(next) !== reachKey(reach)) {
      reach = next;
      opts.onReach(reach);
    }
  };
  const scrollTo = (x: number, y: number) => {
    setLeft = Math.round(x);
    setTop = Math.round(y);
    stage.scrollLeft = setLeft;
    stage.scrollTop = setTop;
  };
  const show = (dt: number) => {
    you.style.transform = `translate(${walker.x.toFixed(1)}px, ${walker.y.toFixed(1)}px)`;
    you.dataset.facing = walker.facing;
    if (walker.moving !== wasMoving || !walker.moving) {
      you.dataset.x = String(Math.round(walker.x));
      you.dataset.y = String(Math.round(walker.y));
      you.dataset.moving = walker.moving ? "1" : "0";
    }
    drawer?.draw({ ...walker, camX: stage.scrollLeft, camY: stage.scrollTop, viewW: stage.clientWidth, viewH: stage.clientHeight, clock, goal, reach: reachKey(reach) }, dt);
  };

  const input = (): { dx: number; dy: number } => {
    let dx = pad.dx;
    let dy = pad.dy;
    for (const k of held) {
      const v = KEYS[k];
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
    const before = walker;
    walker = stepWalker(walker, dir, FIXED_STEP, world.map, blocked);
    // Walked into something on the way (someone stepped out since the path was made): stop rather than push.
    if (path.length && !walker.moving && (dir.dx || dir.dy)) {
      path = [];
      goal = null;
      const then = arrive;
      arrive = null;
      then?.();
    }
    if (walker !== before && walker.moving) {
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
    for (let i = 0; i < run.steps; i++) step();
    clock += elapsed;
    if (walker.moving || wasMoving) look();
    if (wasMoving && !walker.moving) opts.onStop(walker.x, walker.y);
    if (following) {
      const want = cameraFor(walker.x, walker.y, stage.clientWidth, stage.clientHeight, world.map);
      cam = calm ? want : easeCamera(cam, want, Math.min(elapsed, 0.1));
      if (Math.round(cam.x) !== stage.scrollLeft || Math.round(cam.y) !== stage.scrollTop) scrollTo(cam.x, cam.y);
    }
    show(elapsed);
    wasMoving = walker.moving;
    raf = requestAnimationFrame(frame);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Keys pressed on a button inside the map are that button's own.
    const onButton = e.target instanceof HTMLElement && e.target !== stage && e.target.closest("button, a");
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (KEYS[k]) {
      e.preventDefault();
      held.add(k);
    } else if (!onButton && (k === "Enter" || k === " " || k === "e")) {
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
    if (Math.abs(stage.scrollLeft - setLeft) > 2 || Math.abs(stage.scrollTop - setTop) > 2) {
      following = false;
      cam = { x: stage.scrollLeft, y: stage.scrollTop };
    }
  };
  // A tab that isn't looked at doesn't run; coming back doesn't jump.
  const onVisible = () => {
    cancelAnimationFrame(raf);
    letGo();
    if (!document.hidden && !dead) {
      last = 0;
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

  const go = (to: Tile, then?: () => void) => {
    const found = findPath(world.map, blocked, tileOf(walker.x, walker.y), to);
    held.clear();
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

  return {
    setWorld(w) {
      world = w;
      blocked = new Set(w.people.map((p) => tileKey(p.tx, p.ty)));
      // Someone now stands where you are: step to the nearest free tile.
      if (!fits(world.map, blocked, walker.x, walker.y)) {
        const free = findPath(world.map, blocked, { tx: 23, ty: 20 }, tileOf(walker.x, walker.y)) ?? [];
        const c = centreOf(free[free.length - 1] ?? { tx: 23, ty: 20 });
        walker = { ...walker, x: c.x, y: c.y };
      }
      look();
    },
    walkTo(x, y, then) {
      go(tileOf(Math.max(0, Math.min(world.map.cols * TILE - 1, x)), Math.max(0, Math.min(world.map.rows * TILE - 1, y))), then);
    },
    walkToTile: go,
    setPad(dx, dy) {
      pad = { dx, dy };
    },
    setDrawer(d) {
      drawer = d;
    },
    state: () => ({ ...walker, camX: stage.scrollLeft, camY: stage.scrollTop, viewW: stage.clientWidth, viewH: stage.clientHeight, clock, goal, reach: reachKey(reach) }),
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
