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
import { LAMP_LIGHT, PERSON_LIFT, WINDOW_LIGHT, isLamp, lightRows, poolsFor, tintAt, tintOf, type HourLight, type Lit, type Pool, type Rgb } from "@/lib/town-light";
import type { TownWorldView, WorldFigure } from "@/lib/town-now";
import { hslHex, sceneParticles, seeded, worldLight } from "@/lib/town-scene-plan";
import { SPRITE_FACINGS, SPRITE_FRAMES, SPRITE_H, SPRITE_W, VISITOR_LOOKS, drawSheet, type Look } from "@/lib/town-sprite";
import { ANIMATED, thingsOn } from "@/lib/town-things";
import { ART_TILE, MAX_DENSITY, MIN_DENSITY, TILE, canvasPerArt, type Facing, type Tile } from "@/lib/town-walk";
import type { GameDrawer, GameState } from "./TownGame";

/** You: how the character you walk as looks, or the name of one of the visitor's own figures (lib/town-sprite.ts VISITOR_LOOKS). */
export type YouLook = Look | string;
/**
 * The blank sign board on a place, for the page to write its name on: where it is inside the place's own button, in the
 * map's pixels, how wide in art pixels, and the colour that reads on it.
 */
export type Board = { x: number; y: number; w: number; h: number; room: number; tall: number; ink: string };
export type WorldSceneHandle = GameDrawer & {
  /** By place key, for the view being drawn. A place whose picture has no board isn't in it, and keeps the plain map's sign. */
  boards(): Readonly<Record<string, Board>>;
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
/** A walking step: how far, in art pixels, before the next of the four walking pictures. By distance, so feet don't slide. */
const STEP = 6;
/** How far off, in art pixels, someone with something to say shows a speech mark. */
const HAIL = 6 * ART_TILE;
/** A frame slower than this, on average over two seconds, and the picture is drawn with fewer pixels. */
const SLOW = 0.028;
/** Further than the camera ever looks past the map, in art pixels: how far the hour's light is laid over the sea beyond it. */
const FAR = 400;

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
  x: number;
  y: number;
  facing: Facing;
  moving: boolean;
  /** How far they have walked, for which picture of the walk to show. */
  walked: number;
  /** Where in their breathing they are, so a crowd doesn't breathe as one. */
  beat: number;
  says: boolean;
};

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
    background: 0x2a6f9e,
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
  const [groundPicture, sheet] = await Promise.all([load(art.ground.file), load(art.atlas.file), ready]).catch((e: unknown) => {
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
  const heads = new Container();
  world.addChild(ground, light, ...beyond, floor, things, glows);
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
  /** What the weather throws: where each piece is, in shares of the screen's width and height, so it goes round. */
  let drops: { s: Sprite; x: number; y: number; v: number; turn: number }[] = [];
  let falls: "rain" | "leaves" | "fog" | "none" = "none";
  let veil: Sprite | null = null;
  let flash: Sprite | null = null;
  let seaFrom = Infinity;

  /** Everyone's pictures, by how they look: two people dressed alike share them. */
  const sheets = new Map<string, Texture[][]>();
  const posesOf = (l: Look): Texture[][] => {
    const key = JSON.stringify(l);
    let rows = sheets.get(key);
    if (!rows) {
      const { w, h, data } = drawSheet(l);
      const [c, g] = canvas(w, h);
      g.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
      const { source } = Texture.from(c, true);
      rows = SPRITE_FACINGS.map((_, row) => Array.from({ length: SPRITE_FRAMES }, (_, col) => new Texture({ source, frame: new Rectangle(col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H) })));
      sheets.set(key, rows);
    }
    return rows;
  };
  const dress = (p: Person) => {
    p.poses = posesOf(p.look);
    p.node.texture = p.poses[0][0];
    p.node.visible = true;
  };
  const relight = (p: Person) => {
    p.node.tint = hexOf(tintAt(hour, pools, p.x, p.y, PERSON_LIFT));
  };

  function person(id: string, l: Look, x: number, y: number, says: boolean): Person {
    const node = new Sprite(Texture.EMPTY);
    // Between the feet, two pixels up from the bottom of the cell.
    node.pivot.set(SPRITE_W / 2, SPRITE_H - 2);
    node.visible = false;
    const shadow = spriteOf("ui.shadow") ?? new Sprite(Texture.EMPTY);
    const p: Person = { id, look: l, node, shadow, poses: null, x: NaN, y: NaN, facing: "down", moving: false, walked: 0, beat: seeded(`beat:${id}`)() * 2, says };
    things.addChild(node);
    shadows.addChild(shadow);
    move(p, x, y);
    return p;
  }
  /** Put someone where the loop says they are. */
  function move(p: Person, x: number, y: number) {
    const far = Math.hypot(x - p.x, y - p.y);
    if (far === 0) return;
    // Further than anyone walks in a frame is a new place, not a step.
    if (far < ART_TILE) p.walked += far;
    p.x = x;
    p.y = y;
    p.node.position.set(x, y);
    p.shadow.position.set(x, y);
    const z = Math.round(y);
    if (p.node.zIndex !== z) p.node.zIndex = z;
    relight(p);
  }
  function pose(p: Person, facing: Facing, walking: boolean, clock: number) {
    p.facing = facing;
    p.moving = walking;
    if (!p.poses) return;
    const row = facing === "down" ? 0 : facing === "up" ? 1 : 2;
    const col = walking ? 2 + (Math.floor(p.walked / STEP) % 4) : calm ? 0 : Math.floor(clock / 0.6 + p.beat) % 2;
    const t = p.poses[row][col];
    if (p.node.texture !== t) p.node.texture = t;
    const flip = facing === "left" ? -1 : 1;
    if (p.node.scale.x !== flip) p.node.scale.x = flip;
  }

  /** The hour's light over the ground and the sea: the tint, with a pool painted under every lamp and lit window. */
  function layLight() {
    const w = view.map.cols * ART_TILE;
    const h = view.map.rows * ART_TILE;
    const rows = lightRows(hour, pools, w, h);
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
    for (const c of [things, shadows, glows, pins, weather]) for (const child of c.removeChildren()) child.destroy({ children: true });
    const was = people;
    standing = [];
    lamps = [];
    moving = [];
    neon = [];
    marked = [];
    drops = [];
    waiting = [];
    people = new Map();
    const at = worldLight(view.phase, view.weather);
    hour = { tint: rgbOf(hslHex(at.tint)), glow: at.glow };
    const night = hour.glow > 0;

    const list = thingsOn(view.map, view.places);
    const onGround: Lit[] = list.map((t) => ({ name: t.name, x: t.tx * ART_TILE, y: t.ty * ART_TILE, w: t.w * ART_TILE, h: t.h * ART_TILE }));
    pools = night ? poolsFor(onGround, spillOf) : [];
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
      s.tint = hexOf(tintOf(hour, pools, t));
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
    const parts = sceneParticles(view.weather, calm);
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
    const rnd = seeded(`weather:${view.weather}`);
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
    // What is in view, in art pixels.
    const x0 = s.camX / A;
    const y0 = s.camY / A;
    const vw = W / scale;
    const vh = H / scale;
    const x1 = x0 + vw;
    const y1 = y0 + vh;
    // The sea lies south of the town, and past its west side where the camera may look beyond the map (a phone on its side).
    sea.visible = y1 > seaFrom || x0 < 0;
    if (sea.visible) {
      sea.tilePosition.set(offX, offY);
      const now = water[calm ? 0 : Math.floor(s.clock / 0.45) % water.length];
      if (now && sea.texture !== now) sea.texture = now;
    }

    // Everyone's pictures, a few a frame until all are drawn.
    for (let i = 0; i < 2 && waiting.length; i++) dress(waiting.pop()!);

    move(you, s.x / A, s.y / A);
    pose(you, s.facing, s.moving, s.clock);
    for (const p of s.people) {
      const who = people.get(p.id);
      if (!who) continue;
      move(who, p.x / A, p.y / A);
      const seen = who.x > x0 - SPRITE_W && who.x < x1 + SPRITE_W && who.y > y0 - 8 && who.y < y1 + SPRITE_H;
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
      m.s.position.set(m.who.x, m.who.y);
      // Its top is 58 above their feet, so it is in view a while before they are.
      m.s.visible = m.who.x > x0 - SPRITE_W && m.who.x < x1 + SPRITE_W && m.who.y > y0 && m.who.y < y1 + 60;
    }
    // The nearest person with something to say, until you are close enough to read it: then the page shows the words,
    // as it does from the start for the one who greets you.
    if (talkMark) {
      const speaking = who?.id ?? (s.moved ? null : greeter);
      let best: Person | null = null;
      let near = HAIL;
      for (const p of people.values()) {
        const d = Math.hypot(p.x - you.x, p.y - you.y);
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

    for (const m of moving) {
      const name = m.names[Math.floor(s.clock / 0.3) % m.names.length];
      showFrame(m.s, name);
      // Each picture has lights of its own: left on the first, the lit water stood still over the moving one.
      if (m.shine) showFrame(m.shine, `${name}.lights`);
    }
    for (const n of neon) {
      // A tube that isn't quite right: two quick dips, then steady again for a while.
      const t = (s.clock + n.from) % n.every;
      n.s.alpha = t < 0.07 || (t > 0.16 && t < 0.22) ? 0.6 : 1;
    }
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
        d.s.position.set(Math.floor(d.x * w - room / 2), Math.floor(d.y * h - 12));
      }
    }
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
      } catch (e) {
        // A graphics card that is gone has nothing left to give back, and may say so: the page still has to get its map.
        if (process.env.NODE_ENV !== "production") console.warn("[town] the picture didn't shut down cleanly", e);
      }
      sheets.clear();
      // Whatever happened above, no dead picture is left lying over the map.
      glass.remove();
    },
  };
}
