// The town as a picture (app/town/TownWorldScene.ts): when it is drawn, how big, and what is in it. The sprites are
// PixiJS's own; only the part that needs a screen, its Application, is a stand-in that counts what it is asked to draw.
import { GlProgram, type Container, type RenderGroup, type Sprite } from "pixi.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameState } from "@/app/town/TownGame";
import { mountWorldScene } from "@/app/town/TownWorldScene";
import art from "@/lib/town-art.json";
import type { TownWorldView } from "@/lib/town-now";
import { SPRITE_H, SPRITE_W, VISITOR_LOOKS } from "@/lib/town-sprite";
import { TILE } from "@/lib/town-walk";
import { buildWorld } from "@/lib/town-world";

type Screen = { options: Record<string, unknown>; stage: Container; canvas: HTMLCanvasElement; renderer: { context: { isLost: boolean } }; drawn: number; gone: boolean };

/** `inked`: whether the baked sheet has anything drawn at one of its pixels. `sheets`: every person's sheet drawn, in order, open or shut-eyed. */
const pixi = vi.hoisted(() => ({ screens: [] as unknown[], missing: "", broken: false, inked: (_x: number, _y: number): boolean => true, sheets: [] as { blink: boolean }[] }));

vi.mock("pixi.js/unsafe-eval", () => ({}));

// The people's own drawing, as it is, with a note of each sheet it is asked for.
vi.mock("@/lib/town-sprite", async (original) => {
  const real = await original<typeof import("@/lib/town-sprite")>();

  const drawSheet: typeof real.drawSheet = (look, opts) => {
    pixi.sheets.push({ blink: opts?.blink === true });

    return real.drawSheet(look, opts);
  };

  return { ...real, drawSheet };
});

vi.mock("pixi.js", async (original) => {
  const real = await original<typeof import("pixi.js")>();
  /** What Pixi does to its lists of changes when it draws. */
  const pipe = { updateRenderable() {} };

  type Seen = Container & { didViewUpdate?: boolean; globalDisplayStatus: number };

  /** Everything shown in a group, down to where another group begins: what Pixi lays out again when the group's shape changed. */
  const shown = (c: Seen, root: boolean): Seen[] => (c.globalDisplayStatus < 7 || (c.renderGroup && !root) ? [] : [c, ...(c.children as Seen[]).flatMap((k) => shown(k, false))]);

  const settle = (g: RenderGroup) => {
    g.instructionSet.renderPipes = { sprite: pipe, tilingSprite: pipe };
    const laidOut = g.structureDidChange;
    real.updateRenderGroupTransforms(g);

    // As its RenderGroupSystem does, every picture that changed (a sprite given another texture) is let go of once it is
    // drawn, so that its next change is noted again: all that is shown when the group is laid out again (a sprite that
    // turned visible), else those on its list. Only the ones that moved were, and a figure that breathed once stood still for good.
    if (laidOut) for (const c of shown(g.root as Seen, true)) c.didViewUpdate = false;
    const { list, index } = g.childrenRenderablesToUpdate;

    for (let i = 0; i < index; i++) if (list[i].didViewUpdate) g.updateRenderable(list[i] as Parameters<RenderGroup["updateRenderable"]>[0]);
    g.structureDidChange = false;
    g.childrenRenderablesToUpdate.index = 0;
    g.renderGroupChildren.forEach(settle);
  };

  class Application {
    options = {};
    stage = new real.Container();
    canvas = document.createElement("canvas");
    renderer = { context: { isLost: false }, resize() {} };
    drawn = 0;
    gone = false;
    async init(options: object) {
      this.options = options;
      pixi.screens.push(this);
    }
    render() {
      this.stage.enableRenderGroup();
      settle(this.stage.renderGroup!);
      this.drawn++;
    }
    destroy() {
      this.gone = true;

      if (pixi.broken) throw new Error("the context is lost");
    }
  }

  const load = async ({ src }: { src: string }) => {
    if (pixi.missing && src.includes(pixi.missing)) throw new Error(`no ${src}`);

    return new real.Texture({ source: new real.TextureSource({ resource: {}, width: 2048, height: 2048 }) });
  };

  return { ...real, Application, Assets: { load } };
});

/** A canvas with nothing behind it, but for what `inked` says of the piece of the sheet that was drawn on it. */
class Canvas extends EventTarget {
  width = 0;
  height = 0;
  className = "";
  style = { width: "", height: "" };
  dataset = {};
  removed = false;
  setAttribute() {}
  remove() {
    this.removed = true;
  }
  getContext() {
    let from = [0, 0];

    return {
      fillStyle: "",
      fillRect() {},
      putImageData() {},
      drawImage: (_: unknown, x: number, y: number) => void (from = [x, y]),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (pixi.inked(from[0] + ((i >> 2) % w), from[1] + Math.floor(i / 4 / w)) ? 255 : 0)) }),
    };
  }
}

beforeAll(() => {
  vi.stubGlobal("HTMLCanvasElement", Canvas);
  vi.stubGlobal("document", { createElement: () => new Canvas() });
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("ImageData", class {});
  // Half the town's pictures may still be missing while they are being drawn (tests/town-things.test.ts says which).
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  pixi.screens.length = 0;
  pixi.missing = "";
  pixi.broken = false;
  pixi.inked = () => true;
  pixi.sheets.length = 0;
});

const map = buildWorld();
const someone = { id: "cora", look: VISITOR_LOOKS[1].look, bubble: null, marker: "paper", greets: false };
const at = (tx: number, ty: number) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
const HERE = at(44, 32);

/** The small figure whose feet are at a point of the map (its own pixels), in the layer of everything standing. */
const figureAt = (world: Container, { x, y }: { x: number; y: number }) =>
  (world.children.find((layer) => layer.sortableChildren)!.children as Sprite[]).find((s) => s.pivot.x === SPRITE_W / 2 && s.pivot.y === SPRITE_H - 2 && Math.abs(s.x - x / 3) < 1e-6 && Math.abs(s.y - y / 3) < 1e-6)!;

/** Which of the six pictures of its row a figure shows (two standing, four walking), and which row (down, up, side). */
const cell = (s: Sprite) => ({ col: s.texture.frame.x / SPRITE_W, row: s.texture.frame.y / SPRITE_H });

/** Runs of frames alike, as [what, how many frames]. */
const runs = <T,>(list: readonly T[]): [T, number][] => list.reduce<[T, number][]>((out, v) => (out.length && out[out.length - 1][0] === v ? (out[out.length - 1][1]++, out) : [...out, [v, 1]]), []);

/** The town on a 1000 by 700 window at 4 CSS pixels to an art pixel, you on the main road, Cora ten steps to your right. */
async function town(phase = "afternoon", calm = true, weather = "clear", figures: object[] = [{ ...someone, ...at(54, 32) }]) {
  const box = { clientWidth: 1000, clientHeight: 700, prepend() {} };
  const view = { phase, weather, map, places: map.buildings, figures, spawn: { tx: 44, ty: 32 } } as unknown as TownWorldView;
  const scene = await mountWorldScene({ frame: box as unknown as HTMLElement, view, look: VISITOR_LOOKS[0].id, calm });
  const state = { ...HERE, facing: "down", moving: false, scale: 4 / 3, clock: 0, goal: null, reach: null, moved: false, people: [{ id: "cora", ...at(54, 32), facing: "down", moving: false }] } as unknown as GameState;
  const screen = pixi.screens.at(-1) as Screen;

  /** One frame, the camera on you unless told otherwise. */
  const draw = (change: Partial<GameState> = {}, dt = 1 / 60) => {
    Object.assign(state, change, { clock: state.clock + dt });

    if (change.camX === undefined) Object.assign(state, { camX: state.x - box.clientWidth / state.scale / 2, camY: state.y - box.clientHeight / state.scale / 2 });
    scene.draw(state, dt);
  };

  const [, world, , heads] = screen.stage.children;

  return { box, scene, screen, draw, world, heads };
}

describe("the town's picture (app/town/TownWorldScene.ts)", () => {
  it("is enlarged as much as the page says, also when the page says so a frame after the window changed", async () => {
    const { box, draw, world, heads } = await town();
    draw();
    expect(world.scale.x).toBe(4);
    // The window grows: this frame still has the old scale, the next one the new.
    Object.assign(box, { clientWidth: 1920, clientHeight: 945 });
    draw();
    draw({ scale: 5 / 3 });
    expect(world.scale.x).toBe(5);
    expect(heads.scale.x).toBe(5);
  });

  it("fills the window after the browser's zoom, which changes the window but not the canvas's own pixels", async () => {
    const { box, draw, screen } = await town();
    draw();
    expect(screen.canvas.style.width).toBe("1000px");
    Object.assign(box, { clientWidth: 800, clientHeight: 560 });
    vi.stubGlobal("window", { devicePixelRatio: 1.25 });
    draw();
    expect([screen.canvas.style.width, screen.canvas.style.height]).toEqual(["800px", "560px"]);
    vi.stubGlobal("window", { devicePixelRatio: 1 });
  });

  it("is drawn when something in it changes and not while everything stands still", async () => {
    const { draw, screen, scene } = await town();

    for (let i = 0; i < 5; i++) draw();
    const still = screen.drawn;

    for (let i = 0; i < 120; i++) draw();
    expect(screen.drawn).toBe(still);
    draw({ x: HERE.x + 3 });
    expect(screen.drawn).toBe(still + 1);
    scene.setLook(VISITOR_LOOKS[2].id);
    draw();
    expect(screen.drawn).toBe(still + 2);
    // Asked for by name (a tab that was away), or with the graphics card back after it was gone.
    draw({}, 0);
    expect(screen.drawn).toBe(still + 3);
    screen.canvas.dispatchEvent(new Event("webglcontextrestored"));
    draw();
    expect(screen.drawn).toBe(still + 4);
    draw();
    expect(screen.drawn).toBe(still + 4);
  });

  // The final review: after dark the lamps' glints on the water were moved every 0.4 s and the Mile's neon dipped wherever
  // the camera was, and each had the whole picture drawn again for something nobody could see: about six times a second.
  it("leaves the lamps' glints be while none of them is in the view, and lays them out the frame one comes into it", async () => {
    const { draw, world } = await town("late", false);
    const glinting = world.children[4];
    const laid = () => glinting.children.map((c) => `${c.x},${c.y}`).join(" ");
    // On the main road: no water in the window.
    draw();
    const seen = new Set([laid()]);

    for (let i = 0; i < 10 * 60; i++) {
      draw();
      seen.add(laid());
    }

    expect(seen.size, "the dashes moved where nobody could see them").toBe(1);
    // Over the pier and its lamps: there, in the first frame.
    draw(at(44, 60));
    const shown = glinting.children.filter((c) => c.visible);
    expect(shown.length).toBeGreaterThan(4);

    for (const c of shown) expect(c.y * 3, "on the water by the pier's lamps").toBeGreaterThan(55 * TILE);
  });

  // The lead's look at the page, 2026-12-18: added to the dark sea, the lamps' warm light came out pale blue.
  it("lays the lamps' glints over the water in the lamp's own colour, not added to the blue", async () => {
    const { draw, world } = await town("late", false);
    draw(at(44, 60));
    const shown = world.children[4].children.filter((c) => c.visible) as Sprite[];
    expect(shown.length).toBeGreaterThan(4);

    for (const d of shown) expect([d.blendMode, d.tint]).toEqual(["normal", 0xffe8b8]);
  });

  it("leaves the Mile's neon be while its building is off the screen, and dips it on the screen", async () => {
    const { draw, world } = await town("late", false);
    const standing = world.children[6] as Container;
    /** What lies on everything standing that the frame left off the screen, and how see-through each piece of it is. */
    const hidden = () => new Map(standing.children.filter((n) => !n.visible).flatMap((n) => n.children as Sprite[]).map((s) => [s, s.alpha]));
    // On the main road, the Mile (x 1 to 27) out of the window.
    draw();
    let was = hidden();
    const dipped: number[] = [];

    for (let i = 0; i < 20 * 60; i++) {
      draw();
      const now = hidden();

      for (const [s, alpha] of now) if (was.has(s) && was.get(s) !== alpha) dipped.push(alpha);
      was = now;
    }

    expect(dipped, "off the screen").toEqual([]);
    // At the arcade's door, its sign dips now and then.
    const alphas = new Set<number>();

    for (let i = 0; i < 20 * 60; i++) {
      draw(at(7, 40));

      for (const n of standing.children) if (n.visible) for (const s of n.children) alphas.add(s.alpha);
    }

    expect([...alphas].sort()).toEqual([0.6, 1]);
  });

  it("draws no more often after dark than by day, standing still away from the water and the Mile, and by day the gulls cost at most four draws a second", async () => {
    const idle = async (phase: string) => {
      const { draw, screen } = await town(phase, false);

      for (let i = 0; i < 4 * 60; i++) draw();
      const from = screen.drawn;

      for (let i = 0; i < 10 * 60; i++) draw();

      return screen.drawn - from;
    };

    const [late, day] = [await idle("late"), await idle("afternoon")];

    // Ten seconds of standing still. Nothing flies at night; by day the flock moves on four beats a second, all at once.
    expect(late).toBeLessThanOrEqual(day);
    expect(day - late).toBeLessThanOrEqual(10 * 4);
  });

  it("lights the lantern on every street lamp after dark, and none by day", async () => {
    // A lamp of any kind (the Mile's, the pier's, the dock's): each has a lantern of its own to light.
    const lanterns = new Set(Object.entries(art.frames as Record<string, number[]>).filter(([name]) => /^lamp(\.\w+)?\.lit\.lights$/.test(name)).map(([, f]) => `${f[0]},${f[1]}`));
    expect(lanterns.size).toBeGreaterThan(0);

    const lit = async (phase: string) => {
      const { world } = await town(phase);
      // Everything standing is the one layer that is sorted, back to front.
      const standing = world.children.find((layer) => layer.sortableChildren)!.children as Container[];

      return standing.flatMap((node) => node.children as Sprite[]).filter((s) => lanterns.has(`${s.texture.frame.x},${s.texture.frame.y}`)).length;
    };

    expect(await lit("late")).toBe(map.grid.join("").split("L").length - 1);
    expect(await lit("afternoon")).toBe(0);
  });

  it("lights the fountain frame by frame after dark: its lit water and fish move with the rest of it", async () => {
    // A picture's place on the atlas: what tells one frame from another.
    const where = (name: string) => (art.frames as Record<string, number[]>)[name].slice(0, 2).join(",");
    const { world, draw } = await town("late", false);
    const standing = world.children.find((layer) => layer.sortableChildren)!.children as Container[];
    const shown = () => new Set(standing.flatMap((node) => node.children as Sprite[]).map((s) => `${s.texture.frame.x},${s.texture.frame.y}`));
    draw({}, 0.01);
    expect(shown()).toContain(where("fountain.0.lights"));
    // A third of a second on, the fountain is at its second picture, and so are its lights. They stayed on the first: the
    // lit water stood still, and the fish had a dark double beside it.
    draw({}, 0.3);
    expect(shown()).toContain(where("fountain.1"));
    expect(shown()).toContain(where("fountain.1.lights"));
    expect(shown()).not.toContain(where("fountain.0.lights"));
  });

  // The final review: after dark the pier's boards between its lamps are lit as one strip, but a person on them was lit
  // by the lamps' round pools alone: darker than the planks under their feet, darker again at each step between two lamps.
  it("lights a person on the pier's boards as the boards under them after dark, all the way down", async () => {
    const { world, draw } = await town("late", true, "clear", [{ ...someone, ...at(43, 56) }]);
    // Before any frame: the first one moves her to where the loop says she is. Between the lamps the boards are a lamp's own light.
    expect(figureAt(world, at(43, 56)).tint).toBe(0xffe8b8);

    for (let ty = 55; ty <= 61; ty++) {
      draw(at(43, ty));
      expect(figureAt(world, at(43, ty)).tint, `you on the boards at 43,${ty}`).toBe(0xffe8b8);
    }
  });

  it("lays the hour's light over the sea past the map's west and south sides too, and none by day", async () => {
    // The map's foot, in art pixels: a third of the map's own.
    const foot = (map.rows * TILE) / 3;

    const strips = async (phase: string) => {
      const { world } = await town(phase);

      // Flat sheets that multiply what is under them, lying outside the map.
      return (world.children as Sprite[]).filter((s) => s.blendMode === "multiply" && s.visible && (s.x < 0 || s.y >= foot)).map((s) => ({ tint: s.tint, west: s.x + s.width === 0 && s.y < 0 && s.y + s.height > foot, south: s.y === foot && s.x === 0 && s.height > 100 }));
    };

    const late = await strips("late");
    expect(late.filter((s) => s.west)).toHaveLength(1);
    expect(late.filter((s) => s.south)).toHaveLength(1);

    for (const s of late) expect(s.tint).toBeLessThan(0xffffff);
    expect(await strips("afternoon")).toEqual([]);
  });

  it("draws the sea where the camera looks past the map's west side, and leaves it out over dry land", async () => {
    const { draw, screen } = await town();
    const sea = screen.stage.children[0];
    // Up in the town there is no sea in the window: it starts some rows from the map's foot.
    draw();
    expect(sea.visible).toBe(false);
    // A phone on its side lets the camera look a pad's width west of the map, where there is nothing else to show.
    draw({ camX: -120, camY: HERE.y - 262 });
    expect(sea.visible).toBe(true);
    draw({ camX: 0, camY: HERE.y - 262 });
    expect(sea.visible).toBe(false);
    // And as ever at the south, where the bay is.
    draw({ camX: 600, camY: map.rows * TILE - 525 });
    expect(sea.visible).toBe(true);
  });

  it("says how much it is enlarged, for whoever checks the picture against the page", async () => {
    const { draw, screen } = await town();
    draw();
    expect((screen.canvas as unknown as { dataset: { scale?: string } }).dataset.scale).toBe("4");
    draw({ scale: 5 / 3 });
    expect((screen.canvas as unknown as { dataset: { scale?: string } }).dataset.scale).toBe("5");
  });

  // The browser suite checked that a street's buttons stand where the picture has them against the very numbers they
  // were set from, so a picture drawn a tile off them passed. It measures them against the camera the picture says.
  it("says where its camera was, in the map's pixels, as it drew with it: once each time it moves", async () => {
    const { draw, screen } = await town();
    const canvas = screen.canvas as unknown as { dataset: { camera?: string } };
    let written = 0;
    canvas.dataset = new Proxy(canvas.dataset, { set: (to, key, value) => (key === "camera" && written++, Reflect.set(to, key, value)) });
    // On you, 375 and 262.5 of the map's pixels in from the window's corner.
    draw();
    expect(canvas.dataset.camera).toBe(`${HERE.x - 375},${HERE.y - 262.5}`);

    for (let i = 0; i < 60; i++) draw();
    expect(written, "standing still").toBe(1);
    // As drawn: 301 of the map's pixels is 401.33 of the screen's, and the picture lies on whole ones, 401 (300.75).
    draw({ camX: 301, camY: 600 });
    expect([canvas.dataset.camera, written]).toEqual(["300.75,600", 2]);
    // West of the map, where a phone on its side may look.
    draw({ camX: -120, camY: 600 });
    expect(canvas.dataset.camera).toBe("-120,600");
  });

  it("shows the mark over somebody's head while only their feet are still off the screen", async () => {
    const { draw, heads } = await town();
    const pin = heads.children[0].children[0];
    const cora = at(54, 32);
    // The window is 525 of the map's pixels high. Her feet are 120 under it: the mark, 170 above them, is in view.
    draw({ camX: cora.x - 300, camY: cora.y - 525 - 120 });
    expect(pin.visible).toBe(true);
    draw({ camX: cora.x - 300, camY: cora.y - 525 - 200 });
    expect(pin.visible).toBe(false);
  });

  it("takes the mark over you away while you stand on a doorstep, where it lay over the name above the door", async () => {
    const { draw, heads } = await town();
    // Over the heads: the pins, the speech mark, then the mark over you.
    const mark = heads.children[2];
    draw();
    expect(mark.visible).toBe(true);
    const arcade = map.buildings.find((b) => b.key === "retro_arcade")!;
    // Walking across the doorstep it stays: it is how you follow yourself down a street.
    draw({ ...at(arcade.door.tx, arcade.door.ty), reach: "door:retro_arcade", moving: true });
    expect(mark.visible).toBe(true);
    draw({ moving: false });
    expect(mark.visible).toBe(false);
    draw({ ...HERE, reach: null });
    expect(mark.visible).toBe(true);
  });

  it("knows a building by its top, where a tap lands on no button, and the ground in front of anything else that is big", async () => {
    const { draw, scene } = await town();
    draw();
    const arcade = map.buildings.find((b) => b.key === "retro_arcade")!;
    const roof = at(arcade.tx + 3, arcade.ty - 2);
    expect(scene.at(roof.x, roof.y)?.place).toBe("retro_arcade");
    const cart = map.decor.find((d) => d.kind === "icecream")!;
    const top = at(cart.tx + 1, cart.ty - 2);
    expect(scene.at(top.x, top.y)).toEqual({ place: null, front: { tx: cart.tx + 1, ty: cart.ty + cart.h } });
    // The road, and the lamps along it: nobody is sent round a lamp post.
    const lamp = map.grid.flatMap((row, ty) => [...row].flatMap((c, tx) => (c === "L" ? [at(tx, ty - 1)] : [])))[0];

    for (const { x, y } of [HERE, lamp]) expect(scene.at(x, y)).toBeNull();
    // Beside the sign on the roof there is only sky, and the lane behind shows through: that is where a tap there goes.
    const [fx, fy, w, , , rise] = art.frames["b.retro_arcade"];
    pixi.inked = (x, y) => x >= fx && x < fx + w && y >= fy + rise;
    expect(scene.at(roof.x, roof.y)).toBeNull();
    expect(scene.at(roof.x, arcade.ty * TILE - 6)?.place).toBe("retro_arcade");
  });

  it("looks through the building you stand behind, as you do", async () => {
    const { draw, scene } = await town();
    const arcade = map.buildings.find((b) => b.key === "retro_arcade")!;
    const roof = at(arcade.tx + 3, arcade.ty - 2);
    draw(at(arcade.tx + 2, arcade.ty - 1));
    expect(scene.at(roof.x, roof.y)).toBeNull();
    draw(at(arcade.tx + 2, arcade.ty + arcade.h));
    expect(scene.at(roof.x, roof.y)?.place).toBe("retro_arcade");
  });

  it("gives up on a graphics card that doesn't come back, after three seconds and no sooner", async () => {
    const { draw, screen } = await town();
    draw();
    screen.renderer.context.isLost = true;

    for (let i = 0; i < 60; i++) draw();
    screen.renderer.context.isLost = false;
    draw();
    screen.renderer.context.isLost = true;

    for (let i = 0; i < 179; i++) draw();
    expect(() => {
      for (let i = 0; i < 3; i++) draw();
    }).toThrow("graphics card");
  });

  it("takes its canvas out of the page when it is shut down, even by a graphics card that is past shutting down", async () => {
    const { scene, screen } = await town();
    pixi.broken = true;
    expect(() => scene.destroy()).not.toThrow();
    expect((screen.canvas as unknown as { removed: boolean }).removed).toBe(true);
  });

  it("lets go of the graphics card when a picture doesn't come", async () => {
    pixi.missing = art.atlas.file;
    await expect(town()).rejects.toThrow(art.atlas.file);
    await vi.waitFor(() => expect((pixi.screens.at(-1) as Screen).gone).toBe(true));
  });

  it("starts Pixi without a button of its own in the page, and looks pictures up in full precision", async () => {
    const { screen } = await town();
    expect(screen.options.skipExtensionImports).toBe(true);
    expect(GlProgram.defaultOptions.preferredFragmentPrecision).toBe("highp");
  });

  // The code review: the browser suite's weather step could not see whether anything was drawn.
  it("says what weather it drew in its last frame, and how many pieces of it lay on the screen", async () => {
    const said = async (weather: string, calm = false) => {
      const { draw, screen } = await town("afternoon", calm, weather);
      draw();
      draw();

      return (screen.canvas as unknown as { dataset: { weather?: string } }).dataset.weather;
    };

    const count = (s: string | undefined, kind: string) => {
      const m = new RegExp(`^${kind}:(\\d+)$`).exec(s ?? "");

      return m ? Number(m[1]) : -1;
    };

    // Rain is 90 drops, a storm 160, wind 14 leaves, fog 14 banks (lib/town-scene-plan.ts): most of each on the screen.
    const rain = count(await said("rain"), "rain");
    expect(rain).toBeGreaterThan(45);
    expect(rain).toBeLessThanOrEqual(90);
    expect(count(await said("storm"), "rain")).toBeGreaterThan(90);
    expect(count(await said("wind"), "leaves")).toBeGreaterThan(5);
    expect(count(await said("fog"), "fog")).toBeGreaterThan(5);
    expect(await said("clear")).toBe("none:0");
    // With less motion asked for, no rain falls (its veil stays).
    expect(await said("rain", true)).toBe("none:0");
  });
});

// The judges, round 1: the idle swapped its two pictures every 0.6 s, a breath that read as bobbing; nobody blinked;
// and a walk took a new picture every 6 art pixels, a scurry.
describe("how people stand and walk in the picture (app/town/TownWorldScene.ts)", () => {
  it("breathes slowly: the first picture for 1.4 seconds and the second for 1.0, each person from their own moment", async () => {
    const { draw, world } = await town("afternoon", false);
    const cora = at(54, 32);
    // The camera where both of you are in view.
    const view = { camX: HERE.x - 140, camY: HERE.y - 262 };
    draw(view);
    const mine: number[] = [];
    const hers: number[] = [];

    for (let i = 0; i < 8 * 60; i++) {
      draw(view);
      mine.push(cell(figureAt(world, HERE)).col);
      hers.push(cell(figureAt(world, cora)).col);
    }

    // Whole runs only: the first and last are cut by when the test began and ended.
    const whole = runs(mine).slice(1, -1);
    expect(whole.length).toBeGreaterThanOrEqual(4);

    for (const [col, frames] of whole) {
      expect([0, 1]).toContain(col);
      expect(Math.abs(frames - (col === 0 ? 84 : 60)), `picture ${col} for ${frames} frames`).toBeLessThanOrEqual(1);
    }

    expect(hers.join(""), "she breathes on her own clock").not.toBe(mine.join(""));
  });

  it("blinks: the same picture with the eyes shut, for about a tenth of a second every three to six, in the row it faces", async () => {
    const { draw, world } = await town("afternoon", false);
    const you = figureAt(world, HERE);
    // Dressed as the picture is built, before the shut-eyed sheets are drawn: every open picture comes from this one.
    const open = you.texture.source;

    // Everybody's sheets first, the shut ones after.
    for (let i = 0; i < 30; i++) draw();

    const blinks = async (facing: string, seconds: number) => {
      const shut: { from: number; to: number; cells: string[]; around: string[] }[] = [];
      let last = "";

      for (let i = 0; i < seconds * 60; i++) {
        draw({ facing } as Partial<GameState>);
        const { col, row } = cell(you);
        const here = `${row}:${col}`;

        if (you.texture.source === open) {
          const was = shut.at(-1);

          if (was && was.to === i - 1) was.around.push(here);
          last = here;
          continue;
        }

        const now = shut.at(-1);

        if (now && now.to === i - 1) Object.assign(now, { to: i, cells: [...now.cells, here] });
        else shut.push({ from: i, to: i, cells: [here], around: [last] });
      }

      return shut;
    };

    const ahead = await blinks("down", 30);
    expect(ahead.length, "blinks in thirty seconds").toBeGreaterThanOrEqual(4);
    expect(ahead.length).toBeLessThanOrEqual(11);

    for (const [i, b] of ahead.entries()) {
      // 0.12 s is seven or eight frames at sixty a second.
      expect(b.to - b.from + 1, `blink ${i}: frames`).toBeGreaterThanOrEqual(7);
      expect(b.to - b.from + 1, `blink ${i}: frames`).toBeLessThanOrEqual(8);
      // The picture it stands in for: the same row and column as just before or just after.
      expect(b.cells.every((c) => c.startsWith("0:")), `blink ${i} faces down`).toBe(true);
      expect(b.around.some((c) => b.cells.includes(c)), `blink ${i}: ${b.cells} among ${b.around}`).toBe(true);

      if (i > 0) {
        expect((b.from - ahead[i - 1].from) / 60, `blink ${i}: since the last`).toBeGreaterThanOrEqual(3 - 1 / 60);
        expect((b.from - ahead[i - 1].from) / 60, `blink ${i}: since the last`).toBeLessThanOrEqual(6 + 1 / 60);
      }
    }

    // To the side, in the side row; from behind there are no eyes to shut, and nothing is drawn again for one.
    const aside = await blinks("right", 12);
    expect(aside.length).toBeGreaterThan(0);
    expect(aside.every((b) => b.cells.every((c) => c.startsWith("2:")))).toBe(true);
    expect(await blinks("up", 12)).toEqual([]);
  });

  it("shows no blink behind dark glasses, where shut eyes look the same: nothing is drawn again for one", async () => {
    const look = VISITOR_LOOKS[1].look;
    const shaded = { ...look, extras: [...(look.extras ?? []).filter((e) => e.kind !== "glasses"), { kind: "shades" }] };
    const cora = at(54, 32);
    const { draw, world } = await town("afternoon", false, "clear", [{ ...someone, look: shaded, ...cora }]);
    const her = figureAt(world, cora);
    const open = her.texture.source;
    const view = { camX: HERE.x - 140, camY: HERE.y - 262 };
    const sources = new Set<unknown>();

    for (let i = 0; i < 30 * 60; i++) {
      draw(view);
      sources.add(her.texture.source);
    }

    expect([...sources]).toEqual([open]);
    // Her shut-eyed sheet was drawn to find that out.
    expect(pixi.sheets.filter((s) => s.blink).length).toBeGreaterThanOrEqual(2);
  });

  it("draws everybody's own pictures before any with the eyes shut, so nobody waits longer to appear", async () => {
    const crowd = VISITOR_LOOKS.slice(0, 12).map((v, i) => ({ ...someone, id: `p${i}`, look: v.look, marker: null, ...at(30 + 2 * i, 36) }));
    const { draw } = await town("afternoon", false, "clear", crowd);

    for (let i = 0; i < 30; i++) draw();
    const open = pixi.sheets.filter((s) => !s.blink).length;
    expect(open).toBeGreaterThan(6);
    expect(pixi.sheets.filter((s) => s.blink).length, "and then every one shut-eyed").toBe(open);
    expect(pixi.sheets.findIndex((s) => s.blink), "the first shut-eyed sheet").toBe(open);
  });

  it("with less motion asked for, stands still: no breath, no blink, and the shut-eyed pictures are never drawn", async () => {
    const { draw, world, screen } = await town("afternoon", true);

    for (let i = 0; i < 5; i++) draw();
    const you = figureAt(world, HERE);
    const first = you.texture;
    const still = screen.drawn;

    for (let i = 0; i < 20 * 60; i++) {
      draw();
      expect(you.texture).toBe(first);
    }

    expect(screen.drawn, "and nothing is drawn again for it").toBe(still);
    expect(pixi.sheets.some((s) => s.blink)).toBe(false);
  });

  it("draws a breath or a blink when it changes the picture, and not every frame in between", async () => {
    const { draw, world, screen } = await town("afternoon", false);

    for (let i = 0; i < 30; i++) draw();
    const you = figureAt(world, HERE);
    let changes = 0;
    let missed = 0;
    const from = screen.drawn;

    for (let i = 0; i < 10 * 60; i++) {
      const was = you.texture;
      const before = screen.drawn;
      draw();

      if (you.texture === was) continue;
      changes++;

      if (screen.drawn === before) missed++;
    }

    expect(changes, "breaths and blinks in ten seconds").toBeGreaterThan(8);
    expect(missed, "a change of picture never waits for the next thing to move").toBe(0);
    // The marks over heads change too, but nothing like every frame.
    expect(screen.drawn - from).toBeLessThan(200);
  });

  it("takes the next walking picture every eight art pixels, the step the sheet's strides are drawn for", async () => {
    const { draw, world } = await town();
    draw();
    const cols: number[] = [];

    // One art pixel (three of the map's) a frame.
    for (let i = 1; i <= 80; i++) {
      const you = { x: HERE.x + 3 * i, y: HERE.y };
      draw({ ...you, moving: true, facing: "right" });
      cols.push(cell(figureAt(world, you)).col);
    }

    const whole = runs(cols).slice(1, -1);
    expect(whole.length).toBeGreaterThanOrEqual(6);

    for (const [col, frames] of whole) {
      expect([2, 3, 4, 5]).toContain(col);
      expect(frames).toBe(8);
    }
  });
  // People stroll (lib/town-stroll.ts): somebody a tile from where they stand, drawn where the loop says.
  it("costs no frame for somebody strolling out of sight, and shows them where they are as they come into view", async () => {
    const { draw, screen, world, heads } = await town();
    const far = at(10, 32);
    const cora = (x: number) => [{ id: "cora", x, y: far.y, facing: "down", moving: false }];
    draw({ people: cora(far.x) } as Partial<GameState>);

    for (let i = 0; i < 5; i++) draw();
    const still = screen.drawn;

    for (let i = 1; i <= 60; i++) draw({ people: cora(far.x + i * 0.5) } as Partial<GameState>);
    expect(screen.drawn).toBe(still);
    // The camera comes to her: her figure and her mark are where she is now, not where she was last seen.
    const now = { x: far.x + 30, y: far.y };
    draw({ camX: now.x - 300, camY: now.y - 260 });
    expect(figureAt(world, now)).toBeDefined();
    const pin = heads.children[0].children[0];
    expect(pin.visible).toBe(true);
    expect([pin.x, pin.y]).toEqual([now.x / 3, now.y / 3]);
  });

  it("walks somebody strolling in view with the walking pictures, where the loop says", async () => {
    const { draw, world } = await town("afternoon", false);
    const home = at(54, 32);
    const cols = new Set<number>();

    for (let i = 1; i <= 30; i++) {
      const where = { x: home.x + i * 1.5, y: home.y };
      // The camera on her: ten steps to your right she is just out of the window, where nothing of her is touched.
      draw({ camX: home.x - 300, camY: home.y - 260, people: [{ id: "cora", ...where, facing: "right", moving: true }] } as Partial<GameState>);
      const s = figureAt(world, where);
      expect(s, `frame ${i}`).toBeDefined();
      cols.add(cell(s).col);
    }

    expect([...cols].every((c) => c >= 2 && c <= 5)).toBe(true);
  });

  it("puts the speech mark on whoever's place is nearest, not on whoever strolled nearest", async () => {
    const speaker = (tiles: number) => ({ id: "cora", look: VISITOR_LOOKS[1].look, bubble: "Evening.", marker: null, greets: false, x: HERE.x + tiles * TILE, y: HERE.y });
    // Standing 6.5 tiles away, strolled to 5.5: no mark, as by where she stands she is out of hail.
    const out = await town("afternoon", true, "clear", [speaker(6.5)]);
    out.draw({ moved: true, people: [{ id: "cora", x: HERE.x + 5.5 * TILE, y: HERE.y, facing: "down", moving: false }] } as Partial<GameState>);
    expect(out.heads.children[1].visible).toBe(false);
    // Standing 5 tiles away: the mark, drawn where she is now.
    const near = await town("afternoon", true, "clear", [speaker(5)]);
    const now = { x: HERE.x + 5.6 * TILE, y: HERE.y };
    near.draw({ moved: true, people: [{ id: "cora", ...now, facing: "down", moving: false }] } as Partial<GameState>);
    const mark = near.heads.children[1];
    expect(mark.visible).toBe(true);
    expect([mark.x, mark.y]).toEqual([now.x / 3, now.y / 3]);
  });
});
