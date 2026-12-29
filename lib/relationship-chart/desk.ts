/**
 * The chart somebody is making: what's on it, how it's laid out, and every step back. It knows nothing of the page: the
 * page subscribes to it and draws what it holds (app/tools/relationship-chart).
 */
import type { Chart, Hand, Ways } from "./model";
import { arranged, arranging, kept, tidied, type Arranged } from "./places";
import { measured, type Measures } from "./sizes";

/** Everything a step back brings back. */
export type Sheet = {
  chart: Chart;
  ways: Ways;
  /** How much smaller than usual the arrows' words are, to keep them apart (./places.ts Arranged). */
  shrink: number;
  /** The cast it started from (./casts.ts), until a list or a link brought another. */
  cast: string | null;
  /** Somebody named the chart; until then it's called what its cast is. */
  titled: boolean;
  /** The pictures picked for its characters, as data URLs by their ids. They never leave the browser. */
  pictures: Readonly<Record<string, string>>;
};

/** A sheet nobody has laid out yet. */
export type Fresh = Omit<Sheet, "ways" | "shrink">;

export type Desk = Sheet & {
  M: Measures;
  canUndo: boolean;
  /** Another chart is being worked out beside this one. */
  busy: boolean;
  /** Counts the changes to where things are, and says how the last one should look: how long it takes, or that a whole chart arrives. */
  move: { count: number; ms: number; arriving: boolean };
};

type Change = {
  /** Changes in a row with the same tag are one step back: a word is one, however many letters it took. */
  tag?: string;
  /** Everybody may be moved to make room. */
  tidy?: boolean;
  /** While somebody types: the words grow where they are, and find their place once the typing stops. */
  light?: boolean;
};

const STEPS_BACK = 80;
const SAME_WORD_MS = 8000;
const STILL_TYPING_MS = 280;
const USUAL_MS = 480;
const WHOLE_MS = 620;

/** From this many people on, laying out a chart takes long enough to do it a slice at a time. */
const BIG = 5;

export class ChartDesk {
  #now: Desk;
  #past: Sheet[] = [];
  #last = { tag: "", at: 0 };
  /** Counts what has been asked for: whatever was still being worked out for an earlier one is dropped. */
  #asked = 0;
  #typing: ReturnType<typeof setTimeout> | undefined;
  readonly #listeners = new Set<() => void>();
  readonly #hand: Hand;
  /** Lets the page draw a frame. */
  readonly #breathe: () => Promise<void>;

  constructor(hand: Hand, first: Fresh | Sheet, breathe: () => Promise<void>, arriving = true) {
    this.#hand = hand;
    this.#breathe = breathe;
    const sheet = "ways" in first ? { ...first, ...asLeft(first, hand) } : { ...first, ...laid(first, tidied(first.chart, hand)) };
    this.#now = { ...sheet, canUndo: false, busy: false, move: { count: 0, ms: WHOLE_MS, arriving } };
  }

  get = (): Desk => this.#now;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);

    return () => this.#listeners.delete(listener);
  };

  #set(next: Partial<Desk>, ms?: number, arriving = false) {
    const { move } = this.#now;
    this.#now = { ...this.#now, ...next, canUndo: this.#past.length > 0, move: ms === undefined ? move : { count: move.count + 1, ms, arriving } };

    for (const listener of this.#listeners) listener();
  }

  /** What's asked for now wins over whatever is still being worked out. */
  #ask(): number {
    clearTimeout(this.#typing);
    this.#asked++;

    return this.#asked;
  }

  #remember(tag = "") {
    const at = Date.now();

    if (!tag || tag !== this.#last.tag || at - this.#last.at > SAME_WORD_MS) {
      this.#past.push(sheetOf(this.#now));

      if (this.#past.length > STEPS_BACK) this.#past.shift();
    }

    this.#last = { tag, at };
  }

  /** One change, remembered. Its lines and words find new places as near as can be to the ones they had. */
  change(edit: (sheet: Sheet) => Partial<Sheet>, { tag, tidy = false, light = false }: Change = {}) {
    this.#ask();
    this.#remember(tag);
    const sheet = { ...sheetOf(this.#now), ...edit(this.#now) };

    if (light && sheet.chart.ties.every((t) => sheet.ways[t.id])) {
      this.#set({ ...sheet, M: measured(sheet.chart, this.#hand, sheet.shrink), busy: false }, USUAL_MS);
      this.#typing = setTimeout(() => this.#set(laid(this.#now, arranged(this.#now.chart, this.#hand, this.#now.ways)), USUAL_MS / 2), STILL_TYPING_MS);

      return;
    }

    const how = tidy ? tidied(sheet.chart, this.#hand, { quick: true, effort: 0.6, budget: 300 }) : arranged(sheet.chart, this.#hand, sheet.ways);
    this.#set({ ...sheet, ...laid(sheet, how), busy: false }, USUAL_MS);
  }

  /**
   * A whole new chart, or this one tidied. A big one takes a second or two to find good places for, so it's worked out
   * beside the one on the screen, a slice at a time, and only then shown. False when something else was asked for first.
   */
  async renew(next: Fresh): Promise<boolean> {
    const mine = this.#ask();
    const steps = arranging(next.chart, this.#hand);
    const big = next.chart.people.length >= BIG;
    const slow = big ? setTimeout(() => mine === this.#asked && this.#set({ busy: true }), 120) : undefined;
    let step = steps.next();

    while (!step.done) {
      if (big) await this.#breathe();

      if (mine !== this.#asked) {
        clearTimeout(slow);

        return false;
      }

      step = steps.next();
    }

    clearTimeout(slow);
    this.#remember();
    this.#set({ ...next, ...laid(next, step.value), busy: false }, WHOLE_MS);

    return true;
  }

  undo(): boolean {
    const before = this.#past.pop();

    if (!before) return false;

    this.#ask();
    this.#last = { tag: "", at: 0 };
    this.#set({ ...before, M: measured(before.chart, this.#hand, before.shrink), busy: false }, USUAL_MS);

    return true;
  }

  /** Somebody else's chart, or the one that was put aside: shown as it was left. There's no step back from it. */
  show(sheet: Fresh | Sheet, arriving: boolean) {
    this.#ask();
    this.#past = [];
    this.#set({ ...sheet, ...("ways" in sheet ? asLeft(sheet, this.#hand) : laid(sheet, tidied(sheet.chart, this.#hand))), busy: false }, WHOLE_MS, arriving);
  }

  /** The site's own letters have arrived, and every width measured before that was another font's. */
  remeasure() {
    this.#set({ M: measured(this.#now.chart, this.#hand, this.#now.shrink) }, 0);
  }

  /** Nothing is left to happen after the page has gone. */
  stop() {
    this.#ask();
    this.#listeners.clear();
  }
}

export const sheetOf = ({ chart, ways, shrink, cast, titled, pictures }: Sheet): Sheet => ({ chart, ways, shrink, cast, titled, pictures });

const laid = ({ chart }: Pick<Sheet, "chart">, { people, ways, M, shrink }: Arranged): Pick<Desk, "chart" | "ways" | "M" | "shrink"> => ({ chart: { ...chart, people }, ways, M, shrink });

/** As somebody left it, when that still holds on this screen; else its arrows are led anew. */
function asLeft({ chart, ways }: Sheet, hand: Hand) {
  return laid({ chart }, kept(chart, hand, ways) ?? arranged(chart, hand, ways, 3));
}
