/**
 * Where the face is in a portrait, for the square every list, chat and message shows of it (lib/head-square.ts).
 *
 * It's pico, Nenad Markuš's detector (https://github.com/nenadmarkus/pico, MIT): a few hundred small trees, each asking
 * whether one point is darker than another. They're in assets/face-finder. Nothing is sent anywhere and no model is asked.
 * The trees learned from photographs and know most drawn faces too; of a mask, a profile or some anime faces they aren't
 * sure, and then there's no face here.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pixels } from "./head-square";

/** A face's middle, and how far across it is from the brows to the chin. All three in widths of the picture. */
export type Face = { x: number; y: number; size: number };

const FILE = join("assets", "face-finder", "facefinder");

/** The smallest and the largest face looked for, in widths of the picture. */
const SMALLEST = 0.1;
const LARGEST = 0.8;

/** The part of a portrait its face's middle is in: across, in widths, and down, in heights. */
const ACROSS = [0.25, 0.8] as const;
const DOWN = 0.62;

/** From one place looked at to the next, in faces; and from one size to the next. */
const STEP = 0.07;
const LARGER = 1.07;

/** Two places this much over each other (0 to 1) are the same face. */
const SAME_FACE = 0.2;

/** How sure all the places on a face have to be together. */
const SURE = 4;

/** `tests`: four numbers for each node, where its two points are, down then across, in 256ths of the face. `floors`: where a tree stops the search. */
type Trees = { deep: number; many: number; tests: Int8Array; leaves: Float32Array; floors: Float32Array };

type Place = Face & { sure: number };

/** The file's layout: eight bytes of its history, how deep a tree is, how many there are, then each one's tests, leaves and floor. */
function treesIn(file: Buffer): Trees {
  const deep = file.readInt32LE(8);
  const many = file.readInt32LE(12);
  const each = 2 ** deep;
  const trees: Trees = { deep, many, tests: new Int8Array(many * each * 4), leaves: new Float32Array(many * each), floors: new Float32Array(many) };
  let at = 16;

  for (let tree = 0; tree < many; tree++) {
    // A tree's nodes are numbered from one, so its first four numbers stay empty.
    for (let i = 4; i < each * 4; i++) trees.tests[tree * each * 4 + i] = file.readInt8(at++);

    for (let i = 0; i < each; i++, at += 4) trees.leaves[tree * each + i] = file.readFloatLE(at);

    trees.floors[tree] = file.readFloatLE(at);
    at += 4;
  }

  return trees;
}

async function readTrees(): Promise<Trees | null> {
  try {
    return treesIn(await readFile(join(process.cwd(), FILE)));
  } catch (err) {
    console.error("[face-finder] no trees:", err instanceof Error ? err.message : "unknown");

    return null;
  }
}

let reading: Promise<Trees | null> | null = null;

/** The trees, read once. Without their file every portrait is one without a face, and the head is looked for by its outline. */
const theTrees = (): Promise<Trees | null> => (reading ??= readTrees());

/** How bright each point is, 0 to 255. */
function lightOf({ data, width, height }: Pixels): Uint8Array {
  const light = new Uint8Array(width * height);

  for (let i = 0; i < light.length; i++) light[i] = (data[i * 3] * 77 + data[i * 3 + 1] * 150 + data[i * 3 + 2] * 29) >> 8;

  return light;
}

/** How sure the trees are of a face `size` points across with its middle here. Zero as soon as one of them says no. */
function sureOf({ deep, many, tests, leaves, floors }: Trees, light: Uint8Array, width: number, x: number, y: number, size: number): number {
  const each = 1 << deep;
  const point = (test: number) => light[((256 * y + tests[test] * size) >> 8) * width + ((256 * x + tests[test + 1] * size) >> 8)];
  let sure = 0;

  for (let tree = 0; tree < many; tree++) {
    let node = 1;

    for (let level = 0; level < deep; level++) {
      const test = (tree * each + node) * 4;

      node = 2 * node + (point(test) <= point(test + 2) ? 1 : 0);
    }

    sure += leaves[tree * each + node - each];

    if (sure <= floors[tree]) return 0;
  }

  return sure - floors[many - 1];
}

/** How much of two faces is over each other, 0 to 1. */
function over(a: Face, b: Face): number {
  const along = (p: number, q: number) => Math.max(0, Math.min(p + a.size / 2, q + b.size / 2) - Math.max(p - a.size / 2, q - b.size / 2));
  const shared = along(a.x, b.x) * along(a.y, b.y);

  return shared / (a.size ** 2 + b.size ** 2 - shared);
}

/** The places gathered into faces, and the surest of those: the middle of all its places. */
function surest(places: readonly Place[]): Place | null {
  let best: Place | null = null;
  let left = [...places].sort((a, b) => b.sure - a.sure);

  while (left.length) {
    const [first] = left;
    const same = left.filter((p) => over(first, p) > SAME_FACE);
    const mean = (of: (p: Place) => number) => same.reduce((sum, p) => sum + of(p), 0) / same.length;
    const face = { x: mean((p) => p.x), y: mean((p) => p.y), size: mean((p) => p.size), sure: same.reduce((sum, p) => sum + p.sure, 0) };

    if (!best || face.sure > best.sure) best = face;

    left = left.filter((p) => !same.includes(p));
  }

  return best;
}

/** The face in a small copy of a portrait, or null when there is none it's sure of. */
export async function faceIn(look: Pixels): Promise<Face | null> {
  const trees = await theTrees();

  if (!trees) return null;

  const { width, height } = look;
  const light = lightOf(look);
  const places: Place[] = [];

  for (let size = width * SMALLEST; size <= width * LARGEST; size *= LARGER) {
    const step = Math.max(1, Math.floor(size * STEP));
    // A face is inside the picture, all of it: the trees look at points up to half its size away.
    const edge = Math.floor(size / 2 + 1);

    for (let y = edge; y <= Math.min(height - edge, height * DOWN); y += step) {
      for (let x = Math.max(edge, Math.floor(width * ACROSS[0])); x <= Math.min(width - edge, width * ACROSS[1]); x += step) {
        const sure = sureOf(trees, light, width, x, y, size);

        if (sure > 0) places.push({ x, y, size, sure });
      }
    }
  }

  const face = surest(places);

  return face && face.sure > SURE ? { x: face.x / width, y: face.y / width, size: face.size / width } : null;
}
