/** A chart as numbers, ready to draw: every face, name, line and pill where it goes. And what's wrong with one. */
import { along, covered, crossing, intoFace, nodeAt, pathBetween, shared, toBox, toPath, wordsAt, type Box, type Node, type Path } from "./geometry";
import { TALL, WIDE, type Chart, type Person, type Tie, type Ways } from "./model";
import type { Measures, WordsBlock } from "./sizes";

/** `pop`: how big a face is against its own size, while it arrives. */
export type SceneNode = Node & { person: Person; pop: number };

/** An arrow's words where they sit. `thread`: the short line that ties them to their arrow when they stand beside it. */
export type Label = WordsBlock & Box & { x: number; y: number; thread: readonly [number, number, number, number] | null };

/** `grown`: how much of an arrow is drawn yet, from 0 to 1. */
export type SceneTie = { id: string; tie: Tie; a: SceneNode; b: SceneNode; path: Path; grown: number; label: Label };

export type Scene = { M: Measures; nodes: SceneNode[]; ties: SceneTie[] };

/** Where things are at one moment of an animation, when that isn't where the chart has them. */
export type Moment = {
  places?: Readonly<Record<string, { x: number; y: number; pop: number }>>;
  grown?: Readonly<Record<string, number>>;
};

/** Beside their line, words hang on it by a short thread at the nearest place, as near its middle as may be. */
function threadTo(path: Path, box: Box): Label["thread"] {
  let nearest = Infinity;
  let thread: Label["thread"] = null;

  for (let i = 2; i < path.count - 2; i++) {
    const x = Math.max(box.x0 + 16, Math.min(box.x1 - 16, path.xs[i]));
    const y = Math.max(box.y0 + 16, Math.min(box.y1 - 16, path.ys[i]));
    const far = Math.hypot(path.xs[i] - x, path.ys[i] - y) + Math.abs(i / path.count - 0.5) * 6;

    if (far >= nearest) continue;

    nearest = far;
    thread = [path.xs[i], path.ys[i], x, y];
  }

  return thread;
}

export function sceneOf(chart: Chart, M: Measures, ways: Ways, { places = {}, grown = {} }: Moment = {}): Scene {
  const nodes = chart.people.map((person): SceneNode => {
    const now = places[person.id] ?? { x: person.x, y: person.y, pop: 1 };

    return { ...nodeAt(person.id, M, now.x, now.y), person, pop: now.pop };
  });

  const byId = new Map(nodes.map((node) => [node.id, node]));

  const ties = chart.ties.flatMap((tie): SceneTie[] => {
    const [a, b] = [byId.get(tie.a), byId.get(tie.b)];
    const way = ways[tie.id];

    if (!a || !b || !way) return [];

    const path = pathBetween(a, b, way.bow, 64);
    const blocks = M.words[tie.id];
    const block = blocks[Math.min(way.rows, blocks.length - 1)];
    const { x, y } = wordsAt(path, way.at, way.side, block.w, block.h);
    const box = { x0: x - block.w / 2, y0: y - block.h / 2, x1: x + block.w / 2, y1: y + block.h / 2 };

    return [{ id: tie.id, tie, a, b, path, grown: grown[tie.id] ?? 1, label: { ...block, ...box, x, y, thread: way.side ? threadTo(path, box) : null } }];
  });

  return { M, nodes, ties };
}

export type Faults = {
  /** What nobody could read or follow: words on a face, a name, a head or other words, or anything off the edge. */
  hard: string[];
  /** Lines that run under somebody else's words, that cross, and that run behind a face or a name. */
  under: number;
  crossed: number;
  through: number;
  /** Words standing beside their line that could be taken for another's. */
  stray: number;
};

/** What's wrong with a picture: for "Tidy up" to try again, and for a test to fail on. */
export function faultsIn({ M, nodes, ties }: Scene): Faults {
  const faults: Faults = { hard: [], under: 0, crossed: 0, through: 0, stray: 0 };
  const say = (t: SceneTie) => `${t.a.person.name} > ${t.b.person.name} (${t.label.lines.join(" ")})`;

  /** How near a line comes to a box, by its points. */
  const gap = (box: Box, path: Path): number => {
    let near = Infinity;

    for (let k = 0; k < path.count; k++) near = Math.min(near, toBox(path.xs[k], path.ys[k], box));

    return near;
  };

  ties.forEach((t, i) => {
    const box = t.label;

    if (box.thread) {
      const own = gap(box, t.path);

      if (own > 24 || ties.some((o) => o !== t && gap(box, o.path) < own + 4)) faults.stray++;
    }

    for (const node of nodes) {
      if (intoFace(box, node, 2) > 0) faults.hard.push(`words on a face: ${say(t)} on ${node.person.name}`);

      if (shared(box, node.at.x0, node.at.y0 + 4, node.at.x1, node.at.y1) > 0) faults.hard.push(`words on a name: ${say(t)} on ${node.person.name}`);

      if (node === t.a || node === t.b) continue;

      if (toPath(node.x, node.y, t.path) < node.r - 1 || covered(t.path, node.at.x0, node.at.y0 + 4, node.at.x1, node.at.y1) > 0) faults.through++;
    }

    if (box.x0 < 38 || box.x1 > WIDE - 38 || box.y0 < M.title.bottom - 4 || box.y1 > TALL - 74) faults.hard.push(`words off the edge: ${say(t)}`);

    if (toBox(...headOf(t.path, 22), box) === 0) faults.hard.push(`words on their own arrow's head: ${say(t)}`);

    ties.forEach((o, j) => {
      if (i === j) return;

      if (covered(o.path, box.x0, box.y0, box.x1, box.y1) > 0) faults.under++;

      if (toBox(...headOf(o.path, 18), box) === 0) faults.hard.push(`words on another arrow's head: ${say(t)} on ${say(o)}`);

      if (j > i) return;

      if (shared(box, o.label.x0, o.label.y0, o.label.x1, o.label.y1) > 0) faults.hard.push(`words on words: ${say(t)} on ${say(o)}`);

      if (crossing(t.path, o.path) > 0) faults.crossed++;
    });
  });

  nodes.forEach((n, i) => {
    if (n.at.x0 < 30 || n.at.x1 > WIDE - 30 || n.at.y1 > TALL - 60 || n.x - n.r < 20 || n.x + n.r > WIDE - 20 || n.y - n.r < M.title.bottom - 6) faults.hard.push(`off the edge: ${n.person.name}`);

    for (const o of nodes.slice(0, i)) {
      if (Math.hypot(n.x - o.x, n.y - o.y) < n.r + o.r) faults.hard.push(`face on face: ${n.person.name}, ${o.person.name}`);

      if (shared(n.at, o.at.x0, o.at.y0, o.at.x1, o.at.y1) > 0) faults.hard.push(`name on name: ${n.person.name}, ${o.person.name}`);

      if (intoFace(n.at, o, 0) > 0) faults.hard.push(`name on a face: ${n.person.name} on ${o.person.name}`);

      if (intoFace(o.at, n, 0) > 0) faults.hard.push(`name on a face: ${o.person.name} on ${n.person.name}`);
    }
  });

  return faults;
}

const headOf = (path: Path, back: number): [number, number] => {
  const place = along(path, path.length - back);

  return [place.x, place.y];
};
