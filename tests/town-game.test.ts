// The town's loop (app/town/TownGame.ts) on a stand-in for the page: a box that scrolls, and frames the test asks for.
// How a step is taken is tests/town-walk.test.ts; this is what the loop makes of a finger on the map, a tab nobody
// looks at, and somebody who has moved on before you reach them.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createGame, type GameHandle, type GameWorld } from "@/app/town/TownGame";
import { TOWN_SPOTS } from "@/lib/town";
import { townWorld, type TownFacts } from "@/lib/town-now";
import { TILE, centreOf, facingToward, tileOf, type Facing, type Tile } from "@/lib/town-walk";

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

/** An open field with the named people on it, and the one of them who greets you as you arrive, if a test names one. */
const field = (people: Record<string, Tile>, greeter?: string): GameWorld => ({
  map: { cols: SIZE, rows: SIZE, grid: Array.from({ length: SIZE }, () => "g".repeat(SIZE)), districts: [{ x0: 0, y0: 0, x1: SIZE, y1: SIZE, spawn: { tx: 20, ty: 20 } }] },
  people: Object.entries(people).map(([id, t]) => ({ id, ...t, ...centreOf(t) })),
  doors: [],
  greeter: greeter ? { id: greeter, ...centreOf(people[greeter]) } : null,
});

type Options = Parameters<typeof createGame>[0];

/** You on the field, and whatever else of the loop's options or of the map's box a test sets for itself. */
const start = (people: Record<string, Tile> = {}, from: Tile = { tx: 20, ty: 20 }, more: Partial<Pick<Options, "calm" | "insets" | "west" | "onReach">> & { past?: Box["past"]; greeter?: string } = {}) => {
  const { past, greeter, ...options } = more;
  const stage = new Box();

  if (past) stage.past = past;
  const nothing = () => {};

  game = createGame({ stage: stage as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world: field(people, greeter), scale: 1, start: centreOf(from), calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing, ...options });

  return { stage, game, at: () => tileOf(game!.state().x, game!.state().y) };
};

/** Which way somebody on the map looks this frame. */
const facing = (id: string): Facing => game!.state().people.find((p) => p.id === id)!.facing;

/** Every glance somebody took over a while: when it began, how long it lasted and which way it went, sampled each frame. */
const glancesOver = (ids: readonly string[], seconds: number) => {
  const seen = new Map(ids.map((id) => [id, [] as { from: number; to: number; way: Facing[] }[]]));

  for (let i = 0; i < seconds * 60; i++) {
    frame();

    for (const id of ids) {
      const list = seen.get(id)!;
      const now = facing(id);
      const last = list.at(-1);

      if (now === "down") continue;

      if (last && last.to === i - 1) Object.assign(last, { to: i, way: [...last.way, now] });
      else list.push({ from: i, to: i, way: [now] });
    }
  }

  return seen;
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

  // The floor under you was taken from under the window's middle: a hint at the foot to one side stood you on it, and one
  // under the middle lifted you off nothing.
  it("keeps you off what stands across the window's foot where you stand, and not off what stands only under its middle", () => {
    const { stage, game } = start({}, { tx: 2, ty: 20 });
    run(1);
    const { y: you } = centreOf({ tx: 2, ty: 20 });
    const usual = Math.round(you - 480 / 2 - 480 / 7);
    expect(stage.scrollLeft, "at the map's west edge you stand 120 across the window").toBe(0);
    expect(stage.scrollTop).toBe(usual);
    // A box 200 high across the window's foot from 60 to 180: under you, not under the window's middle.
    game.setRoom({ ceiling: 0, over: [{ left: 60, right: 180, rise: 200 }] });
    run(2);
    expect(you - stage.scrollTop).toBe(480 - 200 - TILE / 4);
    // One from 200 to 280: under the middle, not under you.
    game.setRoom({ ceiling: 0, over: [{ left: 200, right: 280, rise: 200 }] });
    run(2);
    expect(stage.scrollTop).toBe(usual);
  });

  // Arriving at the Heights, the House's heart window and roof were over the window's top until you walked up to it.
  it("looks up at the street's best building until your first step, and comes back down once you take it", () => {
    const { x, y: you } = centreOf({ tx: 20, ty: 20 });
    const stage = new Box();
    const nothing = () => {};
    const world = { ...field({}), sight: { left: x - 200, right: x + 200, top: you - 420 } };
    game = createGame({ stage: stage as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world, scale: 1, start: centreOf({ tx: 20, ty: 20 }), calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing });
    run(1);
    // Its top at the window's top, and you lower than usual, still on the screen.
    expect(stage.scrollTop).toBe(you - 420);
    // Known only once the scene has the building's picture, it is looked at from the next frame, not slid to.
    game.setWorld(field({}));
    run(2);
    expect(stage.scrollTop).toBe(Math.round(you - 480 / 2 - 480 / 7));
    game.setWorld(world);
    frame();
    expect(stage.scrollTop).toBe(you - 420);
    game.setPad(1, 0);
    run(0.5);
    game.setPad(0, 0);
    run(2);
    expect(stage.scrollTop).toBe(Math.round(you - 480 / 2 - 480 / 7));
  });

  // On the House's gate the camera stayed where it was: the House's roof cut off over the window's top.
  it("leans up on a door's spot until your feet are three quarters down the window, the front you face in it", () => {
    const { x, y: you } = centreOf({ tx: 20, ty: 20 });
    const stage = new Box();
    const nothing = () => {};
    const world = { ...field({}), doors: [{ key: "door", tx: 20, ty: 20, front: { left: x - 150, right: x + 150, top: you - 330 } }] };
    game = createGame({ stage: stage as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world, scale: 1, start: centreOf({ tx: 20, ty: 20 }), calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing });
    run(1);
    expect(you - stage.scrollTop).toBe(480 * (3 / 4));
    // A step off it, and the camera is its usual self again.
    game.setPad(0, 1);
    run(0.3);
    game.setPad(0, 0);
    run(2);
    expect(game.state().moving).toBe(false);
    expect(stage.scrollTop).toBe(Math.round(game.state().y - 480 / 2 - 480 / 7));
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

  // The final round: on a short window the card of who you met stands beside the pad, and whoever you stand beside could
  // stand over it where you don't, or a row nearer the window's foot than you: kept clear of it only by chance.
  it("keeps whoever you stand beside off what stands across the window's foot where they stand, as it keeps you", () => {
    const { stage, game } = start({ ann: { tx: 21, ty: 21 } });
    run(1);
    expect(game.state().reach, "a tile east of you and a row down: in reach").toBe("ann");
    const you = centreOf({ tx: 20, ty: 20 });
    const ann = centreOf({ tx: 21, ty: 21 });
    // A box 200 high across the window's foot under her and not under you: from 30 to 100 east of your middle.
    const left = you.x - stage.scrollLeft + 30;
    game.setRoom({ ceiling: 0, over: [{ left, right: left + 70, rise: 200 }] });
    run(2);
    expect(ann.y - stage.scrollTop).toBe(480 - 200 - TILE / 4);
    // While she talks the camera goes up for her words, but never so far that she stands on the box again.
    game.setSpeech({ x: ann.x, y: ann.y, above: 470, floor: 0 });
    run(2);
    expect(ann.y - stage.scrollTop).toBe(480 - 200 - TILE / 4);
    // Walked off, out of her reach: you alone again.
    game.setSpeech(null);
    game.setPad(-1, 0);
    run(0.6);
    game.setPad(0, 0);
    run(2);
    expect(game.state().reach).toBe(null);
    expect(stage.scrollTop).toBe(Math.round(game.state().y - 480 / 2 - 480 / 7));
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
    // Two tiles to their side: a tile of clear ground between the two of you.
    expect(Math.abs(at().tx - 20)).toBe(2);
  });

  // The final review: walked up to one of two on a date who stand two along and a row apart, you stopped right over the
  // other one, and the ring, the name and the card named them while the first one's chat was open.
  it("leaves the one you walked up to in reach, not the one beside them a row up or down", () => {
    for (const bo of [{ tx: 22, ty: 21 }, { tx: 22, ty: 19 }]) {
      const { game } = start({ ann: { tx: 20, ty: 20 }, bo }, { tx: 26, ty: 20 });
      let met = 0;
      let then: string | null = null;
      game.walkUpTo("ann", () => {
        met++;
        then = game.state().reach;
      });
      run(4);
      const s = game.state();
      const ann = centreOf({ tx: 20, ty: 20 });
      expect(met).toBe(1);
      expect(then, `Bo at ${bo.tx},${bo.ty}: in reach as you arrive`).toBe("ann");
      expect(s.reach, `Bo at ${bo.tx},${bo.ty}: in reach once you stand`).toBe("ann");
      expect(s.facing, "and you face her").toBe(facingToward(s, ann.x, ann.y));
      game.destroy();
    }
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

// The judges, round 1: every standing person faced the camera, and nobody noticed you until you were in reach. A street
// looked like a line-up of cut-outs.
describe("who faces whom (app/town/TownGame.ts)", () => {
  it("turns anybody within four tiles of you toward you, and back to the front as you walk off", () => {
    start({ east: { tx: 23, ty: 20 }, north: { tx: 20, ty: 17 }, south: { tx: 20, ty: 23 }, corner: { tx: 17, ty: 22 }, far: { tx: 20, ty: 26 }, later: { tx: 15, ty: 20 } });
    run(0.2);
    expect(["east", "north", "south", "corner", "far"].map(facing)).toEqual(["left", "down", "up", "right", "down"]);
    // Somebody five tiles off, until you come within four.
    const them = centreOf({ tx: 15, ty: 20 });
    const off = () => Math.hypot(game!.state().x - them.x, game!.state().y - them.y) / TILE;
    expect(facing("later")).toBe("down");
    game!.setPad(-1, 0);
    run(0.3);
    game!.setPad(0, 0);
    expect(off()).toBeLessThan(4);
    expect(facing("later")).toBe("right");
    game!.setPad(1, 0);
    run(0.45);
    game!.setPad(0, 0);
    run(0.1);
    expect(off()).toBeGreaterThan(4);
    expect(facing("later")).toBe("down");
  });

  it("keeps somebody looking the way they look while you are nearly as far that way: walked past, they turn once", () => {
    const at = (dx: number, dy: number) => {
      const them = centreOf({ tx: 20, ty: 16 });
      const nothing = () => {};

      game?.destroy();
      game = createGame({ stage: new Box() as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world: field({ them: { tx: 20, ty: 16 } }), scale: 1, start: { x: them.x + dx, y: them.y + dy }, calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing });

      return facing("them");
    };

    // Down and a hair more to the side, three tiles off: still to the front, where they looked.
    expect(at(2 * TILE + 4, 2 * TILE)).toBe("down");
    // Clearly to the side: to you.
    expect(at(3 * TILE, TILE)).toBe("right");
  });

  it("faces two who stand side by side in a row toward each other, the nearest two first and then the town's order", () => {
    start(
      {
        // Either side of a door, four tiles apart.
        door1: { tx: 10, ty: 25 },
        door2: { tx: 14, ty: 25 },
        // Five apart is too far, and two rows apart is no row.
        wide1: { tx: 10, ty: 28 },
        wide2: { tx: 15, ty: 28 },
        high: { tx: 10, ty: 32 },
        low: { tx: 12, ty: 34 },
        // Four apart and two apart: the two who are nearer face each other.
        lone: { tx: 10, ty: 20 },
        near1: { tx: 14, ty: 20 },
        near2: { tx: 16, ty: 20 },
        // Three two tiles apart: the two the town lists first.
        mid: { tx: 32, ty: 10 },
        right: { tx: 34, ty: 10 },
        left: { tx: 30, ty: 10 },
      },
      { tx: 38, ty: 38 },
    );
    run(0.2);
    expect([facing("door1"), facing("door2")]).toEqual(["right", "left"]);
    expect(["wide1", "wide2", "high", "low", "lone"].map(facing)).toEqual(["down", "down", "down", "down", "down"]);
    expect([facing("near1"), facing("near2")]).toEqual(["right", "left"]);
    expect([facing("mid"), facing("right"), facing("left")]).toEqual(["right", "left", "down"]);
    // Listed the other way round, the other two.
    game!.destroy();
    start({ left: { tx: 30, ty: 10 }, mid: { tx: 32, ty: 10 }, right: { tx: 34, ty: 10 } }, { tx: 38, ty: 38 });
    run(0.2);
    expect([facing("left"), facing("mid"), facing("right")]).toEqual(["right", "left", "down"]);
  });

  it("faces tonight's two on a date toward each other at their venue, and leaves the rest there looking about", () => {
    // A quiet evening in town, but for a date at the diner: the town stands the two side by side, and others at the door.
    const face = (id: string) => ({ id, name: `${id.replace("house-", "")} Test`, portrait: null, hue: 200 });

    const facts: TownFacts = {
      now: "2026-11-10T19:30:00Z",
      cast: Object.keys(TOWN_SPOTS).map(face),
      onSeason: [],
      lead: null,
      villa: null,
      dates: [{ episode_id: "e1", venue: "late_night_diner", aired: false, a: { ...face("house-teo"), house: true }, b: { ...face("house-kaz"), house: true } }],
      history: {},
      stories: [],
      paper_day: null,
      apart: [],
      race: [],
      ceremony_on: null,
      residents: [],
      overheard: null,
      weather: "clear",
      event: null,
    };

    const view = townWorld(facts, "the-front", "evening")!;
    const there = view.figures.filter((f) => f.place === "late_night_diner");
    const [teo, kaz] = ["house-teo", "house-kaz"].map((id) => there.find((f) => f.id === id)!);
    expect(teo.ty, "side by side").toBe(kaz.ty);
    expect(there.length, "and not alone at the diner").toBeGreaterThan(2);
    const world: GameWorld = { map: view.map, people: view.figures.map((f) => ({ id: f.id, x: f.x, y: f.y, tx: f.tx, ty: f.ty, inside: f.inside })), doors: [] };
    const nothing = () => {};

    game = createGame({ stage: new Box() as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world, scale: 1, start: centreOf(view.spawn), calm: false, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing });
    run(0.2);
    expect([facing(teo.id), facing(kaz.id)]).toEqual(teo.tx < kaz.tx ? ["right", "left"] : ["left", "right"]);

    for (const f of there.filter((g) => g !== teo && g !== kaz)) expect(facing(f.id), f.id).toBe("down");
  });

  it("has everybody else glance to one side every five to nine seconds, for a second and a half to two and a half, then back to the front", () => {
    // Two a few tiles apart in different rows, each the other's nearest; one with nobody near.
    start({ lou: { tx: 10, ty: 10 }, ned: { tx: 14, ty: 12 }, mo: { tx: 30, ty: 30 } }, { tx: 38, ty: 38 });
    const seen = glancesOver(["lou", "ned", "mo"], 60);
    const frames = 1 / 60;

    for (const [id, list] of seen) {
      expect(list.length, `${id}: glances in a minute`).toBeGreaterThanOrEqual(6);
      expect(list.length, `${id}: glances in a minute`).toBeLessThanOrEqual(12);
      expect(list[0].from / 60, `${id}: the first, a moment after they are in the town`).toBeGreaterThanOrEqual(2 - frames);
      expect(list[0].from / 60).toBeLessThanOrEqual(9 + frames);

      for (const [i, g] of list.entries()) {
        // One way, to the side, the whole glance.
        expect(new Set(g.way).size, `${id}'s glance ${i}`).toBe(1);
        expect(["left", "right"]).toContain(g.way[0]);

        // The last may still be going when the minute ends.
        if (i < list.length - 1 || g.to < 60 * 60 - 1) {
          expect((g.to - g.from + 1) / 60, `${id}'s glance ${i}: how long`).toBeGreaterThanOrEqual(1.5 - frames);
          expect((g.to - g.from + 1) / 60, `${id}'s glance ${i}: how long`).toBeLessThanOrEqual(2.5 + frames);
        }

        if (i > 0) {
          expect((g.from - list[i - 1].from) / 60, `${id}'s glance ${i}: since the last began`).toBeGreaterThanOrEqual(5 - frames);
          expect((g.from - list[i - 1].from) / 60, `${id}'s glance ${i}: since the last began`).toBeLessThanOrEqual(9 + frames);
        }
      }
    }

    // Mostly to the nearest person; with nobody near, up and down the street, both ways.
    const ways = (id: string, way: Facing) => seen.get(id)!.filter((g) => g.way[0] === way).length;
    expect(ways("lou", "right")).toBeGreaterThan(ways("lou", "left"));
    expect(ways("ned", "left")).toBeGreaterThan(ways("ned", "right"));
    expect(ways("mo", "left")).toBeGreaterThan(0);
    expect(ways("mo", "right")).toBeGreaterThan(0);
    // Never the town all at once.
    expect(new Set([...seen.values()].map((list) => list[0].from)).size).toBe(3);
  });

  it("with less motion asked for, keeps today's still facing: whoever is in reach looks at you, everybody else to the front", () => {
    start({ talker: { tx: 21, ty: 20 }, near: { tx: 20, ty: 17 }, side1: { tx: 10, ty: 10 }, side2: { tx: 12, ty: 10 }, lone: { tx: 30, ty: 30 } }, { tx: 20, ty: 20 }, { calm: true });
    const looked = new Set<string>();

    for (let i = 0; i < 20 * 60; i++) {
      frame();
      looked.add(["talker", "near", "side1", "side2", "lone"].map(facing).join(" "));
    }

    expect([...looked]).toEqual(["left down down down down"]);
  });

  // The lead's look at the page, 2026-12-18: before your first step whoever greets you glanced about like everybody else,
  // and looked away under their own words.
  it("has whoever greets you look at you until your first step, less motion asked for or not, and then be like everybody else", () => {
    for (const calm of [false, true])
      for (const people of [{ wally: { tx: 27, ty: 19 } }, { wally: { tx: 27, ty: 19 }, ned: { tx: 29, ty: 19 } }] as Record<string, Tile>[]) {
        const named = `${Object.keys(people).join(" and ")}${calm ? ", less motion asked for" : ""}`;
        start(people, { tx: 20, ty: 20 }, { calm, greeter: "wally" });
        const before = new Set<Facing>();

        for (let i = 0; i < 30 * 60; i++) {
          frame();
          before.add(facing("wally"));
        }

        // Seven tiles off, a row up: to the left, where you stand.
        expect([...before], `${named}: before your first step`).toEqual(["left"]);
        game!.setPad(-1, 0);
        run(0.3);
        game!.setPad(0, 0);
        const after = new Set<Facing>();

        for (let i = 0; i < 10 * 60; i++) {
          frame();
          after.add(facing("wally"));
        }

        const alone = !("ned" in people);

        // Beside somebody, to them; on his own, to the front with a glance to one side; with less motion asked for, to the front.
        if (calm) expect([...after], `${named}: after`).toEqual(["down"]);
        else if (!alone) expect([...after], `${named}: after`).toEqual(["right"]);
        else {
          expect(after.has("down"), `${named}: after`).toBe(true);
          expect(after.has("left") || after.has("right"), `${named}: a glance after`).toBe(true);
        }

        game!.destroy();
      }
  });
});

// People stroll (lib/town-stroll.ts walked by the loop): a person's button on the page, with the custom properties the
// loop writes on it, and a stage that can find the buttons, as the page's own does.
class Figure {
  isConnected = true;
  dataset: Record<string, string>;
  private props = new Map<string, string>();
  style = {
    setProperty: (k: string, v: string) => void this.props.set(k, v),
    removeProperty: (k: string) => void this.props.delete(k),
    getPropertyValue: (k: string) => this.props.get(k) ?? "",
  };
  constructor(id: string) {
    this.dataset = { figure: id };
  }
  get dx() {
    return Number(this.style.getPropertyValue("--town-dx") || 0);
  }
  get dy() {
    return Number(this.style.getPropertyValue("--town-dy") || 0);
  }
}

describe("people strolling in the town's loop", () => {
  const ALL = [{ way: "up" as const }, { way: "down" as const }, { way: "left" as const }, { way: "right" as const }];
  const FOLK: Record<string, Tile> = { ann: { tx: 4, ty: 4 }, bea: { tx: 34, ty: 4 }, cal: { tx: 4, ty: 34 }, dot: { tx: 34, ty: 34 }, eve: { tx: 33, ty: 20 } };
  const homes = Object.fromEntries(Object.entries(FOLK).map(([id, t]) => [id, centreOf(t)]));

  /** The field with everybody given every way (or none), you at 20,20, the picture on unless a test says not. */
  const strollStart = (opts: { ways?: boolean; drawer?: boolean; calm?: boolean; draw?: () => void } = {}) => {
    const { ways = true, drawer = true, calm = false } = opts;
    const world = field(FOLK);

    if (ways) world.people = world.people.map((p) => ({ ...p, stroll: ALL }));
    world.mood = { phase: "afternoon", weather: "clear" };
    const figures = Object.keys(FOLK).map((id) => new Figure(id));
    const stage = Object.assign(new Box(), { querySelectorAll: () => figures });
    const nothing = () => {};

    game = createGame({ stage: stage as unknown as HTMLElement, you: new Box() as unknown as HTMLElement, world, scale: 1, start: centreOf({ tx: 20, ty: 20 }), calm, onReach: nothing, onAction: nothing, onStop: nothing, onFirstMove: nothing, onLost: nothing });

    if (drawer) game.setDrawer({ draw: opts.draw ?? nothing });

    return { stage, game, figures, world };
  };

  /** A first step: a moment's walk south, then standing. */
  const firstStep = (g: GameHandle) => {
    g.setPad(0, 1);
    run(0.3);
    g.setPad(0, 0);
  };

  const outOf = (g: GameHandle) => g.state().people.filter((p) => p.x !== homes[p.id].x || p.y !== homes[p.id].y).length;

  it("lets nobody stroll before your first step, without a picture, or with less motion asked for", () => {
    for (const [name, opts, step] of [
      ["before your first step", {}, false],
      ["without a picture", { drawer: false }, true],
      ["with less motion asked for", { calm: true }, true],
    ] as const) {
      const { stage, game, figures } = strollStart(opts);

      if (step) firstStep(game);

      for (let i = 0; i < 20 * 60; i++) {
        frame();
        expect(outOf(game), name).toBe(0);
      }

      expect(figures.every((f) => f.dx === 0 && f.dy === 0 && !("walking" in f.dataset)), name).toBe(true);
      expect((stage.dataset as Record<string, string>).strolls, name).toBeUndefined();
      game.destroy();
    }
  });

  for (const [name, ms] of [["a step a frame", 1000 / 60], ["frames of fifteen steps", 250]] as const) {
    it(`walks people a tile out and back once you have walked, and their buttons go with them (${name})`, () => {
      const { stage, game, figures } = strollStart();
      firstStep(game);
      let ended = 0;
      let walking = 0;
      let standingOut = 0;

      for (let i = 0; i < (30 * 1000) / ms; i++) {
        next?.((now += ms));
        const people = game.state().people;

        for (const f of figures) {
          const p = people.find((q) => q.id === f.dataset.figure)!;
          const h = homes[p.id];
          expect(f.dx).toBeCloseTo(Math.round((p.x - h.x) * 10) / 10, 5);
          expect(f.dy).toBeCloseTo(Math.round((p.y - h.y) * 10) / 10, 5);

          if ("walking" in f.dataset) walking++;
          // Standing (no data-walking): where they stand, or exactly a tile out along one axis.
          else if (f.dx || f.dy) {
            expect(f.dx === 0 || f.dy === 0).toBe(true);
            expect(Math.abs(f.dx + f.dy)).toBe(TILE);
            standingOut++;
          }
        }

        ended = Number((stage.dataset as Record<string, string>).strolls ?? 0);
      }

      expect(ended).toBeGreaterThan(5);
      expect(walking).toBeGreaterThan(0);
      expect(standingOut).toBeGreaterThan(0);
    });
  }

  it("walks you, moves the camera and says who is in reach exactly as with nobody strolling", () => {
    const script = (ways: boolean) => {
      // The same clock for both runs: frame times taken off a later clock differ in their last bits.
      now = 0;
      const { stage, game } = strollStart({ ways });
      const seen: string[] = [];

      const each = (s: number) => {
        for (let i = 0; i < s * 60; i++) {
          frame();
          const st = game.state();
          seen.push(`${st.x},${st.y},${st.facing},${st.camX},${st.camY},${st.reach},${st.goal?.x},${st.scale},${stage.scrollLeft},${stage.scrollTop}`);
        }
      };

      game.setPad(1, 0);
      each(1.5);
      game.setPad(0, 0);
      game.walkTo(centreOf({ tx: 30, ty: 30 }).x, centreOf({ tx: 30, ty: 30 }).y);
      each(4);
      game.walkUpTo("dot");
      each(4);
      each(20);
      game.destroy();

      return seen;
    };

    const a = script(true);
    const b = script(false);
    const at = a.findIndex((x, i) => x !== b[i]);
    expect(at === -1 ? null : `frame ${at}: ${a[at]} vs ${b[at]}`).toBeNull();
  });

  it("has whoever you walk up to back in their place before you are near, and you stop beside their place", () => {
    const { game } = strollStart();
    firstStep(game);
    run(6);
    game.walkUpTo("eve");
    let closest = Infinity;

    for (let i = 0; i < 10 * 60; i++) {
      frame();
      const st = game.state();
      const eve = st.people.find((p) => p.id === "eve")!;
      const d = Math.hypot(st.x - homes.eve.x, st.y - homes.eve.y) / TILE;
      closest = Math.min(closest, d);

      if (d <= 3.2) expect([eve.x, eve.y]).toEqual([homes.eve.x, homes.eve.y]);
    }

    expect(closest).toBeLessThan(2.4);
    expect(game.state().reach).toBe("eve");
  });

  it("turns a stroller the way they go while they walk, and nobody beside an empty place keeps facing it", () => {
    const { game, figures } = strollStart();
    firstStep(game);
    const was = new Map<string, number>();
    let checked = 0;

    for (let i = 0; i < 30 * 60; i++) {
      frame();

      for (const f of figures) {
        const id = f.dataset.figure;
        const p = game.state().people.find((q) => q.id === id)!;
        const off = f.dx + f.dy;

        if ("walking" in f.dataset && was.has(id) && off !== was.get(id)) {
          // Walking out along +x or +y, or back along -x or -y, they face the way they move.
          const moving = f.dx !== 0 ? (off > was.get(id)! ? "right" : "left") : off > was.get(id)! ? "down" : "up";
          expect(p.facing, id).toBe(moving);
          checked++;
        }

        was.set(id, off);
      }
    }

    expect(checked).toBeGreaterThan(10);
  });

  it("brings everybody home when the picture goes, and clears their buttons", () => {
    for (const how of ["setDrawer(null)", "a draw() that throws"] as const) {
      let broken = false;

      const { game, figures } = strollStart({
        draw: () => {
          if (broken) throw new Error("context lost");
        },
      });

      firstStep(game);

      while (outOf(game) === 0) frame();

      if (how === "setDrawer(null)") game.setDrawer(null);
      else broken = true;
      run(0.1);
      expect(outOf(game), how).toBe(0);
      expect(figures.every((f) => f.dx === 0 && f.dy === 0 && !("walking" in f.dataset)), how).toBe(true);
      game.destroy();
    }
  });

  it("keeps a stroller where they were across a new view of the same hour, clears the button of one who no longer strolls, and writes to the button React put up instead of the old one", () => {
    const { game, figures, world } = strollStart();
    firstStep(game);

    while (!figures.every((f) => f.dx || f.dy || f.dataset.figure !== "ann") ) frame();
    const ann = figures[0];
    const at = [ann.dx, ann.dy];
    // A new view: the same people and ways, except that bea strolls no more.
    game.setWorld({ ...world, people: world.people.map((p) => (p.id === "bea" ? { ...p, stroll: undefined } : p)) });
    const bea = figures[1];
    frame();
    expect(Math.abs(ann.dx - at[0]) + Math.abs(ann.dy - at[1])).toBeLessThan(TILE);
    expect([bea.dx, bea.dy]).toEqual([0, 0]);

    // React put up a new button for ann: the old one is cleared and the new one written.
    if (ann.dx || ann.dy) {
      ann.isConnected = false;
      const fresh = new Figure("ann");
      figures[0] = fresh;
      frame();
      frame();
      expect([ann.dx, ann.dy]).toEqual([0, 0]);
      expect(fresh.dx || fresh.dy || game.state().people.find((p) => p.id === "ann")!.x === homes.ann.x).toBeTruthy();
    }
  });
});
