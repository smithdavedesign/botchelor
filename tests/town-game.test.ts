// The town's loop (app/town/TownGame.ts) on a stand-in for the page: a box that scrolls, and frames the test asks for.
// How a step is taken is tests/town-walk.test.ts; this is what the loop makes of a finger on the map, a tab nobody
// looks at, and somebody who has moved on before you reach them.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createGame, type GameHandle, type GameWorld } from "@/app/town/TownGame";
import { TILE, centreOf, tileOf, type Tile } from "@/lib/town-walk";

const SIZE = 40;

/** An element whose scroll stops at its edges and lands on whole pixels, as a browser's does. */
class Box extends EventTarget {
  clientWidth = 480;
  clientHeight = 480;
  /** What the map's box has past the map, to the west and the south: the page's stylesheet gives it that. */
  past = { left: 0, bottom: 0 };
  style = {};
  dataset = {};
  private left = 0;
  private top = 0;
  private within = (v: number, size: number) => Math.round(Math.max(0, Math.min(size - 480, v)));
  get scrollWidth() {
    return SIZE * TILE + this.past.left;
  }
  get scrollHeight() {
    return SIZE * TILE + this.past.bottom;
  }
  get scrollLeft() {
    return this.left;
  }
  set scrollLeft(v: number) {
    this.left = this.within(v, this.scrollWidth);
  }
  get scrollTop() {
    return this.top;
  }
  set scrollTop(v: number) {
    this.top = this.within(v, this.scrollHeight);
  }
}

let page: Box & { hidden?: boolean };
let next: ((now: number) => void) | null = null;
let now = 0;
let game: GameHandle | null = null;
beforeAll(() => {
  page = new Box();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("HTMLElement", Box);
  vi.stubGlobal("requestAnimationFrame", (f: (now: number) => void) => ((next = f), 1));
  vi.stubGlobal("cancelAnimationFrame", () => (next = null));
});
afterEach(() => {
  game?.destroy();
  page.hidden = false;
});
afterAll(() => vi.unstubAllGlobals());

const frame = () => next?.((now += 1000 / 60));
const run = (seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) frame();
};
/** An open field with the named people on it. */
const field = (people: Record<string, Tile>): GameWorld => ({
  map: { cols: SIZE, rows: SIZE, grid: Array.from({ length: SIZE }, () => "g".repeat(SIZE)), districts: [{ x0: 0, y0: 0, x1: SIZE, y1: SIZE, spawn: { tx: 20, ty: 20 } }] },
  people: Object.entries(people).map(([id, t]) => ({ id, ...t, ...centreOf(t) })),
  doors: [],
});
type Options = Parameters<typeof createGame>[0];
/** You on the field, and whatever else of the loop's options or of the map's box a test sets for itself. */
const start = (people: Record<string, Tile> = {}, from: Tile = { tx: 20, ty: 20 }, more: Partial<Pick<Options, "calm" | "insets" | "west" | "onReach">> & { past?: Box["past"] } = {}) => {
  const { past, ...options } = more;
  const stage = new Box();
  if (past) stage.past = past;
  const nothing = () => {};
  game = createGame({ stage: stage as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world: field(people), scale: 1, start: centreOf(from), calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing, ...options });
  return { stage, game, at: () => tileOf(game!.state().x, game!.state().y) };
};

describe("the town's loop (app/town/TownGame.ts)", () => {
  it("leaves the map where a finger drags it, however slowly, until you walk again", () => {
    const { stage, game } = start();
    run(1);
    const from = stage.scrollLeft;
    for (let i = 0; i < 60; i++) {
      stage.scrollLeft += 1;
      stage.dispatchEvent(new Event("scroll"));
      frame();
    }
    expect(stage.scrollLeft - from).toBe(60);
    run(1);
    expect(stage.scrollLeft - from, "a second after letting go").toBe(60);
    game.setPad(0, -1);
    run(1);
    expect(stage.scrollLeft, "walking").toBe(from);
  });

  it("has all of what somebody says in the view while they say it, and you in your usual place again after", () => {
    const { stage, game } = start();
    run(1);
    const usual = stage.scrollTop;
    // You stand at 984 down the map, 309 from the top of a window 480 high. Somebody a tile above you says something
    // that needs 400 clear over their feet: the camera goes up until it has that.
    const { x, y: you } = centreOf({ tx: 20, ty: 20 });
    expect(usual).toBe(Math.round(you - 480 / 2 - 480 / 7));
    game.setSpeech({ x, y: you - TILE, above: 400 });
    run(2);
    expect(stage.scrollTop).toBe(you - TILE - 400);
    expect(stage.scrollLeft, "and not sideways").toBe(x - 240);
    // More than the window has: your feet stay half a tile above its foot, and the top of their words is lost.
    game.setSpeech({ x, y: you - TILE, above: 470 });
    run(2);
    expect(stage.scrollTop).toBe(you - 480 + TILE / 2);
    game.setSpeech(null);
    run(2);
    expect(stage.scrollTop).toBe(usual);
  });

  it("makes no room for somebody out of sight: far up the street from where you last stood, or past the window's side", () => {
    const { stage, game } = start();
    run(1);
    const usual = stage.scrollTop;
    const { x, y: you } = centreOf({ tx: 20, ty: 20 });
    // Back where you stood last time, whoever greets you may be twelve rows up the street, above the window's top: raised
    // for words nobody could see, the camera stood you at the window's foot.
    game.setSpeech({ x, y: you - 12 * TILE, above: 400 });
    run(2);
    expect(stage.scrollTop).toBe(usual);
    // The same for somebody a row above you and six tiles to the side, in a window that ends five from you.
    game.setSpeech({ x: x + 6 * TILE, y: you - TILE, above: 400 });
    run(2);
    expect(stage.scrollTop).toBe(usual);
    // Two tiles nearer they are in it, and the room is made.
    game.setSpeech({ x: x + 4 * TILE, y: you - TILE, above: 400 });
    run(2);
    expect(stage.scrollTop).toBe(you - TILE - 400);
  });

  it("keeps your feet above what stands across the window's foot, by as much as the page says that is", () => {
    const { stage, game } = start();
    run(1);
    const { x, y: you } = centreOf({ tx: 20, ty: 20 });
    // The first-run hint, its top 120 above the window's foot, and whoever greets you five rows up, in sight: the camera
    // goes up for their words until your feet are at the hint's top, and no further.
    game.setSpeech({ x, y: you - 5 * TILE, above: 400, floor: 120 });
    run(2);
    expect(you - stage.scrollTop).toBe(480 - 120);
    // The card of who you have walked up to, in the middle of a short window worked with a mouse: the same.
    game.setSpeech({ x, y: you - TILE, above: 470, floor: 150 });
    run(2);
    expect(you - stage.scrollTop).toBe(480 - 150);
    // Something lower than half a tile is no reason to stand nearer the foot than that.
    game.setSpeech({ x, y: you - TILE, above: 470, floor: 10 });
    run(2);
    expect(you - stage.scrollTop).toBe(480 - TILE / 2);
  });

  it("with less motion asked for, makes that room once you stand and never in the middle of a walk", () => {
    // Somebody a row above the road, and you walking past them. The page says who speaks as the loop says who is in reach.
    const them = centreOf({ tx: 20, ty: 19 });
    let near = false;
    const { stage, game } = start({ ann: { tx: 20, ty: 19 } }, { tx: 15, ty: 20 }, { calm: true, onReach: (reach) => void (near = reach !== null) });
    run(1);
    const usual = stage.scrollTop;
    let told = false;
    let most = 0;
    let heard = 0;
    game.setPad(1, 0);
    for (let i = 0; i < 2 * 60; i++) {
      if (near !== told) {
        told = near;
        game.setSpeech(near ? { ...them, above: 400 } : null);
      }
      if (near) heard++;
      const was = stage.scrollTop;
      frame();
      most = Math.max(most, Math.abs(stage.scrollTop - was));
    }
    expect(heard, "frames in reach of them on the way past").toBeGreaterThan(20);
    expect(near).toBe(false);
    // The camera is set, not eased: made as they came into reach, the room was one cut of 139 mid-step, and another back.
    expect(most).toBeLessThanOrEqual(4);
    // Stopping beside them is where the one cut belongs.
    game.setPad(-1, 0);
    for (let i = 0; i < 2 * 60 && !near; i++) frame();
    expect(near).toBe(true);
    game.setPad(0, 0);
    game.setSpeech({ ...them, above: 400 });
    run(0.5);
    expect(stage.scrollTop).toBe(them.y - 400);
    expect(stage.scrollTop).toBeLessThan(usual);
  });

  it("looks past the map's west side as far as its box has room, with you in the middle again", () => {
    // A tile from the west side: the camera stops at it, and you stand at the window's edge.
    const { stage, game } = start({}, { tx: 1, ty: 20 });
    run(1);
    expect(stage.scrollLeft).toBe(0);
    expect(game.state().camX).toBe(0);
    // A phone's pad lies over that corner, so the page's stylesheet gives the box 100 more to the west.
    stage.past = { left: 100, bottom: 0 };
    game.setWest(100);
    run(2);
    // The west side of the map is now 100 into the box: the scroll is where it was, and the camera 100 west of the map.
    expect(stage.scrollLeft).toBe(0);
    expect(game.state().camX).toBe(-100);
    // Walking east, the camera comes back over the map and follows as ever.
    game.setPad(1, 0);
    run(3);
    game.setPad(0, 0);
    run(2);
    expect(game.state().camX).toBeGreaterThan(0);
    expect(stage.scrollLeft).toBe(Math.round(game.state().x - 240) + 100);
  });

  it("keeps you in the middle of what a phone's pad leaves of the window, at the map's south end too", () => {
    // Two tiles from the south side: the camera stops there, and you stand 120 from the window's foot, under the pad.
    const { stage, game } = start({}, { tx: 20, ty: 37 });
    run(1);
    const you = centreOf({ tx: 20, ty: 37 }).y;
    expect(stage.scrollTop).toBe(SIZE * TILE - 480);
    expect(you - stage.scrollTop).toBe(360);
    // The pad takes 160 of the window's foot, and the page's stylesheet makes the map's box that much taller.
    stage.past = { left: 0, bottom: 160 };
    game.setInsets({ bottom: 160 });
    run(2);
    // 320 of window is left: you stand where you would in a window that high, with street in front of you.
    expect(you - stage.scrollTop).toBe(Math.round(320 / 2 + 320 / 7));
    // Somebody speaking pulls the camera up for their words, but never puts your feet under the pad.
    game.setSpeech({ x: centreOf({ tx: 20, ty: 37 }).x, y: you - TILE, above: 400 });
    run(2);
    expect(you - stage.scrollTop).toBe(320 - TILE / 2);
  });

  it("opens with you already in the middle of what the pad leaves, when it is told of the pad as it is made", () => {
    // The page can read what lies over the map's edges before it makes the loop. Told only afterwards, the loop opened
    // as if the pad took no room, and the map slid to its place over the first half second of every visit on a phone.
    const south = start({}, { tx: 20, ty: 37 }, { insets: { bottom: 160 }, past: { left: 0, bottom: 160 } });
    const you = centreOf({ tx: 20, ty: 37 }).y;
    expect(you - south.stage.scrollTop).toBe(Math.round(320 / 2 + 320 / 7));
    run(1);
    expect(you - south.stage.scrollTop).toBe(Math.round(320 / 2 + 320 / 7));
    south.game.destroy();
    // The same for the room west of the map, where the pad is with a phone on its side.
    const west = start({}, { tx: 1, ty: 20 }, { west: 100, past: { left: 100, bottom: 0 } });
    expect(west.game.state().camX).toBe(-100);
    expect(west.stage.scrollLeft).toBe(0);
  });

  it("draws at once when its tab is looked at again, and nothing while it isn't", () => {
    const { game } = start();
    let drawn = 0;
    game.setDrawer({ draw: () => void drawn++ });
    run(0.1);
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    const before = drawn;
    run(1);
    expect(drawn).toBe(before);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    expect(drawn).toBe(before + 1);
  });

  it("walks on to where somebody is when the town changes its hour on your way to them", () => {
    const { game, at } = start({ ann: { tx: 35, ty: 20 } });
    let met = 0;
    game.walkUpTo("ann", () => met++);
    run(1);
    expect(at().tx).toBeGreaterThan(20);
    game.setWorld(field({ ann: { tx: 20, ty: 5 } }));
    run(20);
    expect(met).toBe(1);
    expect(at().ty).toBe(5);
    expect(Math.abs(at().tx - 20)).toBe(1);
  });

  it("stops where it is when they have gone home, and meets nobody", () => {
    const { game, at } = start({ ann: { tx: 35, ty: 20 } });
    let met = 0;
    game.walkUpTo("ann", () => met++);
    run(1);
    game.setWorld(field({ bo: { tx: 5, ty: 5 } }));
    const here = at();
    run(5);
    expect(at()).toEqual(here);
    expect(met).toBe(0);
  });

  it("leaves you be when the hour changes after you have turned to something else", () => {
    const { stage, game, at } = start({ ann: { tx: 35, ty: 20 } });
    let met = 0;
    game.walkUpTo("ann", () => met++);
    run(0.5);
    // A key takes over from the walk...
    stage.dispatchEvent(Object.assign(new Event("keydown"), { key: "ArrowDown" }));
    run(0.5);
    stage.dispatchEvent(Object.assign(new Event("keyup"), { key: "ArrowDown" }));
    const here = at();
    game.setWorld(field({ ann: { tx: 20, ty: 5 } }));
    run(5);
    expect(at()).toEqual(here);
    // ...and so does a tap on the ground.
    game.walkUpTo("ann", () => met++);
    game.walkTo(centreOf({ tx: 30, ty: 30 }).x, centreOf({ tx: 30, ty: 30 }).y);
    run(0.5);
    game.setWorld(field({ ann: { tx: 5, ty: 5 } }));
    run(20);
    expect(at()).toEqual({ tx: 30, ty: 30 });
    expect(met).toBe(0);
  });
});
