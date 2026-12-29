/**
 * Who stands where on a chart. "Tidy up" (`arranging`) tries several ways of standing, swaps people about until few
 * arrows cross and every word has room, and keeps the best; `arranged` leaves everybody where they are and only finds
 * the arrows new ways.
 */
import { intoFace, nodeAt, toSegment, type Box, type Node } from "./geometry";
import { dice, NOWHERE, type Chart, type Hand, type Person, type Point, type Ways } from "./model";
import { routed, seedOf } from "./routes";
import { faultsIn, sceneOf } from "./scene";
import { CORNER, measured, type Measures, type WordsBlock } from "./sizes";

type Slot = readonly [number, number];

type Formation = readonly Slot[];

/** Ways of standing for one person, for two, and so on up to twelve, across and down from 0 to 1. The first of each is the one to prefer. */
const FORMATIONS: readonly (readonly Formation[])[] = [
  // 1
  [[[0.5, 0.42]]],
  // 2
  [
    [[0.08, 0.1], [0.92, 0.9]],
    [[0.5, 0.02], [0.5, 0.98]],
  ],
  // 3
  [
    [[0.5, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [0.5, 1]],
  ],
  // 4
  [
    [[0.5, 0], [0, 0.5], [1, 0.5], [0.5, 1]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[0.5, 0], [0, 1], [1, 1], [0.5, 0.56]],
  ],
  // 5
  [
    [[0.5, 0], [0, 0.36], [1, 0.36], [0.1, 1], [0.9, 1]],
    [[0.1, 0], [0.9, 0], [0, 0.64], [1, 0.64], [0.5, 1]],
    [[0, 0], [1, 0], [0.5, 0.5], [0, 1], [1, 1]],
  ],
  // 6
  [
    [[0.5, 0], [0, 0.24], [1, 0.24], [0, 0.78], [1, 0.78], [0.5, 1]],
    [[0.06, 0], [0.94, 0], [0, 0.5], [1, 0.5], [0.06, 1], [0.94, 1]],
    [[0.5, 0], [0, 0.34], [1, 0.34], [0.5, 0.54], [0.08, 1], [0.92, 1]],
    [[0.08, 0], [0.92, 0], [0.5, 0.42], [0, 0.66], [1, 0.66], [0.5, 1]],
  ],
  // 7
  [
    [[0.14, 0], [0.86, 0], [0, 0.5], [0.5, 0.5], [1, 0.5], [0.14, 1], [0.86, 1]],
    [[0.5, 0], [0, 0.2], [1, 0.2], [0, 0.62], [1, 0.62], [0.2, 1], [0.8, 1]],
    [[0.5, 0], [0, 0.24], [1, 0.24], [0.5, 0.5], [0, 0.78], [1, 0.78], [0.5, 1]],
    [[0.2, 0], [0.8, 0], [0, 0.38], [1, 0.38], [0, 0.8], [1, 0.8], [0.5, 1]],
    [[0.08, 0], [0.92, 0], [0.5, 0.3], [0, 0.58], [1, 0.58], [0.16, 1], [0.84, 1]],
    [[0.16, 0], [0.84, 0], [0, 0.42], [1, 0.42], [0.5, 0.7], [0.08, 1], [0.92, 1]],
  ],
  // 8
  [
    [[0.5, 0], [0, 0.15], [1, 0.15], [0, 0.5], [1, 0.5], [0, 0.85], [1, 0.85], [0.5, 1]],
    [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]],
    [[0.12, 0], [0.88, 0], [0, 0.33], [1, 0.33], [0, 0.67], [1, 0.67], [0.12, 1], [0.88, 1]],
    [[0.5, 0], [0, 0.2], [1, 0.2], [0.5, 0.48], [0, 0.62], [1, 0.62], [0.2, 1], [0.8, 1]],
    [[0.08, 0], [0.92, 0], [0.5, 0.25], [0, 0.5], [1, 0.5], [0.5, 0.75], [0.08, 1], [0.92, 1]],
    [[0.5, 0], [0, 0.22], [1, 0.22], [0.5, 0.42], [0, 0.72], [1, 0.72], [0.5, 1], [0.5, 0.71]],
  ],
  // 9
  [
    [[0.5, 0], [0, 0.12], [1, 0.12], [0, 0.5], [0.5, 0.5], [1, 0.5], [0, 0.88], [1, 0.88], [0.5, 1]],
    [[0, 0], [0.5, 0], [1, 0], [0, 0.36], [1, 0.36], [0, 0.72], [1, 0.72], [0.28, 1], [0.72, 1]],
    [[0.28, 0], [0.72, 0], [0, 0.28], [1, 0.28], [0, 0.64], [1, 0.64], [0, 1], [0.5, 1], [1, 1]],
    [[0.08, 0], [0.92, 0], [0, 0.34], [1, 0.34], [0.5, 0.5], [0, 0.67], [1, 0.67], [0.08, 1], [0.92, 1]],
  ],
  // 10
  [
    [[0, 0], [0.5, 0], [1, 0], [0, 0.34], [1, 0.34], [0, 0.67], [1, 0.67], [0, 1], [0.5, 1], [1, 1]],
    [[0.5, 0], [0, 0.1], [1, 0.1], [0, 0.48], [1, 0.48], [0.5, 0.34], [0.5, 0.68], [0, 0.86], [1, 0.86], [0.5, 1]],
    [[0.24, 0], [0.76, 0], [0, 0.26], [1, 0.26], [0, 0.52], [1, 0.52], [0, 0.78], [1, 0.78], [0.24, 1], [0.76, 1]],
    [[0.08, 0], [0.92, 0], [0.5, 0.2], [0, 0.34], [1, 0.34], [0, 0.68], [1, 0.68], [0.5, 0.78], [0.12, 1], [0.88, 1]],
  ],
  // 11
  [
    [[0, 0], [0.5, 0], [1, 0], [0, 0.34], [1, 0.34], [0.5, 0.5], [0, 0.67], [1, 0.67], [0, 1], [0.5, 1], [1, 1]],
    [[0.5, 0], [0, 0.06], [1, 0.06], [0, 0.31], [1, 0.31], [0, 0.56], [1, 0.56], [0, 0.81], [1, 0.81], [0.28, 1], [0.72, 1]],
  ],
  // 12
  [
    [[0, 0], [0.5, 0], [1, 0], [0, 0.25], [1, 0.25], [0, 0.5], [1, 0.5], [0, 0.75], [1, 0.75], [0, 1], [0.5, 1], [1, 1]],
    [[0, 0], [0.5, 0], [1, 0], [0, 0.34], [0.5, 0.36], [1, 0.34], [0, 0.67], [0.5, 0.68], [1, 0.67], [0, 1], [0.5, 1], [1, 1]],
    [[0.27, 0], [0.73, 0], [0, 0.2], [1, 0.2], [0, 0.46], [1, 0.46], [0.5, 0.36], [0.5, 0.68], [0, 0.74], [1, 0.74], [0.27, 1], [0.73, 1]],
  ],
];

/** A chart to work on: its people's places change as it's arranged, so that's always done to a copy (`work` below). */
const copyOf = (chart: Chart): Chart => ({ ...chart, people: chart.people.map((p) => ({ ...p })) });

/** The nearest place to (x, y) that keeps a face, and the name under it, on the picture. */
export function heldIn(M: Measures, id: string, x: number, y: number): Point {
  const name = M.names[id];
  const half = Math.max(M.r + 6, name.width / 2 + 4);
  const across = Math.max(M.area.x0 + half, Math.min(M.area.x1 - half, x));
  // Over the corner with the site's name in it, a name stops a little higher.
  const low = across + name.width / 2 > CORNER.x0 - 20 ? CORNER.y0 - 24 : M.area.y1;

  return { x: across, y: Math.max(M.area.y0 + M.r, Math.min(low - M.r - 9 * M.unit - name.height, y)) };
}

/** Whether a place leaves this face and its name clear of everybody else's. */
function standsFree(chart: Chart, M: Measures, id: string): (at: Point) => boolean {
  const others = chart.people.flatMap((p) => (p.id === id ? [] : [nodeAt(p.id, M, p.x, p.y)]));
  const apart = (name: Node, face: Node) => intoFace({ x0: name.at.x0 - 8, y0: name.at.y0 - 2, x1: name.at.x1 + 8, y1: name.at.y1 + 4 }, face, 4) <= 0;

  return (at) => {
    const me = nodeAt(id, M, at.x, at.y);

    return others.every((o) => {
      if (Math.hypot(o.x - me.x, o.y - me.y) < o.r + me.r + 26) return false;

      if (!apart(me, o) || !apart(o, me)) return false;

      return me.at.x1 + 16 < o.at.x0 || o.at.x1 + 16 < me.at.x0 || me.at.y1 + 6 < o.at.y0 || o.at.y1 + 6 < me.at.y0;
    });
  };
}

/** The nearest place to (x, y) where this face and its name sit on nobody else's. */
export function clearSpot(chart: Chart, M: Measures, id: string, x: number, y: number): Point {
  const free = standsFree(chart, M, id);
  const start = heldIn(M, id, x, y);

  if (free(start)) return start;

  for (let ring = 24; ring < 1500; ring += 24) {
    let best: { at: Point; far: number } | null = null;

    for (let turn = 0; turn < 24; turn++) {
      const at = heldIn(M, id, x + Math.cos((turn * Math.PI) / 12) * ring, y + Math.sin((turn * Math.PI) / 12) * ring);
      const far = Math.hypot(at.x - x, at.y - y);

      if ((!best || far < best.far) && free(at)) best = { at, far };
    }

    if (best) return best.at;
  }

  return start;
}

/** Somebody new on a chart arranged by hand takes the emptiest place left. */
export function emptySpot(chart: Chart, M: Measures, id: string): Point {
  const others = chart.people.filter((p) => p.id !== id);
  let best: { at: Point; room: number } | null = null;

  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 14; j++) {
      const at = heldIn(M, id, M.area.x0 + ((M.area.x1 - M.area.x0) * i) / 12, M.area.y0 + ((M.area.y1 - M.area.y0) * j) / 14);
      const room = Math.min(...others.map((o) => Math.hypot(o.x - at.x, o.y - at.y)), 900);

      if (!best || room > best.room) best = { at, room };
    }
  }

  return clearSpot(chart, M, id, best!.at.x, best!.at.y);
}

/** A formation's places on this chart's picture. */
function placesOf(formation: readonly Slot[], chart: Chart, M: Measures): Slot[] {
  const tallest = Math.max(...chart.people.map((p) => M.names[p.id].height));
  const x0 = M.area.x0 + M.r + 34 * M.unit;
  const x1 = M.area.x1 - M.r - 34 * M.unit;
  const y0 = M.area.y0 + M.r + 4;
  const y1 = M.area.y1 - M.r - 9 * M.unit - tallest;

  return formation.map(([u, v]) => [x0 + u * (x1 - x0), y0 + v * (y1 - y0)]);
}

function cross(a: Slot, b: Slot, c: Slot, d: Slot): boolean {
  const turn = (p: Slot, q: Slot, r: Slot) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);

  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

/** Which place of a formation each of its places becomes in a mirror: left to right, upside down, and both. None where the mirror shows another formation. */
function mirrored(formation: Formation): number[][] {
  const turns = [
    [true, false],
    [false, true],
    [true, true],
  ] as const;

  return turns.flatMap(([across, down]) => {
    const to = formation.map(([u, v]) => formation.findIndex(([x, y]) => Math.abs(x - (across ? 1 - u : u)) < 0.01 && Math.abs(y - (down ? 1 - v : v)) < 0.01));

    return to.includes(-1) ? [] : [to];
  });
}

const stand = (work: Chart, at: readonly Point[]) => work.people.forEach((p, i) => Object.assign(p, { x: at[i].x, y: at[i].y }));

/** One arrangement that has been drawn. `home`: where everybody stood in its formation, before they stepped aside. */
type Try = { at: Point[]; home: Point[]; ways: Ways; each: ArrayLike<number>; cost: number };

/** Two people with something between them, by their places in the list, and the words of each of their arrows. */
type Link = { i: number; j: number; words: (readonly WordsBlock[])[] };

function linksOf(chart: Chart, M: Measures): Link[] {
  const index = new Map(chart.people.map((p, i) => [p.id, i]));
  const links = new Map<number, Link>();

  for (const tie of chart.ties) {
    const [i, j] = [index.get(tie.a)!, index.get(tie.b)!];
    const key = Math.min(i, j) * 20 + Math.max(i, j);
    const link = links.get(key) ?? { i, j, words: [] };
    link.words.push(M.words[tie.id]);
    links.set(key, link);
  }

  return [...links.values()];
}

/** Two people's line and words with one of them at one place and the other at another: what it costs by itself, and where the words would lie. */
type Seat = { own: number; boxes: Box[] };

/** How far two boxes lie over each other, up to 120. */
const lap = (b: Box, x0: number, y0: number, x1: number, y1: number): number => Math.max(0, Math.min(120, Math.min(b.x1, x1) - Math.max(b.x0, x0), Math.min(b.y1, y1) - Math.max(b.y0, y0)));

/**
 * What a formation costs with these people at those places, by a count that needs no drawing. What it minds, and how
 * much, was fitted to what 630 arrangements cost once they were really drawn: arrows that cross, a line behind
 * somebody's face or close by it, a way too short for its words, words that would lie on a face, on words, or across
 * another line. `full` also minds words on words and under other lines: slower, so it's for finishing.
 */
function counter(chart: Chart, M: Measures, links: readonly Link[], at: readonly Slot[]): (who: readonly number[], full: boolean) => number {
  const count = at.length;
  const heights = chart.people.map((p) => M.names[p.id].height);
  const usual = heights.reduce((a, b) => a + b, 0) / count;
  const known = new Map<number, Seat>();
  const crossed = new Int8Array(count ** 4).fill(-1);

  const seat = (x: number, i: number, j: number): Seat => {
    const key = (x * count + i) * count + j;
    const before = known.get(key);

    if (before) return before;

    const link = links[x];
    const [[x0, y0], [x1, y1]] = [at[i], at[j]];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const far = Math.hypot(dx, dy);
    const flat = Math.max(0.02, Math.abs(dx) / far);
    const steep = Math.max(0.02, Math.abs(dy) / far);
    const name = (heights[y0 < y1 ? link.i : link.j] + 14) * Math.min(1, steep * 1.3);
    let need = 0;

    // A pill takes its height on a steep line and its width on a flat one; two on a steep line stand one above the other.
    const boxes = link.words.map((blocks, k): Box => {
      const runOf = (block: WordsBlock) => Math.min(block.w / flat, block.h / steep);
      const block = blocks.reduce((best, one) => (runOf(one) < runOf(best) ? one : best));
      need = Math.max(need, runOf(block)) + (k ? runOf(block) * steep * steep : 0);
      const side = link.words.length > 1 ? (k ? 48 : -48) : 0;
      const cx = (x0 + x1) / 2 + (dy / far) * side;
      const cy = (y0 + y1) / 2 + name * 0.5 * steep - (dx / far) * side;

      return { x0: cx - block.w / 2, y0: cy - block.h / 2, x1: cx + block.w / 2, y1: cy + block.h / 2 };
    });

    let own = far * boxes.length * 0.008 + Math.max(0, need + 118 - (far - M.r * 2 - name)) * 1.06;

    for (let k = 0; k < count; k++) {
      const [px, py] = at[k];

      for (const box of boxes) own += lap(box, px - M.r, py - M.r, px + M.r, py + M.r + usual) * 0.84;

      if (k === i || k === j) continue;

      const clear = toSegment(px, py, x0, y0, x1, y1) - M.r;

      if (clear < 30) own += (clear < 0 ? 70 : 44) * boxes.length;

      if (toSegment(px, py + M.r + usual / 2, x0, y0, x1, y1) - usual / 2 < 10) own += 44 * boxes.length;
    }

    const made = { own, boxes };
    known.set(key, made);

    return made;
  };

  const under = (b: Box, i: number, j: number) => toSegment((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, at[i][0], at[i][1], at[j][0], at[j][1]) < (b.y1 - b.y0) / 2 + 10;

  const crosses = (i: number, j: number, k: number, l: number): boolean => {
    if (i === k || i === l || j === k || j === l) return false;

    const key = ((i * count + j) * count + k) * count + l;

    if (crossed[key] < 0) crossed[key] = cross(at[i], at[j], at[k], at[l]) ? 1 : 0;

    return crossed[key] === 1;
  };

  return (who, full) => {
    let cost = 0;

    for (let x = 0; x < links.length; x++) {
      const i = who[links[x].i];
      const j = who[links[x].j];
      const one = seat(x, i, j);
      cost += one.own;

      for (let y = 0; y < x; y++) {
        const k = who[links[y].i];
        const l = who[links[y].j];

        if (crosses(i, j, k, l)) cost += 42 * links[x].words.length * links[y].words.length;

        if (!full) continue;

        const other = seat(y, k, l);

        for (const p of one.boxes) {
          if (under(p, k, l)) cost += 17;

          for (const q of other.boxes) cost += lap(p, q.x0 - 14, q.y0 - 14, q.x1 + 14, q.y1 + 14) * 0.25;
        }

        for (const q of other.boxes) if (under(q, i, j)) cost += 17;
      }
    }

    return cost;
  };
}

/** Swaps two people for as long as that makes `cost` less. */
function climb(who: number[], costOf: (who: readonly number[]) => number): number {
  let cost = costOf(who);
  let better = true;

  while (better) {
    better = false;

    for (let i = 0; i < who.length; i++) {
      for (let j = i + 1; j < who.length; j++) {
        [who[i], who[j]] = [who[j], who[i]];
        const swapped = costOf(who);

        if (swapped < cost - 1e-6) {
          cost = swapped;
          better = true;
        } else {
          [who[i], who[j]] = [who[j], who[i]];
        }
      }
    }
  }

  return cost;
}

type Search = {
  quick: boolean;
  /** When to stop, in `Date.now()`. */
  until: number;
  /** Where everybody stands now, those who stand somewhere. */
  was: readonly (Point | null)[];
  /** What it costs to send one of them away from there, for each unit of the way. */
  walk: number;
};

/** What everybody's walk to their new place costs, so that a chart somebody knows stays the one they know. */
const walkCost = ({ was, walk }: Search, at: readonly Point[]): number => was.reduce((sum, from, i) => (from ? sum + Math.hypot(at[i].x - from.x, at[i].y - from.y) * walk : sum), 0);

/** A step of a long search: a page draws a frame between two of them. */
type Breath = undefined;

/** Everybody at the place nearest to where they stood, as far as nobody nearer has it; the others wherever is left. */
function nearest(walks: readonly (readonly number[])[], was: Search["was"]): number[] {
  const who: number[] = walks.map(() => -1);

  const pairs = walks
    .flatMap((row, i) => row.map((walk, place) => ({ i, place, walk: was[i] ? walk : Infinity })))
    .sort((a, b) => (a.walk === b.walk ? 0 : a.walk - b.walk));

  for (const { i, place } of pairs) if (who[i] < 0 && !who.includes(place)) who[i] = place;

  return who;
}

/**
 * First places. For each formation, finds who should stand where by the count above, then draws the likeliest quickly,
 * the cheapest first: the count says which are worth drawing, the drawing says which is best.
 */
function* firstPlaces(work: Chart, M: Measures, chance: () => number, search: Search): Generator<Breath, Try[]> {
  const { quick, until, was, walk } = search;
  const count = work.people.length;
  const links = linksOf(work, M);
  const found: { who: number[]; cost: number; at: Slot[]; which: number }[] = [];

  for (const [which, formation] of FORMATIONS[count - 1].entries()) {
    yield;
    const at = placesOf(formation, work, M);
    const drawing = counter(work, M, links, at);
    const walks = was.map((from) => at.map(([x, y]) => (from ? Math.hypot(x - from.x, y - from.y) * walk : 0)));
    const costOf = (who: readonly number[], full: boolean) => who.reduce((sum, place, i) => sum + walks[i][place], drawing(who, full));
    const mirrors = was.some(Boolean) ? mirrored(formation) : [];
    const here: typeof found = [];
    const tries = quick ? 4 : count < 4 ? 3 : count < 8 ? 9 : 14;

    for (let start = 0; start < tries && (!start || Date.now() < until); start++) {
      const who = start ? work.people.map((_, i) => i) : nearest(walks, was);

      if (start) {
        for (let i = count - 1; i > 0; i--) {
          const j = Math.floor(chance() * (i + 1));
          [who[i], who[j]] = [who[j], who[i]];
        }
      }

      climb(who, (w) => costOf(w, false));
      let best = { who, cost: climb(who, (w) => costOf(w, true)) };

      // The same arrangement in a mirror is as good a picture, and may leave people nearer to where they were.
      for (const to of mirrors) {
        const other = who.map((place) => to[place]);
        const cost = costOf(other, true);

        if (cost < best.cost) best = { who: other, cost };
      }

      if (!here.some((f) => f.who.every((v, i) => v === best.who[i]))) here.push({ ...best, at, which });

      if (count > 9 && start % 4 === 3) yield;
    }

    here.sort((a, b) => a.cost - b.cost);
    found.push(...here.slice(0, 8));
  }

  found.sort((a, b) => a.cost - b.cost);
  const drawn: Try[] = [];

  for (const one of found.slice(0, quick ? 6 : count < 6 ? 8 : count < 10 ? 20 : 12)) {
    if (drawn.length && Date.now() > until) break;

    yield;
    const at = work.people.map((p, i) => heldIn(M, p.id, one.at[one.who[i]][0], one.at[one.who[i]][1]));
    stand(work, at);

    // A name longer than its place has room for: they step aside before anything is drawn.
    work.people.forEach((p, i) => {
      if (standsFree(work, M, p.id)(p)) return;

      at[i] = clearSpot(work, M, p.id, p.x, p.y);
      Object.assign(p, at[i]);
    });

    const { ways, each, cost } = routed(work, M, { effort: 0, chance, rough: true });
    drawn.push({ at, home: at, ways, each, cost: cost + one.which * 5 + walkCost(search, at) });
  }

  return drawn.sort((a, b) => a.cost - b.cost);
}

const tiesOf = (chart: Chart, ids: readonly string[]): Set<string> => new Set(chart.ties.flatMap((t) => (ids.includes(t.a) || ids.includes(t.b) ? [t.id] : [])));

/**
 * Better places, a step at a time: whoever has the most trouble around them changes places with somebody or steps out of
 * the way, their own arrows find new ways, and it's kept when the whole picture is better for it. A step away from home
 * costs a little, so the chart keeps the shape it was given.
 */
function improved(work: Chart, M: Measures, from: Try, chance: () => number, steps: number, search: Search): Try {
  const { people, ties } = work;
  const count = people.length;
  const strain = (at: readonly Point[], home: readonly Point[]) => at.reduce((sum, p, i) => sum + Math.hypot(p.x - home[i].x, p.y - home[i].y) * 0.09, walkCost(search, home));
  let best = from;

  for (let i = 0; i < steps && Date.now() < search.until; i++) {
    const trouble = people.map((p) => 6 + ties.reduce((sum, t, e) => sum + (t.a === p.id || t.b === p.id ? best.each[e] : 0), 0));
    let pick = chance() * trouble.reduce((a, b) => a + b, 0);
    let who = 0;

    while (who < count - 1 && (pick -= trouble[who]) > 0) who++;

    const at = best.at.slice();
    const home = best.home.slice();
    const moved = [who];

    if (count > 3 && chance() < 0.5) {
      const other = (who + 1 + Math.floor(chance() * (count - 1))) % count;
      [home[who], home[other]] = [home[other], home[who]];
      moved.push(other);

      for (const k of moved) at[k] = heldIn(M, people[k].id, home[k].x, home[k].y);
    } else {
      const turn = chance() * Math.PI * 2;
      const far = 34 + chance() * chance() * 190;
      at[who] = heldIn(M, people[who].id, at[who].x + Math.cos(turn) * far, at[who].y + Math.sin(turn) * far);
    }

    stand(work, at);

    if (!moved.every((k) => standsFree(work, M, people[k].id)(at[k]))) continue;

    const only = tiesOf(
      work,
      moved.map((k) => people[k].id),
    );

    let next = routed(work, M, { effort: 0, chance, rough: true, from: best.ways, only });
    const away = strain(at, home);

    // Two who changed places can suit everybody once the others' arrows have moved over too.
    if (moved.length > 1 && next.cost + away < best.cost * 1.25 + 60) next = routed(work, M, { effort: 0, chance, rough: true, from: next.ways });

    if (next.cost + away < best.cost - 0.5) best = { at, home, ways: next.ways, each: next.each, cost: next.cost + away };
  }

  stand(work, best.at);

  return best;
}

/** A chart laid out: where everybody stands, how every arrow goes, and all that measured. */
export type Arranged = { people: readonly Person[]; ways: Ways; M: Measures; /** How much smaller than usual the arrows' words are, to keep them apart. */ shrink: number };

/** A chart's words get smaller in these steps, until nothing lies on anything. */
const SHRINKS = [1, 0.93, 0.87, 0.81];

type Fitted = Omit<Arranged, "people"> & { cost: number; bad: number };

type Fitting = { from: Ways | null; effort: number; steady?: boolean; /** Past this, in `Date.now()`, it looks less hard. */ until?: number };

/** The arrows' ways, with their words a little smaller when they can't be kept apart at full size. */
function* fitting(chart: Chart, hand: Hand, { from, effort, steady = false, until = Infinity }: Fitting): Generator<Breath, Fitted> {
  let best: Fitted | null = null;
  let ways = from;

  for (const shrink of SHRINKS) {
    if (best) yield;

    const M = measured(chart, hand, shrink);
    const next = routed(chart, M, { from: ways, effort: Date.now() > until ? effort / 3 : effort, steady });
    const bad = faultsIn(sceneOf(chart, M, next.ways)).hard.length;

    if (!best || bad < best.bad) best = { M, ways: next.ways, cost: next.cost, bad, shrink };

    if (!bad) break;

    ways = next.ways;
  }

  return best!;
}

/**
 * One go at it. Several beginnings are each made a little better, the worse ones are let go, and the rest get longer: so
 * the time goes to the ones that are worth it.
 */
function* oneGo(work: Chart, hand: Hand, chance: () => number, effort: number, search: Search): Generator<Breath, Arranged & { score: number }> {
  const M = measured(work, hand);
  const count = work.people.length;
  const arrows = work.ties.length;
  let round = yield* firstPlaces(work, M, chance, search);

  if (arrows > 1) {
    // How many beginnings, and how many steps each: for a chart of eight, 12 for 24, the best 5 for 48 more, the best 2 for 120.
    const plan = search.quick ? [[4, 14]] : count < 4 ? [[4, 16], [2, 30]] : count < 6 ? [[8, 22], [3, 40], [1, 60]] : count < 10 ? [[12, 24], [5, 48], [2, 120]] : [[7, 30], [3, 60], [1, 120]];

    for (const [most, steps] of plan) {
      const next: Try[] = [];

      for (const start of round.slice(0, most)) {
        yield;
        next.push(improved(work, M, start, chance, Math.ceil(steps * effort), search));
      }

      round = next.sort((a, b) => a.cost - b.cost);

      if (round[0].cost - walkCost(search, round[0].home) < 5 * arrows || Date.now() > search.until) break;
    }

    yield;
  }

  // The best two drawn with care: the last of the words' troubles are settled here.
  let best: (Arranged & { score: number }) | null = null;

  for (const one of round.slice(0, search.quick ? 1 : 2)) {
    stand(work, one.at);
    const { cost, bad, ...laid } = yield* fitting(work, hand, { from: one.ways, effort, until: search.until + 600 });
    const score = cost + bad * 4000 + (1 - laid.shrink) * 2400;

    if (!best || score < best.score) best = { ...laid, people: copyOf(work).people, score };

    if (Date.now() > search.until + 600) break;

    yield;
  }

  return best!;
}

/**
 * What a walk costs when "Tidy up" was asked for: right across the picture and back, about what two crossing arrows do.
 * And when it's only that somebody came or went: then hardly anybody moves who doesn't have to.
 */
const TIDIED = 0.02;
const CHANGED = 0.08;

export type Tidying = {
  effort?: number;
  /** How long to look, in milliseconds. A bigger chart gets longer by itself. */
  budget?: number;
  quick?: boolean;
};

/**
 * "Tidy up": goes at it until the time is up or there's next to nothing left to better, and keeps the best. Each `next()`
 * is a tenth of a second or so of work, for a page to breathe between. Chance comes from the chart, so the same chart
 * starts the same way everywhere.
 */
export function* arranging(chart: Chart, hand: Hand, { effort = 1, budget = chart.people.length < 6 ? 700 : chart.people.length < 10 ? 3000 : 3600, quick = false }: Tidying = {}): Generator<Breath, Arranged> {
  const work = copyOf(chart);
  const until = Date.now() + budget;
  const was = chart.people.map(({ x, y }) => (x === NOWHERE.x && y === NOWHERE.y ? null : { x, y }));
  let best: (Arranged & { score: number }) | null = null;

  for (let go = 0; go < 6; go++) {
    const began = Date.now();
    const laid = yield* oneGo(work, hand, dice(`${seedOf(chart)}#${go}`), effort, { quick, until, was, walk: quick ? CHANGED : TIDIED });

    if (!best || laid.score < best.score) best = laid;

    if (quick || chart.ties.length < 2 || best.score < 9 * chart.ties.length || Date.now() * 2 - began > until) break;
  }

  const { score: _, ...laid } = best!;

  return laid;
}

/** Everything a long search finds, in one go. */
function atOnce<Found>(steps: Generator<Breath, Found>): Found {
  for (;;) {
    const step = steps.next();

    if (step.done) return step.value;
  }
}

/** "Tidy up" in one go, for a chart small enough or a page nobody is waiting on. */
export const tidied = (chart: Chart, hand: Hand, how?: Tidying): Arranged => atOnce(arranging(chart, hand, how));

/** A chart exactly as it was left, or null when something would lie on something else: another phone has other letters. */
export function kept(chart: Chart, hand: Hand, ways: Ways): Arranged | null {
  if (!chart.ties.every((t) => ways[t.id])) return null;

  for (const shrink of SHRINKS) {
    const M = measured(chart, hand, shrink);

    if (!faultsIn(sceneOf(chart, M, ways)).hard.length) return { people: chart.people, ways, M, shrink };
  }

  return null;
}

/** Everybody where they are, and their arrows as near as can be to how they went (`from`). */
export function arranged(chart: Chart, hand: Hand, from: Ways | null = null, effort = 1): Arranged {
  const work = copyOf(chart);
  const M = measured(work, hand);

  for (const p of work.people) Object.assign(p, heldIn(M, p.id, p.x, p.y));

  const { ways, M: sizes, shrink } = atOnce(fitting(work, hand, { from, effort: effort * 0.35, steady: true }));

  return { people: work.people, ways, M: sizes, shrink };
}
