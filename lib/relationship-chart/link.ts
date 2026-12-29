/**
 * A chart as the part of its address after the `#`, which never reaches a server: its plain list (./list.ts) with `;`
 * between the lines and `_` for a space, then `&t=` its title. That much can be written by hand, or by an assistant:
 *
 *   /tools/relationship-chart#Mira->Rafe:_loves;Mira<->Dex:_rivals&t=My_cast
 *
 * A link copied from the page also says where everybody stands (`&at=`), whose colour is whose when that isn't the order
 * they're in (`&c=`), and how each arrow goes (`&w=`), so it opens on the same picture. It names the kinds by their ids,
 * and leaves a kind's own words out: whoever opens it reads those in their language.
 */
import { HUES } from "./kinds";
import { fromList, namesAlone, nameFrom, wordsFrom, type Problem, type Reader } from "./list";
import { LIMIT, TALL, WIDE, type Chart, type Tie, type Way, type Ways } from "./model";
import { soundsLike } from "./sounds";
import { cutShort } from "./text";

/** Longer than any chart's link can be. */
const LONGEST = 20_000;

/** Nothing a chat app ends a link at: no quotes, brackets or arrows as they are. A real `_` is spelled out. */
const escaped = (text: string): string =>
  encodeURIComponent(text)
    .replace(/[!'()*~_]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "_")
    .replace(/%3A/g, ":")
    .replace(/%2C/g, ",");

function lineFor(chart: Pick<Chart, "people">, tie: Tie): string {
  const name = (id: string) => nameFrom(chart.people.find((p) => p.id === id)!.name);
  const tag = soundsLike(tie.words, "en") === tie.kind ? "" : `[${tie.kind}]`;
  const said = [tag, tie.words].filter(Boolean).join(" ");

  return `${name(tie.a)}${tie.both ? "<->" : "->"}${name(tie.b)}${said ? `:${said}` : ""}`;
}

const SIDES = [0, 1, -1];

const wayFor = ({ bow, at, side, rows }: Way): string => [Math.round(bow), Math.round(at * 100), SIDES.indexOf(side), rows].join(".");

export function toLink(chart: Chart, ways: Ways): string {
  const lines = [...namesAlone(chart), ...chart.ties.map((tie) => lineFor(chart, tie))];
  const hues = chart.people.map((p) => p.hue);
  const usual = hues.every((hue, i) => hue === i % HUES.length);

  const parts = [
    lines.map(escaped).join(";"),
    chart.title && `t=${escaped(chart.title)}`,
    !usual && `c=${hues.join(",")}`,
    chart.ties.length > 0 && `w=${chart.ties.map((t) => wayFor(ways[t.id])).join(",")}`,
    `at=${chart.people.map((p) => `${Math.round((p.x / WIDE) * 1000)}.${Math.round((p.y / TALL) * 1000)}`).join(",")}`,
  ];

  return `#${parts.filter(Boolean).join("&")}`;
}

/** A part of a link as it was typed. Hand-written ones may have plain spaces, `+` or `%20`; then a `_` is a `_`. */
function unescaped(part: string): string {
  const spaced = /%20| /.test(part) ? part : part.replace(/[_+]/g, " ");

  try {
    return decodeURIComponent(spaced);
  } catch {
    return spaced;
  }
}

/** `count` groups of whole numbers, each in its range, or null when that isn't what a part holds. */
function numbersIn(part: string | undefined, count: number, ranges: readonly (readonly [number, number])[]): number[][] | null {
  const groups = part?.split(",").map((group) => group.split(".").map(Number)) ?? [];
  const sound = groups.length === count && groups.every((group) => group.length === ranges.length && group.every((n, i) => Number.isInteger(n) && n >= ranges[i][0] && n <= ranges[i][1]));

  return sound ? groups : null;
}

/** `ways`: how the arrows went for whoever copied the link, or null when it was written by hand. */
export type Linked = { chart: Chart; ways: Ways | null; problems: Problem[] };

/** The chart in a link, or null when there's nobody in it. */
export function fromLink(hash: string, reader: Reader): Linked | null {
  const raw = hash.replace(/^#/, "");

  if (!raw || raw.length > LONGEST) return null;

  const [lines, ...rest] = raw.split(/&(?=(?:t|c|w|at)=)/);
  const parts = new Map(rest.map((part) => [part.slice(0, part.indexOf("=")), part.slice(part.indexOf("=") + 1)]));
  const { people, ties, problems } = fromList(lines.split(";").map(unescaped).join("\n"), reader);

  if (!people.length) return null;

  const places = numbersIn(parts.get("at"), people.length, [
    [0, 1000],
    [0, 1000],
  ]);

  const hues = numbersIn(parts.get("c"), people.length, [[0, HUES.length - 1]]);

  const bends = numbersIn(parts.get("w"), ties.length, [
    [-1000, 1000],
    [0, 100],
    [0, 2],
    [0, 2],
  ]);

  return {
    chart: {
      title: cutShort(wordsFrom(unescaped(parts.get("t") ?? "")), LIMIT.title),
      people: people.map((p, i) => ({ ...p, hue: hues ? hues[i][0] : p.hue, x: places ? (places[i][0] / 1000) * WIDE : p.x, y: places ? (places[i][1] / 1000) * TALL : p.y })),
      ties,
      hand: places !== null,
    },
    ways: places && bends ? Object.fromEntries(ties.map((t, i) => [t.id, { bow: bends[i][0], at: bends[i][1] / 100, side: SIDES[bends[i][2]], rows: bends[i][3] }])) : null,
    problems,
  };
}
