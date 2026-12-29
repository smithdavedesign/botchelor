/** A chart's scene on a canvas: the same drawing for the screen, the saved picture and the little faces beside it. */
import { along, type Path, type Place } from "./geometry";
import { HUES, KIND, SIGN, type Kind } from "./kinds";
import { dice, TALL, WIDE, type Hand } from "./model";
import { HEAD } from "./routes";
import type { Scene, SceneNode, SceneTie } from "./scene";
import { FONT } from "./sizes";
import { initialOf } from "./text";

/** The picture by day and by night. */
export type Look = "light" | "night";

type Paint = {
  paper: readonly [string, string, string];
  /** Soft lights on the paper: where, how far, what colour, how strong. */
  blooms: readonly (readonly [number, number, number, string, number])[];
  ink: string;
  muted: string;
  frame: string;
  pill: string;
  pillInk: string;
  onSign: string;
  ring: string;
  shadow: string;
  pillShadow: string;
  accent: string;
};

export const PAINT: Readonly<Record<Look, Paint>> = {
  light: {
    paper: ["#fffaf6", "#fdf0f1", "#fae4ec"],
    blooms: [
      [140, 120, 980, "255,190,210", 0.55],
      [1560, 560, 900, "211,188,255", 0.42],
      [560, 2080, 980, "255,210,168", 0.5],
      [820, 1130, 860, "255,255,255", 0.75],
    ],
    ink: "#241022",
    muted: "#6a5a6f",
    frame: "rgba(122,54,96,.22)",
    pill: "#ffffff",
    pillInk: "#2b1428",
    onSign: "#ffffff",
    ring: "#ffffff",
    shadow: "rgba(70,20,60,.30)",
    pillShadow: "rgba(70,20,60,.13)",
    accent: "#db2560",
  },
  night: {
    paper: ["#1c0e28", "#140a1e", "#0b0611"],
    blooms: [
      [120, 60, 1000, "255,206,176", 0.16],
      [1580, 620, 960, "124,63,224", 0.32],
      [520, 2060, 1050, "229,53,107", 0.3],
      [820, 1130, 820, "120,80,150", 0.16],
    ],
    ink: "#fff5f0",
    muted: "#c0abc9",
    frame: "rgba(255,226,214,.22)",
    pill: "#221430",
    pillInk: "#fbeef4",
    onSign: "#160a1c",
    ring: "#fff5f0",
    shadow: "rgba(0,0,0,.6)",
    pillShadow: "rgba(0,0,0,.35)",
    accent: "#ff6491",
  },
};

export const colourOf = (kind: Kind, look: Look): string => KIND[kind][look];

/** Whatever `drawImage` takes: a picture somebody picked, cut to a square. By the character's id. */
export type Faces = Readonly<Record<string, CanvasImageSource>>;

type Pen = CanvasRenderingContext2D;

const FULL = Math.PI * 2;

const signPaths = new Map<Kind, Path2D[]>();

function pathsOf(kind: Kind): Path2D[] {
  const made = signPaths.get(kind) ?? SIGN[kind].map(({ d }) => new Path2D(d));
  signPaths.set(kind, made);

  return made;
}

/** A kind's sign, centred on (0, 0) and `size` across, in `ink` on `ground`. */
function drawSign(ctx: Pen, kind: Kind, size: number, ink: string, ground: string) {
  const paths = pathsOf(kind);
  ctx.save();
  ctx.scale(size / 24, size / 24);
  ctx.translate(-12, -12);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([]);

  SIGN[kind].forEach((stroke, i) => {
    ctx.fillStyle = ctx.strokeStyle = stroke.ground ? ground : ink;

    if (!stroke.width) return ctx.fill(paths[i]);

    ctx.lineWidth = stroke.width;
    ctx.stroke(paths[i]);
  });

  ctx.restore();
}

/** Starts a box with round corners, for a fill or a stroke. */
function rounded(ctx: Pen, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function disc(ctx: Pen, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, FULL);
  ctx.fill();
}

function drawPaper(ctx: Pen, look: Look) {
  const { paper, blooms } = PAINT[look];
  const ground = ctx.createLinearGradient(0, 0, WIDE * 0.35, TALL);
  ground.addColorStop(0, paper[0]);
  ground.addColorStop(0.45, paper[1]);
  ground.addColorStop(1, paper[2]);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, WIDE, TALL);

  for (const [x, y, r, rgb, strength] of blooms) {
    const bloom = ctx.createRadialGradient(x, y, 0, x, y, r);
    bloom.addColorStop(0, `rgba(${rgb},${strength})`);
    bloom.addColorStop(0.55, `rgba(${rgb},${strength * 0.38})`);
    bloom.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, WIDE, TALL);
  }

  if (look === "light") return;

  const chance = dice("stars");
  ctx.fillStyle = "#fff0e6";

  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.08 + chance() * 0.34;
    disc(ctx, chance() * WIDE, chance() * TALL, 1 + chance() * 2.2);
  }

  ctx.globalAlpha = 1;
}

/** The site's blindfolded heart (scripts/icon-art.mjs), `size` across, its top left at (0, 0). */
function drawMark(ctx: Pen, size: number) {
  ctx.save();
  ctx.scale(size / 330, size / 330);
  ctx.translate(-91, -100);
  const heart = ctx.createLinearGradient(110, 116, 402, 404);
  heart.addColorStop(0, "#ff86a8");
  heart.addColorStop(0.55, "#f2417b");
  heart.addColorStop(1, "#c32f78");
  ctx.fillStyle = heart;
  ctx.fill(new Path2D("M256 404C232 386 118 312 110 222C104 156 150 116 200 116C228 116 246 132 256 152C266 132 284 116 312 116C362 116 408 156 402 222C394 312 280 386 256 404Z"));
  ctx.fillStyle = "#7a36c9";
  ctx.fill(new Path2D("M92 190Q256 220 420 190L422 254Q256 286 90 254Z"));
  ctx.strokeStyle = "#1c0f24";
  ctx.lineWidth = 26;
  ctx.lineCap = "round";
  ctx.stroke(new Path2D("M226 304Q256 332 286 304"));
  ctx.restore();
}

/** Whose picture it is: small, in the corner nothing else may use. */
const SIGNED = "botchelor.com";

function drawFrame(ctx: Pen, look: Look, scene: Scene, hand: Hand, untitled: boolean) {
  const paint = PAINT[look];
  const { title } = scene.M;
  // One thin line all round, like a playbill's.
  ctx.strokeStyle = paint.frame;
  ctx.lineWidth = 3;
  rounded(ctx, 27, 27, WIDE - 54, TALL - 54, 46);
  ctx.stroke();
  ctx.textBaseline = "alphabetic";

  if (!untitled) {
    ctx.fillStyle = paint.ink;
    ctx.textAlign = "center";
    ctx.font = FONT.title(hand, title.size);
    title.lines.forEach((line, i) => ctx.fillText(line, WIDE / 2, title.top + title.lineHeight * i + title.size * 0.83));
  }

  const font = FONT.words(hand, 34);
  ctx.font = font;
  ctx.textAlign = "right";
  ctx.fillStyle = paint.muted;
  ctx.fillText(SIGNED, WIDE - 66, TALL - 58);
  ctx.save();
  ctx.translate(WIDE - 66 - hand.width(SIGNED, font) - 56, TALL - 92);
  drawMark(ctx, 44);
  ctx.restore();
}

type Points = [number, number][];

/** The part of a line between two distances along it, as points. */
function stretch(path: Path, from: number, to: number): Points {
  const start = along(path, from);
  const end = along(path, to);
  const between: Points = [];

  for (let i = 0; i < path.count; i++) if (path.run[i] > from + 0.5 && path.run[i] < to - 0.5) between.push([path.xs[i], path.ys[i]]);

  return [[start.x, start.y], ...between, [end.x, end.y]];
}

/** Up and down across the line: rivals. Its ends run straight, so the head still points where it goes. */
function zigzag(path: Path, from: number, to: number, size: number): Points {
  const calm = Math.min(16, (to - from) * 0.2);
  const count = Math.max(2, Math.round((to - from - calm * 2) / 21));

  const point = (at: number, side: number): [number, number] => {
    const place = along(path, at);

    return [place.x + place.ty * side, place.y - place.tx * side];
  };

  const swings = Array.from({ length: count + 1 }, (_, i) => point(from + calm + ((to - from - calm * 2) * i) / count, i === 0 || i === count ? 0 : i % 2 ? size : -size));

  return [point(from, 0), ...swings, point(to, 0)];
}

function trace(ctx: Pen, points: Points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

/** Rubs out what's under it, on the arrows' own sheet. */
function rubbing(ctx: Pen, rub: () => void) {
  ctx.globalCompositeOperation = "destination-out";
  rub();
  ctx.globalCompositeOperation = "source-over";
}

/** An arrowhead at one end of a line, `long` from its point to its back. `turn`: 1 at the line's end, -1 at its start. */
function drawHead(ctx: Pen, path: Path, at: number, turn: 1 | -1, long: number, unit: number) {
  const tip = along(path, at);
  const back = along(path, at - turn * long * 0.6);
  const far = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
  const dx = (tip.x - back.x) / far;
  const dy = (tip.y - back.y) / far;
  const half = long * 0.52;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - dx * long + dy * half, tip.y - dy * long - dx * half);
  ctx.quadraticCurveTo(tip.x - dx * long * 0.74, tip.y - dy * long * 0.74, tip.x - dx * long - dy * half, tip.y - dy * long + dx * half);
  ctx.closePath();
  ctx.lineWidth = 6 * unit;
  ctx.fill();
  ctx.stroke();
}

/** One arrow, in its kind's colour and line, with a head at one end or both. */
export function drawArrow(ctx: Pen, { tie, path, grown }: Pick<SceneTie, "tie" | "path" | "grown">, look: Look, unit: number) {
  const { line } = KIND[tie.kind];
  const colour = colourOf(tie.kind, look);
  const width = line.width * (0.55 + 0.45 * unit);
  const shown = path.length * Math.min(1, grown * 1.25);
  const head = Math.min(HEAD * unit, path.length * 0.46);
  const from = tie.both ? head * 0.72 : 3;
  const to = Math.max(from + 1, shown - head * 0.72);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // The line above cuts the one below where they cross, so each can be followed. Not at the ends, where arrows meet.
  const inset = Math.min(74 * unit, path.length * 0.3);

  if (to - inset > from + inset) {
    rubbing(ctx, () => {
      ctx.setLineDash([]);
      ctx.lineWidth = width + 17 * unit;
      ctx.lineCap = "butt";
      trace(ctx, stretch(path, from + inset, to - inset));
      ctx.stroke();
      ctx.lineCap = "round";
    });
  }

  ctx.strokeStyle = ctx.fillStyle = colour;
  const points = line.zig ? zigzag(path, from, to, line.zig * unit) : stretch(path, from, to);

  if (look === "night") {
    // A little light around it.
    ctx.save();
    ctx.globalAlpha *= 0.2;
    ctx.lineWidth = width + 15 * unit;
    trace(ctx, stretch(path, from, to));
    ctx.stroke();
    ctx.restore();
  }

  ctx.lineWidth = width;
  ctx.setLineDash((line.dash ?? []).map((d) => d * (0.7 + 0.3 * unit)));
  trace(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);

  if (line.double) {
    const gap = line.double * (0.55 + 0.45 * unit);

    rubbing(ctx, () => {
      ctx.lineCap = "butt";
      ctx.lineWidth = gap;
      trace(ctx, points);
      ctx.stroke();
      ctx.lineCap = "round";
    });
  }

  if (line.barbs) {
    const gap = 62 * unit;
    const count = Math.max(0, Math.floor((to - from - 30) / gap));
    const first = (from + to - (count - 1) * gap) / 2;
    const size = line.barbs * unit;
    ctx.lineWidth = width * 0.72;
    ctx.beginPath();

    for (let i = 0; i < count; i++) {
      const place = along(path, first + i * gap);

      for (const side of [1, -1]) crossbar(ctx, place, size, side);
    }

    ctx.stroke();
  }

  drawHead(ctx, path, shown, 1, head, unit);

  if (tie.both) drawHead(ctx, path, 0, -1, head, unit);
}

function crossbar(ctx: Pen, { x, y, tx, ty }: Place, size: number, side: number) {
  const dx = tx * size * 0.8 + ty * size * side;
  const dy = ty * size * 0.8 - tx * size * side;
  ctx.moveTo(x - dx, y - dy);
  ctx.lineTo(x + dx, y + dy);
}

/** The first letter of a name on its colour, centred by the letter's own height: a J and a g sit as level as an M. */
function drawInitial(ctx: Pen, name: string, hue: number, r: number, hand: Hand) {
  const [light, deep, soft] = HUES[hue % HUES.length];
  const ground = ctx.createLinearGradient(-r * 0.7, -r * 0.8, r * 0.7, r * 0.8);
  ground.addColorStop(0, light);
  ground.addColorStop(1, deep);
  ctx.fillStyle = ground;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.fillStyle = soft;
  ctx.globalAlpha = 0.26;
  disc(ctx, r * 0.52, -r * 0.6, r * 0.66);
  ctx.fillStyle = "#1a0820";
  ctx.globalAlpha = 0.09;
  disc(ctx, -r * 0.62, r * 0.78, r * 0.52);
  ctx.globalAlpha = 1;
  const mark = initialOf(name);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = FONT.title(hand, Math.round(r * 1.12));
  const wide = ctx.measureText(mark).width;

  if (wide > r * 1.25) ctx.font = FONT.title(hand, Math.round((r * 1.12 * r * 1.25) / wide));

  const box = ctx.measureText(mark);
  ctx.fillText(mark, 0, (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
}

export type FaceToDraw = Pick<SceneNode, "id" | "x" | "y" | "r" | "pop"> & { person: Pick<SceneNode["person"], "name" | "hue"> };

/** A face: its picture, or its initial. `scale`: canvas pixels to a unit, for the shadow, which ignores the canvas's own. */
export function drawFace(ctx: Pen, node: FaceToDraw, look: Look, faces: Faces, scale: number, hand: Hand) {
  const { r } = node;
  const inner = r - Math.max(7, r * 0.055);
  const picture = faces[node.id];
  ctx.save();
  ctx.translate(node.x, node.y);

  if (node.pop !== 1) ctx.scale(node.pop, node.pop);

  ctx.save();
  ctx.shadowColor = PAINT[look].shadow;
  ctx.shadowBlur = r * 0.3 * scale;
  ctx.shadowOffsetY = r * 0.09 * scale;
  ctx.fillStyle = PAINT[look].ring;
  disc(ctx, 0, 0, r);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, inner, 0, FULL);
  ctx.clip();

  if (picture) ctx.drawImage(picture, -inner, -inner, inner * 2, inner * 2);
  else drawInitial(ctx, node.person.name, node.person.hue, r, hand);

  ctx.restore();
}

/** Says each line of a name where it goes, to fill it or to rub around it. */
function eachNameLine(ctx: Pen, { x, name, at }: SceneNode, hand: Hand, put: (line: string, x: number, y: number) => void) {
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = FONT.name(hand, name.size);
  name.lines.forEach((line, i) => put(line, x, at.y0 + name.lineHeight * i + name.size * 0.8));
}

/** An arrow's words on their pill, with their kind's sign. They come once most of the arrow is there. */
function drawWords(ctx: Pen, { tie, grown, label }: SceneTie, look: Look, unit: number, hand: Hand) {
  const shown = grown >= 1 ? 1 : Math.max(0, (grown - 0.55) / 0.45);

  if (shown <= 0) return;

  const paint = PAINT[look];
  const colour = colourOf(tie.kind, look);
  const { w, h, size, sign, thread } = label;
  const r = cornerOf(label);
  ctx.save();
  ctx.translate(label.x, label.y);

  if (shown < 1) {
    ctx.globalAlpha *= shown;
    ctx.scale(0.8 + 0.2 * shown, 0.8 + 0.2 * shown);
  }

  ctx.strokeStyle = colour;

  if (thread) {
    ctx.lineWidth = 6 * (0.6 + 0.4 * unit);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(thread[0] - label.x, thread[1] - label.y);
    ctx.lineTo(thread[2] - label.x, thread[3] - label.y);
    ctx.stroke();
  }

  ctx.fillStyle = paint.pillShadow;
  rounded(ctx, -w / 2 + 1, -h / 2 + 6, w - 2, h, r);
  ctx.fill();
  ctx.fillStyle = paint.pill;
  rounded(ctx, -w / 2, -h / 2, w, h, r);
  ctx.fill();
  ctx.lineWidth = 3.6 * (0.6 + 0.4 * unit);
  ctx.stroke();
  const left = -w / 2 + label.left;

  if (sign) {
    ctx.fillStyle = colour;
    disc(ctx, left + sign / 2, 0, sign / 2);
    ctx.save();
    ctx.translate(left + sign / 2, 0);
    drawSign(ctx, tie.kind, sign * 0.68, paint.onSign, colour);
    ctx.restore();
  }

  ctx.fillStyle = paint.pillInk;
  ctx.font = FONT.words(hand, size);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = sign ? "left" : "center";
  const x = sign ? left + sign + 13 : left + label.textWidth / 2;
  const top = -(label.lineHeight * label.lines.length) / 2;
  label.lines.forEach((line, i) => ctx.fillText(line, x, top + label.lineHeight * (i + 0.5) + size * 0.355));
  ctx.restore();
}

const cornerOf = ({ h, size }: { h: number; size: number }): number => Math.min(h / 2, size * 0.95);

/** What stays bright while the rest fades back: somebody and all that has to do with them, or two and what's between them. */
export type Focus = { face: string } | { pair: readonly [string, string] };

const inFocus = (tie: SceneTie, focus: Focus | null): boolean => {
  if (!focus) return true;

  if ("face" in focus) return tie.a.id === focus.face || tie.b.id === focus.face;

  return focus.pair.includes(tie.a.id) && focus.pair.includes(tie.b.id);
};

export type Drawing = {
  hand: Hand;
  look: Look;
  faces?: Faces;
  /** For the screen only. */
  focus?: Focus | null;
  /** A name a field is lying over: a character's id, or "title". */
  hidden?: string | null;
  /** The arrows get a sheet of their own, so one can cut another, a name or a pill without cutting the paper. */
  sheet: HTMLCanvasElement;
};

/** The whole picture, on a canvas already scaled to 1600 × 2000. */
export function drawChart(ctx: Pen, scene: Scene, { hand, look, faces = {}, focus = null, hidden = null, sheet }: Drawing) {
  const { unit } = scene.M;
  const place = ctx.getTransform();
  drawPaper(ctx, look);
  drawFrame(ctx, look, scene, hand, hidden === "title");

  if (sheet.width !== ctx.canvas.width || sheet.height !== ctx.canvas.height) {
    sheet.width = ctx.canvas.width;
    sheet.height = ctx.canvas.height;
  }

  const ink = sheet.getContext("2d")!;
  ink.setTransform(1, 0, 0, 1, 0, 0);
  ink.clearRect(0, 0, sheet.width, sheet.height);
  ink.setTransform(place);
  const order = scene.ties.slice().sort((a, b) => Number(inFocus(a, focus)) - Number(inFocus(b, focus)) || b.path.length - a.path.length);

  for (const tie of order) {
    ink.globalAlpha = inFocus(tie, focus) ? 1 : 0.16;
    drawArrow(ink, tie, look, unit);
  }

  ink.globalAlpha = 1;
  ink.lineJoin = "round";

  rubbing(ink, () => {
    ink.lineWidth = 20 * unit;

    for (const node of scene.nodes) eachNameLine(ink, node, hand, (line, x, y) => ink.strokeText(line, x, y));

    for (const tie of order) {
      if (tie.grown < 0.75) continue;

      const { x0, y0, w, h } = tie.label;
      ink.globalAlpha = inFocus(tie, focus) ? 1 : 0.5;
      rounded(ink, x0 - 7 * unit, y0 - 7 * unit, w + 14 * unit, h + 14 * unit, cornerOf(tie.label) + 7 * unit);
      ink.fill();
    }

    ink.globalAlpha = 1;
  });

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sheet, 0, 0);
  ctx.restore();

  for (const node of scene.nodes) drawFace(ctx, node, look, faces, place.a, hand);

  for (const node of scene.nodes) {
    if (node.pop <= 0.6 || node.id === hidden) continue;

    ctx.fillStyle = PAINT[look].ink;
    eachNameLine(ctx, node, hand, (line, x, y) => ctx.fillText(line, x, y));
  }

  for (const tie of order) {
    ctx.globalAlpha = inFocus(tie, focus) ? 1 : 0.2;
    drawWords(ctx, tie, look, unit, hand);
  }

  ctx.globalAlpha = 1;
}
