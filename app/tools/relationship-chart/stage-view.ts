/**
 * The chart on the screen: how it moves from one arrangement to the next, what a finger lands on, and where the things
 * that lie over it go (its buttons, the name being typed, the bubble that points). React hands it what to show and never
 * hears of a frame; it tells back what was touched (`Told`).
 */
import type { Desk } from "@/lib/relationship-chart/desk";
import { drawChart, PAINT, type Faces, type Focus, type Look } from "@/lib/relationship-chart/draw";
import { along, pathBetween, toBox, toPath, type Box } from "@/lib/relationship-chart/geometry";
import { TALL, WIDE, type Chart, type Hand, type Point, type Ways } from "@/lib/relationship-chart/model";
import { clearSpot, heldIn } from "@/lib/relationship-chart/places";
import { sceneOf, type Moment, type Scene, type SceneNode } from "@/lib/relationship-chart/scene";
import { FONT, type Measures } from "@/lib/relationship-chart/sizes";
import { seatsFor, type BubbleSize, type Coach } from "./coach";
import { KEYS, TITLE, type Naming, type Touched } from "./maker";
import type { Span } from "./reveal";

export type Showing = {
  desk: Desk;
  look: Look;
  faces: Faces;
  focus: Focus | null;
  naming: Naming | null;
  coach: Coach | null;
  /** Somebody else's chart: to look at only. */
  guest: boolean;
};

/** The elements it places. All of them stand on the page for as long as the chart does. */
export type Parts = Readonly<Record<"stage" | "canvas" | "faces" | "title" | "over", HTMLElement>> & { canvas: HTMLCanvasElement };

export type Told = {
  touched: (what: Touched | null) => void;
  /** A face is under the finger, maybe over another's. */
  carried: (what: { id: string; over: string | null } | null) => void;
  /** It was put down somewhere. `keys`: one press of an arrow key among several. */
  putDown: (id: string, at: Point, keys: boolean) => void;
  /** It was dropped on another's face. */
  linked: (from: string, to: string) => void;
};

/** How far from something a finger may land and still mean it, and how far it may move and still be a touch: CSS pixels. */
const FINGER = 20;
const TOUCH = 7;
const ARRIVES_MS = 440;

/** A frame this late, and the drawing gets coarser for as long as things move. */
const LATE_MS = 45;
const COARSE = 0.55;

const calm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const eased = (t: number): number => 1 - (1 - t) ** 3;

/** A little past its size and back: how a new face arrives. */
const sprung = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);
const within = (n: number): number => Math.min(1, Math.max(0, n));

/** Where everything was when it set out, and since when it's been on its way. */
type Trip = {
  began: number;
  ms: number;
  end: number;
  places: NonNullable<Moment["places"]>;
  grown: NonNullable<Moment["grown"]>;
  ways: Ways;
  r: number;
  unit: number;
  /** Milliseconds each new face or arrow waits, so an arriving chart comes one after the other. */
  waits: Readonly<Record<string, number>>;
};

type Drawn = { scene: Scene; ways: Ways };

type Carried = {
  id: string;
  /** Where it was, where the finger has it, and where it's drawn: on its way there after it jumped. */
  home: Point;
  to: Point;
  now: Point;
  grip: Point;
  over: string | null;
  jumped: boolean;
};

type Press = { pointer: number; x: number; y: number; at: Point; what: Touched | null; moved: boolean };

/** An arriving chart: the faces one by one, then each arrow drawn on from one to the other. */
function arrivals({ people, ties }: Chart): Record<string, number> {
  const faces = people.map((p, i): [string, number] => [p.id, 60 + i * 80]);
  const arrows = ties.map((t, i): [string, number] => [t.id, 260 + people.length * 70 + Math.min(i * 90, 900)]);

  return Object.fromEntries([...faces, ...arrows]);
}

export class StageView {
  readonly #parts: Parts;
  readonly #hand: Hand;
  readonly #told: Told;
  readonly #sheet = document.createElement("canvas");
  readonly #leave = new AbortController();
  readonly #sizes: ResizeObserver;
  #now: Showing | null = null;
  #drawn: Drawn | null = null;
  #trip: Trip | null = null;
  #carried: Carried | null = null;
  #press: Press | null = null;
  #frame = 0;
  #lastFrame = 0;
  #late = false;
  /** How wide the chart is on the page, in CSS pixels. */
  #width = 0;

  constructor(parts: Parts, hand: Hand, told: Told) {
    this.#parts = parts;
    this.#hand = hand;
    this.#told = told;
    this.#sizes = new ResizeObserver(this.#measure);
    this.#sizes.observe(parts.stage);
    this.#measure();
    this.#listen();
  }

  stop() {
    cancelAnimationFrame(this.#frame);
    this.#sizes.disconnect();
    this.#leave.abort();
  }

  show(next: Showing) {
    const before = this.#now;
    this.#now = next;

    if (before?.desk.move.count !== next.desk.move.count) this.#setOut(next.desk);

    this.#paint();
  }

  /** Where some characters, or the whole chart, are in the window right now. */
  placeOf(ids: readonly string[]): Span {
    const { top, bottom } = this.#parts.stage.getBoundingClientRect();
    const nodes = this.#drawn?.scene.nodes.filter((n) => ids.includes(n.id)) ?? [];

    if (!nodes.length) return { top, bottom };

    const k = this.#scale;

    return { top: top + Math.min(...nodes.map((n) => n.y - n.r)) * k - 8, bottom: top + Math.max(...nodes.map((n) => n.at.y1)) * k + 8 };
  }

  /** CSS pixels to one of the picture's units. */
  get #scale(): number {
    return this.#width / WIDE;
  }

  readonly #measure = () => {
    this.#width = this.#parts.stage.clientWidth;
    this.#paint();
  };

  readonly #paint = () => {
    if (!this.#frame && this.#now) this.#frame = requestAnimationFrame(this.#draw);
  };

  /* ---------------------------------------------------------------- moving */

  /** From what's on the screen to where the chart has everything now. */
  #setOut({ chart, move: { ms, arriving } }: Pick<Desk, "chart" | "move">) {
    const from = arriving ? null : this.#drawn;

    // The first one on the page stands there from the start, unless it's one that arrives.
    if (calm() || !(arriving || from)) {
      this.#trip = null;

      return;
    }

    const waits = arriving ? arrivals(chart) : {};

    this.#trip = {
      began: performance.now(),
      ms: arriving ? 1 : ms,
      end: Math.max(ms, ...Object.values(waits).map((wait) => wait + ARRIVES_MS), ARRIVES_MS),
      places: Object.fromEntries(from?.scene.nodes.map((n) => [n.id, { x: n.x, y: n.y, pop: n.pop }]) ?? []),
      grown: Object.fromEntries(from?.scene.ties.map((t) => [t.id, t.grown]) ?? []),
      ways: from?.ways ?? {},
      r: from?.scene.M.r ?? 0,
      unit: from?.scene.M.unit ?? 0,
      waits,
    };
  }

  /** Where everything is at this moment. */
  #at(time: number, { chart, M, ways }: Desk): Moment & { M: Measures; ways: Ways } {
    const trip = this.#trip;
    const passed = trip ? time - trip.began : 0;

    if (!trip || passed >= trip.end) {
      this.#trip = null;

      return { M, ways };
    }

    const along = eased(within(passed / trip.ms));
    const since = (id: string) => within((passed - (trip.waits[id] ?? 0)) / ARRIVES_MS);

    return {
      M: trip.r ? { ...M, r: mix(trip.r, M.r, along), unit: mix(trip.unit, M.unit, along) } : M,
      places: Object.fromEntries(
        chart.people.map((p) => {
          const from = trip.places[p.id];

          return [p.id, from ? { x: mix(from.x, p.x, along), y: mix(from.y, p.y, along), pop: mix(from.pop, 1, along) } : { x: p.x, y: p.y, pop: sprung(since(p.id)) }];
        }),
      ),
      grown: Object.fromEntries(chart.ties.map((t) => [t.id, trip.ways[t.id] ? mix(trip.grown[t.id] ?? 1, 1, along) : eased(since(t.id))])),
      ways: Object.fromEntries(
        chart.ties.map((t) => {
          const [from, to] = [trip.ways[t.id], ways[t.id]];

          return [t.id, from ? { ...to, bow: mix(from.bow, to.bow, along), at: mix(from.at, to.at, along) } : to];
        }),
      ),
    };
  }

  readonly #draw = (time: number) => {
    this.#frame = 0;
    const now = this.#now;

    if (!now || !this.#width) return;

    const { desk, look, faces, focus, naming } = now;
    const { M, ways, places, grown } = this.#at(time, desk);
    const chart = this.#asTyped(desk.chart, naming);
    const scene = sceneOf(chart, M, ways, { places: this.#withCarried(chart, places), grown });
    this.#drawn = { scene, ways };
    const ctx = this.#sized(time);

    if (!ctx) return;

    drawChart(ctx, scene, { hand: this.#hand, look, faces, focus, hidden: naming?.id, sheet: this.#sheet });
    this.#drawDots(ctx, now, scene);
    this.#drawPull(ctx, now, scene);
    this.#seat(now, scene);

    if (this.#moving) this.#paint();
  };

  get #moving(): boolean {
    return this.#trip !== null || this.#carried !== null;
  }

  /** The canvas at the screen's own sharpness, or coarser while things move on a phone that can't keep up. */
  #sized(time: number): CanvasRenderingContext2D | null {
    const { canvas } = this.#parts;
    const took = time - this.#lastFrame;

    if (this.#moving && this.#lastFrame && took > LATE_MS && took < 400) this.#late = true;

    this.#lastFrame = this.#moving ? time : 0;
    const sharp = Math.min(3, window.devicePixelRatio || 1) * (this.#late && this.#moving ? COARSE : 1);
    const width = Math.round(this.#width * sharp);

    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round((width * TALL) / WIDE);
    }

    const ctx = canvas.getContext("2d");
    ctx?.setTransform(width / WIDE, 0, 0, width / WIDE, 0, 0);

    return ctx;
  }

  /** The letter on somebody's face follows the name as it's typed. */
  #asTyped(chart: Chart, naming: Naming | null): Chart {
    const typed = naming?.text.trim();

    return naming && typed ? { ...chart, people: chart.people.map((p) => (p.id === naming.id ? { ...p, name: typed } : p)) } : chart;
  }

  /* ---------------------------------------------------------------- what's drawn on the screen and never in the picture */

  /** Dots under the example's own names: they're there to be typed over. */
  #drawDots(ctx: CanvasRenderingContext2D, { desk, look, guest, naming }: Showing, { M, nodes }: Scene) {
    if (guest || this.#carried) return;

    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = PAINT[look].muted;
    ctx.lineCap = "round";

    const under = (x: number, y: number, line: string, font: string, dot: number) => {
      const wide = this.#hand.width(line, font);
      ctx.lineWidth = dot;
      ctx.setLineDash([0.1, dot * 2.5]);
      ctx.beginPath();
      ctx.moveTo(x - wide / 2, y);
      ctx.lineTo(x + wide / 2, y);
      ctx.stroke();
    };

    for (const { id, person, pop, x, at, name } of nodes) {
      if (!person.own && pop >= 0.9 && naming?.id !== id) under(x, at.y1 + 5 * M.unit, name.lines[name.lines.length - 1], FONT.name(this.#hand, name.size), 6 * Math.max(0.8, M.unit));
    }

    const { lines, size, bottom } = M.title;

    if (!desk.titled && lines.length && naming?.id !== TITLE) under(WIDE / 2, bottom - 10, lines[lines.length - 1], FONT.title(this.#hand, size), 7);

    ctx.restore();
  }

  /** The line that letting go would draw, from the face under the finger to the one it's over. */
  #drawPull(ctx: CanvasRenderingContext2D, { look }: Showing, { M, nodes }: Scene) {
    const from = nodes.find((n) => n.id === this.#carried?.id);
    const to = nodes.find((n) => n.id === this.#carried?.over);

    if (!from || !to) return;

    const { ring, accent } = PAINT[look];
    const path = pathBetween(from, to, 0, 30);
    const end = along(path, path.length);
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();

    for (let i = 0; i < path.count; i++) ctx.lineTo(path.xs[i], path.ys[i]);

    for (const [width, colour] of [[30, ring] as const, [15, accent] as const]) {
      ctx.lineWidth = width * M.unit;
      ctx.strokeStyle = colour;
      ctx.stroke();
    }

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(end.x, end.y, 26 * M.unit, 0, 7);
    ctx.fill();
    ctx.lineWidth = 14 * M.unit;
    ctx.beginPath();
    ctx.arc(to.x, to.y, to.r + 14 * M.unit, 0, 7);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------------------------------------------------------- what lies over the drawing */

  /** The buttons, the name being typed and the bubble go where the drawing has what they're for. */
  #seat({ naming, coach }: Showing, scene: Scene) {
    const { faces, title, over } = this.#parts;
    const k = this.#scale;

    for (const button of faces.querySelectorAll<HTMLElement>("[data-id]")) {
      const node = scene.nodes.find((n) => n.id === button.dataset.id);

      if (!node) continue;

      const size = Math.max(44, node.r * 2 * k);
      button.style.width = button.style.height = `${size}px`;
      button.style.transform = `translate(${node.x * k - size / 2}px, ${node.y * k - size / 2}px)`;
    }

    const { top, bottom, width } = scene.M.title;
    const wide = Math.max(200, width);
    title.style.left = `${((WIDE - wide) / 2) * k}px`;
    title.style.width = `${wide * k}px`;
    title.style.top = `${(top - 26) * k}px`;
    title.style.height = `${Math.max(40, (bottom - top + 26) * k)}px`;
    const field = over.querySelector("input");

    if (naming && field) this.#seatField(field, naming, scene);

    const bubble = over.querySelector<HTMLElement>("[data-side]");

    if (coach && bubble) this.#seatBubble(bubble, coach, scene);
  }

  #seatField(field: HTMLInputElement, { id }: Naming, { M, nodes }: Scene) {
    const node = nodes.find((n) => n.id === id);

    if (id !== TITLE && !node) return;

    const k = this.#scale;
    // A phone zooms in on a field with letters under 16px.
    const size = Math.round(node ? Math.max(17, node.name.size * k) : Math.max(22, Math.min(34, M.title.size * k)));
    const font = node ? FONT.name(this.#hand, size) : FONT.title(this.#hand, size);
    const width = Math.min(this.#width - 12, Math.max(node ? 124 : 210, this.#hand.width(field.value || " ", font) + size * 1.5));
    const x = (node?.x ?? WIDE / 2) * k;
    const y = node ? node.at.y0 * k - 5 : (M.title.top - 20) * k;
    field.style.font = font;
    field.style.width = `${width}px`;
    field.style.left = `${Math.max(6, Math.min(this.#width - width - 6, x - width / 2))}px`;
    field.style.top = `${Math.min(y, TALL * k - size * 1.7 - 6)}px`;
  }

  #seatBubble(bubble: HTMLElement, coach: Coach, scene: Scene) {
    const k = this.#scale;

    const seats = seatsFor(coach, scene, this.#now?.faces ?? {}, [this.#bubbleSize(bubble, true), this.#bubbleSize(bubble, false)]);
    const seat = seats.find(({ x, y, h }) => this.#inSight({ x, y: y - h / 2 }) && this.#inSight({ x, y: y + h / 2 })) ?? seats[0];
    bubble.style.visibility = seat ? "visible" : "hidden";

    if (!seat) return;

    bubble.dataset.side = seat.side;
    bubble.toggleAttribute("data-line", seat.line);
    bubble.style.width = seat.line ? "" : `${seat.w * k}px`;
    bubble.style.setProperty("--at", `${seat.tail}%`);
    bubble.style.transform = `translate(${(seat.x - seat.w / 2) * k}px, ${(seat.y - seat.h / 2) * k}px)`;
  }

  /** The bubble with its words on one line, or on two and no wider than the longer of them: a box that wraps stays as wide as it may be. */
  #bubbleSize(bubble: HTMLElement, line: boolean): BubbleSize {
    const k = this.#scale;
    bubble.style.width = "";
    bubble.toggleAttribute("data-line", line);
    const words = document.createRange();
    words.selectNodeContents(bubble);
    const { paddingLeft, paddingRight } = getComputedStyle(bubble);
    const wide = Math.ceil(words.getBoundingClientRect().width + parseFloat(paddingLeft) + parseFloat(paddingRight)) + 1;

    return { line, w: wide / k, h: bubble.offsetHeight / k };
  }

  /** Whether this point of the chart is in the window with nothing of the page over it: not its header, not the tools. */
  #inSight({ x, y }: Point): boolean {
    const { stage } = this.#parts;
    const { left, top } = stage.getBoundingClientRect();

    return stage.contains(document.elementFromPoint(left + x * this.#scale, top + y * this.#scale));
  }

  /* ---------------------------------------------------------------- what a finger lands on */

  #unitsOf({ clientX, clientY }: MouseEvent): Point {
    const { left, top } = this.#parts.stage.getBoundingClientRect();

    return { x: (clientX - left) / this.#scale, y: (clientY - top) / this.#scale };
  }

  /** The nearest thing within a fingertip: a face, a name, an arrow's words, its line, the title. */
  #under({ x, y }: Point): Touched | null {
    if (!this.#drawn) return null;

    const { M, nodes, ties } = this.#drawn.scene;
    const { title } = M;
    const titleBox: Box = { x0: (WIDE - title.width) / 2, y0: title.top, x1: (WIDE + title.width) / 2, y1: title.bottom };

    const near: { what: Touched; far: number }[] = [
      ...nodes.flatMap((n) => [
        { what: { kind: "face" as const, id: n.id }, far: Math.max(0, Math.hypot(x - n.x, y - n.y) - n.r) },
        { what: { kind: "name" as const, id: n.id }, far: toBox(x, y, { ...n.at, y0: n.at.y0 + 4 }) },
      ]),
      ...ties.flatMap((t) => [
        { what: { kind: "tie" as const, id: t.id }, far: toBox(x, y, t.label) },
        // Words and faces come before a line that's as near.
        { what: { kind: "tie" as const, id: t.id }, far: toPath(x, y, t.path) + 12 },
      ]),
      ...(title.lines.length ? [{ what: { kind: "title" as const }, far: toBox(x, y, titleBox) }] : []),
    ];

    const best = near.reduce((a, b) => (b.far < a.far ? b : a));

    return best.far <= FINGER / this.#scale ? best.what : null;
  }

  #listen() {
    const { stage, faces } = this.#parts;
    const { signal } = this.#leave;
    stage.addEventListener("pointerdown", this.#down, { signal });
    stage.addEventListener("pointermove", this.#move, { signal });
    stage.addEventListener("pointerup", this.#up, { signal });
    stage.addEventListener("pointercancel", this.#cancel, { signal });
    stage.addEventListener("click", this.#click, { signal });
    faces.addEventListener("keydown", this.#key, { signal });
  }

  readonly #down = (e: PointerEvent) => {
    if (!e.isPrimary || e.button || e.target instanceof HTMLInputElement) return;

    // Taken now: leaving a name that was being typed can move everything before the click comes.
    const at = this.#unitsOf(e);
    this.#press = { pointer: e.pointerId, x: e.clientX, y: e.clientY, at, what: this.#under(at), moved: false };
  };

  readonly #move = (e: PointerEvent) => {
    const press = this.#press;

    if (!press) {
      if (e.pointerType === "mouse") this.#parts.stage.dataset.under = this.#under(this.#unitsOf(e))?.kind ?? "";

      return;
    }

    if (e.pointerId !== press.pointer) return;

    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TOUCH) {
      press.moved = true;

      if (press.what?.kind === "face" && !this.#now?.guest) this.#lift(press.what.id, press.at, e.pointerId);
    }

    if (this.#carried) this.#carry(this.#carried, this.#unitsOf(e));
  };

  readonly #up = (e: PointerEvent) => {
    if (this.#carried && e.pointerId === this.#press?.pointer) this.#putDown(this.#carried);
  };

  readonly #cancel = () => {
    this.#press = null;

    if (this.#carried) this.#letGo();
  };

  readonly #click = (e: MouseEvent) => {
    const press = this.#press;
    this.#press = null;

    if (!(e.target instanceof Element) || e.target instanceof HTMLInputElement) return;

    if (press) {
      if (!press.moved) this.#told.touched(press.what);

      return;
    }

    // From a keyboard or a screen reader: the button itself says what was meant.
    const id = e.target.closest<HTMLElement>("[data-id]")?.dataset.id;

    if (id) this.#told.touched({ kind: "face", id });
    else if (e.target.closest("button") === this.#parts.title) this.#told.touched({ kind: "title" });
  };

  /* ---------------------------------------------------------------- carrying a face */

  #node(id: string): SceneNode | undefined {
    return this.#drawn?.scene.nodes.find((n) => n.id === id);
  }

  #lift(id: string, grip: Point, pointer: number) {
    const node = this.#node(id);
    const person = this.#now?.desk.chart.people.find((p) => p.id === id);

    if (!node || !person) return;

    this.#trip = null;
    const at = { x: node.x, y: node.y };
    this.#carried = { id, home: { x: person.x, y: person.y }, to: at, now: { ...at }, grip: { x: grip.x - at.x, y: grip.y - at.y }, over: null, jumped: false };

    try {
      this.#parts.stage.setPointerCapture(pointer);
    } catch {
      // The finger is already gone.
    }

    this.#told.carried({ id, over: null });
  }

  #carry(carried: Carried, { x, y }: Point) {
    const { id, home, grip } = carried;
    const over = this.#drawn?.scene.nodes.find((n) => n.id !== id && Math.hypot(x - n.x, y - n.y) < n.r * 1.15)?.id ?? null;
    const { desk } = this.#now!;
    // Over somebody else's face it means a line, so the face itself goes back to where it was.
    carried.to = over ? home : heldIn(desk.M, id, x - grip.x, y - grip.y);

    if (over !== carried.over) {
      carried.over = over;
      carried.jumped = true;
      this.#told.carried({ id, over });
    }

    this.#paint();
  }

  #withCarried(chart: Chart, places: Moment["places"]): Moment["places"] {
    const carried = this.#carried;

    if (!carried) return places;

    const { id, now, to } = carried;
    const step = carried.jumped && !calm() ? 0.38 : 1;
    now.x = mix(now.x, to.x, step);
    now.y = mix(now.y, to.y, step);

    if (Math.hypot(now.x - to.x, now.y - to.y) < 6) carried.jumped = false;

    return { ...(places ?? Object.fromEntries(chart.people.map((p) => [p.id, { x: p.x, y: p.y, pop: 1 }]))), [id]: { ...now, pop: 1 } };
  }

  #putDown({ id, over, to, home }: Carried) {
    this.#letGo();

    if (over) return this.#told.linked(id, over);

    const { chart, M } = this.#now!.desk;
    const spot = clearSpot(chart, M, id, to.x, to.y);

    if (Math.hypot(spot.x - home.x, spot.y - home.y) >= 4) this.#told.putDown(id, spot, false);
  }

  /** The face leaves the finger, and glides from there to wherever it belongs. */
  #letGo() {
    const { desk } = this.#now!;
    this.#carried = null;
    this.#setOut({ chart: desk.chart, move: { ...desk.move, ms: 300, arriving: false } });
    this.#told.carried(null);
    this.#paint();
  }

  /** The arrow keys move a face a step, a small one with Shift, and past somebody in the way rather than onto them. */
  readonly #key = (e: KeyboardEvent) => {
    const step = KEYS.get(e.key);
    const id = e.target instanceof HTMLElement ? e.target.dataset.id : undefined;
    const person = this.#now?.desk.chart.people.find((p) => p.id === id);

    if (!step || !person || this.#now?.guest) return;

    e.preventDefault();
    const { chart, M } = this.#now!.desk;
    const by = e.shiftKey ? 12 : 48;

    for (let far = by; far < WIDE; far += by) {
      const want = heldIn(M, person.id, person.x + step[0] * far, person.y + step[1] * far);
      const spot = clearSpot(chart, M, person.id, want.x, want.y);
      const gone = (spot.x - person.x) * step[0] + (spot.y - person.y) * step[1];

      if (gone > (far === by ? 0 : by * 0.8)) return this.#told.putDown(person.id, spot, true);
    }
  };
}
