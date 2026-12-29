/** The bubble that points at the next thing to try, once each: a name, then an arrow, then a face without a picture. */
import type { Faces } from "@/lib/relationship-chart/draw";
import { shared, type Box } from "@/lib/relationship-chart/geometry";
import { TALL, WIDE } from "@/lib/relationship-chart/model";
import type { Scene } from "@/lib/relationship-chart/scene";
import { clientMsg } from "@/lib/i18n/translate";
import type { Room } from "./maker";

export type Coach = "name" | "arrow" | "face";

/** What the bubble says. */
export const COACH: Readonly<Record<Coach, string>> = {
  name: clientMsg("Type over any name"),
  arrow: clientMsg("Change any arrow"),
  face: clientMsg("Give a face a picture"),
};

export function coachFor({ guest, open, naming, carried, seen }: Room): Coach | null {
  if (guest || open || naming || carried) return null;

  return !seen.name ? "name" : !seen.arrow ? "arrow" : !seen.face ? "face" : null;
}

type Side = "below" | "above" | "right" | "left";

/** The bubble's size in the picture's units, with its words on one line or on two. */
export type BubbleSize = { line: boolean; w: number; h: number };

/** Where the bubble's middle goes, on which side of what it points at, and how far along that edge its tail sits, in percent. */
export type Seat = BubbleSize & { side: Side; x: number; y: number; tail: number };

type Spot = { id: string; box: Box };

const spotsFor = (coach: Coach, { nodes, ties }: Scene, faces: Faces): Spot[] => {
  if (coach === "arrow") return ties.map((t) => ({ id: t.id, box: t.label }));

  if (coach === "name") return nodes.flatMap((n) => (n.person.own ? [] : [{ id: n.id, box: { ...n.at, y1: n.at.y1 + 12 } }]));

  return nodes.flatMap((n) => (faces[n.id] ? [] : [{ id: n.id, box: { x0: n.x - n.r, y0: n.y - n.r, x1: n.x + n.r, y1: n.at.y1 } }]));
};

/** How near the chart's edge a bubble may come. */
const EDGE = 24;

/** How much of the chart a bubble here would cover: the corner of a name or of an arrow's words counts for more than a line does. */
function costOf(bubble: Box, spot: Spot, { M, nodes, ties }: Scene): number {
  const over = ({ x0, y0, x1, y1 }: Box) => shared(bubble, x0, y0, x1, y1);
  const read = (box: Box) => (over(box) > 0 ? 3e4 + over(box) * 5 : 0);
  const off = bubble.x0 < EDGE || bubble.x1 > WIDE - EDGE || bubble.y0 < M.title.bottom - 10 || bubble.y1 > TALL - EDGE;
  let cost = off ? 6e5 : 0;

  for (const n of nodes) cost += over({ x0: n.x - n.r, y0: n.y - n.r, x1: n.x + n.r, y1: n.y + n.r }) * 2 + (n.id === spot.id ? over(n.at) * 0.8 : read(n.at));

  for (const { id, label, path } of ties) {
    if (id !== spot.id) cost += read(label);

    for (let i = 0; i < path.count; i += 3) if (path.xs[i] > bubble.x0 && path.xs[i] < bubble.x1 && path.ys[i] > bubble.y0 && path.ys[i] < bubble.y1) cost += 260;
  }

  return cost;
}

const within = (value: number, half: number, end: number) => Math.max(EDGE + half, Math.min(end - EDGE - half, value));

/** Everything it could point at, from each side of it, those that cover least first. */
export function seatsFor(coach: Coach, scene: Scene, faces: Faces, sizes: readonly BubbleSize[]): Seat[] {
  const seats = spotsFor(coach, scene, faces).flatMap((spot) => {
    const { x0, y0, x1, y1 } = spot.box;
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];

    return sizes.flatMap(({ line, w, h }) => {
      // Its tail points at the same place from the bubble's middle or from nearer one of its ends.
      const sides = [0, 0.28, -0.28].flatMap((aside): [Side, number, number][] => [
        ["below", within(cx + aside * w, w / 2, WIDE), y1 + 34 + h / 2],
        ["above", within(cx + aside * w, w / 2, WIDE), y0 - 34 - h / 2],
        ["right", x1 + 40 + w / 2, within(cy + aside * h, h / 2, TALL)],
        ["left", x0 - 40 - w / 2, within(cy + aside * h, h / 2, TALL)],
      ]);

      return sides.map(([side, x, y]) => {
        const cost = costOf({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 }, spot, scene);
        const along = side === "below" || side === "above" ? (cx - x) / w : (cy - y) / h;

        return { cost: Math.round(cost), seat: { side, line, w, h, x, y, tail: Math.max(12, Math.min(88, 50 + along * 100)) } };
      });
    });
  });

  return seats.sort((a, b) => a.cost - b.cost).map(({ seat }) => seat);
}
