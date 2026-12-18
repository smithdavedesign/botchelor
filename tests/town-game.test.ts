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
const start = (people: Record<string, Tile> = {}, from: Tile = { tx: 20, ty: 20 }) => {
  const stage = new Box();
  const nothing = () => {};
  game = createGame({ stage: stage as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world: field(people), scale: 1, start: centreOf(from), calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing });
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
    const you = centreOf({ tx: 20, ty: 20 }).y;
    expect(usual).toBe(Math.round(you - 480 / 2 - 480 / 7));
    game.setSpeech({ y: you - TILE, above: 400 });
    run(2);
    expect(stage.scrollTop).toBe(you - TILE - 400);
    expect(stage.scrollLeft, "and not sideways").toBe(centreOf({ tx: 20, ty: 20 }).x - 240);
    // More than the window has: your feet stay half a tile above its foot, and the top of their words is lost.
    game.setSpeech({ y: you - TILE, above: 470 });
    run(2);
    expect(stage.scrollTop).toBe(you - 480 + TILE / 2);
    game.setSpeech(null);
    run(2);
    expect(stage.scrollTop).toBe(usual);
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
    game.setSpeech({ y: you - TILE, above: 400 });
    run(2);
    expect(you - stage.scrollTop).toBe(320 - TILE / 2);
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
