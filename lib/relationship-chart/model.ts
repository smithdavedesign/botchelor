/**
 * A relationship chart (app/tools/relationship-chart): up to twelve characters, and how each of them feels about the
 * others. Feelings go one way: what Mira feels about Rafe and what Rafe feels about Mira are two arrows, unless
 * somebody says they're the same.
 *
 * Positions are in the picture's own units, 1600 across and 2000 down; a phone shows it at about a quarter. Everything
 * in this folder is pure: the page and the tests hand it what it needs (`Hand`), and only draw.ts touches a canvas.
 */
import type { Kind } from "./kinds";

/** The picture's size, and the units everything is placed in. */
export const WIDE = 1600;
export const TALL = 2000;

/**
 * The most a chart holds, and how long its names, an arrow's words and its title may be, in letters as people see them.
 * Past forty arrows no two sets of words stay apart.
 */
export const LIMIT = { people: 12, ties: 40, name: 40, words: 28, title: 48 } as const;

export type Point = { x: number; y: number };

/** Where somebody is until the chart is laid out (./places.ts): in the middle, on top of everybody else who has no place yet. */
export const NOWHERE: Point = { x: WIDE / 2, y: TALL / 2 };

/** `hue` picks the colour their initial sits on. `own`: somebody named them, so they aren't the example's stand-in. */
export type Person = { id: string; name: string; hue: number; own: boolean; x: number; y: number };

/**
 * What `a` feels about `b`, or both about each other. No `words` means the kind's own, in whatever language the chart is
 * read. `own`: somebody chose it. `auto`: it goes both ways because its kind usually does, and nobody has said so yet.
 */
export type Tie = { id: string; a: string; b: string; kind: Kind; words: string; both: boolean; own: boolean; auto?: boolean };

/** `hand`: somebody has moved a face, so only "Tidy up" may move them all again. */
export type Chart = { title: string; people: readonly Person[]; ties: readonly Tie[]; hand: boolean };

/**
 * The way an arrow goes. `bow`: how far it curves, to its own left. Its words sit `at` this much of the way along it,
 * on the line (`side` 0) or beside it, in `rows` + 1 lines.
 */
export type Way = { bow: number; at: number; side: number; rows: number };

/** Every arrow's way, by its feeling's id. */
export type Ways = Readonly<Record<string, Way>>;

/** What measuring and wording need from wherever the chart is drawn. */
export type Hand = {
  /** How wide a text is in a CSS font. */
  width: (text: string, font: string) => number;
  /** The font families for names and for words, as CSS lists them. */
  display: string;
  body: string;
  /** What an arrow says: somebody's own words, or its kind's in the reader's language. */
  says: (tie: Pick<Tie, "kind" | "words" | "both">) => string;
};

/** A pseudo-random sequence made from a text, so the same chart is laid out the same way on every device. */
export function dice(seed: string): () => number {
  let hash = 2166136261 >>> 0;

  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);

  let state = hash >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The feeling between two people as `a` has it: their own arrow, or the one that goes both ways. */
export const feelingOf = (chart: Pick<Chart, "ties">, a: string, b: string): Tie | undefined =>
  chart.ties.find((t) => (t.a === a && t.b === b) || (t.both && t.a === b && t.b === a));

/** An arrow of the other's own, coming back. */
export const answerTo = (chart: Pick<Chart, "ties">, a: string, b: string): Tie | undefined => chart.ties.find((t) => !t.both && t.a === b && t.b === a);
