/** Faces, the names under them, and the curved arrows between them, as numbers. */
import type { Point } from "./model";
import type { Measures, NameBlock } from "./sizes";

/** A box: its left, top, right and bottom. */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** A face and the name under it, as something an arrow stops at and words keep off. */
export type Node = {
  id: string;
  x: number;
  y: number;
  r: number;
  name: NameBlock;
  /** The name's box. */
  at: Box;
  /** The two together, side to side. */
  left: number;
  right: number;
};

/** An arrow's line as points, from the edge of one face to the edge of the other. `run`: how far along each point is. */
export type Path = Box & { count: number; xs: Float32Array; ys: Float32Array; run: Float32Array; length: number; /** The two faces touch, so there's only a stub. */ tight?: true };

/** A level line this long, for an arrow that isn't on a chart. */
export function levelPath(length: number): Path {
  const xs = Float32Array.of(0, length / 2, length);

  return { x0: 0, y0: 0, x1: length, y1: 0, count: xs.length, xs, ys: new Float32Array(xs.length), run: xs, length };
}

/** How much of the segment from a to b lies in the box, as [from, to] along it from 0 to 1. Null when none does. */
export function inBox(ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number): [number, number] | null {
  const dx = bx - ax;
  const dy = by - ay;
  let from = 0;
  let to = 1;

  for (let side = 0; side < 4; side++) {
    const p = side === 0 ? -dx : side === 1 ? dx : side === 2 ? -dy : dy;
    const q = side === 0 ? ax - x0 : side === 1 ? x1 - ax : side === 2 ? ay - y0 : y1 - ay;

    if (p === 0) {
      if (q < 0) return null;

      continue;
    }

    const t = q / p;

    if (p < 0) {
      if (t > to) return null;

      if (t > from) from = t;
    } else {
      if (t < from) return null;

      if (t < to) to = t;
    }
  }

  return [from, to];
}

/** How far a point is from the segment between a and b. */
export function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const square = dx * dx + dy * dy;
  const t = square ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / square)) : 0;

  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** How far a point is from a line of points. */
export function toPath(px: number, py: number, path: Path): number {
  let near = Infinity;

  for (let i = 1; i < path.count; i++) near = Math.min(near, toSegment(px, py, path.xs[i - 1], path.ys[i - 1], path.xs[i], path.ys[i]));

  return near;
}

/** How far a point is from a box: 0 inside it. */
export const toBox = (x: number, y: number, box: Box): number => Math.hypot(Math.max(box.x0 - x, 0, x - box.x1), Math.max(box.y0 - y, 0, y - box.y1));

export function nodeAt(id: string, M: Measures, x: number, y: number): Node {
  const name = M.names[id];
  const top = y + M.r + 9 * M.unit;
  const half = Math.max(M.r, name.width / 2);

  return { id, x, y, r: M.r, name, at: { x0: x - name.width / 2, x1: x + name.width / 2, y0: top, y1: top + name.height }, left: x - half, right: x + half };
}

function overNode(node: Node, x: number, y: number, gap: number): boolean {
  const dx = x - node.x;
  const dy = y - node.y;
  const r = node.r + gap;

  if (dx * dx + dy * dy < r * r) return true;

  return x > node.at.x0 - 12 && x < node.at.x1 + 12 && y > node.at.y0 - gap && y < node.at.y1 + 8;
}

/** How far an arrow stops from a face or its name. */
const CLEAR = 11;

/**
 * An arrow's line from one face to another, bowed to its own left: so the arrow back, bowed to its own left too, takes
 * the other side. It starts and stops clear of both faces and their names. `steps`: how many points, before the ends go.
 */
export function pathBetween(a: Node, b: Node, bow: number, steps: number): Path {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const far = Math.hypot(dx, dy) || 1;
  const cx = (a.x + b.x) / 2 + (dy / far) * bow * 2;
  const cy = (a.y + b.y) / 2 - (dx / far) * bow * 2;
  const xAt = (t: number) => (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x;
  const yAt = (t: number) => (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y;
  const over = (node: Node, t: number) => overNode(node, xAt(t), yAt(t), CLEAR);
  // The last step on the way out that's still over the first face or its name, then the first over the second's.
  let from = 0;
  let to = steps;

  for (let i = 0; i <= steps * 0.75; i++) if (over(a, i / steps)) from = i;

  for (let i = steps; i > from; i--) {
    if (over(b, i / steps)) to = i;
    else if (i < steps * 0.4) break;
  }

  if (from >= to - 1) return stubAt(xAt((from + to) / 2 / steps), yAt((from + to) / 2 / steps), dx / far, dy / far);

  /** Where exactly the line leaves a face, between a step that's over it and one that isn't. */
  const edge = (node: Node, inside: number, outside: number) => {
    let near = inside;
    let clear = outside;

    for (let i = 0; i < 7; i++) {
      const middle = (near + clear) / 2;

      if (over(node, middle)) near = middle;
      else clear = middle;
    }

    return clear;
  };

  const start = edge(a, from / steps, (from + 1) / steps);
  const end = edge(b, to / steps, (to - 1) / steps);
  const ts = [start];

  for (let i = from + 1; i < to; i++) if (i / steps > start && i / steps < end) ts.push(i / steps);

  ts.push(end);

  return pathThrough(ts.length, (i) => xAt(ts[i]), (i) => yAt(ts[i]));
}

/** The faces touch: a short straight stub between them is all there's room for. */
const stubAt = (x: number, y: number, tx: number, ty: number): Path => ({ ...pathThrough(2, (i) => x + tx * (i ? 6 : -6), (i) => y + ty * (i ? 6 : -6)), tight: true });

function pathThrough(count: number, x: (i: number) => number, y: (i: number) => number): Path {
  const path: Path = { count, xs: new Float32Array(count), ys: new Float32Array(count), run: new Float32Array(count), length: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };

  for (let i = 0; i < count; i++) {
    const px = x(i);
    const py = y(i);
    path.xs[i] = px;
    path.ys[i] = py;

    if (i) path.length += Math.hypot(px - path.xs[i - 1], py - path.ys[i - 1]);

    path.run[i] = path.length;
    path.x0 = Math.min(path.x0, px);
    path.x1 = Math.max(path.x1, px);
    path.y0 = Math.min(path.y0, py);
    path.y1 = Math.max(path.y1, py);
  }

  return path;
}

/** A place on a line, the way the line runs there (`tx`, `ty`), and the point after it (`i`). */
export type Place = { x: number; y: number; tx: number; ty: number; i: number };

/** The place `distance` along a line, held to its ends. */
export function along(path: Path, distance: number): Place {
  const want = Math.max(0, Math.min(path.length, distance));
  let i = 1;

  while (i < path.count - 1 && path.run[i] < want) i++;

  const step = path.run[i] - path.run[i - 1] || 1;
  const t = (want - path.run[i - 1]) / step;
  const dx = path.xs[i] - path.xs[i - 1];
  const dy = path.ys[i] - path.ys[i - 1];
  const long = Math.hypot(dx, dy) || 1;

  return { x: path.xs[i - 1] + dx * t, y: path.ys[i - 1] + dy * t, tx: dx / long, ty: dy / long, i };
}

/** Where words of w × h go: on their line, `at` this much of the way along it, or beside it (`side` 1 or -1). `i`: the piece of the line they're at. */
export function wordsAt(path: Path, at: number, side: number, w: number, h: number): Point & { i: number } {
  const place = along(path, at * path.length);
  const nx = place.ty;
  const ny = -place.tx;
  const reach = side * (Math.abs(nx) * (w / 2) + Math.abs(ny) * (h / 2) + 13);

  return { x: place.x + nx * reach, y: place.y + ny * reach, i: place.i };
}

/** Two lines crossing: once is fine; at a narrow angle it's hard to follow. */
export function crossing(p: Path, q: Path): number {
  if (p.x1 < q.x0 || q.x1 < p.x0 || p.y1 < q.y0 || q.y1 < p.y0) return 0;

  let cost = 0;

  for (let i = 1; i < p.count; i++) {
    const ax = p.xs[i - 1];
    const ay = p.ys[i - 1];
    const bx = p.xs[i];
    const by = p.ys[i];

    if (Math.max(ax, bx) < q.x0 || Math.min(ax, bx) > q.x1 || Math.max(ay, by) < q.y0 || Math.min(ay, by) > q.y1) continue;

    const dx = bx - ax;
    const dy = by - ay;

    for (let j = 1; j < q.count; j++) {
      const cx = q.xs[j - 1];
      const cy = q.ys[j - 1];
      const ex = q.xs[j] - cx;
      const ey = q.ys[j] - cy;
      const z = dx * ey - dy * ex;

      if (z === 0) continue;

      const s = ((cx - ax) * ey - (cy - ay) * ex) / z;

      if (s < 0 || s >= 1) continue;

      const t = ((cx - ax) * dy - (cy - ay) * dx) / z;

      if (t < 0 || t >= 1) continue;

      const sine = Math.abs(z) / (Math.hypot(dx, dy) * Math.hypot(ex, ey) || 1);
      cost += 34 + (sine < 0.5 ? (0.5 - sine) * 90 : 0);
    }
  }

  return cost;
}

/** Two lines running side by side so close that they read as one. Their ends don't count: arrows may meet at a face. */
export function hugging(p: Path, q: Path): number {
  if (p.x1 + 30 < q.x0 || q.x1 + 30 < p.x0 || p.y1 + 30 < q.y0 || q.y1 + 30 < p.y0) return 0;

  const skip = p.length < 260 ? 0.2 : 0.14;
  let cost = 0;

  for (let i = 1; i < p.count - 1; i++) {
    const at = p.run[i] / p.length;

    if (at < skip || at > 1 - skip) continue;

    let near = Infinity;

    for (let j = 1; j < q.count; j++) {
      const dx = p.xs[i] - q.xs[j];
      const dy = p.ys[i] - q.ys[j];
      const square = dx * dx + dy * dy;

      if (square < near) near = square;
    }

    if (near < 32 * 32) cost += 5;
  }

  return cost;
}

/** How much of a line a box covers. */
export function covered(path: Path, x0: number, y0: number, x1: number, y1: number): number {
  if (path.x1 < x0 || path.x0 > x1 || path.y1 < y0 || path.y0 > y1) return 0;

  let length = 0;

  for (let i = 1; i < path.count; i++) {
    const ax = path.xs[i - 1];
    const ay = path.ys[i - 1];
    const bx = path.xs[i];
    const by = path.ys[i];

    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue;

    const hit = inBox(ax, ay, bx, by, x0, y0, x1, y1);

    if (hit) length += (hit[1] - hit[0]) * (path.run[i] - path.run[i - 1]);
  }

  return length;
}

/** How much two boxes share. */
export const shared = (a: Box, x0: number, y0: number, x1: number, y1: number): number =>
  Math.max(0, Math.min(a.x1, x1) - Math.max(a.x0, x0)) * Math.max(0, Math.min(a.y1, y1) - Math.max(a.y0, y0));

/** How far a box reaches into a face, or within `gap` of it: 0 or less when they're apart. */
export function intoFace(box: Box, node: Pick<Node, "x" | "y" | "r">, gap: number): number {
  return node.r + gap - toBox(node.x, node.y, box);
}
