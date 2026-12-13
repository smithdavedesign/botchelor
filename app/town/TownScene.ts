/**
 * The street as a picture (docs/PRDs/walkable-heartsease.md, "The look"): drawn with PixiJS behind the street's own
 * buttons. Sky, sun or moon and stars, a horizon, two skylines that slide at their own speeds, building fronts with the
 * venues' pictures in their windows, lamps, the cast and everyone else on the pavement, and the weather over it all.
 *
 * It only draws. Every person and place stays a real button in the page above it (TownStreet.tsx), where the names,
 * signs and speech also stay as text, so a keyboard, a screen reader and a translation all work as before; and if this
 * file fails to load or the browser can't draw it, the plain street underneath is what shows. What to draw is decided in
 * lib/town-scene-plan.ts, which a test can read without a browser.
 */
// Pixi builds its shader plumbing with `new Function` unless this is loaded first; the site's policy forbids that (lib/security-headers.ts).
import "pixi.js/unsafe-eval";
import { Application, Assets, Container, Graphics, Sprite, Texture } from "pixi.js";
import type { TownFigure, TownPlaceView, TownView } from "@/lib/town-now";
import {
  PARALLAX,
  SCENE_FEET,
  SCENE_FLOOR,
  SCENE_GROUND,
  SCENE_HEIGHT,
  SEA_STREETS,
  frontStyle,
  hslCss,
  hslHex,
  sceneParticles,
  scenePalette,
  seeded,
  skyline,
  standOf,
  streetProps,
  type Hsl,
  type ScenePalette,
  type SceneWeather,
} from "@/lib/town-scene-plan";

export type SceneLook = { hue: number; portrait: string | null };
export type SceneHandle = {
  /** A new street to draw (the time of day changed). */
  setView(view: TownView): void;
  /** Walk to x (the street's own units), at the street's walking speed. */
  walkTo(x: number): void;
  setLook(look: SceneLook): void;
  /** The frame changed size: how much of the street a screen shows. */
  setScale(scale: number): void;
  /** Where you're walking to (or standing). */
  at(): number;
  destroy(): void;
};

type Opts = {
  /** Where the canvas goes: behind the scrolling street, the same size as what's seen of it. */
  frame: HTMLElement;
  /** The scrolling street itself: its scroll position is the camera. */
  stage: HTMLElement;
  view: TownView;
  x: number;
  look: SceneLook;
  scale: number;
  /** Units a second. */
  speed: number;
  /** The visitor asked for less motion: nothing falls, sways or flickers, and a walk is a step. */
  calm: boolean;
};

const WHITE = 0xffffff;
const dim = (c: Hsl, k: number): number => hslHex([c[0], c[1], Math.max(0, Math.min(100, c[2] * k))]);

/** A vertical gradient as a texture, stretched to whatever it covers. */
function gradient(stops: readonly (readonly [number, string])[]): Texture {
  const c = document.createElement("canvas");
  c.width = 2;
  c.height = 256;
  const g = c.getContext("2d")!;
  const fill = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, colour] of stops) fill.addColorStop(at, colour);
  g.fillStyle = fill;
  g.fillRect(0, 0, 2, 256);
  return Texture.from(c);
}

/** A soft round light: tinted and added over whatever is lit. */
function softDot(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.35, "rgba(255,255,255,0.45)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  return Texture.from(c);
}

async function load(url: string | null | undefined): Promise<Texture | null> {
  if (!url) return null;
  try {
    return (await Assets.load(url)) as Texture;
  } catch {
    // A picture that didn't arrive: the wall's own colour, or a plain figure, stands in.
    return null;
  }
}

type Walker = { body: Container; legs: [Graphics, Graphics]; arms: [Graphics, Graphics]; seed: number };

export async function mountTownScene(opts: Opts): Promise<SceneHandle> {
  const { frame, stage, calm, speed } = opts;
  const app = new Application();
  await app.init({
    width: Math.max(1, frame.clientWidth),
    height: Math.max(1, frame.clientHeight),
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: ["webgl", "canvas"],
    autoStart: false,
  });
  app.canvas.className = "town-scene";
  app.canvas.setAttribute("aria-hidden", "true");
  frame.prepend(app.canvas);

  const dot = softDot();
  let view = opts.view;
  let scale = opts.scale;
  let look = opts.look;
  let px = opts.x;
  let target = opts.x;
  let facing: 1 | -1 = 1;
  let clock = 0;
  let dead = false;
  let pictures = new Map<string, Texture>();

  // Back to front. Each layer slides by its own share of the camera (PARALLAX).
  const sky = new Container();
  const stars = new Container();
  const clouds = new Container();
  const horizon = new Container();
  const far = new Container();
  const near = new Container();
  const street = new Container();
  const front = new Container();
  const weather = new Container();
  app.stage.addChild(sky, stars, clouds, horizon, far, near, street, front, weather);

  /** The house's and the villa's gates, drawn over whoever stands inside them. */
  let gates: Container[] = [];
  /** Things that move every frame, each given the clock in seconds. */
  let movers: ((t: number, dt: number) => void)[] = [];
  let player: Walker | null = null;
  let ring: Graphics | null = null;

  const W = () => app.renderer.width / app.renderer.resolution;
  const H = () => app.renderer.height / app.renderer.resolution;
  /** The street's floor line on the screen. */
  const floorY = () => H() - SCENE_GROUND * scale;

  async function loadPictures(v: TownView) {
    const urls = new Set<string>();
    for (const p of v.places) if (p.backdrop) urls.add(p.backdrop);
    for (const f of v.figures) {
      if (f.figure) urls.add(f.figure);
      else if (f.portrait && f.kind !== "local") urls.add(f.portrait);
    }
    if (look.portrait) urls.add(look.portrait);
    const got = await Promise.all([...urls].map(async (u) => [u, await load(u)] as const));
    pictures = new Map(got.filter((g): g is readonly [string, Texture] => g[1] !== null));
  }

  function person(hue: number, pal: ScenePalette, portrait: Texture | null, seed: string): Walker {
    const rnd = seeded(`person:${seed}`);
    const k = 0.5 + 0.5 * pal.daylight;
    const coat = dim([hue, 58, 54], k);
    const shade = dim([hue, 52, 36], k);
    const skin = dim([24 + rnd() * 12, 46, 52 + rnd() * 24], k);
    const hair = dim([20 + rnd() * 30, 30, 14 + rnd() * 22], k);
    const body = new Container();
    body.addChild(new Graphics().ellipse(0, 0, 24, 5).fill({ color: 0x000000, alpha: 0.3 }));
    const limb = (w: number, h: number, colour: number) => new Graphics().roundRect(-w / 2, 0, w, h, w / 2).fill(colour);
    const legs: [Graphics, Graphics] = [limb(11, 52, shade), limb(11, 52, shade)];
    legs[0].position.set(-7, -54);
    legs[1].position.set(7, -54);
    const arms: [Graphics, Graphics] = [limb(9, 44, shade), limb(9, 44, coat)];
    arms[0].position.set(-15, -98);
    arms[1].position.set(15, -98);
    const torso = new Graphics().roundRect(-17, -104, 34, 58, 12).fill(coat);
    const hem = new Graphics().roundRect(-18, -62, 36, 18, 6).fill(coat);
    const neck = new Graphics().roundRect(-5, -112, 10, 12, 4).fill(skin);
    const head = new Container();
    head.position.set(0, -128);
    if (portrait) {
      const face = new Sprite(portrait);
      const r = 20;
      const fit = (r * 2) / Math.min(portrait.width, portrait.height);
      face.anchor.set(0.5, 0.22);
      face.scale.set(fit);
      const hole = new Graphics().circle(0, 0, r).fill(WHITE);
      face.mask = hole;
      head.addChild(hole, face, new Graphics().circle(0, 0, r).stroke({ width: 2.5, color: shade }));
    } else {
      head.addChild(new Graphics().circle(0, 0, 17).fill(skin));
      // Hair, or a hat for one in three.
      if (rnd() < 0.34) head.addChild(new Graphics().roundRect(-20, -19, 40, 9, 4).fill(shade), new Graphics().roundRect(-13, -30, 26, 14, 5).fill(shade));
      else head.addChild(new Graphics().arc(0, -2, 17.5, Math.PI, 0).lineTo(17.5, 4).lineTo(-17.5, 4).closePath().fill(hair));
    }
    body.addChild(legs[0], legs[1], arms[0], hem, torso, arms[1], neck, head);
    return { body, legs, arms, seed: rnd() * 10 };
  }

  /** Legs and arms for a walk (`stride` 1) or standing (`stride` 0), and the small rise and fall of breathing. */
  function pose(w: Walker, t: number, stride: number) {
    const swing = Math.sin(t * 9) * 0.5 * stride;
    w.legs[0].rotation = swing;
    w.legs[1].rotation = -swing;
    w.arms[0].rotation = -swing * 0.8;
    w.arms[1].rotation = swing * 0.8;
    const breath = calm ? 0 : Math.sin(t * 1.6 + w.seed) * 0.012;
    w.body.scale.y = 1 + breath;
    w.body.pivot.y = stride ? Math.abs(Math.sin(t * 9)) * 2.5 : 0;
  }

  function drawFront(p: TownPlaceView, pal: ScenePalette): Container {
    const c = new Container();
    c.position.set(p.x, SCENE_FLOOR);
    const st = frontStyle(view.slug, p.id);
    const day = pal.daylight;
    const wall = dim(st.wall, day);
    const trim = dim(st.trim, day);
    const litColour = hslHex(pal.lit);
    const rnd = seeded(`${view.slug}:lit:${p.id}`);

    if (p.kind === "newsstand") {
      // A kiosk: a striped roof, a counter of papers. The page's own sign sits on its top band.
      const w = 120;
      const h = 150;
      c.addChild(new Graphics().rect(-w / 2, -h + 14, w, h - 14).fill(dim([186, 34, 40], day)));
      c.addChild(new Graphics().rect(-w / 2, -h, w, 46).fill(dim([186, 30, 22], day)));
      for (let i = 0; i < 6; i++) c.addChild(new Graphics().rect(-w / 2 - 8 + i * 23, -h + 46, 23, 14).fill(dim(i % 2 ? [4, 70, 56] : [40, 30, 92], day)));
      c.addChild(new Graphics().rect(-w / 2 + 8, -78, w - 16, 44).fill(dim([186, 30, 16], Math.max(day, 0.6))));
      for (let i = 0; i < 4; i++) c.addChild(new Graphics().rect(-w / 2 + 14 + i * 24, -72 + (i % 2) * 4, 19, 26).fill({ color: dim([44, 30, 92], Math.max(day, 0.7)) }));
      c.addChild(new Graphics().rect(-w / 2 - 4, -34, w + 8, 8).fill(dim([186, 26, 58], day)));
      if (pal.glow > 0) c.addChild(light(0, -56, 150, litColour, 0.4 * pal.glow));
      return c;
    }

    const big = p.kind === "house" || p.kind === "villa";
    const w = big ? 230 : 200;
    const h = big ? 280 : 250;
    const x0 = -w / 2;
    // The wall, its plinth, and the roof.
    c.addChild(new Graphics().rect(x0, -h, w, h).fill(wall));
    c.addChild(new Graphics().rect(x0, -12, w, 12).fill(trim));
    if (st.roof === "gable" || p.kind === "house") c.addChild(new Graphics().poly([x0 - 8, -h, 0, -h - 34, x0 + w + 8, -h]).fill(trim));
    else if (st.roof === "parapet") c.addChild(new Graphics().rect(x0, -h - 10, w, 10).fill(trim), new Graphics().rect(x0 + w * 0.3, -h - 22, w * 0.4, 12).fill(trim));
    c.addChild(new Graphics().rect(x0 - 5, -h, w + 10, 8).fill(trim));
    // The sign's board: the page writes the name on it.
    c.addChild(new Graphics().roundRect(x0 + 8, -h + 10, w - 16, 40, 5).fill(dim([st.trim[0], st.trim[1], 14], Math.max(day, 0.7))));

    // The floor above: windows, some lit after dark.
    const n = big ? 4 : st.upper;
    const gap = (w - 24) / n;
    for (let i = 0; i < n; i++) {
      const wx = x0 + 12 + gap * i + (gap - 26) / 2;
      const on = pal.glow > 0 && rnd() < 0.6;
      c.addChild(new Graphics().roundRect(wx - 3, -h + 55, 32, 44, 3).fill(trim));
      c.addChild(new Graphics().roundRect(wx, -h + 58, 26, 38, 2).fill(on ? litColour : dim([210, 30, 40], day)));
      if (on) c.addChild(light(wx + 13, -h + 77, 76, litColour, 0.22 * pal.glow));
    }
    if (big) {
      for (let i = 0; i < n; i++) {
        const wx = x0 + 12 + gap * i + (gap - 26) / 2;
        const on = pal.glow > 0 && rnd() < 0.7;
        c.addChild(new Graphics().roundRect(wx, -h + 112, 26, 38, 2).fill(on ? litColour : dim([210, 30, 40], day)));
      }
    }

    // The shop window, with the venue's own picture in it, and the door beside it.
    const door = st.lamp;
    const winW = big ? 120 : 132;
    const winH = big ? 96 : 112;
    const winX = door === 1 ? x0 + 12 : x0 + w - 12 - winW;
    const winY = -14 - winH;
    c.addChild(new Graphics().roundRect(winX - 4, winY - 4, winW + 8, winH + 8, 6).fill(trim));
    const tex = p.backdrop ? pictures.get(p.backdrop) : null;
    if (tex) {
      const pic = new Sprite(tex);
      const fit = Math.max(winW / tex.width, winH / tex.height);
      pic.anchor.set(0.5);
      pic.scale.set(fit);
      pic.position.set(winX + winW / 2, winY + winH / 2);
      const hole = new Graphics().roundRect(winX, winY, winW, winH, 3).fill(WHITE);
      pic.mask = hole;
      // By day a window is a little dimmer than the street; after dark it's the brightest thing on it.
      pic.tint = pal.night ? WHITE : 0xd8d8e4;
      c.addChild(hole, pic);
    } else {
      c.addChild(new Graphics().roundRect(winX, winY, winW, winH, 3).fill(pal.glow > 0 ? litColour : dim([210, 30, 44], day)));
    }
    // A glint across the glass.
    c.addChild(new Graphics().poly([winX + 10, winY, winX + 34, winY, winX + 6, winY + winH * 0.7, winX, winY + winH * 0.7, winX, winY + 20]).fill({ color: WHITE, alpha: pal.night ? 0.05 : 0.12 }));
    const doorX = door === 1 ? x0 + w - 12 - 38 : x0 + 12;
    c.addChild(new Graphics().roundRect(doorX, -14 - 96, 38, 96, 4).fill(dim([st.awning[0][0], 40, 30], Math.max(day, 0.6))));
    c.addChild(new Graphics().roundRect(doorX + 6, -14 - 88, 26, 40, 3).fill(pal.glow > 0 ? litColour : dim([210, 30, 50], day)));
    c.addChild(new Graphics().circle(doorX + (door === 1 ? 7 : 31), -56, 2.5).fill(dim([44, 80, 70], 1)));

    // The awning over the window, striped and scalloped.
    const aw = winW + 20;
    const ax = winX - 10;
    const ay = winY - 22;
    const stripes = 8;
    for (let i = 0; i < stripes; i++) {
      const sw = aw / stripes;
      const colour = dim(st.awning[i % 2], Math.max(day, 0.62));
      c.addChild(new Graphics().poly([ax + i * sw + 3, ay, ax + (i + 1) * sw + 3, ay, ax + (i + 1) * sw, ay + 16, ax + i * sw, ay + 16]).fill(colour));
      c.addChild(new Graphics().circle(ax + i * sw + sw / 2, ay + 16, sw / 2).fill(colour));
    }

    if (p.kind === "house" || p.kind === "villa") {
      // The gate: seen through its bars.
      const gate = new Graphics();
      for (let gx = x0 - 6; gx <= x0 + w + 6; gx += 13) gate.rect(gx, -62, 3, 62);
      gate.rect(x0 - 10, -66, w + 20, 5).rect(x0 - 10, -24, w + 20, 4);
      gate.fill(dim([268, 20, 12], Math.max(day, 0.7)));
      // Drawn after whoever is inside, so they stand behind its bars.
      const whole = new Container();
      whole.position.set(p.x, SCENE_FLOOR + 30);
      whole.addChild(gate, new Graphics().rect(x0 - 16, -84, 12, 84).fill(trim), new Graphics().rect(x0 + w + 4, -84, 12, 84).fill(trim));
      gates.push(whole);
    }

    if (pal.glow > 0) {
      // What the window throws on the pavement.
      c.addChild(light(winX + winW / 2, winY + winH + 6, 230, litColour, 0.12 * pal.glow));
      const pool = new Sprite(dot);
      pool.anchor.set(0.5);
      pool.position.set(winX + winW / 2, 26);
      pool.width = winW * 1.9;
      pool.height = 64;
      pool.tint = litColour;
      pool.alpha = 0.34 * pal.glow;
      pool.blendMode = "add";
      c.addChild(pool);
    }
    if (st.neon) {
      const tube = hslHex(st.neon);
      const neon = new Container();
      neon.addChild(new Graphics().roundRect(winX - 8, winY - 8, winW + 16, winH + 16, 10).stroke({ width: 3, color: tube }));
      neon.addChild(light(winX + winW / 2, winY - 6, 240, tube, pal.night ? 0.2 : 0.06), light(winX + winW / 2, winY + winH + 10, 240, tube, pal.night ? 0.2 : 0.06));
      c.addChild(neon);
      // One tube in three never quite settles.
      const jitter = rnd();
      if (!calm && jitter < 0.34) movers.push((t) => (neon.alpha = Math.sin(t * 31 + jitter * 50) > 0.92 || Math.sin(t * 2.3 + jitter * 9) > 0.985 ? 0.35 : 1));
    }
    return c;
  }

  function light(x: number, y: number, size: number, colour: number, alpha: number): Sprite {
    const s = new Sprite(dot);
    s.anchor.set(0.5);
    s.position.set(x, y);
    s.width = s.height = size;
    s.tint = colour;
    s.alpha = alpha;
    s.blendMode = "add";
    return s;
  }

  function drawProp(kind: string, x: number, pal: ScenePalette): Container {
    const c = new Container();
    c.position.set(x, SCENE_FLOOR + 22);
    const k = Math.max(pal.daylight, 0.5);
    const iron = dim([262, 16, 22], k);
    if (kind === "lamp") {
      c.addChild(new Graphics().rect(-3, -168, 6, 168).fill(iron), new Graphics().roundRect(-8, -8, 16, 8, 3).fill(iron), new Graphics().rect(-3, -170, 30, 4).fill(iron));
      c.addChild(new Graphics().roundRect(18, -168, 16, 22, 4).fill(pal.glow > 0 ? hslHex(pal.lit) : dim([44, 30, 80], k)));
      if (pal.glow > 0) {
        c.addChild(new Graphics().poly([20, -146, 32, -146, 96, 6, -44, 6]).fill({ color: hslHex(pal.lit), alpha: 0.07 * pal.glow }));
        c.addChild(light(26, -156, 190, hslHex(pal.lit), 0.6 * pal.glow));
        const pool = light(26, 4, 200, hslHex(pal.lit), 0.3 * pal.glow);
        pool.height = 46;
        c.addChild(pool);
      }
    } else if (kind === "bench") {
      c.addChild(new Graphics().rect(-30, -24, 60, 6).fill(dim([24, 40, 40], k)), new Graphics().rect(-30, -40, 60, 5).fill(dim([24, 40, 36], k)), new Graphics().rect(-26, -40, 4, 40).fill(iron), new Graphics().rect(22, -40, 4, 40).fill(iron));
    } else if (kind === "planter") {
      c.addChild(new Graphics().roundRect(-22, -26, 44, 26, 4).fill(dim([18, 36, 42], k)));
      for (const [dx, dy, r] of [[-12, -34, 13], [4, -42, 16], [15, -32, 11]] as const) c.addChild(new Graphics().circle(dx, dy, r).fill(dim([132, 42, 36 + r], k)));
    } else if (kind === "bin") {
      c.addChild(new Graphics().roundRect(-12, -38, 24, 38, 4).fill(dim([200, 16, 30], k)), new Graphics().rect(-14, -42, 28, 6).fill(iron));
    } else if (kind === "bollard") {
      c.addChild(new Graphics().roundRect(-6, -34, 12, 34, 5).fill(iron), new Graphics().rect(-6, -26, 12, 4).fill(dim([44, 80, 60], k)));
    } else if (kind === "palm") {
      c.addChild(new Graphics().poly([-5, 0, 5, 0, 9, -150, 1, -150]).fill(dim([28, 30, 34], k)));
      const fronds = new Container();
      fronds.position.set(5, -150);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI + (i * Math.PI) / 6;
        fronds.addChild(new Graphics().poly([0, 0, Math.cos(a) * 62, Math.sin(a) * 34 - 8, Math.cos(a) * 70, Math.sin(a) * 30 + 12]).fill(dim([136, 46, 30 + (i % 2) * 8], k)));
      }
      c.addChild(fronds);
      if (!calm) movers.push((t) => (fronds.rotation = Math.sin(t * 0.9 + x) * (view.weather === "wind" || view.weather === "storm" ? 0.12 : 0.04)));
    }
    return c;
  }

  /** What a waist-up cut-out stands behind, so it reads as someone at their stall and not as half a person. */
  function drawStand(f: TownFigure, pal: ScenePalette): Container {
    const c = new Container();
    c.position.set(f.x, SCENE_FEET);
    const k = Math.max(pal.daylight, 0.55);
    const wood = dim([26, 44, 34], k);
    const top = dim([30, 46, 48], k);
    const kind = standOf(f.id);
    if (kind === "counter") c.addChild(new Graphics().roundRect(-62, -40, 124, 44, 5).fill(wood), new Graphics().rect(-66, -44, 132, 8).fill(top));
    else if (kind === "crate") c.addChild(new Graphics().rect(-56, -34, 56, 38).fill(wood), new Graphics().rect(2, -42, 56, 46).fill(dim([30, 40, 30], k)), new Graphics().rect(-56, -18, 56, 3).fill(top), new Graphics().rect(2, -22, 56, 3).fill(top));
    else if (kind === "barrel") c.addChild(new Graphics().roundRect(-34, -46, 68, 50, 12).fill(wood), new Graphics().rect(-34, -36, 68, 4).fill(dim([40, 20, 20], k)), new Graphics().rect(-34, -10, 68, 4).fill(dim([40, 20, 20], k)), new Graphics().ellipse(0, -46, 34, 6).fill(top));
    else if (kind === "planter") {
      c.addChild(new Graphics().roundRect(-60, -30, 120, 34, 5).fill(dim([16, 34, 40], k)));
      for (let i = 0; i < 6; i++) c.addChild(new Graphics().circle(-50 + i * 20, -34 - (i % 2) * 6, 13).fill(dim([130, 42, 34 + (i % 3) * 5], k)));
    } else c.addChild(new Graphics().ellipse(0, -44, 58, 9).fill(top), new Graphics().rect(-5, -44, 10, 44).fill(wood), new Graphics().ellipse(0, 2, 26, 5).fill(wood));
    return c;
  }

  function build() {
    for (const layer of [sky, stars, clouds, horizon, far, near, street, front, weather]) for (const child of layer.removeChildren()) child.destroy({ children: true });
    movers = [];
    gates = [];
    const pal = scenePalette(view.phase, view.weather as SceneWeather);
    const w = W();
    const h = H();
    const fy = floorY();

    // The sky, the disc in it and the stars.
    const skyTex = gradient([
      [0, hslCss(pal.sky[0])],
      [0.55, hslCss(pal.sky[1])],
      [1, hslCss(pal.sky[2])],
    ]);
    const skySprite = new Sprite(skyTex);
    skySprite.width = w;
    skySprite.height = fy;
    sky.addChild(skySprite);
    if (pal.disc) {
      const dx = w * pal.disc.x;
      const dy = fy * pal.disc.y;
      sky.addChild(light(dx, dy, pal.disc.r * 9, hslHex(pal.disc.colour), pal.disc.kind === "sun" ? 0.55 : 0.3));
      sky.addChild(new Graphics().circle(dx, dy, pal.disc.r).fill(hslHex(pal.disc.colour)));
      if (pal.disc.kind === "moon") sky.addChild(new Graphics().circle(dx + 8, dy - 5, pal.disc.r * 0.82).fill({ color: hslHex(pal.sky[0]), alpha: 0.9 }));
    }
    const rs = seeded(`${view.slug}:stars`);
    for (let i = 0; i < pal.stars; i++) {
      const star = new Graphics().circle(0, 0, 0.6 + rs() * 1.1).fill(WHITE);
      star.position.set(rs() * (w + 200), rs() * fy * 0.7);
      const base = 0.35 + rs() * 0.6;
      const rate = 0.6 + rs() * 2;
      star.alpha = base;
      stars.addChild(star);
      if (!calm && i % 3 === 0) movers.push((t) => (star.alpha = base * (0.6 + 0.4 * Math.sin(t * rate + i))));
    }

    // Clouds drift; thicker and darker in bad weather.
    const rc = seeded(`${view.slug}:clouds`);
    const heavy = view.weather === "rain" || view.weather === "storm" || view.weather === "fog";
    const cloudColour = pal.night ? dim(pal.sky[1], heavy ? 1.5 : 1.9) : heavy ? 0xb9bcc9 : WHITE;
    for (let i = 0; i < (heavy ? 9 : 5); i++) {
      const cloud = new Container();
      const cw = 110 + rc() * 150;
      for (let j = 0; j < 4; j++) cloud.addChild(new Graphics().ellipse((j - 1.5) * cw * 0.24, (j % 2) * -9, cw * 0.3, 15 + rc() * 12).fill(cloudColour));
      const startX = rc() * (w + 400) - 200;
      cloud.position.set(startX, fy * (0.08 + rc() * (heavy ? 0.5 : 0.36)));
      cloud.alpha = pal.night ? (heavy ? 0.5 : 0.26) : heavy ? 0.85 : 0.7;
      clouds.addChild(cloud);
      const drift = (4 + rc() * 6) * (view.weather === "wind" || view.weather === "storm" ? 4 : 1);
      if (!calm) movers.push((t) => (cloud.x = ((startX + t * drift + 300) % (w + 600)) - 300));
    }

    // The horizon: the sea from the streets that face it, the hills from the others.
    const hy = fy - 150 * scale;
    if (SEA_STREETS.includes(view.slug)) {
      horizon.addChild(new Graphics().rect(-200, hy, w + 1400, fy - hy).fill(hslHex(pal.horizon)));
      const rsea = seeded(`${view.slug}:sea`);
      for (let i = 0; i < 26; i++) {
        const glint = new Graphics().rect(0, 0, 18 + rsea() * 46, 1.5).fill({ color: WHITE, alpha: pal.night ? 0.16 : 0.34 });
        glint.position.set(rsea() * (w + 1000) - 100, hy + 6 + rsea() * (fy - hy - 10));
        horizon.addChild(glint);
        const ph = rsea() * 6;
        if (!calm) movers.push((t) => (glint.alpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + ph))));
      }
    } else {
      const hills = new Graphics();
      const pts: number[] = [-200, fy];
      for (let x = -200; x <= w + 1200; x += 40) pts.push(x, hy + 34 * scale * Math.sin(x / 190) + 16 * scale * Math.sin(x / 71 + 2));
      pts.push(w + 1200, fy);
      hills.poly(pts).fill(hslHex(pal.horizon));
      horizon.addChild(hills);
    }

    // Two rows of rooftops behind the street.
    for (const [layer, into, colour, lift, speedOf] of [
      [0, far, pal.far, 236, PARALLAX.far],
      [1, near, pal.near, 176, PARALLAX.near],
    ] as const) {
      const span = w + view.width * scale * speedOf + 200;
      const row = skyline(view.slug, layer, span / scale);
      const g = new Graphics();
      const lit = new Graphics();
      const dark = new Graphics();
      for (const b of row.blocks) {
        const bx = b.x * scale;
        const bh = (b.h + lift) * scale;
        const bw = b.w * scale;
        g.rect(bx, fy - bh, bw, bh);
        if (b.roof === "gable") g.poly([bx, fy - bh, bx + bw / 2, fy - bh - 16 * scale, bx + bw, fy - bh]);
        if (b.roof === "step") g.rect(bx + bw * 0.25, fy - bh - 10 * scale, bw * 0.5, 10 * scale);
        for (const win of b.windows) (pal.glow > 0 && win.lit ? lit : dark).rect(bx + win.x * scale, fy - bh + win.y * scale, 4 * scale, 5 * scale);
      }
      const lx = row.landmark.x * scale;
      const top = fy - (lift + (layer === 0 ? 96 : 150)) * scale;
      if (layer === 0) {
        const kind = row.landmark.kind;
        if (kind === "wheel") {
          const r = 62 * scale;
          const wheel = new Container();
          wheel.position.set(lx, top + 20 * scale);
          const rim = new Graphics().circle(0, 0, r).stroke({ width: 3 * scale, color: hslHex(colour) });
          for (let i = 0; i < 12; i++) rim.moveTo(0, 0).lineTo(Math.cos((i * Math.PI) / 6) * r, Math.sin((i * Math.PI) / 6) * r).stroke({ width: 1.5 * scale, color: hslHex(colour) });
          wheel.addChild(rim);
          if (pal.glow > 0) for (let i = 0; i < 12; i++) wheel.addChild(new Graphics().circle(Math.cos((i * Math.PI) / 6) * r, Math.sin((i * Math.PI) / 6) * r, 2.2 * scale).fill(hslHex(i % 2 ? [326, 90, 66] : pal.lit)));
          into.addChild(wheel);
          g.poly([lx - 30 * scale, fy, lx, top + 20 * scale, lx + 30 * scale, fy]);
          if (!calm) movers.push((t) => (wheel.rotation = t * 0.08));
        } else if (kind === "lighthouse") {
          g.poly([lx - 13 * scale, fy, lx - 8 * scale, top, lx + 8 * scale, top, lx + 13 * scale, fy]).rect(lx - 11 * scale, top - 12 * scale, 22 * scale, 12 * scale);
          if (pal.glow > 0) {
            const beam = new Graphics().poly([0, 0, 420 * scale, -34 * scale, 420 * scale, 34 * scale]).fill({ color: hslHex(pal.lit), alpha: 0.12 });
            beam.position.set(lx, top - 6 * scale);
            into.addChild(beam, light(lx, top - 6 * scale, 70 * scale, hslHex(pal.lit), 0.9));
            if (!calm) movers.push((t) => (beam.scale.x = Math.cos(t * 0.5)));
          }
        } else if (kind === "cranes") {
          for (const off of [-70, 40]) g.rect(lx + off * scale, top, 5 * scale, fy - top).rect(lx + (off - 36) * scale, top, 96 * scale, 4 * scale).rect(lx + (off + 44) * scale, top, 2 * scale, 40 * scale);
        } else if (kind === "spire") {
          g.rect(lx - 12 * scale, top + 40 * scale, 24 * scale, fy - top).poly([lx - 13 * scale, top + 40 * scale, lx, top - 24 * scale, lx + 13 * scale, top + 40 * scale]);
        } else {
          for (let i = 0; i < 7; i++) g.circle(lx + (i - 3) * 30 * scale, top + (44 + (i % 3) * 10) * scale, (26 + (i % 2) * 8) * scale);
        }
      }
      g.fill(hslHex(colour));
      lit.fill({ color: hslHex(pal.lit), alpha: 0.85 });
      dark.fill({ color: 0x000000, alpha: pal.night ? 0.25 : 0.12 });
      into.addChild(g, dark, lit);
    }
    // Haze where the far roofs meet the sky, so the two rows separate.
    const haze = new Sprite(gradient([[0, hslCss(pal.sky[2], 0)], [1, hslCss(pal.sky[2], view.weather === "fog" ? 0.75 : 0.4)]]));
    haze.width = w + view.width * scale + 400;
    haze.height = 150 * scale;
    haze.position.set(-200, fy - 150 * scale);
    far.addChild(haze);

    // The street itself, in its own units.
    street.scale.set(scale);
    street.y = h - SCENE_HEIGHT * scale;
    const ground = new Graphics().rect(-400, SCENE_FLOOR, view.width + 800, SCENE_GROUND + 40).fill(hslHex(pal.pavement));
    const joints = new Graphics();
    for (let x = -400; x < view.width + 400; x += 58) joints.moveTo(x, SCENE_FLOOR + 6).lineTo(x - 16, SCENE_HEIGHT + 10);
    joints.moveTo(-400, SCENE_FLOOR + 30).lineTo(view.width + 400, SCENE_FLOOR + 30).stroke({ width: 1.5, color: 0x000000, alpha: 0.2 });
    const kerb = new Graphics().rect(-400, SCENE_FLOOR, view.width + 800, 5).fill(dim(pal.kerb, Math.max(pal.daylight, 0.7)));
    street.addChild(ground, joints, kerb);
    const wet = view.weather === "rain" || view.weather === "storm";
    if (wet) street.addChild(new Graphics().rect(-400, SCENE_FLOOR + 5, view.width + 800, SCENE_GROUND).fill({ color: hslHex(pal.sky[1]), alpha: 0.22 }));

    for (const p of view.places) street.addChild(drawFront(p, pal));
    for (const prop of streetProps(view.slug, view.places.map((p) => p.x), view.width)) street.addChild(drawProp(prop.kind, prop.x, pal));

    // Everyone on the pavement. The cast are their own painted cut-outs; everyone else is a figure in a colour.
    const figures = [...view.figures].sort((a, b) => Number(b.inside) - Number(a.inside));
    for (const f of figures) {
      const tex = f.figure ? pictures.get(f.figure) : null;
      if (tex) {
        const s = new Sprite(tex);
        s.anchor.set(0.5, 1);
        const fit = 214 / tex.height;
        s.scale.set(fit);
        s.position.set(f.x, SCENE_FEET - 6);
        s.tint = dim([0, 0, 100], 0.62 + 0.38 * pal.daylight);
        street.addChild(new Graphics().ellipse(f.x, SCENE_FEET, 60, 8).fill({ color: 0x000000, alpha: 0.32 }), s);
        if (!f.inside) street.addChild(drawStand(f, pal));
        const ph = seeded(`sway:${f.id}`)() * 6;
        if (!calm) movers.push((t) => {
          s.scale.y = fit * (1 + Math.sin(t * 1.4 + ph) * 0.006);
          s.rotation = Math.sin(t * 0.7 + ph) * 0.006;
        });
      } else {
        const who = person(f.hue ?? 300, pal, f.kind !== "local" && f.portrait ? (pictures.get(f.portrait) ?? null) : null, f.id);
        who.body.position.set(f.x, SCENE_FEET);
        // Half of them face the other way, so a street isn't a queue.
        if (seeded(`face:${f.id}`)() < 0.5) who.body.scale.x = -1;
        street.addChild(who.body);
        pose(who, 0, 0);
        if (!calm) movers.push((t) => pose(who, t, 0));
      }
    }

    for (const g of gates) street.addChild(g);

    // You.
    ring = new Graphics().ellipse(0, 0, 30, 8).stroke({ width: 2.5, color: hslHex([look.hue, 90, 70]), alpha: 0.9 });
    player = person(look.hue, pal, look.portrait ? (pictures.get(look.portrait) ?? null) : null, "you");
    street.addChild(ring, player.body);

    // In front of the street: a few dark shapes at the bottom edge, which pass faster than the street does.
    const rf = seeded(`${view.slug}:front`);
    front.y = h;
    for (let x = 120; x < view.width * 1.3; x += 380 + rf() * 420) {
      const bush = new Graphics();
      for (let i = 0; i < 5; i++) bush.circle(x * scale + (i - 2) * 22 * scale, -6 * scale - (i % 2) * 8 * scale, (20 + rf() * 10) * scale);
      bush.fill({ color: dim(pal.near, 0.55), alpha: 0.92 });
      front.addChild(bush);
    }

    // The weather, over everything.
    const parts = sceneParticles(view.weather as SceneWeather, calm);
    if (parts.fog > 0) {
      for (let i = 0; i < 4; i++) {
        const bank = new Sprite(dot);
        bank.anchor.set(0.5);
        bank.width = w * 1.4;
        bank.height = h * 0.55;
        bank.tint = hslHex(pal.sky[2]);
        bank.alpha = parts.fog * 0.75;
        const y = h * (0.45 + i * 0.14);
        bank.position.set((i * w) / 3, y);
        weather.addChild(bank);
        if (!calm) movers.push((t) => (bank.x = ((i * w) / 3 + t * (6 + i * 3)) % (w * 1.6) - w * 0.3));
      }
    }
    if (parts.kind === "rain") {
      const rr = seeded("rain");
      const drops = Array.from({ length: parts.count }, () => ({ x: rr() * (w + 120), y: rr() * h, v: 520 + rr() * 320, l: 12 + rr() * 12 }));
      const rain = new Graphics();
      weather.addChild(rain);
      movers.push((_t, dt) => {
        rain.clear();
        for (const d of drops) {
          d.y += d.v * dt;
          d.x -= d.v * 0.22 * dt;
          if (d.y > fy + 40) {
            d.y = -20;
            d.x = Math.random() * (w + 120);
          }
          rain.moveTo(d.x, d.y).lineTo(d.x - d.l * 0.22, d.y + d.l);
        }
        rain.stroke({ width: 1.2, color: 0xcfe3ff, alpha: 0.42 });
      });
    } else if (parts.kind === "leaves") {
      const rl = seeded("leaves");
      for (let i = 0; i < parts.count; i++) {
        const leaf = new Graphics().ellipse(0, 0, 5, 2.4).fill(hslHex([24 + rl() * 40, 70, 50]));
        const y0 = rl() * h * 0.9;
        const v = 90 + rl() * 120;
        const ph = rl() * 6;
        const x0 = rl() * w;
        weather.addChild(leaf);
        movers.push((t) => {
          leaf.x = ((x0 + t * v) % (w + 60)) - 30;
          leaf.y = y0 + Math.sin(t * 2 + ph) * 22;
          leaf.rotation = t * 3 + ph;
        });
      }
    }
    if (parts.lightning) {
      const flash = new Graphics().rect(0, 0, w, h).fill(WHITE);
      flash.alpha = 0;
      weather.addChild(flash);
      let next = 5 + Math.random() * 8;
      movers.push((t) => {
        if (t > next) next = t + 6 + Math.random() * 10;
        const since = next - t;
        flash.alpha = since > 5.85 ? 0.5 : since > 5.7 ? 0.08 : since > 5.6 ? 0.3 : 0;
      });
    }
    if (pal.night) {
      // The frame's edges fall away after dark.
      const edge = new Sprite(gradient([[0, "rgba(8,4,20,0.5)"], [0.3, "rgba(8,4,20,0)"], [0.8, "rgba(8,4,20,0)"], [1, "rgba(8,4,20,0.45)"]]));
      edge.width = w;
      edge.height = h;
      weather.addChild(edge);
    }
    place(0);
  }

  /** Puts the camera and you where they are now. */
  function place(stride: number) {
    const cam = stage.scrollLeft;
    stars.x = -cam * PARALLAX.stars;
    clouds.x = -cam * PARALLAX.clouds;
    horizon.x = -cam * PARALLAX.horizon;
    far.x = -cam * PARALLAX.far;
    near.x = -cam * PARALLAX.near;
    street.x = -cam * PARALLAX.street;
    front.x = -cam * PARALLAX.front;
    if (player && ring) {
      player.body.position.set(px, SCENE_FEET);
      player.body.scale.x = facing;
      ring.position.set(px, SCENE_FEET);
      pose(player, clock, stride);
    }
  }

  function frameStep(dt: number) {
    clock += dt;
    let stride = 0;
    if (px !== target) {
      const step = speed * dt;
      const left = target - px;
      facing = left > 0 ? 1 : -1;
      px = Math.abs(left) <= step ? target : px + Math.sign(left) * step;
      stride = 1;
      // While you walk the camera walks with you; standing, the street is the visitor's to scroll.
      stage.scrollLeft = Math.max(0, px * scale - stage.clientWidth / 2);
    }
    for (const m of movers) m(clock, dt);
    place(stride);
    app.render();
  }

  let last = performance.now();
  let raf = 0;
  const loop = (now: number) => {
    if (dead) return;
    frameStep(Math.min(0.05, (now - last) / 1000));
    last = now;
    raf = requestAnimationFrame(loop);
  };
  /** With less motion asked for, the picture is drawn when something changes and otherwise left alone. */
  const drawOnce = () => {
    if (dead) return;
    px = target;
    stage.scrollLeft = Math.max(0, px * scale - stage.clientWidth / 2);
    place(0);
    app.render();
  };
  const onScroll = () => {
    if (calm && !dead) {
      place(0);
      app.render();
    }
  };
  stage.addEventListener("scroll", onScroll, { passive: true });

  await loadPictures(view);
  if (dead) return { setView() {}, walkTo() {}, setLook() {}, setScale() {}, at: () => target, destroy() {} };
  build();
  stage.scrollLeft = Math.max(0, px * scale - stage.clientWidth / 2);
  place(0);
  app.render();
  if (!calm) raf = requestAnimationFrame(loop);

  return {
    setView(v) {
      view = v;
      void loadPictures(v).then(() => {
        if (dead) return;
        build();
        if (calm) drawOnce();
      });
    },
    walkTo(x) {
      target = x;
      if (calm) drawOnce();
    },
    at: () => target,
    setLook(l) {
      if (l.hue === look.hue && l.portrait === look.portrait) return;
      look = l;
      void loadPictures(view).then(() => {
        if (dead) return;
        build();
        if (calm) drawOnce();
      });
    },
    setScale(s) {
      if (dead) return;
      const same = s === scale;
      scale = s;
      if (same && Math.round(W()) === Math.max(1, frame.clientWidth) && Math.round(H()) === Math.max(1, frame.clientHeight)) return;
      app.renderer.resize(Math.max(1, frame.clientWidth), Math.max(1, frame.clientHeight));
      build();
      stage.scrollLeft = Math.max(0, px * scale - stage.clientWidth / 2);
      place(0);
      app.render();
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      stage.removeEventListener("scroll", onScroll);
      app.canvas.remove();
      app.destroy(false, { children: true });
    },
  };
}
