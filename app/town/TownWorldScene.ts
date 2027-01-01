/**
 * The walkable town as a picture, seen from above (docs/PRDs/walkable-heartsease.md, "The look"; docs/town-art.md):
 * original pixel art, baked into two files, put together here with PixiJS behind the map's own buttons. Back to front:
 * the sea, the ground, the hour's light over both, rings and shadows, everything standing (buildings, trees, people, by
 * the y of their feet, so you walk behind and in front of things), the lamps' glow, the marks over heads, the weather.
 *
 * What stands where, how light falls and how a person is drawn are rules shared with the art's own previews
 * (lib/town-things.ts, lib/town-light.ts, lib/town-sprite.ts; scripts/town-art/compose.mjs puts the same picture together
 * in plain node), so what an artist approved is what a visitor sees.
 *
 * It only draws: where everyone is, where the camera is and who is in reach come from the loop (TownGame.ts) each frame.
 * Every person and place stays a real button in the page above it (TownStreet.tsx), where names, signs and speech stay
 * as text. If this file fails to load or the browser can't draw it, the plain map underneath is what shows.
 *
 * Everything here is measured in ART pixels, a third of the map's own; one of them covers a whole number of the
 * screen's, so the edges stay hard.
 */
// Pixi builds its shader plumbing with `new Function` unless this is loaded first; the site's policy forbids that (lib/security-headers.ts).
import "pixi.js/unsafe-eval";
import { Application, Assets, Container, GlProgram, Rectangle, Sprite, Texture, TextureSource, TilingSprite, type RenderGroup } from "pixi.js";
import art from "@/lib/town-art.json";
import { LAMP_LIGHT, PERSON_LIFT, WINDOW_LIGHT, glints, isLamp, lightRows, poolsFor, tintAt, tintOf, type Glint, type GroundAt, type HourLight, type Lit, type Pool, type Rgb } from "@/lib/town-light";
import type { TownWorldView, WorldFigure } from "@/lib/town-now";
import { afloat, hslHex, sceneBirds, sceneParticles, seeded, worldLight } from "@/lib/town-scene-plan";
import { SPRITE_FACINGS, SPRITE_FRAMES, SPRITE_H, SPRITE_W, VISITOR_LOOKS, drawSheet, type Look } from "@/lib/town-sprite";
import { ANIMATED, thingsOn } from "@/lib/town-things";
import { ART_TILE, MAX_DENSITY, MIN_DENSITY, TILE, canvasPerArt, tileAt, type Facing, type Tile } from "@/lib/town-walk";
import type { GameDrawer, GameState } from "./TownGame";

/** You: how the character you walk as looks, or the name of one of the visitor's own figures (lib/town-sprite.ts VISITOR_LOOKS). */
export type YouLook = Look | string;

/**
 * The blank sign board on a place, for the page to write its name on: where it is inside the place's own button, in the
 * map's pixels, how wide in art pixels, and the colour that reads on it.
 */
export type Board = { x: number; y: number; w: number; h: number; room: number; tall: number; ink: string };

/** Where a place's picture is drawn, in the map's pixels, from the top-left of its button. */
export type Picture = { x: number; y: number; w: number; h: number };

export type WorldSceneHandle = GameDrawer & {
  /** By place key, for the view being drawn. A place whose picture has no board isn't in it, and keeps the plain map's sign. */
  boards(): Readonly<Record<string, Board>>;
  /**
   * By place key: the box its building's picture fills, in the map's pixels, from the top-left of the ground the place
   * takes (its button). A building stands taller than that ground: the camera looks up at its roof (lib/town-walk.ts).
   */
  fronts(): Readonly<Record<string, Picture>>;
  /**
   * The big thing drawn at a point on the map (in its own pixels), for a tap that lands on no button: a building stands
   * three tiles above the ground it takes, and its button covers only the ground. The place it is, if it is one, and the
   * ground in front of it. Null for open ground, for what is no wider than a tile, and for what you are looking through.
   */
  at(x: number, y: number): { place: string | null; front: Tile } | null;
  setView(view: TownWorldView): void;
  setLook(look: YouLook): void;
  destroy(): void;
};

/** The map's own pixels (lib/town-walk.ts TILE) to one art pixel. */
const A = TILE / ART_TILE;

/**
 * A walking step: how far, in art pixels, before the next of the four walking pictures. By distance, so feet don't
 * slide: the sheet's contact strides are drawn for eight (lib/town-sprite.ts STRIDES), about 4.6 steps a second at a walk.
 */
const STEP = 8;

/** A breath, standing: the first idle picture for BREATH_OUT seconds, then the second for the rest, each person from their own moment. */
const BREATH = 2.4;
const BREATH_OUT = 1.4;

/** A blink: the eyes shut (drawSheet's blink sheet) for BLINK seconds, every 3 to 6, each person on their own dice. */
const BLINK = 0.12;
const BLINK_EVERY = [3, 6] as const;

/** How far off, in art pixels, someone with something to say shows a speech mark. */
const HAIL = 6 * ART_TILE;

/** A frame slower than this, on average over two seconds, and the picture is drawn with fewer pixels. */
const SLOW = 0.028;

/** Further than the camera ever looks past the map, in art pixels: how far the hour's light is laid over the sea beyond it. */
const FAR = 400;

/** The dark past a room's walls (scripts/town-art/room.mjs paints it the palette's ink). */
const ROOM_DARK = 0x2a1a2b;

type Frame = readonly [x: number, y: number, w: number, h: number, ax: number, ay: number];

const FRAMES = art.frames as unknown as Readonly<Record<string, Frame | undefined>>;
const SPILLS = art.spills as unknown as Readonly<Record<string, string | undefined>>;
const SIGNS = art.signs as unknown as Readonly<Record<string, readonly [x: number, y: number, w: number, h: number, ink: string] | undefined>>;

const lookOf = (l: YouLook): Look => (typeof l === "string" ? (VISITOR_LOOKS.find((v) => v.id === l) ?? VISITOR_LOOKS[0]).look : l);

/** Every place's board, from the picture its building is drawn with. */
function boardsOf(view: TownWorldView): Record<string, Board> {
  const out: Record<string, Board> = {};

  for (const p of view.places) {
    const name = p.kind === "newsstand" ? "b.newsstand" : `b.${p.key}`;
    const sign = SIGNS[name];
    const f = FRAMES[name];

    if (!sign || !f) continue;
    const [x, y, w, h, ink] = sign;
    out[p.key] = { x: (x - f[4]) * A, y: (y - f[5]) * A, w: w * A, h: h * A, room: w, tall: h, ink };
  }

  return out;
}

/** Every place's picture, as its building is drawn. */
function frontsOf(view: TownWorldView): Record<string, Picture> {
  const out: Record<string, Picture> = {};

  for (const p of view.places) {
    const f = FRAMES[p.kind === "newsstand" ? "b.newsstand" : `b.${p.key}`];

    if (f) out[p.key] = { x: -f[4] * A, y: -f[5] * A, w: f[2] * A, h: f[3] * A };
  }

  return out;
}

const rgbOf = (n: number): Rgb => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const hexOf = ([r, g, b]: Rgb): number => (r << 16) | (g << 8) | b;

/** The colour a thing's own light throws on the ground by it, or null for what has none. */
const spillOf = (name: string): Rgb | null => {
  if (!FRAMES[`${name}.lights`]) return null;
  const own = SPILLS[name];

  return own ? rgbOf(parseInt(own.slice(1), 16)) : WINDOW_LIGHT;
};

/** What is left of v after whole rounds of `n`: never below zero, unlike %. */
const wrap = (v: number, n: number): number => ((v % n) + n) % n;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");

  if (!g) throw new Error("no 2D canvas");

  return [c, g];
}

/** Something standing on the map and the box its picture fills: skipped while that is off the screen. */
type Standing = { node: Container; thing: Lit; foot: number; x0: number; y0: number; x1: number; y1: number; wide: boolean };

type Person = {
  id: string;
  look: Look;
  node: Sprite;
  shadow: Sprite;
  /** Their pictures: three rows (facing down, up, to the side) of six. Null until they are drawn. */
  poses: Texture[][] | null;
  /** The same pictures with the eyes shut, drawn after everybody's open ones; null until then, with less motion asked for, and behind dark glasses. */
  shut: Texture[][] | null;
  /** By row (down, up, side): whether shutting the eyes changes anything there. From behind there are no eyes to shut. */
  lids: readonly boolean[];
  /** When their next blink begins, on the loop's clock, and the dice that space their blinks. */
  blinkAt: number;
  blinks: () => number;
  x: number;
  y: number;
  /** Where they stand: the speech mark goes by it, not by where a stroll has taken them. */
  hx: number;
  hy: number;
  /** Moved while out of sight: put where they are as they come into view. */
  stale: boolean;
  facing: Facing;
  moving: boolean;
  /** How far they have walked, for which picture of the walk to show. */
  walked: number;
  /** Where in their breathing they are (seconds into a breath), so a crowd doesn't breathe as one. */
  beat: number;
  says: boolean;
};

/** A look's blink sheet: its pictures (none when shutting the eyes changes nothing, as behind dark glasses), and by row whether it does. */
type Shut = { rows: Texture[][] | null; lids: readonly boolean[] };

/** A fingerprint of each row of a drawn sheet (down, up, side): whether the eyes shut changes anything in a row. */
function rowPrints(data: Uint8ClampedArray, w: number): number[] {
  const band = SPRITE_H * w * 4;

  return SPRITE_FACINGS.map((_, row) => {
    let h = 2166136261;

    for (let i = row * band; i < (row + 1) * band; i++) h = Math.imul(h ^ data[i], 16777619);

    return h >>> 0;
  });
}

export async function mountWorldScene(opts: { frame: HTMLElement; view: TownWorldView; look: YouLook; calm: boolean }): Promise<WorldSceneHandle> {
  const { frame, calm } = opts;
  // Pixel art: never smoothed, whatever the picture comes from. Set before the first texture is made.
  TextureSource.defaultOptions.scaleMode = "nearest";
  // Looked up in full precision: in the 16 bits a phone is allowed otherwise, a picture this wide gets uneven pixels.
  GlProgram.defaultOptions.preferredFragmentPrecision = "highp";
  const load = (file: string) => Assets.load<Texture>({ src: `/town/art/${file}`, data: { scaleMode: "nearest" } });
  const app = new Application();

  const ready = app.init({
    width: 1,
    height: 1,
    // The sea's blue, under the water past the map's edges; in a room, the dark past its walls (the room's ground's own).
    background: opts.view.room ? ROOM_DARK : 0x2a6f9e,
    antialias: false,
    autoDensity: true,
    resolution: 1,
    roundPixels: true,
    preference: ["webgl", "canvas"],
    autoStart: false,
    // Without its extras for pointers and screen readers: those put a button of Pixi's own, in English, on every phone's
    // page, and everyone and every place here is a real button already.
    skipExtensionImports: true,
  });

  // A room you walk into has a ground of its own (lib/town-rooms.ts), baked beside the town's.
  const groundFile = opts.view.room ? art.rooms[opts.view.room.id].file : art.ground.file;
  const [groundPicture, sheet] = await Promise.all([load(groundFile), load(art.atlas.file), ready]).catch((e: unknown) => {
    // A picture that didn't come: the canvas and its graphics context go too, once they are there to let go of.
    void ready.then(
      () => app.destroy({ removeView: true }),
      () => {},
    );
    throw e;
  });

  if (!groundPicture || !sheet) {
    app.destroy({ removeView: true });
    throw new Error("the town's pictures didn't load");
  }

  // Kept by name: once Pixi has shut down it can no longer be asked for its canvas.
  const glass = app.canvas;
  glass.className = "town-scene";
  glass.setAttribute("aria-hidden", "true");
  frame.prepend(glass);

  let view = opts.view;
  /** The sky the picture draws: in a room there is none, whatever it is doing outside (the sound keeps it, past the walls). */
  const sky = () => (view.room ? "clear" : view.weather);
  let look = lookOf(opts.look);
  let dead = false;

  /** Pictures cut from the sheet, by name. One that isn't there is left out, and said once while developing. */
  const cuts = new Map<string, Texture | null>();

  const cut = (name: string): Texture | null => {
    let t = cuts.get(name);

    if (t === undefined) {
      const f = FRAMES[name];
      t = f ? new Texture({ source: sheet.source, frame: new Rectangle(f[0], f[1], f[2], f[3]) }) : null;

      if (!t && process.env.NODE_ENV !== "production") console.warn(`[town] no picture named ${name} (npm run town:art)`);
      cuts.set(name, t);
    }

    return t;
  };

  /** A sprite of a picture, held by its anchor: the point that sits on the thing's own ground point. */
  const spriteOf = (name: string): Sprite | null => {
    const t = cut(name);
    const f = FRAMES[name];

    if (!t || !f) return null;
    const s = new Sprite(t);
    s.pivot.set(f[4], f[5]);

    return s;
  };

  const showFrame = (s: Sprite, name: string) => {
    const t = cut(name);

    if (t && s.texture !== t) s.texture = t;
  };

  /** Whether a picture has anything drawn within three pixels of one of its own: a fingertip is no finer, and what stands on a roof has gaps in it. */
  const drawnBy = (name: string, x: number, y: number): boolean => {
    const f = FRAMES[name];

    if (!f) return false;
    const [, g] = canvas(7, 7);
    g.drawImage(sheet.source.resource as CanvasImageSource, f[0] + x - 3, f[1] + y - 3, 7, 7, 0, 0, 7, 7);

    return g.getImageData(0, 0, 7, 7).data.some((v, i) => i % 4 === 3 && v > 127);
  };

  // The sea is four small pictures of its own, taken out of the sheet: a texture that repeats has to be one by itself.
  const water = [0, 1, 2, 3].flatMap((i) => {
    const f = FRAMES[`water.${i}`];

    if (!f) return [];
    const [c, g] = canvas(f[2], f[3]);
    g.drawImage(sheet.source.resource as CanvasImageSource, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);

    return [Texture.from(c, true)];
  });

  const sea = new TilingSprite({ texture: water[0] ?? Texture.EMPTY, width: 16, height: 16 });
  const world = new Container();
  const ground = new Sprite(groundPicture);
  const light = new Sprite(Texture.WHITE);
  light.blendMode = "multiply";
  // The same light over the sea past the map's west and south sides, where the camera may look (TownGame's room): a lit
  // strip of day beside a town at night would be the edge of the world.
  const beyond = [new Sprite(Texture.WHITE), new Sprite(Texture.WHITE)];

  for (const b of beyond) b.blendMode = "multiply";
  const floor = new Container();
  const things = new Container({ isRenderGroup: true });
  things.sortableChildren = true;
  const glows = new Container();
  /**
   * The lamps' light on the water by them (lib/town-light.ts glints): laid over the dark sea in the lamp's own colour,
   * never multiplied into it, nor added to it, which turned the warm light pale blue.
   */
  const glinting = new Container();
  const heads = new Container();
  world.addChild(ground, light, ...beyond, glinting, floor, things, glows);
  const weather = new Container();
  // The marks move with the town but lie over the weather: they have to read in fog.
  app.stage.addChild(sea, world, weather, heads);

  const ring = spriteOf("ui.ring.0");
  const goal = spriteOf("ui.goal");

  for (const s of [goal, ring]) if (s) floor.addChild(s);
  const shadows = new Container();
  floor.addChild(shadows);
  const youMark = spriteOf("ui.you.0");
  const talkMark = spriteOf("ui.talk.0");
  const pins = new Container();
  heads.addChild(pins);

  for (const s of [talkMark, youMark]) if (s) heads.addChild(s);

  let hour: HourLight = { tint: [255, 255, 255], glow: 0 };
  let pools: Pool[] = [];
  /** The ground under an art pixel: light keeps off the sea and the lakes, and the pier's lamps light the jetty end to end. */
  const groundAt: GroundAt = (x, y) => tileAt(view.map, Math.floor(x / ART_TILE), Math.floor(y / ART_TILE));
  /** The glints of the 0.4 s they were worked out for (`glintsFor`), and which 0.4 s they were last laid out for. */
  let dashes: Glint[] = [];
  let glintsFor = -1;
  let glintBeat = -1;
  let lightPicture: Texture | null = null;
  let standing: Standing[] = [];
  let lamps: { s: Sprite; x: number; y: number }[] = [];
  /** What moves by itself (the fountain), and its lights after dark, which change picture with it. */
  let moving: { s: Sprite; shine: Sprite | null; names: readonly string[] }[] = [];
  let neon: { s: Sprite; every: number; from: number }[] = [];
  let people = new Map<string, Person>();
  let marked: { s: Sprite; who: Person }[] = [];
  let you: Person | null = null;
  let greeter: string | null = null;
  /** People whose pictures are still to be drawn, the nearest last: a few a frame, so a phone doesn't freeze. */
  let waiting: Person[] = [];
  /** And then their pictures with the eyes shut, in the order they were dressed: only once nobody is left waiting to appear. */
  let closing: Person[] = [];
  /** What the weather throws: where each piece is, in shares of the screen's width and height, so it goes round. */
  let drops: { s: Sprite; x: number; y: number; v: number; turn: number }[] = [];
  let falls: "rain" | "leaves" | "fog" | "none" = "none";
  /**
   * The gulls overhead (lib/town-scene-plan.ts sceneBirds), placed like the weather in shares of the screen: each flies
   * one way, `v` pixels of the picture a beat, four beats a second. The canvas says how many there are and where the first one is
   * (`data-birds="3"`, `data-gull="212,40"`), for whoever checks the picture.
   */
  let birds: { s: Sprite; x: number; y: number; v: number; dir: 1 | -1; turn: number }[] = [];
  let wingBeat = -1;
  let gullSaid = "";
  /** What rides the water (afloat), and the row each is moored on: it rises and falls a pixel. `data-riding` counts them. */
  let riding: { node: Container; y: number; from: number }[] = [];
  /**
   * What the weather drew in the last frame, as the canvas says it for whoever checks the picture (scripts/e2e-town.mjs):
   * `data-weather="<what falls>:<how many pieces of it lay on the screen>"`, e.g. "rain:84", "fog:14", "leaves:13", "none:0".
   */
  let weatherSaid = "";
  /**
   * Where the camera was in the last frame, as the canvas says it for whoever checks the page's buttons against the
   * picture (scripts/e2e-town.mjs): `data-camera="<x>,<y>"`, the view's corner in the map's pixels as drawn, on the
   * picture's own whole pixels (the screen's, or fewer on a screen denser than MAX_DENSITY or a device found too slow),
   * e.g. "300.75,600".
   */
  let cameraSaid = "";
  let veil: Sprite | null = null;
  let flash: Sprite | null = null;
  let seaFrom = Infinity;

  /** A drawn sheet as its 18 pictures: three rows (down, up, side) of six. */
  const cellsOf = (w: number, h: number, data: Uint8ClampedArray): Texture[][] => {
    const [c, g] = canvas(w, h);
    g.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
    const { source } = Texture.from(c, true);

    return SPRITE_FACINGS.map((_, row) => Array.from({ length: SPRITE_FRAMES }, (_, col) => new Texture({ source, frame: new Rectangle(col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H) })));
  };

  /** Everyone's pictures, by how they look: two people dressed alike share them. Each row's fingerprint is kept, to tell where a blink shows. */
  const sheets = new Map<string, Texture[][]>();
  const prints = new Map<string, number[]>();

  const posesOf = (l: Look): Texture[][] => {
    const key = JSON.stringify(l);
    let rows = sheets.get(key);

    if (!rows) {
      const { w, h, data } = drawSheet(l);
      rows = cellsOf(w, h, data);
      sheets.set(key, rows);

      if (!calm) prints.set(key, rowPrints(data, w));
    }

    return rows;
  };

  /** The same with the eyes shut. Where that changes nothing (from behind, or behind dark glasses) there is no blink to show. */
  const shuts = new Map<string, Shut>();

  const shutOf = (l: Look): Shut => {
    const key = JSON.stringify(l);
    let s = shuts.get(key);

    if (!s) {
      const { w, h, data } = drawSheet(l, { blink: true });
      const open = prints.get(key);
      const lids = rowPrints(data, w).map((print, row) => !open || print !== open[row]);
      s = { rows: lids.some(Boolean) ? cellsOf(w, h, data) : null, lids };
      shuts.set(key, s);
    }

    return s;
  };

  const dress = (p: Person) => {
    p.poses = posesOf(p.look);
    p.node.texture = p.poses[0][0];
    p.node.visible = true;
    // Their shut eyes are drawn after everybody else is up, and never for a visitor who asked for less motion.
    p.shut = null;

    if (!calm) closing.push(p);
  };

  const closeEyes = (p: Person) => {
    const s = shutOf(p.look);
    p.shut = s.rows;
    p.lids = s.lids;
  };

  // On the ground the light is laid on: on the pier's boards a person takes the lit strip the boards do, not the lamps'
  // round pools, which left them darker than the planks under their feet.
  const relight = (p: Person) => {
    p.node.tint = hexOf(tintAt(hour, pools, p.x, p.y, PERSON_LIFT, groundAt));
  };

  function person(id: string, l: Look, x: number, y: number, says: boolean): Person {
    const node = new Sprite(Texture.EMPTY);
    // Between the feet, two pixels up from the bottom of the cell.
    node.pivot.set(SPRITE_W / 2, SPRITE_H - 2);
    node.visible = false;
    const shadow = spriteOf("ui.shadow") ?? new Sprite(Texture.EMPTY);

    const p: Person = {
      id,
      look: l,
      node,
      shadow,
      poses: null,
      shut: null,
      lids: [],
      blinkAt: -Infinity,
      blinks: seeded(`blink:${id}`),
      x: NaN,
      y: NaN,
      hx: x,
      hy: y,
      stale: false,
      facing: "down",
      moving: false,
      walked: 0,
      beat: seeded(`beat:${id}`)() * BREATH,
      says,
    };

    things.addChild(node);
    shadows.addChild(shadow);
    move(p, x, y);

    return p;
  }

  /**
   * Put someone where the loop says they are. Out of sight only where they are is kept: Pixi counts a sprite moved off the
   * screen as a change, and the whole picture would be drawn every frame somebody strolled out of sight.
   */
  function move(p: Person, x: number, y: number, seen = true) {
    const far = Math.hypot(x - p.x, y - p.y);

    if (far === 0 && !(seen && p.stale)) return;

    // Further than anyone walks in a frame is a new place, not a step.
    if (far < ART_TILE) p.walked += far;
    p.x = x;
    p.y = y;
    p.stale = !seen;

    if (!seen) return;
    p.node.position.set(x, y);
    p.shadow.position.set(x, y);
    const z = Math.round(y);

    if (p.node.zIndex !== z) p.node.zIndex = z;
    relight(p);
  }

  /** Whether somebody's eyes are shut this frame: for BLINK seconds every 3 to 6, on their own dice. */
  function blinking(p: Person, clock: number): boolean {
    // Not looked at for a while, or never yet: the next blink a little way off, not a run of the ones missed.
    if (clock > p.blinkAt + BLINK_EVERY[1]) p.blinkAt = clock + p.blinks() * BLINK_EVERY[1];

    while (clock >= p.blinkAt + BLINK) p.blinkAt += BLINK_EVERY[0] + p.blinks() * (BLINK_EVERY[1] - BLINK_EVERY[0]);

    return clock >= p.blinkAt;
  }

  /**
   * The picture for how somebody stands or walks this frame: walking, the step for how far they have come; standing, a
   * slow breath (the first picture longer than the second); and now and then a blink, the same picture with the eyes
   * shut. With less motion asked for, standing is the first picture, still.
   */
  function pose(p: Person, facing: Facing, walking: boolean, clock: number) {
    p.facing = facing;
    p.moving = walking;

    if (!p.poses) return;
    const row = facing === "down" ? 0 : facing === "up" ? 1 : 2;
    const col = walking ? 2 + (Math.floor(p.walked / STEP) % 4) : calm ? 0 : wrap(clock + p.beat, BREATH) < BREATH_OUT ? 0 : 1;
    const t = (p.shut && p.lids[row] && blinking(p, clock) ? p.shut : p.poses)[row][col];

    if (p.node.texture !== t) p.node.texture = t;
    const flip = facing === "left" ? -1 : 1;

    if (p.node.scale.x !== flip) p.node.scale.x = flip;
  }

  /** The hour's light over the ground and the sea: the tint, with a pool painted under every lamp and lit window. */
  function layLight() {
    const w = view.map.cols * ART_TILE;
    const h = view.map.rows * ART_TILE;
    const rows = lightRows(hour, pools, w, h, groundAt);
    const old = lightPicture;
    lightPicture = null;

    if (rows.length) {
      const [c, g] = canvas(w, h);
      g.fillStyle = `rgb(${hour.tint.join(" ")})`;
      g.fillRect(0, 0, w, h);
      let colour: Rgb | null = null;

      for (const r of rows) {
        if (r.colour !== colour) g.fillStyle = `rgb(${r.colour.join(" ")})`;
        colour = r.colour;
        g.fillRect(r.x, r.y, r.w, 1);
      }

      lightPicture = Texture.from(c, true);
    }

    light.texture = lightPicture ?? Texture.WHITE;
    light.tint = lightPicture ? 0xffffff : hexOf(hour.tint);
    light.setSize(w, h);
    light.visible = lightPicture !== null || hour.tint.some((c) => c < 255);
    beyond[0].position.set(-FAR, -FAR);
    beyond[0].setSize(FAR, h + 2 * FAR);
    beyond[1].position.set(0, h);
    beyond[1].setSize(w + FAR, FAR);

    for (const b of beyond) {
      b.tint = hexOf(hour.tint);
      b.visible = light.visible;
    }

    old?.destroy(true);
  }

  function build() {
    for (const c of [things, shadows, glows, glinting, pins, weather]) for (const child of c.removeChildren()) child.destroy({ children: true });
    dashes = [];
    glintsFor = -1;
    glintBeat = -1;
    const was = people;
    standing = [];
    lamps = [];
    moving = [];
    neon = [];
    marked = [];
    drops = [];
    birds = [];
    riding = [];
    waiting = [];
    closing = [];
    people = new Map();
    const at = worldLight(view.phase, sky());
    hour = { tint: rgbOf(hslHex(at.tint)), glow: at.glow };
    const night = hour.glow > 0;

    const list = thingsOn(view.map, view.places);
    const onGround: Lit[] = list.map((t) => ({ name: t.name, x: t.tx * ART_TILE, y: t.ty * ART_TILE, w: t.w * ART_TILE, h: t.h * ART_TILE }));
    pools = night ? poolsFor(onGround, spillOf, groundAt) : [];
    layLight();
    seaFrom = view.map.grid.findIndex((row) => row.includes("~"));
    seaFrom = seaFrom < 0 ? Infinity : seaFrom * ART_TILE;

    const bright = new Set(view.places.filter((p) => p.slug === "neon-mile" && p.kind === "venue").map((p) => `b.${p.key}`));

    for (const t of onGround) {
      const lit = night && isLamp(t.name);
      const name = lit ? `${t.name}.lit` : t.name;
      const s = spriteOf(name);
      const f = FRAMES[name];

      if (!s || !f) continue;
      s.tint = hexOf(tintOf(hour, pools, t, groundAt));
      let node: Container = s;
      const shine = night && FRAMES[`${name}.lights`] ? spriteOf(`${name}.lights`) : null;

      if (shine) {
        // Its windows and bulbs straight on top of it, untouched by the dark, so a lamp post in front still stands in front.
        node = new Container();
        node.addChild(s, shine);
        const rnd = seeded(`neon:${t.name}`);

        if (!calm && bright.has(t.name)) neon.push({ s: shine, every: 5 + rnd() * 6, from: rnd() * 10 });
      }

      node.position.set(t.x, t.y);
      node.zIndex = t.y + t.h;
      things.addChild(node);
      const x0 = t.x - f[4];
      const y0 = t.y - f[5];
      standing.push({ node, thing: t, foot: t.y + t.h, x0, y0, x1: x0 + f[2], y1: y0 + f[3], wide: f[2] > SPRITE_W });

      if (ANIMATED[t.name] && !calm) moving.push({ s, shine, names: ANIMATED[t.name] });

      if (afloat(t.name) && !calm) riding.push({ node, y: t.y, from: seeded(`swell:${t.name}`)() * 2.2 });

      if (lit) {
        const g = spriteOf("fx.glow");

        if (g) {
          g.blendMode = "add";
          g.tint = hexOf(LAMP_LIGHT);
          g.alpha = 0.3 * hour.glow;
          g.position.set(t.x + t.w / 2, t.y - 22);
          glows.addChild(g);
          lamps.push({ s: g, x: t.x + t.w / 2, y: t.y - 22 });
        }
      }
    }

    app.canvas.dataset.riding = String(riding.length);
    greeter = view.figures.find((f) => f.bubble && f.greets)?.id ?? null;

    for (const f of view.figures) {
      const old = was.get(f.id);
      const p = person(f.id, f.look, f.x / A, f.y / A, speaks(f));

      if (old) p.beat = old.beat;
      people.set(f.id, p);
      waiting.push(p);
      const mark = f.marker ? spriteOf(f.marker === "paper" ? "ui.news" : "ui.date") : null;

      if (mark) {
        pins.addChild(mark);
        marked.push({ s: mark, who: p });
      }
    }

    const here = you ? { x: you.x, y: you.y } : { x: (view.spawn.tx + 0.5) * ART_TILE, y: (view.spawn.ty + 0.5) * ART_TILE };
    you = person("you", look, here.x, here.y, false);
    dress(you);
    // Whoever is nearest first; the first few at once, so the first picture already has its people in it.
    waiting.sort((a, b) => Math.hypot(b.x - here.x, b.y - here.y) - Math.hypot(a.x - here.x, a.y - here.y));

    for (const p of waiting.splice(-6)) dress(p);

    fall();
    const seen = [...people.values()].length;
    app.canvas.dataset.people = String(seen);
    lastW = 0;
  }

  /** Someone with a line over their head who isn't already marked for the paper or tonight's date. */
  const speaks = (f: WorldFigure): boolean => f.bubble !== null && f.marker === null;

  /** The weather, across the screen. */
  function fall() {
    const parts = sceneParticles(sky(), calm);

    const wash = (colour: number, alpha: number): Sprite => {
      const s = new Sprite(Texture.WHITE);
      s.tint = colour;
      s.alpha = alpha;
      weather.addChild(s);

      return s;
    };

    // Fog and rain take the colour of the hour, though never as dark: they catch what light there is.
    const pale = hexOf(tintAt(hour, [], 0, 0, 0.5));
    veil = parts.veil > 0 ? wash(0xdfe6ee, parts.veil) : null;

    if (veil) veil.tint = hexOf(tintAt(hour, [], 0, 0, 0.5).map((c, i) => Math.round((c * [223, 230, 238][i]) / 255)) as unknown as Rgb);
    const rnd = seeded(`weather:${sky()}`);
    falls = parts.kind;

    for (let i = 0; i < parts.count; i++) {
      const s = spriteOf(falls === "rain" ? "fx.rain" : falls === "fog" ? `fx.fog.${i % 2}` : `fx.leaf.${i % 3}`);

      if (!s) break;

      if (falls !== "rain") s.tint = pale;
      weather.addChild(s);
      // Fog is dealt out evenly, so a bank lies over every part of the screen; the rest falls where it falls.
      drops.push({ s, x: falls === "fog" ? ((i * 5) % parts.count) / parts.count + rnd() * 0.06 : rnd(), y: falls === "fog" ? (i + rnd() * 0.5) / parts.count : rnd(), v: 0.7 + rnd() * 0.6, turn: i });
    }

    flash = parts.lightning ? wash(0xffffff, 0) : null;
    // The gulls, over all of it and in the hour's light: nobody walks where they are.
    const wing = seeded(`gulls:${view.phase}`);

    for (let i = 0; i < sceneBirds(view.phase, sky(), calm, !!view.room); i++) {
      const s = spriteOf("fx.gull.0");

      if (!s) break;
      const dir = wing() < 0.5 ? -1 : 1;

      s.tint = pale;
      s.scale.x = dir;
      weather.addChild(s);
      birds.push({ s, x: wing(), y: 0.06 + wing() * 0.5, v: 2 + Math.round(wing() * 2), dir, turn: i });
    }

    wingBeat = -1;
    app.canvas.dataset.birds = String(birds.length);
  }

  let lastW = 0;
  let lastH = 0;
  let lastRes = 0;
  let lastScale = 0;
  /** Where the view's corner was in the last frame, in art pixels. */
  let lastX = 0;
  let lastY = 0;
  /** How often the picture has been made coarser on this visit, and what the last two seconds of frames took. */
  let coarser = 0;
  let spent = 0;
  let counted = 0;
  /** How long the graphics card has been gone, in seconds. */
  let lostFor = 0;
  /** Draw the next frame whatever has changed: at a new size, and when the graphics card is back. */
  let redraw = true;
  app.canvas.addEventListener("webglcontextrestored", () => {
    redraw = true;
  });

  /** Whether anything in the picture is set to something else than when it was last drawn: Pixi keeps that list itself, to update from. */
  const changed = (g: RenderGroup | null): boolean =>
    !g || g.structureDidChange || g.childrenRenderablesToUpdate.index > 0 || Object.values(g.childrenToUpdate).some((c) => c.index > 0) || g.renderGroupChildren.some(changed);

  function draw(s: GameState, dt: number) {
    if (dead || !you) return;
    // A phone takes the graphics card back now and then and returns it. When it doesn't, the plain map is better than a dead picture.
    const { context } = app.renderer as unknown as { context?: { isLost?: boolean } };
    lostFor = context?.isLost ? lostFor + dt : 0;

    if (lostFor > 3) throw new Error("the graphics card didn't come back");
    const W = Math.max(1, frame.clientWidth);
    const H = Math.max(1, frame.clientHeight);
    // One art pixel is `scale` CSS pixels, and a whole number of the screen's (lib/town-walk.ts viewScale). The canvas
    // is drawn at that, or at half of it on a device that can't keep up, where the browser enlarges it the rest.
    const scale = s.scale * A;
    const perArt = canvasPerArt(scale * Math.max(MIN_DENSITY, Math.min(window.devicePixelRatio || 1, MAX_DENSITY)), coarser);
    const res = perArt / scale;

    // The scale by itself too: the page measures a new window a moment after the window has changed.
    if (W !== lastW || H !== lastH || res !== lastRes || scale !== lastScale) {
      lastW = W;
      lastH = H;
      lastRes = res;
      lastScale = scale;
      redraw = true;
      // A whole number of the canvas's pixels, a hair past the frame's edge rather than short of it.
      const wide = Math.ceil(W * res) / res;
      const tall = Math.ceil(H * res) / res;
      app.renderer.resize(wide, tall, res);
      // Pixi leaves these alone when the canvas keeps its own size, as it does when the browser's zoom changes.
      app.canvas.style.width = `${wide}px`;
      app.canvas.style.height = `${tall}px`;
      // How much the picture is enlarged, for whoever checks it against the page's own (scripts/e2e-town.mjs).
      app.canvas.dataset.scale = String(scale);
      sea.width = W + 1;
      sea.height = H + 1;
      sea.tileScale.set(scale);

      for (const c of [world, weather, heads]) c.scale.set(scale);

      for (const c of [veil, flash]) c?.setSize(W / scale + 2, H / scale + 2);
    }

    const offX = -Math.round(s.camX * s.scale * res) / res;
    const offY = -Math.round(s.camY * s.scale * res) / res;
    world.position.set(offX, offY);
    heads.position.set(offX, offY);
    const camera = `${Math.round((-offX / s.scale) * 100) / 100},${Math.round((-offY / s.scale) * 100) / 100}`;

    if (camera !== cameraSaid) app.canvas.dataset.camera = cameraSaid = camera;
    // What is in view, in art pixels.
    const x0 = s.camX / A;
    const y0 = s.camY / A;
    const vw = W / scale;
    const vh = H / scale;
    const x1 = x0 + vw;
    const y1 = y0 + vh;
    // The sea lies south of the town, and past its west side where the camera may look beyond the map (a phone on its side).
    // A room has no sea: past its walls, and past its map in a window wider still, it is dark (the app's background).
    sea.visible = !view.room && (y1 > seaFrom || x0 < 0);

    if (sea.visible) {
      sea.tilePosition.set(offX, offY);
      const now = water[calm ? 0 : Math.floor(s.clock / 0.45) % water.length];

      if (now && sea.texture !== now) sea.texture = now;
    }

    // The lamps' glints on the water shift a pixel every 0.4 s, and stand still for a visitor who asked for less motion.
    // They are laid out only while one of them is in the view: a dash moved where nobody can see it still had the whole
    // picture drawn again, twice a second anywhere in town after dark. Coming into the view, they are there at once.
    const shimmer = calm ? 0 : Math.floor(s.clock / 0.4);

    if (shimmer !== glintsFor && pools.length) {
      glintsFor = shimmer;
      dashes = glints(hour, pools, groundAt, calm ? 0 : s.clock);
    }

    if (glintsFor !== glintBeat && dashes.some((g) => g.x + g.w > x0 && g.x < x1 && g.y + g.h > y0 && g.y < y1)) {
      glintBeat = glintsFor;

      while (glinting.children.length < dashes.length) {
        const d = new Sprite(Texture.WHITE);
        d.blendMode = "normal";
        glinting.addChild(d);
      }

      glinting.children.forEach((c, i) => {
        const d = c as Sprite;
        const g = dashes[i];
        d.visible = g !== undefined;

        if (!g) return;
        d.position.set(g.x, g.y);
        d.setSize(g.w, g.h);
        d.tint = hexOf(g.colour);
        d.alpha = g.alpha;
      });
    }

    // Everyone's pictures, a few a frame until all are drawn; then the same with the eyes shut, so nobody waits longer to appear.
    for (let i = 0; i < 2 && (waiting.length || closing.length); i++) {
      if (waiting.length) dress(waiting.pop()!);
      else closeEyes(closing.shift()!);
    }

    move(you, s.x / A, s.y / A);
    pose(you, s.facing, s.moving, s.clock);

    for (const p of s.people) {
      const who = people.get(p.id);

      if (!who) continue;
      const x = p.x / A;
      const y = p.y / A;
      const seen = x > x0 - SPRITE_W && x < x1 + SPRITE_W && y > y0 - 8 && y < y1 + SPRITE_H;
      move(who, x, y, seen);

      if (who.poses) who.node.visible = seen;
      who.shadow.visible = seen;

      if (seen) pose(who, p.facing, p.moving, s.clock);
    }

    // Only what is on screen is drawn, and what hides you is seen through.
    for (const t of standing) {
      const seen = t.x1 > x0 && t.x0 < x1 && t.y1 > y0 && t.y0 < y1;

      if (t.node.visible !== seen) t.node.visible = seen;

      if (!seen) continue;
      const hides = t.wide && t.foot > you.y && t.y0 < you.y - SPRITE_H / 2 && t.x0 < you.x - 2 && t.x1 > you.x + 2;
      const want = hides ? 0.5 : 1;

      if (t.node.alpha !== want) t.node.alpha = calm ? want : want < t.node.alpha ? Math.max(want, t.node.alpha - dt * 4) : Math.min(want, t.node.alpha + dt * 4);
    }

    for (const l of lamps) l.s.visible = l.x > x0 - 30 && l.x < x1 + 30 && l.y > y0 - 30 && l.y < y1 + 30;

    // A ring under whoever (or whatever doorstep) is in reach, one where you tapped, and a mark over you.
    const beat = calm ? 0 : Math.floor(s.clock / 0.4) % 2;
    const who = s.reach ? people.get(s.reach) : undefined;
    const door = s.reach?.startsWith("door:") ? view.places.find((p) => `door:${p.key}` === s.reach) : null;

    if (ring) {
      ring.visible = Boolean(who ?? door);

      if (who) ring.position.set(who.x, who.y);
      else if (door) ring.position.set((door.door.tx + 0.5) * ART_TILE, (door.door.ty + 0.5) * ART_TILE);

      if (ring.visible) showFrame(ring, `ui.ring.${beat}`);
    }

    if (goal) {
      goal.visible = s.goal !== null;

      if (s.goal) goal.position.set(s.goal.x / A, s.goal.y / A);
    }

    if (youMark) {
      // Not while you stand with somebody: it would lie over the face of whoever is just behind you. Nor while you stand
      // on a doorstep, where the ring is under you: it lay over a letter of the name on the board above the door.
      youMark.visible = !who && !(door && !s.moving);
      youMark.position.set(you.x, you.y);
      showFrame(youMark, `ui.you.${calm ? 0 : Math.floor(s.clock / 0.5) % 2}`);
    }

    for (const m of marked) {
      // Its top is 58 above their feet, so it is in view a while before they are. Placed only while it shows: somebody
      // with a mark may stroll out of sight.
      const shown = m.who.x > x0 - SPRITE_W && m.who.x < x1 + SPRITE_W && m.who.y > y0 && m.who.y < y1 + 60;

      if (shown) m.s.position.set(m.who.x, m.who.y);
      m.s.visible = shown;
    }

    // The nearest person with something to say, until you are close enough to read it: then the page shows the words,
    // as it does from the start for the one who greets you.
    if (talkMark) {
      const speaking = who?.id ?? (s.moved ? null : greeter);
      let best: Person | null = null;
      let near = HAIL;

      for (const p of people.values()) {
        // By where they stand, so it never flickers as somebody strolls across HAIL; drawn where they are now.
        const d = Math.hypot(p.hx - you.x, p.hy - you.y);

        if (p.says && d < near && p.id !== speaking) {
          near = d;
          best = p;
        }
      }

      talkMark.visible = best !== null;

      if (best) {
        talkMark.position.set(best.x, best.y);
        showFrame(talkMark, `ui.talk.${beat}`);
      }
    }

    for (const r of riding) {
      // The swell under a boat: up a pixel and down again, each in its own time.
      const y = r.y + (Math.floor((s.clock + r.from) / 1.1) % 2);

      if (r.node.y !== y) r.node.y = y;
    }

    for (const m of moving) {
      const name = m.names[Math.floor(s.clock / 0.3) % m.names.length];
      showFrame(m.s, name);

      // Each picture has lights of its own: left on the first, the lit water stood still over the moving one.
      if (m.shine) showFrame(m.shine, `${name}.lights`);
    }

    for (const n of neon) {
      // Only a sign on the screen: the loop above has hidden the rest for this frame, and a dip of one nobody can see still
      // had the whole picture drawn again. One coming back into the view is set right in that same frame.
      if (!n.s.parent?.visible) continue;
      // A tube that isn't quite right: two quick dips, then steady again for a while.
      const t = (s.clock + n.from) % n.every;
      n.s.alpha = t < 0.07 || (t > 0.16 && t < 0.22) ? 0.6 : 1;
    }

    let fell = 0;

    if (drops.length) {
      // On the same grid as the town under it, and left behind as you walk: it falls on the town, not on the glass.
      weather.position.set(-wrap(-offX * res, perArt) / res, -wrap(-offY * res, perArt) / res);
      const room = falls === "fog" ? 180 : 24;
      const w = vw + room;
      const h = vh + (falls === "fog" ? 60 : 24);
      const backX = (x0 - lastX) / w;
      const backY = (y0 - lastY) / h;

      for (const d of drops) {
        if (falls === "rain") {
          d.x -= dt * 0.12;
          d.y += dt * 1.5 * d.v;
        } else if (falls === "leaves") {
          d.x += dt * 0.22 * d.v;
          d.y += dt * 0.05 * d.v;
          showFrame(d.s, `fx.leaf.${Math.floor(s.clock * 5 * d.v + d.turn) % 3}`);
        } else if (!calm) d.x += (dt * 7 * d.v) / w;
        d.x = wrap(d.x - backX, 1);
        d.y = wrap(d.y - backY, 1);
        const px = Math.floor(d.x * w - room / 2);
        const py = Math.floor(d.y * h - 12);
        d.s.position.set(px, py);

        // Some of it is always just off the screen's edge, on its way in.
        if (d.s.visible && px + d.s.width > 0 && px < vw && py + d.s.height > 0 && py < vh) fell++;
      }
    }

    if (birds.length) {
      // A gull flies on a beat, a few whole pixels at a time: standing still, the picture is drawn again four times a
      // second for the whole flock and no more (tests/town-scene.test.ts holds it to that). Like the weather it is
      // left behind as you walk: it is over the town, not on the glass.
      const beat = Math.floor(s.clock * 4);
      // In their first frame nothing has flown, and the view has only just been put where you are: they start where
      // they were dealt, in the upper half of the window, not wherever that jump would have thrown them.
      const dealt = wingBeat < 0;
      const flown = dealt ? 0 : Math.min(8, beat - wingBeat);
      const w = vw + 40;

      wingBeat = beat;

      for (const b of birds) {
        if (!dealt) {
          b.x = wrap(b.x + (flown * b.v * b.dir - (x0 - lastX)) / w, 1);
          b.y = wrap(b.y - (y0 - lastY) / vh, 1);
        }

        const px = Math.floor(b.x * w) - 20;
        const py = Math.floor(b.y * vh) + (((beat >> 1) + b.turn) % 2);

        if (b.s.x !== px || b.s.y !== py) b.s.position.set(px, py);
        showFrame(b.s, `fx.gull.${(beat + b.turn) % 2}`);
      }

      const gull = `${birds[0].s.x},${birds[0].s.y}`;

      if (gull !== gullSaid) app.canvas.dataset.gull = gullSaid = gull;
    }

    const said = `${falls}:${fell}`;

    if (said !== weatherSaid) app.canvas.dataset.weather = weatherSaid = said;
    lastX = x0;
    lastY = y0;

    if (flash) {
      // Lightning: two short flashes a tenth of a second apart, about every twelve seconds. Never a strobe.
      const t = s.clock % 12;
      flash.alpha = (t > 6 && t < 6.08) || (t > 6.2 && t < 6.3) ? 0.4 : 0;
    }

    // Standing still with nothing about, the same picture sixty times a second only warms the phone.
    if (dt === 0 || redraw || changed(app.stage.renderGroup)) {
      redraw = false;
      app.render();
    }

    // A device that can't keep up gets a picture with half the pixels; the art looks the same and only moves less finely.
    if (dt > 0 && dt < 0.25) {
      spent += dt;
      counted++;

      if (spent > 2) {
        if (spent / counted > SLOW && perArt > 2) coarser++;
        spent = 0;
        counted = 0;
      }
    }
  }

  build();

  return {
    draw,
    boards: () => boardsOf(view),
    fronts: () => frontsOf(view),
    at(x, y) {
      const px = Math.floor(x / A);
      const py = Math.floor(y / A);
      const here = standing.filter((s) => s.thing.w > ART_TILE && s.node.alpha === 1 && px >= s.x0 && px < s.x1 && py >= s.y0 && py < s.y1 && drawnBy(s.thing.name, px - s.x0, py - s.y0));
      // What stands in front of the rest.
      const t = here.sort((a, b) => b.foot - a.foot)[0]?.thing;

      if (!t) return null;
      const place = view.places.find((p) => p.tx * ART_TILE === t.x && p.ty * ART_TILE === t.y);

      return { place: place?.key ?? null, front: { tx: Math.floor((t.x + t.w / 2) / ART_TILE), ty: (t.y + t.h) / ART_TILE } };
    },
    setView(v) {
      if (dead || v === view) return;
      view = v;
      build();
    },
    setLook(l) {
      const next = lookOf(l);

      if (dead || next === look) return;
      look = next;

      if (!you) return;
      you.look = next;
      dress(you);
    },
    destroy() {
      if (dead) return;
      dead = true;

      try {
        app.destroy({ removeView: true }, { children: true });

        // What was made here goes; the two files stay in Pixi's cache for the next time the town opens.
        for (const t of cuts.values()) t?.destroy();
        lightPicture?.destroy(true);

        for (const t of water) t.destroy(true);

        for (const rows of sheets.values()) rows[0][0].destroy(true);

        for (const s of shuts.values()) s.rows?.[0][0].destroy(true);
      } catch (e) {
        // A graphics card that is gone has nothing left to give back, and may say so: the page still has to get its map.
        if (process.env.NODE_ENV !== "production") console.warn("[town] the picture didn't shut down cleanly", e);
      }

      sheets.clear();
      shuts.clear();
      prints.clear();
      // Whatever happened above, no dead picture is left lying over the map.
      glass.remove();
    },
  };
}
