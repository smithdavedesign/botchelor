/**
 * The kinds of feeling a chart knows, and how each is told from the others: a colour, a line and a small sign, so none
 * is told by its colour alone. `words` is what an arrow says until somebody types their own, `both` the same for a line
 * with a head at each end. `mutual` kinds start out going both ways.
 */
import { clientMsg } from "../i18n/translate";

export const KINDS = ["love", "crush", "friends", "trust", "family", "rivals", "hate", "ex", "secret", "own"] as const;

export type Kind = (typeof KINDS)[number];

export const isKind = (id: string): id is Kind => KINDS.some((kind) => kind === id);

/** How a kind's line is drawn: its width, and what else sets it apart. */
type Line = {
  width: number;
  /** Lengths of line and gap. A line of 0.1 with round ends is a dot. */
  dash?: readonly number[];
  /** How far it swings to each side: a zigzag. */
  zig?: number;
  /** The width of the gap down its middle: two lines. */
  double?: number;
  /** The size of the crosses along it. */
  barbs?: number;
};

type KindOf = {
  name: string;
  words: string;
  both: string;
  mutual?: true;
  line: Line;
  /** Its colour on the light picture and on the night one. */
  light: string;
  night: string;
};

export const KIND: Readonly<Record<Kind, KindOf>> = {
  love: { name: clientMsg("Love"), words: clientMsg("loves"), both: clientMsg("in love"), line: { width: 11 }, light: "#db2560", night: "#ff6491" },
  crush: {
    name: clientMsg("Crush"),
    words: clientMsg("has a crush on"),
    both: clientMsg("crushing on each other"),
    line: { width: 9, dash: [23, 19] },
    light: "#cf4b9d",
    night: "#ff9ed2",
  },
  friends: { name: clientMsg("Friends"), words: clientMsg("a friend"), both: clientMsg("friends"), mutual: true, line: { width: 8 }, light: "#2a74d6", night: "#6db0ff" },
  trust: { name: clientMsg("Trust"), words: clientMsg("trusts"), both: clientMsg("trust each other"), line: { width: 8, dash: [56, 18] }, light: "#0f8a68", night: "#45d9a8" },
  family: { name: clientMsg("Family"), words: clientMsg("like family"), both: clientMsg("family"), mutual: true, line: { width: 17, double: 6 }, light: "#b86a08", night: "#ffbe5c" },
  rivals: { name: clientMsg("Rivals"), words: clientMsg("a rival"), both: clientMsg("rivals"), mutual: true, line: { width: 8, zig: 9 }, light: "#7c3fe0", night: "#b796ff" },
  hate: { name: clientMsg("Hate"), words: clientMsg("can't stand"), both: clientMsg("can't stand each other"), line: { width: 9, barbs: 13 }, light: "#a3261b", night: "#ff8066" },
  ex: { name: clientMsg("Ex"), words: clientMsg("an ex"), both: clientMsg("exes"), mutual: true, line: { width: 11, dash: [0.1, 22] }, light: "#877889", night: "#b3a3bd" },
  secret: {
    name: clientMsg("Secret"),
    words: clientMsg("keeps a secret from"),
    both: clientMsg("share a secret"),
    line: { width: 8, dash: [21, 17, 0.1, 17] },
    light: "#474c9f",
    night: "#9ea8ff",
  },
  // An arrow with nothing said on it yet: an ellipsis, in every language.
  own: { name: clientMsg("Own words"), words: "…", both: "…", line: { width: 7 }, light: "#5f4d64", night: "#d5c3dd" },
};

const HEART = "M12 20.9 10.6 19.6C5.7 15.2 2.8 12.6 2.8 9.2 2.8 6.4 5 4.2 7.8 4.2c1.6 0 3.2.8 4.2 2 1-1.2 2.6-2 4.2-2 2.8 0 5 2.2 5 5 0 3.4-2.9 6-7.8 10.4L12 20.9Z";

/** A stroke of a sign on a 24 × 24 grid: drawn this thick, or filled when it has no width; `ground` in the colour behind it. */
export type Stroke = { d: string; width?: number; ground?: true };

/** Each kind's sign. Drawn by us rather than an emoji, so it's the same on every phone and in the saved picture. */
export const SIGN: Readonly<Record<Kind, readonly Stroke[]>> = {
  love: [{ d: HEART }],
  crush: [{ d: HEART, width: 2.7 }],
  friends: [
    { d: "M8.2 8.9v.2M15.8 8.9v.2", width: 3.8 },
    { d: "M6.4 13.6c1 3 3.1 4.7 5.6 4.7s4.6-1.7 5.6-4.7", width: 2.7 },
  ],
  trust: [{ d: "M4.6 12.9 9.7 18 19.4 7", width: 3.5 }],
  family: [{ d: "M3 12 12 4.3 21 12M5.9 10.3V19.6H18.1V10.3", width: 2.9 }],
  rivals: [{ d: "M13.8 2.4 4.9 13.7h5.8L9.7 21.6 19.1 10.1h-6.2l.9-7.7Z" }],
  hate: [{ d: "M6 6 18 18M18 6 6 18", width: 3.7 }],
  ex: [{ d: HEART }, { d: "M12.4 5.4 9.9 10.2 13.9 12.7 11.4 18.6", width: 2.5, ground: true }],
  secret: [
    { d: "M7.2 10.7h9.6a1.7 1.7 0 0 1 1.7 1.7v6a1.7 1.7 0 0 1-1.7 1.7H7.2a1.7 1.7 0 0 1-1.7-1.7v-6a1.7 1.7 0 0 1 1.7-1.7Z" },
    { d: "M8.3 10.7V7.9a3.7 3.7 0 0 1 7.4 0v2.8", width: 2.7 },
  ],
  own: [{ d: "M5 19.2 6 15.2 15.8 5.4a1.9 1.9 0 0 1 2.8 2.8L8.9 18.1 5 19.2Z", width: 2.3 }],
};

/**
 * The colours an initial sits on, first to twelfth: its light corner, its deep one and the bloom between. None is an
 * arrow's own colour: these say who, those say how.
 */
export const HUES: readonly (readonly [string, string, string])[] = [
  ["#ff8fb0", "#d63a6d", "#ffe0ea"],
  ["#a893ff", "#6635c8", "#e6deff"],
  ["#ffc874", "#e27a2c", "#fff0d2"],
  ["#74d8c6", "#1c8489", "#d9f7f0"],
  ["#8cbcff", "#345fc6", "#e0edff"],
  ["#e09be6", "#8f3598", "#f9e2fb"],
  ["#ffa78f", "#cf4a3b", "#ffe5de"],
  ["#b9d480", "#5f8c3a", "#eff8d8"],
  ["#9c94c6", "#473d7c", "#e3e0f3"],
  ["#f0d67c", "#b4862a", "#fdf5d6"],
  ["#86d3ee", "#2a80a9", "#dff5fd"],
  ["#e9abbd", "#9f4a69", "#fbe6ec"],
];
