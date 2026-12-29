/**
 * Everything the page can do to a chart and around it: what's open, whose name is being typed, what was just said, what
 * this browser keeps. The chart itself is the desk's (lib/relationship-chart/desk.ts). Nothing here touches the page, so
 * all of it can be tried without one (tests/relationship-chart-maker.test.ts).
 */
import { CASTS, castWith, freeHue, freeName, STAND_INS } from "@/lib/relationship-chart/casts";
import { ChartDesk, type Fresh, type Sheet } from "@/lib/relationship-chart/desk";
import type { Focus, Look } from "@/lib/relationship-chart/draw";
import { bothWays, joinedBy, moved, named, without, withKind, withoutTie, withWords } from "@/lib/relationship-chart/edits";
import type { Kind } from "@/lib/relationship-chart/kinds";
import { fromLink, toLink } from "@/lib/relationship-chart/link";
import { fromList, nameFrom, newId, toList, wordsFrom, wordsOf, type Problem, type Reader } from "@/lib/relationship-chart/list";
import { feelingOf, LIMIT, NOWHERE, type Chart, type Hand, type Person, type Point, type Tie } from "@/lib/relationship-chart/model";
import { emptySpot } from "@/lib/relationship-chart/places";
import { measured } from "@/lib/relationship-chart/sizes";
import { cutTo } from "@/lib/relationship-chart/text";
import { clientMsg } from "@/lib/i18n/translate";
import type { Seen, Shelf } from "./shelf";

/** What the panel shows. `back`: of a pair, what `b` feels about `a` is the one being changed. */
export type Open =
  | { type: "face"; id: string }
  | { type: "pair"; a: string; b: string; back: boolean }
  /** "Add a feeling": whose, then about whom. */
  | { type: "pick"; from: string | null }
  | { type: "crop"; id: string; image: HTMLImageElement }
  | { type: "saved"; url: string; name: string; how: Saved };

/** What became of the picture: in the downloads, handed on, or the phone's sheet closed without choosing. */
export type Saved = "saved" | "shared" | "closed";

/** The name being typed where it stands: a character's, or the title's. `about`: who is to feel something about them. */
export type Naming = { id: string; text: string; about?: string };

export const TITLE = "title";

/** Which way each arrow key goes. */
export const KEYS = new Map<string, readonly [number, number]>([
  ["ArrowLeft", [-1, 0]],
  ["ArrowRight", [1, 0]],
  ["ArrowUp", [0, -1]],
  ["ArrowDown", [0, 1]],
]);

export type Toast = { text: string; undo: boolean };

/** What a finger landed on. */
export type Touched = { kind: "face" | "name" | "tie"; id: string } | { kind: "title" };

export type Room = {
  open: Open | null;
  naming: Naming | null;
  /** The face under a finger, and whose it's over. */
  carried: { id: string; over: string | null } | null;
  look: Look;
  /** This is somebody else's chart, from a link: to look at, until it's taken over. */
  guest: boolean;
  /** On somebody else's chart, who is being followed. */
  eye: string | null;
  seen: Seen;
  toast: Toast | null;
  /** For who can't see it: what a press just did. */
  said: string;
  /** Another chart is kept beside this one. */
  aside: boolean;
  /** Somebody else's chart is shown, and this browser has one of its own behind it. */
  mine: boolean;
};

export type Env = {
  hand: Hand;
  reader: Reader;
  shelf: Shelf;
  /** What stands after the `#` in the address. */
  hash: string;
  /** How a new chart looks: as the page does. */
  look: Look;
  /** Lets the page draw a frame. */
  breathe: () => Promise<void>;
  /** Counts what happened. Never with a name or a word somebody typed. */
  count: (event: string, props?: Readonly<Record<string, string | number>>) => void;
  /** Takes the link off the address: what's on the page isn't it any more. */
  leaveLink: () => void;
};

const KEEP_AFTER_MS = 250;
const TOAST_MS = 4200;
const TOAST_WITH_UNDO_MS = 7000;

/** A face that moved less than this, in the picture's units, looks as if it stayed: ten pixels on a phone. */
const HARDLY = 45;
const NOTHING_SEEN: Seen = { name: false, arrow: false, face: false };

export const personOf = (chart: Pick<Chart, "people">, id: string): Person | undefined => chart.people.find((p) => p.id === id);

/** Whose they are: the characters a panel is about. */
export function idsIn(open: Open): string[] {
  if (open.type === "pair") return [open.a, open.b];

  if (open.type === "pick") return open.from ? [open.from] : [];

  return open.type === "saved" ? [] : [open.id];
}

/** The two of a pair, whoever feels it first. */
export const wayOf = ({ a, b, back }: { a: string; b: string; back: boolean }): readonly [string, string] => (back ? [b, a] : [a, b]);

/** What stays bright on the chart while something is open, carried or followed. */
export function focusOf({ open, carried, guest, eye }: Room): Focus | null {
  if (carried) return { face: carried.id };

  if (!open) return guest && eye ? { face: eye } : null;

  if (open.type === "pair") return { pair: [open.a, open.b] };

  const [id] = idsIn(open);

  return id ? { face: id } : null;
}

/** Down the chart and left to right, the way it's read. */
const inReadingOrder = (people: readonly Person[]): Person[] => people.slice().sort((a, b) => Math.round((a.y - b.y) / 160) || a.x - b.x);

/** Who still has the example's name, after this one and round again. */
export function nextStandIn({ people }: Pick<Chart, "people">, id: string): Person | undefined {
  const order = inReadingOrder(people);
  const at = order.findIndex((p) => p.id === id);

  return [...order.slice(at + 1), ...order.slice(0, at)].find((p) => !p.own);
}

const holdsWork = ({ people, ties, hand }: Chart): boolean => hand || people.some((p) => p.own) || ties.some((t) => t.own);

export class Maker {
  readonly desk: ChartDesk;
  readonly #env: Env;
  readonly #listeners = new Set<() => void>();
  #room: Room;
  #keeping: ReturnType<typeof setTimeout> | undefined;
  #hushing: ReturnType<typeof setTimeout> | undefined;
  /** Whether it has been counted that somebody made this chart theirs. */
  #started: boolean;
  /** Whether they've been told that nothing more fits in this browser. */
  #full = false;

  constructor(env: Env) {
    this.#env = env;
    const { hand, reader, shelf, hash, look, breathe } = env;
    const kept = shelf.here;
    const link = fromLink(hash, reader);
    const first = link ? asSent(link) : (kept?.sheet ?? this.#example());

    this.desk = new ChartDesk(hand, first, breathe, link !== null || kept === null);
    this.#started = kept !== null && holdsWork(kept.sheet.chart);
    this.#room = {
      open: null,
      naming: null,
      carried: null,
      look: kept?.look ?? look,
      guest: link !== null,
      eye: null,
      seen: kept?.seen ?? NOTHING_SEEN,
      toast: null,
      said: "",
      aside: shelf.aside !== null,
      mine: this.#started,
    };

    if (link) this.#tellProblems(link.problems.length);

    this.desk.subscribe(this.#changed);
  }

  get = (): Room => this.#room;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);

    return () => this.#listeners.delete(listener);
  };

  /** Nothing is left to happen after the page has gone. */
  stop() {
    this.keepNow();
    clearTimeout(this.#hushing);
    this.#listeners.clear();
    this.desk.stop();
  }

  get #chart(): Chart {
    return this.desk.get().chart;
  }

  #nameOf(id: string): string {
    return personOf(this.#chart, id)?.name ?? "";
  }

  #set(next: Partial<Room>) {
    this.#room = { ...this.#room, ...next };

    for (const listener of this.#listeners) listener();
  }

  #done(what: keyof Seen) {
    if (this.#room.seen[what]) return;

    this.#set({ seen: { ...this.#room.seen, [what]: true } });
    this.#keepSoon();
  }

  /* ---------------------------------------------------------------- saying what happened */

  #tell(text: string, undo = false) {
    clearTimeout(this.#hushing);
    this.#set({ toast: { text, undo } });
    this.#hushing = setTimeout(this.hush, undo ? TOAST_WITH_UNDO_MS : TOAST_MS);
  }

  hush = () => {
    if (this.#room.toast) this.#set({ toast: null });
  };

  tell(text: string) {
    this.#tell(text);
  }

  #tellProblems(count: number) {
    const { t } = this.#env.reader;

    if (count) this.#tell(count === 1 ? t("One line of this link couldn't be read.") : t("{count} lines of this link couldn't be read.", { count }));
  }

  /* ---------------------------------------------------------------- keeping it in this browser */

  #changed = () => {
    const { chart, cast } = this.desk.get();

    if (this.#room.guest) return;

    if (!this.#started && holdsWork(chart)) {
      this.#started = true;
      this.#env.count("chart_started", { from: cast ?? "list" });
    }

    this.#keepSoon();
  };

  #keepSoon() {
    clearTimeout(this.#keeping);

    if (!this.#room.guest) this.#keeping = setTimeout(this.keepNow, KEEP_AFTER_MS);
  }

  keepNow = () => {
    clearTimeout(this.#keeping);
    const { guest, look, seen } = this.#room;

    if (guest) return;

    if (this.#env.shelf.keep({ sheet: this.desk.get(), look, seen }) || this.#full) return;

    this.#full = true;
    const { t } = this.#env.reader;
    this.#tell(t("This browser has no room left to keep your pictures. Save the chart before you go."));
  };

  /* ---------------------------------------------------------------- what's touched, what opens */

  touch(what: Touched | null) {
    if (this.#room.guest) return this.#follow(what);

    if (!what) return this.open(null);

    if (what.kind === "title") return this.rename(TITLE);

    if (what.kind === "name") return this.rename(what.id);

    if (what.kind === "tie") {
      const tie = this.#chart.ties.find((t) => t.id === what.id);

      return tie && this.open({ type: "pair", a: tie.a, b: tie.b, back: false });
    }

    const { open } = this.#room;
    const [from] = open && open.type !== "pair" ? idsIn(open) : [];

    if (from === what.id) return this.open(null);

    if (from) return this.open({ type: "pair", a: from, b: what.id, back: false });

    this.open(open?.type === "pick" ? { type: "pick", from: what.id } : { type: "face", id: what.id });
  }

  /** On somebody else's chart a touch only shows who has to do with whom. */
  #follow(what: Touched | null) {
    const id = what?.kind === "face" || what?.kind === "name" ? what.id : null;
    this.#set({ eye: id === this.#room.eye ? null : id });
  }

  open(open: Open | null) {
    this.commitName();
    this.#set({ open });

    if (open?.type === "face") this.#done("face");
  }

  /** The other way round: what the second of the pair feels about the first. */
  turn(back: boolean) {
    const { open } = this.#room;

    if (open?.type === "pair" && open.back !== back) this.#set({ open: { ...open, back } });
  }

  carry(carried: Room["carried"]) {
    if (carried && !this.#room.carried) this.open(null);

    this.#set({ carried });
  }

  /** `tag`: one step back for several moves in a row, as the arrow keys make them. */
  putDown(id: string, at: Point, tag?: string) {
    this.desk.change(({ chart }) => ({ chart: moved(chart, id, at) }), { tag });
  }

  /** Dropped on another's face: how do they feel about them? */
  link(from: string, to: string) {
    this.open({ type: "pair", a: from, b: to, back: false });
  }

  setLook(look: Look) {
    this.#set({ look });
    this.#keepSoon();
  }

  undo() {
    this.cancelName();

    if (!this.desk.undo()) return;

    const { open } = this.#room;
    const { t } = this.#env.reader;
    const here = !open || idsIn(open).every((id) => personOf(this.#chart, id));
    this.#set({ open: here ? open : null, toast: null, said: t("Undone.") });
  }

  /* ---------------------------------------------------------------- names, where they stand */

  rename(id: string, about?: string) {
    this.open(null);
    this.#set({ naming: { id, text: id === TITLE ? this.#chart.title : this.#nameOf(id), about }, toast: null });
  }

  typeName(text: string) {
    const { naming } = this.#room;

    if (naming) this.#set({ naming: { ...naming, text } });
  }

  cancelName() {
    if (this.#room.naming) this.#set({ naming: null });
  }

  /** What's typed is the name now. `kept`: Enter, so the example's own name is theirs too if they left it as it was. */
  commitName(kept = false) {
    const { naming } = this.#room;

    if (!naming) return;

    this.#set({ naming: null });

    if (naming.id === TITLE) {
      const title = cutTo(wordsFrom(naming.text), LIMIT.title);

      if (title !== this.#chart.title) this.desk.change(({ chart }) => ({ chart: { ...chart, title }, titled: true }));

      return;
    }

    const person = personOf(this.#chart, naming.id);
    const name = cutTo(nameFrom(naming.text), LIMIT.name);

    if (person && name && (name !== person.name || (kept && !person.own))) this.#name(person.id, name);

    if (person && naming.about) this.link(naming.about, person.id);
  }

  /** Enter: the name stands, and the next of the example's is up, so a whole cast takes one touch. */
  nextName() {
    const { naming } = this.#room;
    this.commitName(true);

    if (!naming || naming.id === TITLE || naming.about) return;

    const next = nextStandIn(this.#chart, naming.id);

    if (next) this.rename(next.id);
  }

  #name(id: string, name: string, tag?: string) {
    const { t } = this.#env.reader;
    this.desk.change(({ chart }) => ({ chart: named(chart, id, name, t(STAND_INS)) }), { tag });
    this.#done("name");

    if (this.#nameOf(id) !== name) this.#tell(t("Two characters can't share a name, so this one is {name}.", { name: this.#nameOf(id) }));
  }

  /** In the panel a name follows every letter. Only once it's left does it have to be one nobody else has. */
  retype(id: string, text: string) {
    const name = cutTo(nameFrom(text), LIMIT.name);

    if (!name || name === this.#nameOf(id)) return;

    this.desk.change(({ chart }) => ({ chart: { ...chart, people: chart.people.map((p) => (p.id === id ? { ...p, name, own: true } : p)) } }), { tag: `name:${id}`, light: true });
    this.#done("name");
  }

  retyped(id: string) {
    const name = this.#nameOf(id);

    if (this.#chart.people.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) this.#name(id, name, `name:${id}`);
  }

  /* ---------------------------------------------------------------- characters */

  /** `about`: who feels something about the new one, asked once they have a name. */
  add(about?: string) {
    this.open(null);
    const { t } = this.#env.reader;
    const { people, hand } = this.#chart;

    if (people.length >= LIMIT.people) return this.#tell(t("A chart holds {count} characters.", { count: LIMIT.people }));

    const newcomer: Person = { id: newId(), name: freeName(t(STAND_INS), people.map((p) => p.name)), hue: freeHue(people.map((p) => p.hue)), own: false, ...NOWHERE };

    this.desk.change(
      ({ chart }) => {
        const next = joinedBy(chart, newcomer);

        // Where somebody placed them by hand, everybody stays, and the new one takes the emptiest spot.
        return { chart: hand ? moved(next, newcomer.id, emptySpot(next, measured(next, this.#env.hand), newcomer.id)) : next };
      },
      { tidy: !hand },
    );

    this.rename(newcomer.id, about);
  }

  remove(id: string) {
    const { t } = this.#env.reader;
    const name = this.#nameOf(id);
    this.open(null);
    this.desk.change(({ chart, pictures: { [id]: _, ...pictures } }) => ({ chart: without(chart, id), pictures }), { tidy: !this.#chart.hand });
    this.#tell(t("{name} is off the chart.", { name }), true);
  }

  /** `picture`: a data URL, or null to take it off again. */
  setPicture(id: string, picture: string | null) {
    if (!personOf(this.#chart, id)) return;

    this.desk.change(({ pictures: { [id]: _, ...others } }) => ({ pictures: picture ? { ...others, [id]: picture } : others }), { tag: `picture:${id}`, light: true });
  }

  /* ---------------------------------------------------------------- feelings */

  get #way(): readonly [string, string] | null {
    const { open } = this.#room;

    return open?.type === "pair" ? wayOf(open) : null;
  }

  /** False, and said, when not one more arrow fits. */
  #hasRoom(): boolean {
    if (this.#chart.ties.length < LIMIT.ties) return true;

    const { t } = this.#env.reader;
    this.#tell(t("A chart holds {count} feelings. Take one away first.", { count: LIMIT.ties }));

    return false;
  }

  chooseKind(kind: Kind) {
    const way = this.#way;

    if (!way) return;

    const before = feelingOf(this.#chart, ...way);

    if (before ? before.own && before.kind === kind : !this.#hasRoom()) return;

    this.desk.change(({ chart }) => ({ chart: withKind(chart, ...way, kind) }));
    this.#done("arrow");
    const now = feelingOf(this.#chart, ...way);

    if (now) this.#set({ said: this.sentence(now) });
  }

  typeWords(typed: string) {
    const way = this.#way;
    const words = cutTo(wordsFrom(typed), LIMIT.words);

    if (!way) return;

    const tie = feelingOf(this.#chart, ...way);

    if (words === (tie?.words ?? "") || !(tie || this.#hasRoom())) return;

    this.desk.change(({ chart }) => ({ chart: withWords(chart, ...way, words) }), { tag: `words:${way.join()}`, light: true });
    this.#done("arrow");
  }

  toggleBoth() {
    const way = this.#way;

    // Each their own again is one arrow more.
    if (!way || (feelingOf(this.#chart, ...way)?.both && !this.#hasRoom())) return;

    this.desk.change(({ chart }) => ({ chart: bothWays(chart, ...way) }));
    this.#done("arrow");
  }

  takeAway(id: string) {
    const { t } = this.#env.reader;
    const tie = this.#chart.ties.find((one) => one.id === id);

    if (!tie) return;

    this.commitName();
    this.desk.change(({ chart }) => ({ chart: withoutTie(chart, id) }));
    const { open } = this.#room;
    const between = (one: Tie) => open?.type === "pair" && [open.a, open.b].includes(one.a) && [open.a, open.b].includes(one.b);

    // With nothing left between them there's nothing to change either.
    if (open?.type === "pair" && !this.#chart.ties.some(between)) this.#set({ open: null });

    const names = { one: this.#nameOf(tie.a), other: this.#nameOf(tie.b) };
    this.#tell(tie.both ? t("{one} and {other}: gone.", names) : t("What {one} feels about {other} is gone.", names), true);
  }

  clearTies() {
    const { t } = this.#env.reader;
    this.open(null);
    this.desk.change(({ chart }) => ({ chart: { ...chart, ties: [] } }));
    this.#tell(t("Every arrow is gone. The characters stay."), true);
  }

  /** A feeling as a sentence. */
  sentence(tie: Tie): string {
    const { t } = this.#env.reader;

    return t(tie.both ? BOTH_FEEL : ONE_FEELS, { one: this.#nameOf(tie.a), other: this.#nameOf(tie.b), words: wordsOf(tie, t) });
  }

  /* ---------------------------------------------------------------- a whole chart at once */

  #cast(id: string, own: readonly Person[]) {
    const { reader } = this.#env;
    const cast = CASTS.find((one) => one.id === id) ?? CASTS[0];

    return { id: cast.id, name: reader.t(cast.name), ...castWith(fromList(reader.t(cast.list), reader), own, reader.t(STAND_INS)) };
  }

  #example(): Fresh {
    const { id, name, people, ties } = this.#cast(CASTS[0].id, []);

    return { chart: { title: name, people, ties, hand: false }, cast: id, titled: false, pictures: {} };
  }

  /** Another cast, with the characters somebody already has in it. */
  async startFrom(id: string) {
    this.open(null);
    const { t } = this.#env.reader;
    const { chart, titled, pictures } = this.desk.get();
    const own = chart.people.filter((p) => p.own);
    const { name, people, ties } = this.#cast(id, own);
    const theirs = Object.fromEntries(own.flatMap((p) => (pictures[p.id] ? [[p.id, pictures[p.id]]] : [])));
    const drawn = await this.desk.renew({ chart: { title: titled ? chart.title : name, people, ties, hand: false }, cast: id, titled, pictures: theirs });

    if (!drawn || !holdsWork(chart)) return;

    this.#tell(own.length ? t("{cast}, with your characters in it.", { cast: name }) : name, true);
  }

  async startAgain() {
    this.open(null);
    const { t } = this.#env.reader;

    if (await this.desk.renew(this.#example())) this.#tell(t("Back to the example."), true);
  }

  async tidyUp() {
    this.open(null);
    const { t } = this.#env.reader;
    const { chart, cast, titled, pictures } = this.desk.get();

    if (!(await this.desk.renew({ chart: { ...chart, hand: false }, cast, titled, pictures }))) return;

    const stayed = this.#chart.people.every(({ id, x, y }) => {
      const from = personOf(chart, id);

      return from && Math.hypot(x - from.x, y - from.y) < HARDLY;
    });

    if (stayed) this.#tell(t("This is as tidy as it gets."));
  }

  /** The chart as the list it could be drawn from again. */
  asList(): string {
    this.commitName();

    return toList(this.#chart, this.#env.reader);
  }

  /** The chart from a list somebody pasted. `drawn`: false when there was nobody in it, or it was changed meanwhile. */
  async drawList(text: string): Promise<{ drawn: boolean; problems: Problem[] }> {
    this.open(null);
    const { reader } = this.#env;
    const { t } = reader;
    const { problems, ...listed } = fromList(text, reader);

    if (!listed.people.length) return { drawn: false, problems: problems.length ? problems : [{ line: 0, text: "", why: { of: NOTHING_YET } }] };

    const now = this.desk.get();
    // Somebody who's on the chart already keeps their face: a list only knows them by name.
    const known = new Map(now.chart.people.map((p) => [p.name.toLowerCase(), p.id]));
    const idOf = new Map(listed.people.map((p) => [p.id, known.get(p.name.toLowerCase()) ?? p.id]));
    const people = listed.people.map((p) => ({ ...p, id: idOf.get(p.id) ?? p.id, own: true }));
    const ties = listed.ties.map((tie) => ({ ...tie, a: idOf.get(tie.a) ?? tie.a, b: idOf.get(tie.b) ?? tie.b, own: true }));

    const drawn = await this.desk.renew({
      chart: { title: listed.title || (now.titled ? now.chart.title : t("My characters")), people, ties, hand: false },
      cast: null,
      titled: now.titled || listed.title !== "",
      pictures: Object.fromEntries(people.flatMap((p) => (now.pictures[p.id] ? [[p.id, now.pictures[p.id]]] : []))),
    });

    if (!drawn) return { drawn, problems };

    this.#done("name");
    this.#done("arrow");
    this.#tell(problems.length ? t("Drawn, but not every line could be read. See under the list.") : t("Drawn from your list."), true);

    return { drawn, problems };
  }

  /* ---------------------------------------------------------------- links, and somebody else's chart */

  /** The part of the address that holds the whole chart, without its pictures. */
  toLink(): string {
    this.commitName();
    const { chart, ways } = this.desk.get();

    return toLink(chart, ways);
  }

  /** Another link was followed while the page is open. */
  visit(hash: string) {
    const { reader, shelf } = this.#env;
    const link = fromLink(hash, reader);

    if (!link) return;

    this.cancelName();
    this.keepNow();
    const kept = shelf.here;
    this.#set({ guest: true, eye: null, open: null, toast: null, mine: kept !== null && holdsWork(kept.sheet.chart) });
    this.desk.show(asSent(link), true);
    this.#tellProblems(link.problems.length);
  }

  /** "Change it": their chart is this browser's now, and the one that was being made is put aside, not written over. */
  takeOver() {
    const { reader, shelf, leaveLink, count } = this.#env;
    const { t } = reader;
    const kept = shelf.here;

    if (kept && holdsWork(kept.sheet.chart)) shelf.putAside(kept);

    this.#started = true;
    count("chart_started", { from: "link" });
    leaveLink();
    this.#set({ guest: false, eye: null, seen: { name: true, arrow: true, face: true }, aside: shelf.aside !== null });
    this.keepNow();
    this.#tell(t("This copy is yours to change."));
  }

  /** "Make my own", "Back to mine": this browser's chart again, or the example when it has none. */
  goHome() {
    const { shelf, leaveLink } = this.#env;
    const kept = shelf.here;
    leaveLink();
    this.#set({ guest: false, eye: null, toast: null });
    this.desk.show(kept?.sheet ?? this.#example(), kept === null);
  }

  /** The chart that was put aside comes back, and this one takes its place there. */
  swap() {
    const { shelf } = this.#env;
    this.open(null);
    const { aside } = shelf;

    if (!aside) return;

    const { look, seen } = this.#room;
    shelf.putAside({ sheet: this.desk.get(), look, seen });
    this.desk.show(aside.sheet, false);
    this.keepNow();
  }
}

export const ONE_FEELS = clientMsg("{one} about {other}: {words}");
export const BOTH_FEEL = clientMsg("{one} and {other}: {words}");
const NOTHING_YET = clientMsg("There's nothing here yet.");

/** A chart from a link, as whoever sent it left it. All of it is theirs, so nothing on it asks to be typed over. */
function asSent({ chart, ways }: NonNullable<ReturnType<typeof fromLink>>): Fresh | Sheet {
  const theirs: Fresh = {
    chart: { ...chart, people: chart.people.map((p) => ({ ...p, own: true })), ties: chart.ties.map((t) => ({ ...t, own: true })) },
    cast: null,
    titled: true,
    pictures: {},
  };

  return chart.hand ? { ...theirs, ways: ways ?? {}, shrink: 1 } : theirs;
}
