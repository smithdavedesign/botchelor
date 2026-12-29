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

/** Where the bubble's middle goes, on which side of what it points at, and how far along it its tail sits, in percent. */
export type Seat = { side: Side; x: number; y: number; tail: number };

type Spot = { id: string; box: Box };

const spotsFor = (coach: Coach, { nodes, ties }: Scene, faces: Faces): Spot[] => {
  if (coach === "arrow") return ties.map((t) => ({ id: t.id, box: t.label }));

  if (coach === "name") return nodes.flatMap((n) => (n.person.own ? [] : [{ id: n.id, box: { ...n.at, y1: n.at.y1 + 12 } }]));

  return nodes.flatMap((n) => (faces[n.id] ? [] : [{ id: n.id, box: { x0: n.x - n.r, y0: n.y - n.r, x1: n.x + n.r, y1: n.at.y1 } }]));
};

/** How much of the chart a bubble here would cover. The name of what it points at counts for less. */
function costOf(bubble: Box, spot: Spot, { M, nodes, ties }: Scene): number {
  const over = ({ x0, y0, x1, y1 }: Box) => shared(bubble, x0, y0, x1, y1);
  const off = bubble.x0 < 20 || bubble.x1 > WIDE - 20 || bubble.y0 < M.title.bottom - 10 || bubble.y1 > TALL - 20;
  let cost = off ? 4e5 : 0;

  for (const n of nodes) cost += over({ x0: n.x - n.r, y0: n.y - n.r, x1: n.x + n.r, y1: n.y + n.r }) + over(n.at) * (n.id === spot.id ? 0.8 : 2);

  for (const { id, label, path } of ties) {
    if (id !== spot.id) cost += over(label) * 2;

    for (let i = 0; i < path.count; i += 3) if (path.xs[i] > bubble.x0 && path.xs[i] < bubble.x1 && path.ys[i] > bubble.y0 && path.ys[i] < bubble.y1) cost += 260;
  }

  return cost;
}

/**
 * Everything it could point at, from each side of it, those that cover least first. `w`, `h`: the bubble's size in the
 * picture's units.
 */
export function seatsFor(coach: Coach, scene: Scene, faces: Faces, w: number, h: number): Seat[] {
  const seats = spotsFor(coach, scene, faces).flatMap((spot) => {
    const { x0, y0, x1, y1 } = spot.box;
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];

    const sides: readonly (readonly [Side, number, number])[] = [
      ["below", cx, y1 + 34 + h / 2],
      ["above", cx, y0 - 34 - h / 2],
      ["right", x1 + 40 + w / 2, cy],
      ["left", x0 - 40 - w / 2, cy],
    ];

    return sides.map(([side, x, y]) => {
      const at = side === "below" || side === "above" ? Math.max(w / 2 + 26, Math.min(WIDE - w / 2 - 26, x)) : x;
      const cost = costOf({ x0: at - w / 2, x1: at + w / 2, y0: y - h / 2, y1: y + h / 2 }, spot, scene);

      return { cost: Math.round(cost), seat: { side, x: at, y, tail: Math.max(12, Math.min(88, 50 + ((cx - at) / w) * 100)) } };
    });
  });

  return seats.sort((a, b) => a.cost - b.cost).map(({ seat }) => seat);
}
