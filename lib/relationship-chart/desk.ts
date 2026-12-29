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

/** Good places for a chart somebody is waiting for: found in a tenth of a second, not the best there are. */
const HURRIED = { quick: true, effort: 0.6, budget: 300 } as const;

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
    this.#now = { ...opened(first, hand), canUndo: false, busy: false, move: { count: 0, ms: WHOLE_MS, arriving } };
    void this.#settle(first);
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

    const how = tidy ? tidied(sheet.chart, this.#hand, HURRIED) : arranged(sheet.chart, this.#hand, sheet.ways);
    this.#set({ ...sheet, ...laid(sheet, how), busy: false }, USUAL_MS);
  }

  /**
   * The best places for a whole chart. A big one's take a second or two to find, so they're worked out beside the chart on
   * the screen, a slice at a time. Null when something else was asked for first.
   */
  async #workedOut(chart: Chart): Promise<Arranged | null> {
    const mine = this.#ask();
    const steps = arranging(chart, this.#hand);
    const big = isBig(chart);
    const slow = big ? setTimeout(() => mine === this.#asked && this.#set({ busy: true }), 120) : undefined;
    let step = steps.next();

    while (!step.done) {
      if (big) await this.#breathe();

      if (mine !== this.#asked) {
        clearTimeout(slow);

        return null;
      }

      step = steps.next();
    }

    clearTimeout(slow);

    return step.value;
  }

  /** A whole new chart, or this one tidied. False when something else was asked for first. */
  async renew(next: Fresh): Promise<boolean> {
    const found = await this.#workedOut(next.chart);

    if (!found) return false;

    this.#remember();
    this.#set({ ...next, ...laid(next, found), busy: false }, WHOLE_MS);

    return true;
  }

  /** A chart that was opened in a hurry gets the best places while it's looked at. There's no step back to the hurried ones. */
  async #settle(sheet: Fresh | Sheet) {
    if ("ways" in sheet || !isBig(sheet.chart)) return;

    const found = await this.#workedOut(this.#now.chart);

    if (found) this.#set({ ...laid(this.#now, found), busy: false }, WHOLE_MS);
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
    this.#set({ ...opened(sheet, this.#hand), busy: false }, WHOLE_MS, arriving);
    void this.#settle(sheet);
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

const isBig = ({ people }: Pick<Chart, "people">): boolean => people.length >= BIG;

/**
 * A chart to look at right away. One that was laid out before is as somebody left it, when that still holds on this
 * screen; else its arrows are led anew. One from a list or a link somebody wrote gets its places now, a big one in a hurry.
 */
function opened(sheet: Fresh | Sheet, hand: Hand): Sheet & Pick<Desk, "M"> {
  const { chart } = sheet;
  const how = "ways" in sheet ? (kept(chart, hand, sheet.ways) ?? arranged(chart, hand, sheet.ways, 3)) : tidied(chart, hand, isBig(chart) ? HURRIED : undefined);

  return { ...sheet, ...laid(sheet, how) };
}
