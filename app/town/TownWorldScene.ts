/**
 * The walkable town as a picture, seen from above (docs/PRDs/walkable-heartsease.md, "The look"): drawn with PixiJS
 * behind the map's own buttons. Ground tiles in chunks (only the ones on screen are drawn), the sea moving under the
 * pier, buildings, trees, lamps and people sorted by depth so you walk behind and in front of things, the light of the
 * time of day multiplied over it all, lamps and windows glowing on top at night, and the weather across the screen.
 *
 * It only draws: where you are, where the camera is and who is in reach come from the loop (TownGame.ts) each frame.
 * Every person and place stays a real button in the page above it (TownStreet.tsx), where names, signs and speech stay
 * as text. If this file fails to load or the browser can't draw it, the plain map underneath is what shows. Colours
 * come from lib/town-scene-plan.ts. All of it is drawn here, by rule: no game's art is used or copied.
 */
// Pixi builds its shader plumbing with `new Function` unless this is loaded first; the site's policy forbids that (lib/security-headers.ts).
import "pixi.js/unsafe-eval";
import { Application, Assets, Container, Graphics, Sprite, Texture, TilingSprite } from "pixi.js";
import type { TownWorldView, WorldPlaceView } from "@/lib/town-now";
import { frontStyle, hslHex, sceneParticles, seeded, worldLight, type Hsl } from "@/lib/town-scene-plan";
import { MAX_DENSITY, TILE, WALKABLE, tileAt } from "@/lib/town-walk";
import type { GameDrawer, GameState } from "./TownGame";

export type SceneLook = { hue: number; portrait: string | null };
export type WorldSceneHandle = GameDrawer & { setView(view: TownWorldView): void; setLook(look: SceneLook): void; destroy(): void };

const T = TILE;
const CHUNK = 8;
/** How many of the screen's pixels the picture is drawn with to one CSS pixel: the screen's own, up to MAX_DENSITY. */
const density = (): number => Math.max(1, Math.min(window.devicePixelRatio || 1, MAX_DENSITY));
const css = ([h, s, l]: Hsl, a = 1): string => `hsl(${h} ${s}% ${l}% / ${a})`;
const shade = (c: Hsl, k: number): number => hslHex([c[0], c[1], Math.max(0, Math.min(100, c[2] * k))]);

/** The ground's colours, a letter a tile (lib/town-walk.ts). */
const GROUND: Record<string, Hsl> = {
  g: [104, 36, 46],
  f: [104, 36, 46],
  r: [252, 8, 36],
  c: [30, 14, 54],
  p: [38, 22, 72],
  s: [42, 62, 78],
  w: [28, 38, 46],
  l: [196, 62, 60],
};
/** What a solid tile stands on when nothing beside it says. */
const UNDER: Record<string, string> = { t: "g", L: "g", h: "p", G: "p", F: "p", b: "p", B: "p", k: "w" };

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** One ground tile, with an edge drawn on each side (bit 1 north, 2 east, 4 south, 8 west) where another ground begins. */
function groundTile(ch: string, mask: number, variant: number): Texture {
  const [c, g] = canvas(T, T);
  const base = GROUND[ch] ?? GROUND.g;
  const rnd = seeded(`tile:${ch}:${variant}`);
  g.fillStyle = css(base);
  g.fillRect(0, 0, T, T);
  const speck = (n: number, dl: number, size: number, alpha = 0.5) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = css([base[0], base[1], base[2] + (rnd() < 0.5 ? dl : -dl)], alpha);
      g.fillRect(Math.floor(rnd() * (T - size)), Math.floor(rnd() * (T - size)), size, size);
    }
  };
  if (ch === "g" || ch === "f") {
    speck(10, 5, 3);
    g.strokeStyle = css([base[0], base[1] + 6, base[2] - 10], 0.7);
    g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const x = 6 + rnd() * (T - 12);
      const y = 8 + rnd() * (T - 14);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 2, y - 5);
      g.moveTo(x + 3, y);
      g.lineTo(x + 5, y - 4);
      g.stroke();
    }
    if (ch === "f")
      for (let i = 0; i < 5; i++) {
        const x = 6 + rnd() * (T - 12);
        const y = 6 + rnd() * (T - 12);
        g.fillStyle = css([[340, 80, 74] as Hsl, [48, 96, 66] as Hsl, [0, 0, 97] as Hsl, [276, 70, 74] as Hsl][Math.floor(rnd() * 4)]);
        g.beginPath();
        g.arc(x, y, 2.6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = css([44, 90, 56]);
        g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
  } else if (ch === "r") speck(16, 4, 2, 0.6);
  else if (ch === "s") speck(18, 6, 2, 0.6);
  else if (ch === "c") {
    g.strokeStyle = css([base[0], base[1], base[2] - 16], 0.8);
    g.lineWidth = 1.5;
    for (let row = 0; row < 4; row++)
      for (let col = -1; col < 4; col++) {
        const x = col * 12 + (row % 2 ? 6 : 0);
        g.fillStyle = css([base[0], base[1], base[2] + (rnd() - 0.5) * 12]);
        g.beginPath();
        g.roundRect(x + 1, row * 12 + 1, 10, 10, 3);
        g.fill();
        g.stroke();
      }
  } else if (ch === "p") {
    speck(6, 3, 3, 0.4);
    g.strokeStyle = css([base[0], base[1], base[2] - 12], 0.7);
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, T / 2, T / 2);
    g.strokeRect(T / 2 + 0.5, T / 2 + 0.5, T / 2, T / 2);
  } else if (ch === "w") {
    g.strokeStyle = css([base[0], base[1], base[2] - 14], 0.9);
    g.lineWidth = 1.5;
    for (let y = 0; y <= T; y += 12) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(T, y + 0.5);
      g.stroke();
    }
    speck(8, 5, 2, 0.5);
  } else if (ch === "l") {
    g.strokeStyle = css([196, 70, 82], 0.7);
    g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const x = 4 + rnd() * (T - 20);
      const y = 6 + rnd() * (T - 12);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 10, y);
      g.stroke();
    }
  }
  // Edges: a kerb on a road, a bank round the lake, the deck's edge, a darker line elsewhere.
  if (mask) {
    const edge = ch === "r" ? css([40, 10, 74]) : ch === "l" ? css([40, 40, 62]) : ch === "w" ? css([28, 40, 26]) : ch === "s" ? css([0, 0, 100], 0.75) : css([base[0], base[1], base[2] - 18], 0.8);
    const wth = ch === "r" || ch === "l" ? 4 : ch === "s" ? 5 : 3;
    g.fillStyle = edge;
    if (mask & 1) g.fillRect(0, 0, T, wth);
    if (mask & 2) g.fillRect(T - wth, 0, wth, T);
    if (mask & 4) g.fillRect(0, T - wth, T, wth);
    if (mask & 8) g.fillRect(0, 0, wth, T);
  }
  return Texture.from(c);
}

/** The sea: one square of it, repeated across the screen and slid slowly. */
function seaTexture(): Texture {
  const [c, g] = canvas(96, 96);
  g.fillStyle = css([204, 62, 46]);
  g.fillRect(0, 0, 96, 96);
  const rnd = seeded("sea");
  g.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const x = rnd() * 76;
    const y = 6 + rnd() * 84;
    g.strokeStyle = css([198, 70, 72], 0.5 + rnd() * 0.4);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 7, y - 4, x + 14, y);
    g.stroke();
  }
  return Texture.from(c);
}

/** A soft round light: tinted and added over whatever is lit. */
function softDot(): Texture {
  const [c, g] = canvas(128, 128);
  const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.35, "rgba(255,255,255,0.4)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  return Texture.from(c);
}

/** A tree: a trunk and a canopy of three rounds, one of three shapes. */
function treeTexture(variant: number): Texture {
  const [c, g] = canvas(72, 92);
  const rnd = seeded(`tree:${variant}`);
  const hue = 112 + variant * 14;
  g.fillStyle = "rgba(0,0,0,0.22)";
  g.beginPath();
  g.ellipse(36, 84, 22, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css([24, 36, 30]);
  g.fillRect(31, 54, 10, 30);
  const blob = (x: number, y: number, r: number, l: number) => {
    g.fillStyle = css([hue, 42, l]);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  blob(36, 44, 26, 26);
  blob(22 + rnd() * 4, 40, 18, 32);
  blob(48 - rnd() * 4, 38, 19, 34);
  blob(36, 26 + rnd() * 4, 20, 40);
  blob(30, 22, 9, 48);
  return Texture.from(c);
}

async function load(url: string | null | undefined): Promise<Texture | null> {
  if (!url) return null;
  try {
    return (await Assets.load(url)) as Texture;
  } catch {
    // A picture that didn't arrive: a plain head stands in.
    return null;
  }
}

/** A face cut to a circle from the top of a portrait, baked once: a head for a small figure. */
function headTexture(portrait: Texture): Texture | null {
  try {
    const src = portrait.source.resource as CanvasImageSource | undefined;
    if (!src) return null;
    const [c, g] = canvas(64, 64);
    const side = Math.min(portrait.width, portrait.height) * 0.62;
    g.beginPath();
    g.arc(32, 32, 31, 0, Math.PI * 2);
    g.clip();
    g.drawImage(src, (portrait.width - side) / 2, portrait.height * 0.02, side, side, 0, 0, 64, 64);
    return Texture.from(c);
  } catch {
    return null;
  }
}

type Person = { root: Container; body: Container; legs: [Graphics, Graphics]; seed: number; x: number; y: number };

export async function mountWorldScene(opts: { frame: HTMLElement; view: TownWorldView; look: SceneLook; calm: boolean }): Promise<WorldSceneHandle> {
  const { frame, calm } = opts;
  const app = new Application();
  await app.init({
    width: Math.max(1, frame.clientWidth),
    height: Math.max(1, frame.clientHeight),
    background: 0x2a6f9e,
    antialias: false,
    autoDensity: true,
    resolution: density(),
    preference: ["webgl", "canvas"],
    autoStart: false,
  });
  app.canvas.className = "town-scene";
  app.canvas.setAttribute("aria-hidden", "true");
  frame.prepend(app.canvas);

  let view = opts.view;
  let look = opts.look;
  let dead = false;
  let heads = new Map<string, Texture>();
  const dot = softDot();
  const trees = [treeTexture(0), treeTexture(1), treeTexture(2)];
  const tiles = new Map<string, Texture>();
  const tileTexture = (ch: string, mask: number, variant: number): Texture => {
    const key = `${ch}:${mask}:${variant}`;
    let tx = tiles.get(key);
    if (!tx) tiles.set(key, (tx = groundTile(ch, mask, variant)));
    return tx;
  };

  // Back to front: the sea, the map (ground, marks on it, everything standing on it), the light, the glows, the weather.
  const sea = new TilingSprite({ texture: seaTexture(), width: 16, height: 16 });
  const world = new Container();
  const ground = new Container();
  const marks = new Container();
  const things = new Container();
  things.sortableChildren = true;
  world.addChild(ground, marks, things);
  const tint = new Graphics();
  tint.blendMode = "multiply";
  const glows = new Container();
  const weather = new Container();
  app.stage.addChild(sea, world, tint, glows, weather);

  const ring = new Graphics();
  const goalMark = new Graphics();
  marks.addChild(goalMark, ring);

  let chunks: { c: Container; x: number; y: number }[] = [];
  /** Everything standing on the map, with the box it is drawn in: off-screen ones are skipped. */
  let standing: { o: Container; x: number; y: number; r: number }[] = [];
  let people = new Map<string, Person>();
  let player: Person | null = null;
  let drops: { g: Graphics; x: number; y: number; v: number }[] = [];
  let fog: Graphics | null = null;
  let flash: Graphics | null = null;
  let neon: { s: Sprite; seed: number }[] = [];
  let lantern: Sprite | null = null;

  async function loadPictures(v: TownWorldView, l: SceneLook) {
    const urls = new Set<string>();
    for (const f of v.figures) if (f.portrait && f.kind !== "local") urls.add(f.portrait);
    if (l.portrait) urls.add(l.portrait);
    const next = new Map<string, Texture>();
    await Promise.all(
      [...urls].map(async (u) => {
        const had = heads.get(u);
        if (had) return void next.set(u, had);
        const t = await load(u);
        const h = t ? headTexture(t) : null;
        if (h) next.set(u, h);
      }),
    );
    heads = next;
  }

  const put = (o: Container, x: number, y: number, z: number, r = 120) => {
    o.zIndex = z;
    things.addChild(o);
    standing.push({ o, x, y, r });
  };
  const glow = (x: number, y: number, size: number, colour: number, alpha: number): Sprite => {
    const s = new Sprite(dot);
    s.anchor.set(0.5);
    s.position.set(x, y);
    s.width = s.height = size;
    s.tint = colour;
    s.alpha = alpha;
    s.blendMode = "add";
    glows.addChild(s);
    return s;
  };

  /** A small figure seen from a little above: shadow, legs, coat and a head with their own face on it. */
  function person(hue: number, head: Texture | null, seed: string, you = false): Person {
    const root = new Container();
    const shadow = new Graphics().ellipse(0, 9, 13, 5).fill({ color: 0x000000, alpha: 0.28 });
    const body = new Container();
    const coat: Hsl = [hue, 58, 52];
    const legs: [Graphics, Graphics] = [new Graphics().roundRect(-8, -4, 7, 13, 2).fill(shade(coat, 0.5)), new Graphics().roundRect(1, -4, 7, 13, 2).fill(shade(coat, 0.5))];
    const torso = new Graphics().roundRect(-12, -26, 24, 25, 8).fill(hslHex(coat)).roundRect(-12, -26, 24, 25, 8).stroke({ color: shade(coat, 0.6), width: 2 });
    torso.roundRect(-3, -24, 6, 20, 2).fill({ color: shade(coat, 0.75), alpha: 0.8 });
    body.addChild(legs[0], legs[1], torso);
    if (head) {
      const face = new Sprite(head);
      face.anchor.set(0.5);
      face.position.set(0, -38);
      face.width = face.height = 32;
      body.addChild(face, new Graphics().circle(0, -38, 16).stroke({ color: shade(coat, 0.55), width: 2.5 }));
    } else {
      const skin: Hsl = [26 + (hue % 20), 46, 66];
      const h = new Graphics().circle(0, -38, 15).fill(hslHex(skin)).circle(0, -38, 15).stroke({ color: shade(skin, 0.6), width: 2 });
      // Hair across the top, and two eyes.
      h.arc(0, -38, 15, Math.PI, 0).lineTo(15, -38).lineTo(-15, -38).fill(shade(coat, 0.45));
      h.circle(-5, -34, 2).circle(5, -34, 2).fill(0x2a1f2d);
      body.addChild(h);
    }
    root.addChild(shadow, body);
    if (you) {
      // The small marker that says which one is you.
      const mark = new Graphics().poly([-7, -66, 7, -66, 0, -57]).fill(0xffffff).poly([-7, -66, 7, -66, 0, -57]).stroke({ color: shade(coat, 0.5), width: 2 });
      mark.label = "you-mark";
      body.addChild(mark);
    }
    return { root, body, legs, seed: seeded(seed)() * 10, x: 0, y: 0 };
  }

  /** A building, drawn in its own box: a roof seen from above, and the front wall with its door below it. */
  function building(p: Pick<WorldPlaceView, "kind" | "slug" | "key" | "w" | "h" | "tx" | "ty" | "door">, night: number, lit: boolean): Graphics {
    const g = new Graphics();
    const w = p.w * T;
    const h = p.h * T;
    const st = frontStyle(p.slug, p.key);
    const wallH = p.kind === "newsstand" ? 40 : 58;
    const roofTop = -16;
    const roofH = h - wallH - roofTop;
    const doorX = (p.door.tx - p.tx) * T + T / 2;
    let wall = st.wall;
    let roof = st.roof;
    if (p.kind === "house") {
      wall = [38, 40, 86];
      roof = [352, 44, 40];
    } else if (p.kind === "villa") {
      wall = [0, 0, 96];
      roof = [176, 52, 46];
    } else if (p.kind === "newsstand") {
      wall = [168, 34, 40];
      roof = [4, 62, 50];
    }
    // Its shadow on the ground, the wall, then the roof over it.
    g.rect(4, h - 6, w - 2, 10).fill({ color: 0x000000, alpha: 0.22 });
    g.rect(2, h - wallH, w - 4, wallH).fill(hslHex(wall));
    g.rect(2, h - 8, w - 4, 8).fill(shade(wall, 0.72));
    g.roundRect(0, roofTop, w, roofH, 8).fill(hslHex(roof));
    g.roundRect(0, roofTop + roofH - 12, w, 12, 4).fill(shade(roof, 0.7));
    g.rect(6, roofTop + roofH / 2 - 2, w - 12, 4).fill({ color: shade(roof, 1.25), alpha: 0.9 });
    if (p.kind === "newsstand" || p.key === "pier_at_night" || p.key === "night_beach") {
      // A striped canopy.
      for (let x = 0; x < w; x += 16) g.rect(x, roofTop + 2, 8, roofH - 14).fill({ color: 0xfff4e0, alpha: 0.85 });
    } else if (p.slug === "the-docks") {
      for (let x = 10; x < w - 4; x += 10) g.rect(x, roofTop + 4, 2, roofH - 18).fill({ color: shade(roof, 0.8), alpha: 0.9 });
    } else {
      // A chimney or a skylight, by the building's own name.
      const rnd = seeded(`roof:${p.key}`);
      const cx = 14 + rnd() * (w - 44);
      if (rnd() < 0.5) g.rect(cx, roofTop + 8, 14, 14).fill(shade(roof, 0.6)).rect(cx + 3, roofTop + 11, 8, 8).fill(0x2b2330);
      else g.roundRect(cx, roofTop + 10, 22, 14, 3).fill(lit ? 0xffe08a : 0x9fc7d8);
    }
    // The door, and a window or two beside it.
    const dw = p.kind === "house" || p.kind === "villa" ? 30 : 22;
    if (p.kind === "newsstand") {
      g.rect(8, h - wallH + 8, w - 16, 14).fill(0x2b2330);
      for (let x = 12; x < w - 16; x += 14) g.rect(x, h - wallH + 10, 10, 10).fill([0xfdf6e3, 0xf5d0c5, 0xd7e8f5][(x / 14) % 3 | 0]);
    } else {
      g.roundRect(doorX - dw / 2, h - 40, dw, 40, 4).fill(shade(st.trim, 1));
      g.circle(doorX + dw / 2 - 6, h - 20, 2).fill(0xf2d16b);
      const winFill = lit ? 0xffd97a : 0xa9d3e6;
      const spots = [doorX + 44, doorX - 44, doorX + 88, doorX + 132].filter((x) => x > 22 && x < w - 22).slice(0, p.kind === "house" ? 4 : st.windows + (p.w > 4 ? 1 : 0));
      for (const x of spots) {
        g.roundRect(x - 13, h - 44, 26, 24, 3).fill(shade(st.trim, 0.9));
        g.rect(x - 10, h - 41, 20, 18).fill(winFill);
        g.rect(x - 1, h - 41, 2, 18).fill(shade(st.trim, 0.9));
        if (lit) glow(p.tx * T + x, p.ty * T + h - 28, 110, 0xffc76a, 0.5 * night);
      }
      // An awning over the door.
      if (p.kind === "venue") for (let i = 0; i < 4; i++) g.rect(doorX - 20 + i * 10, h - 50, 10, 9).fill(hslHex(st.awning[i % 2]));
      if (p.kind === "house") for (const x of [doorX - 26, doorX + 26]) g.rect(x - 4, h - 52, 8, 52).fill(0xfffaf0);
    }
    if (st.neon && p.kind === "venue") {
      g.roundRect(4, roofTop + roofH - 15, w - 8, 5, 2).fill(hslHex(st.neon));
      if (night > 0) neon.push({ s: glow(p.tx * T + w / 2, p.ty * T + roofTop + roofH - 10, w * 1.5, hslHex(st.neon), 0.55 * night), seed: seeded(p.key)() * 10 });
    }
    g.position.set(p.tx * T, p.ty * T);
    return g;
  }

  function build() {
    for (const c of [ground, things, glows, weather]) c.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    chunks = [];
    standing = [];
    people = new Map();
    drops = [];
    neon = [];
    fog = null;
    flash = null;
    const m = view.map;
    const light = worldLight(view.phase, view.weather);
    const night = light.glow;
    const lit = light.night;

    // The ground, in chunks of eight tiles a side. The sea is left open: it moves underneath.
    const under = (tx: number, ty: number): string => {
      const ch = tileAt(m, tx, ty);
      if (WALKABLE.includes(ch) || ch === "l" || ch === "~") return ch;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        const n = tileAt(m, tx + dx, ty + dy);
        if (WALKABLE.includes(n)) return n;
      }
      return UNDER[ch] ?? "g";
    };
    const kind = (ch: string): string => (ch === "f" ? "g" : ch);
    for (let cy = 0; cy < m.rows; cy += CHUNK)
      for (let cx = 0; cx < m.cols; cx += CHUNK) {
        const c = new Container();
        for (let ty = cy; ty < Math.min(m.rows, cy + CHUNK); ty++)
          for (let tx = cx; tx < Math.min(m.cols, cx + CHUNK); tx++) {
            const ch = under(tx, ty);
            if (ch === "~") continue;
            let mask = 0;
            if (ch === "s") {
              if (under(tx, ty + 1) === "~") mask |= 4;
            } else if (ch !== "g" && ch !== "f") {
              const here = kind(ch);
              if (kind(under(tx, ty - 1)) !== here) mask |= 1;
              if (kind(under(tx + 1, ty)) !== here) mask |= 2;
              if (kind(under(tx, ty + 1)) !== here) mask |= 4;
              if (kind(under(tx - 1, ty)) !== here) mask |= 8;
            }
            const s = new Sprite(tileTexture(ch, mask, (tx * 7 + ty * 13) % 3));
            s.position.set(tx * T, ty * T);
            c.addChild(s);
          }
        ground.addChild(c);
        chunks.push({ c, x: cx * T, y: cy * T });
      }
    // The white dashes down the middle of the three roads.
    const dashes = new Graphics();
    for (let tx = 1; tx < m.cols - 1; tx++) if (tileAt(m, tx, 20) === "r" && tileAt(m, tx, 21) === "r") dashes.rect(tx * T + 10, 21 * T - 2, 28, 4).fill({ color: 0xffffff, alpha: 0.55 });
    for (const x of [24, 49]) for (let ty = 1; ty < 40; ty++) if (ty !== 20 && ty !== 21) dashes.rect(x * T - 2, ty * T + 10, 4, 28).fill({ color: 0xffffff, alpha: 0.55 });
    const dc = new Container();
    dc.addChild(dashes);
    ground.addChild(dc);
    chunks.push({ c: dc, x: -1e6, y: -1e6 });

    // What stands on single tiles: trees, lamps, fences, crates, benches.
    for (let ty = 0; ty < m.rows; ty++)
      for (let tx = 0; tx < m.cols; tx++) {
        const ch = m.grid[ty][tx];
        const x = tx * T;
        const y = ty * T;
        if (ch === "t") {
          const s = new Sprite(trees[(tx * 5 + ty * 3) % 3]);
          s.anchor.set(0.5, 1);
          s.position.set(x + T / 2 + ((tx * 31 + ty * 17) % 9) - 4, y + T - 2);
          put(s, s.x, y, y + T - 6);
        } else if (ch === "L") {
          const g = new Graphics().ellipse(T / 2, T - 8, 9, 4).fill({ color: 0x000000, alpha: 0.25 }).rect(T / 2 - 2.5, -22, 5, T + 14).fill(0x2f2a3a).roundRect(T / 2 - 9, -34, 18, 14, 5).fill(lit ? 0xffe9a8 : 0xd9dee8);
          g.position.set(x, y);
          put(g, x, y, y + T - 6);
          if (night > 0) {
            glow(x + T / 2, y - 26, 70, 0xffe2a0, 0.9 * night);
            glow(x + T / 2, y + T / 2, 260, 0xffc978, 0.34 * night);
          }
        } else if (ch === "h" || ch === "G") {
          const g = new Graphics();
          const col = ch === "G" ? 0x3a3148 : 0xf3ede2;
          const across = tileAt(m, tx - 1, ty) === "h" || tileAt(m, tx + 1, ty) === "h" || tileAt(m, tx - 1, ty) === "G" || tileAt(m, tx + 1, ty) === "G" || ch === "G";
          if (across) {
            g.rect(0, 14, T, 4).rect(0, 28, T, 4).fill(col);
            for (let i = 0; i < 4; i++) g.roundRect(3 + i * 12, 4, 6, 36, 2).fill(col);
          } else {
            g.rect(T / 2 - 3, 0, 6, T).fill(col);
            g.roundRect(T / 2 - 5, 2, 10, 8, 2).roundRect(T / 2 - 5, 26, 10, 8, 2).fill(col);
          }
          g.position.set(x, y);
          put(g, x, y, y + T - 10);
        } else if (ch === "k") {
          const g = new Graphics().rect(5, 16, T - 8, T - 14).fill({ color: 0x000000, alpha: 0.2 }).roundRect(4, 4, T - 8, T - 10, 3).fill(0xb8834a).roundRect(4, 4, T - 8, T - 10, 3).stroke({ color: 0x6f4a25, width: 2 });
          g.moveTo(4, 4).lineTo(T - 4, T - 6).moveTo(T - 4, 4).lineTo(4, T - 6).stroke({ color: 0x6f4a25, width: 2 });
          g.position.set(x, y);
          put(g, x, y, y + T - 8);
        } else if (ch === "b") {
          const g = new Graphics().roundRect(4, 14, T - 8, 10, 3).fill(0x8a5a34).roundRect(4, 24, T - 8, 8, 2).fill(0x6f4526).rect(8, 32, 4, 8).rect(T - 12, 32, 4, 8).fill(0x3d2a1c);
          g.position.set(x, y);
          put(g, x, y, y + T - 10);
        }
      }

    // What only stands there: old houses, sheds, the crane, the boat, the fountain, the bandstand.
    for (const d of m.decor) {
      const x = d.tx * T;
      const y = d.ty * T;
      const w = d.w * T;
      const h = d.h * T;
      let g: Graphics;
      if (d.kind === "home" || d.kind === "shed") g = building({ kind: "venue", slug: d.kind === "shed" ? "the-docks" : "the-heights", key: `${d.kind}:${d.tx}:${d.ty}`, w: d.w, h: d.h, tx: d.tx, ty: d.ty, door: { tx: d.tx + 1, ty: d.ty + d.h } }, night, lit && d.kind === "home");
      else {
        g = new Graphics();
        if (d.kind === "fountain") {
          g.circle(w / 2, h / 2, w / 2 - 2).fill(0xd8d2c6).circle(w / 2, h / 2, w / 2 - 10).fill(0x6fc0df).circle(w / 2, h / 2, 9).fill(0xd8d2c6).circle(w / 2, h / 2 - 4, 5).fill(0xe9f7fd);
        } else if (d.kind === "bandstand") {
          g.ellipse(w / 2, h - 6, w / 2, 10).fill({ color: 0x000000, alpha: 0.2 });
          g.regularPoly(w / 2, h / 2, w / 2, 8).fill(0xc9485a).regularPoly(w / 2, h / 2, w / 4, 8).fill(0xe4707e).circle(w / 2, h / 2, 5).fill(0xfff4e0);
        } else if (d.kind === "crane") {
          g.rect(w / 2 - 20, h - 40, 40, 40).fill(0xc9a13a).rect(w / 2 - 6, -60, 12, h + 20).fill(0xe0b84a).rect(w / 2 - 6, -60, 110, 10).fill(0xe0b84a).rect(w / 2 + 92, -50, 3, 60).fill(0x3d3d48).rect(w / 2 + 84, 8, 18, 12).fill(0x8a4a3a);
        } else {
          // A boat tied up at the jetty.
          g.roundRect(0, 10, w, h - 30, 26).fill(0xf4efe4).roundRect(8, 18, w - 16, h - 46, 20).fill(0xb85c45).rect(w / 2 - 16, 26, 32, 22).fill(0xf4efe4);
        }
        g.position.set(x, y);
      }
      put(g, x, y, d.kind === "boat" || d.kind === "fountain" ? y + 4 : y + h - 6, Math.max(w, h) + 140);
    }

    for (const p of view.places) put(building(p, night, lit), p.tx * T, p.ty * T, (p.ty + p.h) * T - 6, Math.max(p.w, p.h) * T + 60);

    for (const f of view.figures) {
      const who = person(f.hue ?? 300, f.kind !== "local" && f.portrait ? (heads.get(f.portrait) ?? null) : null, f.id);
      who.x = f.x;
      who.y = f.y;
      who.root.position.set(f.x, f.y);
      put(who.root, f.x, f.y, f.y + 4, 90);
      people.set(f.id, who);
    }
    player = person(look.hue, look.portrait ? (heads.get(look.portrait) ?? null) : null, "you", true);
    player.root.zIndex = 0;
    things.addChild(player.root);
    // A little light that walks with you at night, so you never lose yourself in the dark.
    lantern = night > 0 ? glow(0, 0, 230, 0xffe6c0, 0.3 * night) : null;

    // The weather, across the screen.
    const parts = sceneParticles(view.weather, calm);
    if (parts.fog > 0) {
      fog = new Graphics();
      fog.alpha = parts.fog;
      weather.addChild(fog);
    }
    const rnd = seeded(`weather:${view.weather}`);
    for (let i = 0; i < parts.count; i++) {
      const g = parts.kind === "rain" ? new Graphics().rect(0, 0, 1.5, 14).fill({ color: 0xdbe9ff, alpha: 0.55 }) : new Graphics().ellipse(0, 0, 5, 3).fill({ color: [0xd98a3a, 0xb8642a, 0xe0b04a][i % 3], alpha: 0.9 });
      if (parts.kind === "rain") g.rotation = 0.18;
      weather.addChild(g);
      drops.push({ g, x: rnd(), y: rnd(), v: 0.7 + rnd() * 0.6 });
    }
    if (parts.lightning) {
      flash = new Graphics();
      flash.alpha = 0;
      weather.addChild(flash);
    }
    lastW = 0;
  }

  let lastW = 0;
  let lastH = 0;
  let lastRes = 0;
  let lastTint = -1;

  function draw(s: GameState, dt: number) {
    if (dead || !player) return;
    const W = Math.max(1, frame.clientWidth);
    const H = Math.max(1, frame.clientHeight);
    const light = worldLight(view.phase, view.weather);
    const tintNow = hslHex(light.tint);
    // The screen's density changes too (the browser's zoom, a window dragged to another screen): the scale is snapped
    // to it (lib/town-walk.ts viewScale), so the picture has to be drawn at it, or its pixels stop lining up.
    const res = density();
    if (W !== lastW || H !== lastH || res !== lastRes || tintNow !== lastTint) {
      if (W !== lastW || H !== lastH || res !== lastRes) app.renderer.resize(W, H, res);
      lastW = W;
      lastH = H;
      lastRes = res;
      lastTint = tintNow;
      sea.width = W;
      sea.height = H;
      tint.clear().rect(0, 0, W, H).fill(tintNow);
      fog?.clear().rect(0, 0, W, H).fill(0xdfe6ee);
      flash?.clear().rect(0, 0, W, H).fill(0xffffff);
    }
    // The map is enlarged `k` times on screen (lib/town-walk.ts viewScale); what lies across the screen (the light, the
    // weather) is not. The offset is the one the page's own buttons scroll by, put on a whole pixel of the screen: on a
    // screen with a pixel and a quarter to each CSS pixel, a whole CSS pixel would land the art between two.
    const k = s.scale;
    const offX = -Math.round(s.camX * k * res) / res;
    const offY = -Math.round(s.camY * k * res) / res;
    world.scale.set(k);
    glows.scale.set(k);
    world.position.set(offX, offY);
    glows.position.set(offX, offY);
    sea.tileScale.set(k);
    sea.tilePosition.set(offX + (calm ? 0 : Math.sin(s.clock * 0.5) * 10 * k), offY + (calm ? 0 : s.clock * 5 * k));
    // What is in view, in the map's own pixels.
    const camX = s.camX;
    const camY = s.camY;
    const viewW = W / k;
    const viewH = H / k;
    for (const c of chunks) c.c.visible = c.x < -1e5 || (c.x + CHUNK * T > camX && c.x < camX + viewW && c.y + CHUNK * T > camY && c.y < camY + viewH);
    for (const o of standing) o.o.visible = o.x + o.r > camX - 80 && o.x - o.r < camX + viewW + 80 && o.y + o.r > camY - 120 && o.y - o.r < camY + viewH + 120;

    // You: where the loop says, legs stepping while you walk.
    player.root.position.set(s.x, s.y);
    player.root.zIndex = s.y + 4;
    lantern?.position.set(s.x, s.y - 16);
    const stride = s.moving ? Math.sin(s.clock * 16) : 0;
    player.legs[0].y = stride * 3;
    player.legs[1].y = -stride * 3;
    player.body.y = s.moving ? -Math.abs(stride) * 2 : 0;
    player.body.scale.x = s.facing === "left" ? -1 : 1;
    const mark = player.body.getChildByLabel("you-mark");
    if (mark) mark.y = calm ? 0 : Math.sin(s.clock * 4) * 2;
    if (!calm) for (const p of people.values()) if (p.root.visible) p.body.y = Math.sin(s.clock * 1.6 + p.seed) * 1.2;

    // A ring under whoever (or whatever doorstep) is in reach, and one where you tapped.
    ring.clear();
    if (s.reach) {
      const who = people.get(s.reach);
      const door = s.reach.startsWith("door:") ? view.places.find((p) => `door:${p.key}` === s.reach) : null;
      const at = who ? { x: who.x, y: who.y + 8 } : door ? { x: (door.door.tx + 0.5) * T, y: (door.door.ty + 0.5) * T } : null;
      if (at) {
        const pulse = calm ? 0 : Math.sin(s.clock * 5) * 2;
        ring.ellipse(at.x, at.y, 20 + pulse, 9 + pulse / 2).stroke({ color: 0xffffff, width: 3, alpha: 0.95 });
        ring.ellipse(at.x, at.y, 20 + pulse, 9 + pulse / 2).fill({ color: 0xffe08a, alpha: 0.35 });
      }
    }
    goalMark.clear();
    if (s.goal) goalMark.ellipse(s.goal.x, s.goal.y, 12, 6).stroke({ color: 0xffffff, width: 2.5, alpha: 0.8 }).circle(s.goal.x, s.goal.y, 2.5).fill({ color: 0xffffff, alpha: 0.9 });

    for (const n of neon) n.s.alpha = calm ? 0.5 : 0.42 + 0.14 * Math.sin(s.clock * 3 + n.seed) + (Math.sin(s.clock * 23 + n.seed * 7) > 0.96 ? -0.25 : 0);
    for (const d of drops) {
      if (view.weather === "wind") {
        d.x = (d.x + dt * 0.22 * d.v) % 1;
        d.y = (d.y + dt * 0.05 * d.v) % 1;
        d.g.rotation += dt * 4 * d.v;
      } else {
        d.y = (d.y + dt * 1.5 * d.v) % 1;
        d.x = (d.x + 1 - dt * 0.12) % 1;
      }
      d.g.position.set(d.x * (W + 40) - 20, d.y * (H + 40) - 20);
    }
    if (flash) flash.alpha = Math.sin(s.clock * 0.9) > 0.995 ? 0.5 : Math.max(0, flash.alpha - dt * 3);
    app.render();
  }

  await loadPictures(view, look);
  if (dead) return { draw() {}, setView() {}, setLook() {}, destroy() {} };
  build();

  return {
    draw,
    setView(v) {
      void loadPictures(v, look).then(() => {
        if (dead) return;
        view = v;
        build();
      });
    },
    setLook(l) {
      if (l.hue === look.hue && l.portrait === look.portrait) return;
      void loadPictures(view, l).then(() => {
        if (dead) return;
        look = l;
        build();
      });
    },
    destroy() {
      dead = true;
      app.destroy({ removeView: true }, { children: true });
    },
  };
}

