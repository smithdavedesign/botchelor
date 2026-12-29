/** How big everything on a chart is: faces and names by how many people there are, words by how many arrows. */
import { LIMIT, TALL, WIDE, type Chart, type Hand, type Tie } from "./model";
import { broken, curled, linesOf, type Lines } from "./text";

/** The fonts' order for signs the site's own families don't have: a phone's Japanese and Korean, named for the picture. */
const EASTERN = '"Hiragino Sans", "Yu Gothic", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK JP", "Noto Sans JP", "Noto Sans KR"';

type Families = Pick<Hand, "display" | "body">;

export const FONT = {
  title: ({ display }: Families, size: number) => `800 ${size}px ${display}, ${EASTERN}, Georgia, serif`,
  name: ({ display }: Families, size: number) => `700 ${size}px ${display}, ${EASTERN}, Georgia, serif`,
  words: ({ body }: Families, size: number) => `600 ${size}px ${body}, ${EASTERN}, system-ui, sans-serif`,
} as const;

/** By how many people there are, from none to twelve: a face's radius, a name's size, an arrow's words'. */
const FACE = [0, 262, 226, 204, 184, 168, 154, 143, 130, 123, 116, 110, 105];
const NAME = [0, 104, 92, 84, 78, 72, 68, 64, 60, 56, 53, 51, 49];
const WORDS = [0, 60, 60, 58, 55, 53, 51, 49, 47, 45, 43, 41, 40];

/** The widest a name may be before it takes another line or a smaller size. */
const NAME_WIDE = [0, 1200, 760, 640, 560, 540, 520, 480, 440, 420, 410, 400, 400];

export type NameBlock = Lines & { size: number; lineHeight: number; height: number };

export type TitleBlock = Lines & { size: number; lineHeight: number; top: number; bottom: number };

/** An arrow's words in one, two or three lines, with the pill around them. `sign`: how big their kind's sign is, 0 for none. */
export type WordsBlock = { lines: string[]; rows: number; textWidth: number; w: number; h: number; size: number; lineHeight: number; sign: number; left: number };

/** Everything that depends on the words and on how many people there are, and not on where they stand. */
export type Measures = {
  /** A face's radius. */
  r: number;
  /** How thick lines and how big arrowheads are, against a chart of six. */
  unit: number;
  title: TitleBlock;
  names: Readonly<Record<string, NameBlock>>;
  words: Readonly<Record<string, readonly WordsBlock[]>>;
  /** Where faces, names and words may be. */
  area: { x0: number; y0: number; x1: number; y1: number };
};

/** The corner the site's name sits in: nothing else may. */
export const CORNER = { x0: 1190, y0: TALL - 104 } as const;

/** The best of several ways to set a text: the one that costs least. */
function cheapest<Way extends { cost: number }>(ways: readonly Way[]): Way {
  return ways.reduce((best, way) => (way.cost < best.cost ? way : best));
}

function nameBlock(typed: string, count: number, hand: Hand): NameBlock {
  const name = curled(typed);
  const r = FACE[count];

  const ways = [1, 0.9, 0.8, 0.72, 0.64].flatMap((scale) => {
    const size = Math.round(NAME[count] * scale);
    const font = FONT.name(hand, size);

    return [1, 2, 3].flatMap((rows) => {
      const whole = linesOf(name, font, rows, hand.width);
      const set = whole ?? broken(name, font, rows, hand.width);

      if (!set) return [];

      const tooWide = Math.max(0, set.width - NAME_WIDE[count]) * 0.25 + (Math.max(0, set.width - 2.5 * r) / r) * 1.2;

      return [{ ...set, size, cost: (1 - scale) * 10 + (rows - 1) * 1.15 + (whole ? 0 : 3.2) + tooWide }];
    });
  });

  const { lines, width, size } = cheapest(ways);
  const lineHeight = Math.round(size * 1.06);

  return { lines, width, size, lineHeight, height: lineHeight * lines.length };
}

function titleBlock(typed: string, count: number, hand: Hand): TitleBlock {
  const top = 80;
  const title = curled(typed);

  if (!title) return { lines: [], width: 0, size: 0, lineHeight: 0, top, bottom: 62 };

  const most = count < 5 ? 150 : count < 8 ? 136 : 122;
  const sizes = Array.from({ length: Math.floor((most - 58) / 8) + 1 }, (_, i) => most - i * 8);

  const ways = sizes.flatMap((size) => {
    const font = FONT.title(hand, size);

    return [1, 2].flatMap((rows) => {
      const set = linesOf(title, font, rows, hand.width) ?? (size <= 86 ? broken(title, font, rows, hand.width) : null);

      return set ? [{ ...set, size, cost: (most - size) / 10 + (rows - 1) * (count < 6 ? 3.4 : 6.5) + Math.max(0, set.width - 1330) * 0.2 }] : [];
    });
  });

  const { lines, width, size } = cheapest(ways);
  const lineHeight = Math.round(size * 1.02);

  return { lines, width, size, lineHeight, top, bottom: top + lineHeight * lines.length + 22 };
}

function wordsBlocks(tie: Tie, size: number, hand: Hand): WordsBlock[] {
  const text = curled(hand.says(tie));
  const font = FONT.words(hand, size);
  const sign = tie.kind === "own" ? 0 : Math.round(size * 1.18);
  const lineHeight = Math.round(size * 1.14);
  const out: WordsBlock[] = [];

  for (const rows of [1, 2, 3]) {
    const set = linesOf(text, font, rows, hand.width) ?? (rows === 2 && out[0].textWidth > 460 ? broken(text, font, rows, hand.width) : null);

    if (!set) break;

    const textWidth = Math.ceil(set.width);

    // Another line has to be worth it.
    if (out.length && textWidth > out[out.length - 1].textWidth * 0.88) continue;

    const left = sign ? 11 : 26;
    const w = left + (sign ? sign + 13 : 0) + textWidth + (rows === 1 ? 27 : 24);
    const h = Math.max(lineHeight * rows, sign) + (rows === 1 ? 20 : 24);

    out.push({ lines: set.lines, rows, textWidth, w, h, size, lineHeight, sign, left });
  }

  // One line of 28 wide letters would take half the picture.
  return out.length > 1 && out[0].w > 860 ? out.slice(1) : out;
}

/** `shrink`: the arrows' words this much smaller, for a chart too full to keep them apart at their own size. */
export function measured(chart: Chart, hand: Hand, shrink = 1): Measures {
  const count = Math.max(1, Math.min(LIMIT.people, chart.people.length));
  const crowd = chart.ties.length > 34 ? 0.88 : chart.ties.length > 24 ? 0.95 : 1;
  const size = Math.round(WORDS[count] * crowd * shrink);
  const title = titleBlock(chart.title, count, hand);
  const r = FACE[count];

  return {
    r,
    unit: Math.max(0.74, Math.min(1.12, r / 158)),
    title,
    names: Object.fromEntries(chart.people.map((p) => [p.id, nameBlock(p.name, count, hand)])),
    words: Object.fromEntries(chart.ties.map((t) => [t.id, wordsBlocks(t, size, hand)])),
    area: { x0: 50, x1: WIDE - 50, y0: title.bottom + 20, y1: TALL - 96 },
  };
}
