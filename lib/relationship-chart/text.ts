/** Letters, and how a name or an arrow's words break into lines, in any of the site's languages. */
import { phraseStarts } from "./japanese";
import type { Hand } from "./model";

type Ruler = Hand["width"];

const clusters = "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** The letters as people see them: an emoji with its skin tone is one, and so is a letter with its accent. */
export const letters = (text: string): string[] => (clusters ? Array.from(clusters.segment(text), (one) => one.segment) : Array.from(text));

/** At most `max` letters of a text. */
export function cutTo(text: string, max: number): string {
  const all = letters(text);

  return all.length > max ? all.slice(0, max).join("").trimEnd() : text;
}

/** At most `max` letters of a text, and no half word at its end where that costs little. */
export function cutShort(text: string, max: number): string {
  const cut = cutTo(text, max);

  if (cut === text || /^\s/.test(text.slice(cut.length))) return cut;

  const whole = cut.replace(/\s+\S*$/, "");

  return whole.length > cut.length * 0.6 ? whole : cut;
}

/** Straight quotes as a printer sets them. Only for the drawing: what somebody typed stays as they typed it. */
export const curled = (text: string): string =>
  text
    .replace(/(^|[\s([])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([])'(?=\S)/g, "$1‘")
    .replace(/'/g, "’");

/** Kana, kanji and full-width signs: a line may break between any two of them. Korean breaks at its spaces. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3001-\u303f\u30fb\u30fc\uff01-\uff60]/u;
const NEVER_FIRST = /^[、。，．・：；！？!?,.:;)\]}」』）】〉》ー々ゝゞぁぃぅぇぉっゃゅょァィゥェォッャュョ…’”]$/;
const NEVER_LAST = /^[「『（【〈《([{“‘]$/;

/** How much worse a break is in the middle of a word, as a share of the line's width. */
const TORN = 0.55;

/** A piece of a text no line breaks inside, whether a space came before it, and what breaking before it costs. */
type Piece = { text: string; gap: boolean; torn: number };

/** The pieces a text may break between: words, what follows a hyphen, single kanji and kana. */
function pieces(text: string): Piece[] {
  const out: Piece[] = [];

  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const inWord: string[] = [];
    const starts = UNSPACED.test(word) ? phraseStarts(word) : null;

    if (UNSPACED.test(word)) {
      let run = "";
      let last = "";

      for (const letter of letters(word)) {
        if (run && (UNSPACED.test(letter) || UNSPACED.test(last)) && !NEVER_FIRST.test(letter) && !NEVER_LAST.test(last)) {
          inWord.push(run);
          run = "";
        }

        run += letter;
        last = letter;
      }

      if (run) inWord.push(run);
    } else {
      inWord.push(...(word.match(/[^-–—/]+[-–—/]*|[-–—/]+/g) ?? [word]));
    }

    let at = 0;

    inWord.forEach((part, i) => {
      out.push({ text: part, gap: i === 0 && out.length > 0, torn: starts && i > 0 && !starts.has(at) ? TORN : 0 });
      at += part.length;
    });
  }

  return out;
}

const joined = (list: readonly Piece[], from: number, to: number): string => {
  let text = "";

  for (let i = from; i < to; i++) text += (i > from && list[i].gap ? " " : "") + list[i].text;

  return text;
};

export type Lines = { lines: string[]; width: number };

/** A way to cut a text into lines: the pieces each line after the first starts with. */
type Cut = { cost: number; width: number; cuts: number[] };

/** A tie goes to the later one: its first line is the longer. */
const cheaper = (best: Cut | null, next: Cut): Cut => (best && best.cost < next.cost ? best : next);

/**
 * The text in exactly `count` lines (one to three), as even as its breaks allow, with no word torn unless that makes the
 * lines much wider. Null with too few places to break.
 */
export function linesOf(text: string, font: string, count: number, ruler: Ruler): Lines | null {
  if (count === 1) return { lines: [text], width: ruler(text, font) };

  const list = pieces(text);
  const total = list.length;

  if (total < count) return null;

  const wide = (from: number, to: number) => ruler(joined(list, from, to), font);
  const cutAt = (width: number, cuts: number[]): Cut => ({ cost: cuts.reduce((sum, cut) => sum + list[cut].torn * width, width), width, cuts });
  let best: Cut | null = null;

  for (let i = 1; i <= total - count + 1; i++) {
    const first = wide(0, i);

    if (best && first > best.cost) break;

    if (count === 2) {
      best = cheaper(best, cutAt(Math.max(first, wide(i, total)), [i]));

      continue;
    }

    for (let j = i + 1; j < total; j++) {
      const second = wide(i, j);

      if (best && second > best.cost) break;

      best = cheaper(best, cutAt(Math.max(first, second, wide(j, total)), [i, j]));
    }
  }

  if (!best) return null;

  const cuts = [0, ...best.cuts, total];

  return { width: best.width, lines: cuts.slice(1).map((to, i) => joined(list, cuts[i], to)) };
}

/** One long word with nowhere to break, broken all the same: only for when nothing else fits. */
export function broken(text: string, font: string, count: number, ruler: Ruler): Lines | null {
  const all = letters(text);

  if (all.length < count * 2) return null;

  const size = Math.ceil(all.length / count);

  const lines = Array.from({ length: count }, (_, i) =>
    all
      .slice(i * size, (i + 1) * size)
      .join("")
      .trim(),
  ).filter(Boolean);

  return { lines, width: Math.max(...lines.map((line) => ruler(line, font))) };
}

/** What a face without a picture shows: the first letter of the name, or its first sign when it has no letters. */
export function initialOf(name: string): string {
  const all = letters(name.trim());

  return (all.find((one) => /[\p{L}\p{N}]/u.test(one)) ?? all[0] ?? "?").toLocaleUpperCase();
}
