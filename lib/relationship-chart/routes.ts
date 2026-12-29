/**
 * How each arrow on a chart bows, and where along it its words sit, so that lines can be followed and every word read.
 *
 * Each arrow has a handful of ways it could go, with what each costs on its own (over a face, off the edge, hiding its
 * own head) and against every other arrow's (crossing it, running along it, words on words). They settle one at a time
 * into the cheapest; then a troubled one is knocked loose, with a neighbour or two, for as long as that helps.
 */
import { along, covered, crossing, hugging, inBox, intoFace, nodeAt, pathBetween, shared, toPath, wordsAt, type Box, type Node, type Path } from "./geometry";
import { dice, TALL, WIDE, type Chart, type Tie, type Way, type Ways } from "./model";
import { CORNER, type Measures, type WordsBlock } from "./sizes";

/** An arrowhead's length, on a chart of six. */
export const HEAD = 42;

/** The places words may take along their line, the middle first. */
const STOPS = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8];

/** While people are still being moved about, fewer of them, and fewer still for words beside a line. */
const FEWER = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74];
const BESIDE = [0.5, 0.38, 0.62];
const SIDES = [0, 1, -1];

/** From this much, a way is out of the question unless there's no other: words on a face or off the picture. */
const HOPELESS = 2000;

/** One place for an arrow's words, and what's wrong with it. */
type Seat = Box & Way & { cost: number };

/** One way an arrow could go: its line, what that costs, and the places its words could take, the cheapest first. */
type Course = {
  /** Which arrow's, and which of all the courses this is. */
  arrow: number;
  id: number;
  path: Path;
  cost: number;
  seats: Seat[];
  /** Where its head is, and its tail's head when it goes both ways. */
  hx: number;
  hy: number;
  tx: number;
  ty: number;
  both: boolean;
};

/** The course an arrow takes for now, and where its words sit on it. */
type Going = { course: Course; seat: Seat };

/** The chart gives the seed: who's on it, and what they feel. */
export function seedOf(chart: Chart): string {
  const place = new Map(chart.people.map((p, i) => [p.id, i]));

  return chart.people.map((p) => p.name).join("|") + chart.ties.map((t) => `${place.get(t.a)}>${place.get(t.b)}${t.kind}${t.words}`).join("|");
}

/** What a line costs by itself: how far it bows, how short it is, whose face or name it runs behind, what edge it nears. */
function lineCost(path: Path, bow: number, wish: number, far: number, back: boolean, [a, b]: readonly [Node, Node], nodes: readonly Node[], M: Measures, rough: boolean): number {
  let cost = (back ? Math.abs(bow - wish) * 0.13 + (bow < 0 ? 46 : 0) : Math.abs(bow) * 0.1) + Math.max(0, Math.abs(bow) / far - 0.26) * 240;
  cost += path.tight ? 700 : Math.max(0, 230 - path.length) * 0.9 + Math.max(0, 120 - path.length) * 3;

  for (const node of nodes) {
    if (node === a || node === b) continue;

    if (path.x1 < Math.min(node.x - node.r, node.at.x0) - 30 || path.x0 > Math.max(node.x + node.r, node.at.x1) + 30 || path.y1 < node.y - node.r - 30 || path.y0 > node.at.y1 + 30) continue;

    const clear = toPath(node.x, node.y, path) - node.r;

    if (clear < 6) cost += 420 + (6 - clear) * 2;
    else if (clear < 26) cost += (26 - clear) * 3;

    const name = covered(path, node.at.x0 - 4, node.at.y0 - 2, node.at.x1 + 4, node.at.y1 + 2);

    if (name > 0) cost += 330 + name;
  }

  for (let i = 0; i < path.count; i++) {
    const x = path.xs[i];
    const y = path.ys[i];

    if (x < 46 || x > WIDE - 46 || y < M.title.bottom + 6 || y > TALL - 92) cost += rough ? 120 : 60;
    else if (x > CORNER.x0 && y > CORNER.y0) cost += 40;
  }

  return cost;
}

/** Where a line goes under a box that sits on it, as distances along it: [in, out]. `i`: the point after the box's middle. */
function underBox(path: Path, box: Box, i: number): [number, number] {
  const [x0, y0, x1, y1] = [box.x0 - 5, box.y0 - 5, box.x1 + 5, box.y1 + 5];
  const inside = (k: number) => path.xs[k] > x0 && path.xs[k] < x1 && path.ys[k] > y0 && path.ys[k] < y1;
  let last = i;

  while (last < path.count - 1 && inside(last)) last++;

  const leaving = inBox(path.xs[last - 1], path.ys[last - 1], path.xs[last], path.ys[last], x0, y0, x1, y1);
  let first = i - 1;

  while (first > 0 && inside(first)) first--;

  const entering = inBox(path.xs[first], path.ys[first], path.xs[first + 1], path.ys[first + 1], x0, y0, x1, y1);

  return [
    path.run[first] + (entering ? entering[0] : 1) * (path.run[first + 1] - path.run[first]),
    path.run[last - 1] + (leaving ? leaving[1] : 0) * (path.run[last] - path.run[last - 1]),
  ];
}

/** Words beside their line belong to it when they're right beside it for a good stretch: not by a corner, not adrift. */
function strayCost(path: Path, seat: Box): number {
  let near = Infinity;
  let beside = 0;

  for (let i = 1; i < path.count; i++) {
    const x = (path.xs[i] + path.xs[i - 1]) / 2;
    const y = (path.ys[i] + path.ys[i - 1]) / 2;
    const far = Math.hypot(Math.max(seat.x0 - x, 0, x - seat.x1), Math.max(seat.y0 - y, 0, y - seat.y1));

    if (far < near) near = far;

    if (far < 36) beside += path.run[i] - path.run[i - 1];
  }

  return (near > 18 ? (near - 18) * 3 : 0) + (beside < 120 ? (120 - beside) * 0.8 : 0);
}

/** What a course is made for: the arrow, its two people, and everybody else. */
type Setting = { tie: Tie; back: boolean; blocks: readonly WordsBlock[]; nodes: readonly Node[]; M: Measures; rough: boolean; still: Way | null };

/** Every place an arrow's words could take on one line, the cheapest first. */
function seatsOn(path: Path, bow: number, { tie, back, blocks, nodes, M, rough, still }: Setting, most: number): Seat[] {
  const head = along(path, path.length);
  const tail = along(path, 0);
  const wish = back ? 0.45 : 0.5;
  const seats: Seat[] = [];
  let good = 0;

  blocks.forEach((block, rows) => {
    if (still && rows !== Math.min(still.rows, blocks.length - 1)) return;

    for (const at of still ? [still.at] : rough ? FEWER : STOPS) {
      for (const side of still ? [still.side] : SIDES) {
        if (!still && side && (rough ? !BESIDE.includes(at) : at < 0.3 || at > 0.7)) continue;

        const c = wordsAt(path, at, side, block.w, block.h);
        const seat: Seat = { x0: c.x - block.w / 2, y0: c.y - block.h / 2, x1: c.x + block.w / 2, y1: c.y + block.h / 2, bow, at, side, rows, cost: 0 };
        let cost = Math.abs(at - wish) * 62 + [0, 4, 17][block.rows - 1] + Math.max(0, block.w - 560) * 0.05 + (side ? 42 : 0);

        // A phrase that fits on one short line looks odd broken in two.
        if (block.rows > 1 && blocks[0].rows === 1 && blocks[0].w < 420) cost += 15;

        const off = Math.max(0, M.area.x0 - seat.x0) + Math.max(0, seat.x1 - M.area.x1) + Math.max(0, M.area.y0 - 8 - seat.y0) + Math.max(0, seat.y1 - M.area.y1);

        if (off > 0) cost += 2600 + off * 12;

        if (seat.x1 > CORNER.x0 && seat.y1 > CORNER.y0) cost += 900;

        for (const node of nodes) {
          if (seat.x1 < node.left - 13 || seat.x0 > node.right + 13 || seat.y1 < node.y - node.r - 13 || seat.y0 > node.at.y1 + 13) continue;

          const into = intoFace(seat, node, 13);

          if (into > 0) cost += 2200 + into * 14;

          const over = shared(seat, node.at.x0 - 9, node.at.y0 - 3, node.at.x1 + 9, node.at.y1 + 9);

          if (over > 0) cost += 2200 + over * 0.12;
        }

        if (cost < HOPELESS) good++;
        else if (good > 3) continue;

        const near = (x: number, y: number) => x > seat.x0 - 12 && x < seat.x1 + 12 && y > seat.y0 - 12 && y < seat.y1 + 12;

        // On its own line, it has to come out on both sides of the words, the head and a little of the shaft above all.
        const [enter, leave] = side ? [path.length, 0] : underBox(path, seat, c.i);

        if (side) {
          const under = covered(path, seat.x0 - 5, seat.y0 - 5, seat.x1 + 5, seat.y1 + 5);

          if (under > 0) cost += 30 + under * 0.4;
        }

        // A bowed line can come back under them: never at its head.
        if (near(head.x - head.tx * 22, head.y - head.ty * 22)) cost += 1500;

        if (tie.both && near(tail.x + tail.tx * 22, tail.y + tail.ty * 22)) cost += 1500;

        if (leave > enter) {
          const after = path.length - leave;
          const need = HEAD * M.unit + 26;

          if (after < need) cost += (need - after) * 7;

          const needBefore = tie.both ? need : 44;

          if (enter < needBefore) cost += (needBefore - enter) * (tie.both ? 7 : 5);

          // Enough of it to see which kind of line it is.
          const seen = Math.max(0, after - HEAD * M.unit) + enter;

          if (seen < 130) cost += (130 - seen) * 0.35;
        }

        if (side) cost += strayCost(path, seat);

        seats.push({ ...seat, cost });
      }
    }
  });

  return seats.sort((x, y) => x.cost - y.cost).slice(0, most);
}

/** Every arrow's courses, the cheapest first. `held`: the way an arrow has to keep, for those that aren't to move. */
function coursesOf(chart: Chart, M: Measures, nodes: readonly Node[], held: ((tie: Tie) => Way | null) | null, rough: boolean): Course[][] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const arrows = new Set(chart.ties.map((t) => `${t.a}>${t.b}`));
  const most = chart.ties.length > 18 ? 44 : 60;

  return chart.ties.map((tie, arrow) => {
    const a = byId.get(tie.a)!;
    const b = byId.get(tie.b)!;
    const back = arrows.has(`${tie.b}>${tie.a}`);
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const wish = back ? Math.max(44, Math.min(96, far * 0.095)) : 0;
    const bows = back ? [wish, 40, 66, 98, 136, 182, 240, 310, 400, -56, -110, -190] : [0, 34, -34, 72, -72, 118, -118, 175, -175, 245, -245, 330, -330];
    const still = held?.(tie) ?? null;
    const setting: Setting = { tie, back, blocks: M.words[tie.id], nodes, M, rough, still };

    const lines = (still ? [still.bow] : bows)
      .filter((bow) => still || Math.abs(bow) <= far * 0.62 || bow === wish)
      .map((bow) => {
        const path = pathBetween(a, b, bow, rough ? 13 : 26);

        return { bow, path, cost: lineCost(path, bow, wish, far, back, [a, b], nodes, M, rough) };
      })
      .sort((x, y) => x.cost - y.cost);

    return lines
      .slice(0, rough ? 8 : lines.length)
      .map(({ bow, path, cost }) => {
        const head = along(path, path.length);
        const tail = along(path, 0);

        return {
          arrow,
          id: 0,
          path,
          cost,
          seats: seatsOn(path, bow, setting, most),
          hx: head.x - head.tx * 20,
          hy: head.y - head.ty * 20,
          tx: tail.x + tail.tx * 20,
          ty: tail.y + tail.ty * 20,
          both: tie.both,
        };
      })
      .sort((x, y) => x.cost + x.seats[0].cost - (y.cost + y.seats[0].cost));
  });
}

/** Words standing beside their own line must not look like they belong to somebody else's. */
function besideAnother(seat: Seat, path: Path): number {
  if (path.x1 < seat.x0 - 32 || path.x0 > seat.x1 + 32 || path.y1 < seat.y0 - 32 || path.y0 > seat.y1 + 32) return 0;

  let near = 32;

  for (let i = 0; i < path.count; i++) {
    const dx = Math.max(seat.x0 - path.xs[i], 0, path.xs[i] - seat.x1);
    const dy = Math.max(seat.y0 - path.ys[i], 0, path.ys[i] - seat.y1);

    if (dx < near && dy < near) near = Math.min(near, Math.hypot(dx, dy));
  }

  return near < 32 ? 26 + (32 - near) * 2.4 : 0;
}

/** One arrow's words over another's line, worst of all over its head. `mate`: the two are there and back. */
function wordsOver(seat: Seat, other: Course, mate: boolean): number {
  const length = covered(other.path, seat.x0 - 3, seat.y0 - 3, seat.x1 + 3, seat.y1 + 3);

  if (!length) return seat.side ? besideAnother(seat, other.path) : 0;

  const on = (x: number, y: number) => x > seat.x0 - 16 && x < seat.x1 + 16 && y > seat.y0 - 16 && y < seat.y1 + 16;
  let cost = mate ? 90 + length * 0.8 : 56 + length * 0.42;

  if (on(other.hx, other.hy)) cost += 420;

  if (other.both && on(other.tx, other.ty)) cost += 420;

  return cost;
}

function wordsOnWords(one: Seat, other: Seat): number {
  const x = Math.min(one.x1, other.x1) - Math.max(one.x0, other.x0) + 14;
  const y = Math.min(one.y1, other.y1) - Math.max(one.y0, other.y0) + 14;

  return x > 0 && y > 0 ? 1200 + Math.min(x, y) * 12 : 0;
}

export type Routed = {
  ways: Ways;
  cost: number;
  /** What each arrow has against it: its own cost, and half of what it and another cost each other. */
  each: ArrayLike<number>;
};

export type RouteAsk = {
  /** Start from these, so a small change stays a small change. */
  from?: Ways | null;
  /** How hard to look for something better: 0 only settles. */
  effort?: number;
  chance?: () => number;
  /** Only these arrows may move; the rest keep their way in `from`. */
  only?: ReadonlySet<string> | null;
  /** Moving away from how it was costs a little. */
  steady?: boolean;
  /** A quicker, coarser look, for while people are being moved about. */
  rough?: boolean;
};

/** No longer than this on one chart, in milliseconds. */
const LONGEST = 1400;

export function routed(chart: Chart, M: Measures, { from = null, effort = 1, chance = dice(seedOf(chart)), only = null, steady = false, rough = false }: RouteAsk = {}): Routed {
  const nodes = chart.people.map((p) => nodeAt(p.id, M, p.x, p.y));
  const all = coursesOf(chart, M, nodes, only && from ? (tie) => (only.has(tie.id) ? null : from[tie.id]) : null, rough);
  const count = all.length;

  if (!count) return { ways: {}, cost: 0, each: [] };

  let ids = 0;

  for (const courses of all) for (const course of courses) course.id = ids++;

  const known = new Float32Array(ids * ids).fill(-1);
  const mates = chart.ties.map((t) => chart.ties.findIndex((o) => o.a === t.b && o.b === t.a));

  /** What two arrows' lines cost each other: crossing, running together, two heads on one spot. */
  const between = (one: Course, other: Course): number => {
    const key = one.id * ids + other.id;

    if (known[key] >= 0) return known[key];

    const together = one.path.length > other.path.length ? hugging(other.path, one.path) : hugging(one.path, other.path);
    let cost = crossing(one.path, other.path) + together;

    if (mates[one.arrow] === other.arrow) {
      // There and back: two arrows that must never read as one.
      const p = along(one.path, one.path.length / 2);
      const q = along(other.path, other.path.length / 2);
      cost += together * 6 + Math.max(0, 86 - Math.hypot(p.x - q.x, p.y - q.y)) * 7;
    }

    const heads = (x1: number, y1: number, x2: number, y2: number) => {
      const far = Math.hypot(x1 - x2, y1 - y2);

      return far < 58 * M.unit ? 30 + (58 * M.unit - far) * 1.3 : 0;
    };

    cost += heads(one.hx, one.hy, other.hx, other.hy);

    if (other.both) cost += heads(one.hx, one.hy, other.tx, other.ty);

    if (one.both) cost += heads(one.tx, one.ty, other.hx, other.hy);

    known[key] = cost;
    known[other.id * ids + one.id] = cost;

    return cost;
  };

  const kept: ({ bow: number; at: number; side: number } | null)[] = new Array(count).fill(null);

  const now = all.map((courses, e): Going => {
    const was = from?.[chart.ties[e].id];

    if (!was) return { course: courses[0], seat: courses[0].seats[0] };

    const bowOf = (course: Course) => course.seats[0].bow;
    const course = courses.reduce((x, y) => (Math.abs(bowOf(y) - was.bow) < Math.abs(bowOf(x) - was.bow) ? y : x));
    const far = (seat: Seat) => Math.abs(seat.at - was.at) + Math.abs(seat.side - was.side) * 0.6 + (seat.rows === was.rows ? 0 : 0.25);
    const seat = course.seats.reduce((x, y) => (far(y) < far(x) ? y : x));

    if (steady) kept[e] = { bow: bowOf(course), at: seat.at, side: seat.side };

    return { course, seat };
  });

  const habit = (e: number, seat: Seat): number => {
    const was = kept[e];

    return was ? (seat.bow === was.bow ? 0 : 9) + (seat.at === was.at && seat.side === was.side ? 0 : 5) : 0;
  };

  const costOf = (e: number, course: Course, seat: Seat): number => {
    let cost = course.cost + seat.cost + habit(e, seat);

    for (let f = 0; f < count; f++) {
      if (f === e) continue;

      const other = now[f];
      const mate = mates[e] === f;
      cost += between(course, other.course) + wordsOnWords(seat, other.seat) + wordsOver(seat, other.course, mate) + wordsOver(other.seat, course, mate);
    }

    return cost;
  };

  /** One arrow takes the cheapest way there is with the others as they stand. Says whether it moved. */
  const settle = (e: number): boolean => {
    const was = now[e];
    let best = costOf(e, was.course, was.seat);
    let pick = was;

    for (const course of all[e]) {
      let base = course.cost;

      for (let f = 0; f < count && base < best; f++) if (f !== e) base += between(course, now[f].course) + wordsOver(now[f].seat, course, mates[e] === f);

      if (base >= best) continue;

      for (const seat of course.seats) {
        let cost = base + seat.cost;

        if (cost >= best) break;

        cost += habit(e, seat);

        for (let f = 0; f < count && cost < best; f++) if (f !== e) cost += wordsOnWords(seat, now[f].seat) + wordsOver(seat, now[f].course, mates[e] === f);

        if (cost < best - 1e-6) {
          best = cost;
          pick = { course, seat };
        }
      }
    }

    now[e] = pick;

    return pick !== was;
  };

  const order = all.map((_, e) => e).filter((e) => !only || only.has(chart.ties[e].id));

  const shuffle = () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(chance() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  };

  const each = new Float64Array(count);

  const total = (): number => {
    let cost = 0;
    each.fill(0);

    for (let e = 0; e < count; e++) {
      const { course, seat } = now[e];
      cost += course.cost + seat.cost;
      each[e] += course.cost + seat.cost;

      for (let f = 0; f < e; f++) {
        const other = now[f];
        const mate = mates[e] === f;
        const apart = between(course, other.course) + wordsOnWords(seat, other.seat) + wordsOver(seat, other.course, mate) + wordsOver(other.seat, course, mate);
        cost += apart;
        each[e] += apart / 2;
        each[f] += apart / 2;
      }
    }

    return cost;
  };

  for (let pass = 0; pass < 7; pass++) {
    shuffle();
    let moved = 0;

    for (const e of order) if (settle(e)) moved++;

    if (!moved) break;
  }

  let best = total();
  let knocks = Math.round((count < 7 ? 26 : count < 16 ? 70 : 90) * effort);
  const started = Date.now();

  while (knocks-- > 0 && count > 1) {
    const before = now.slice();
    let worst = -1;
    let most = -1;

    for (let i = 0; i < 4; i++) {
      const e = Math.floor(chance() * count);
      const cost = costOf(e, now[e].course, now[e].seat) * (0.5 + chance());

      if (cost > most) {
        most = cost;
        worst = e;
      }
    }

    const loose = [worst];

    if (mates[worst] >= 0) loose.push(mates[worst]);

    for (let i = 0; i < 2; i++) loose.push(Math.floor(chance() * count));

    for (const e of loose) {
      const course = all[e][Math.floor(chance() * Math.min(all[e].length, 7))];
      now[e] = { course, seat: course.seats[Math.floor(chance() * Math.min(12, course.seats.length))] };
    }

    for (let pass = 0; pass < 2; pass++) {
      let moved = 0;

      for (const e of loose) if (settle(e)) moved++;

      shuffle();

      for (const e of order) if (settle(e)) moved++;

      if (!moved) break;
    }

    const cost = total();

    if (cost < best - 0.01) best = cost;
    else before.forEach((was, e) => (now[e] = was));

    if (Date.now() - started > LONGEST) break;
  }

  // `each` still holds the last try's, which may have been turned down.
  if (effort > 0) total();

  return { ways: Object.fromEntries(chart.ties.map((t, e) => [t.id, wayOf(now[e].seat)])), cost: best, each };
}

const wayOf = ({ bow, at, side, rows }: Seat): Way => ({ bow, at, side, rows });

