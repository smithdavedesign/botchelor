// The town as a picture (app/town/TownWorldScene.ts): when it is drawn, how big, and what is in it. The sprites are
// PixiJS's own; only the part that needs a screen, its Application, is a stand-in that counts what it is asked to draw.
import { GlProgram, type Container, type RenderGroup, type Sprite } from "pixi.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameState } from "@/app/town/TownGame";
import { mountWorldScene } from "@/app/town/TownWorldScene";
import art from "@/lib/town-art.json";
import type { TownWorldView } from "@/lib/town-now";
import { VISITOR_LOOKS } from "@/lib/town-sprite";
import { TILE } from "@/lib/town-walk";
import { buildWorld } from "@/lib/town-world";

type Screen = { options: Record<string, unknown>; stage: Container; canvas: HTMLCanvasElement; renderer: { context: { isLost: boolean } }; drawn: number; gone: boolean };
/** `inked`: whether the baked sheet has anything drawn at one of its pixels. */
const pixi = vi.hoisted(() => ({ screens: [] as unknown[], missing: "", broken: false, inked: (_x: number, _y: number): boolean => true }));

vi.mock("pixi.js/unsafe-eval", () => ({}));
vi.mock("pixi.js", async (original) => {
  const real = await original<typeof import("pixi.js")>();
  /** What Pixi does to its lists of changes when it draws. */
  const pipe = { updateRenderable() {} };
  const settle = (g: RenderGroup) => {
    g.instructionSet.renderPipes = { sprite: pipe, tilingSprite: pipe };
    real.updateRenderGroupTransforms(g);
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
});

const map = buildWorld();
const someone = { id: "cora", look: VISITOR_LOOKS[1].look, bubble: null, marker: "paper", greets: false };
const at = (tx: number, ty: number) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
const HERE = at(44, 32);

/** The town on a 1000 by 700 window at 4 CSS pixels to an art pixel, you on the main road, Cora ten steps to your right. */
async function town(phase = "afternoon", calm = true) {
  const box = { clientWidth: 1000, clientHeight: 700, prepend() {} };
  const view = { phase, weather: "clear", map, places: map.buildings, figures: [{ ...someone, ...at(54, 32) }], spawn: { tx: 44, ty: 32 } } as unknown as TownWorldView;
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
});
