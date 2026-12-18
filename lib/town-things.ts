/**
 * Which picture stands on which tile of the walkable town (docs/town-art.md): every tree, lamp, piece of fence, café
 * table and building on the map (lib/town-world.ts), by the name the art is baked under (lib/town-art.json). The game's
 * scene (app/town/TownWorldScene.ts) draws this list and knows nothing of tiles; scripts/town-art/map.mjs draws the
 * same list, so what an artist looks at is what the game shows. Pure, and the same on every visit.
 *
 * The map says where something grows, where a lamp stands and where a fence runs. Which of the artists' versions of it
 * stands there is dealt here, by the tile and by what is round it, so no street looks stamped.
 */
import type { WorldBuilding, WorldDecor, WorldDistrict } from "./town-world";
import { tileAt, tileKey, type WorldMap } from "./town-walk";

/** A picture and the ground it takes up, in tiles. What is nearer the bottom of the map stands in front. */
export type Thing = { name: string; tx: number; ty: number; w: number; h: number };
type Standing = { key: string; kind: WorldBuilding["kind"]; tx: number; ty: number; w: number; h: number };
type Town = WorldMap & { districts: readonly WorldDistrict[] };

/** A number from 0 to n - 1 dealt by where something stands: the same tree every visit. Whole-number arithmetic only. */
const dealt = (tx: number, ty: number, n: number): number => ((Math.imul(tx + 11, 73856093) ^ Math.imul(ty + 7, 19349663)) >>> 8) % n;

/**
 * What grows in each part of town, its own tree first and the commoner ones named more than once. `low` is for a tile
 * with a lane or a road one or two rows above it: whoever walks there has to stay in sight, so little there has a crown.
 */
const GREEN: Readonly<Record<string, { tall: readonly string[]; low: readonly string[] }>> = {
  "the-front": { tall: ["palm.0", "palm.2", "palm.1"], low: ["palm.1", "palm.0", "bush.1"] },
  "the-heights": { tall: ["tree.0", "cypress", "tree.blossom", "pine.0", "tree.2", "pine.1", "tree.1"], low: ["tree.3", "bush.0", "bush.1"] },
  gardenside: { tall: ["tree.blossom", "tree.0", "tree.2", "tree.blossom", "tree.1", "tree.lilac"], low: ["bush.1", "tree.street.0", "tree.3"] },
  "old-town": { tall: ["tree.0", "tree.lilac", "cypress", "tree.1", "tree.plum", "tree.2"], low: ["tree.street.1", "bush.2", "tree.street.0"] },
  "neon-mile": { tall: ["tree.plum", "tree.0", "tree.lilac", "tree.1"], low: ["tree.street.0", "bush.2", "bush.0"] },
  "the-docks": { tall: ["pine.wind", "tree.2", "pine.0", "tree.1"], low: ["grass.tall", "bush.3", "tree.3"] },
};
/** On the bank of the boating lake. */
const LAKESIDE = ["tree.willow", "tree.willow", "tree.0", "grass.tall"] as const;
/** In a bed with paving on both sides: the avenues' middle strip. */
const ISLAND = ["tree.street.0", "bush.2", "bush.1", "tree.3", "tree.street.1"] as const;
/** The woods round the map: deep inside, along their front where the light gets in, and down the two sides. */
const WOODS = {
  inside: ["pine.0", "tree.0", "pine.1", "tree.2", "tree.1"],
  front: ["fern", "tree.0", "tree.3", "pine.1", "bush.0", "tree.2", "tree.1", "grass.tall", "pine.0"],
  side: ["pine.0", "tree.3", "pine.1", "bush.0", "tree.0", "fern", "tree.2"],
} as const;
/** A fence running down the map: a post on every second tile with bare rail between, and something growing on a post in three. */
const FENCE_DOWN = ["fence.v", "fence.v.rail", "fence.v.leaf", "fence.v.rail", "fence.v", "fence.v.rail", "fence.v.flower", "fence.v.rail"] as const;

/** What moves by itself: its pictures, one after another (TownWorldScene.ts). */
export const ANIMATED: Readonly<Record<string, readonly string[]>> = { "fountain.0": ["fountain.0", "fountain.1"] };

/** How far along its row, and how many rows up, a picture is not dealt again while there is another to deal. */
export const TWIN_REACH = { along: 6, up: 3 } as const;

const PAVED = "rcpw";
const districtAt = (map: Town, tx: number, ty: number): string | undefined => map.districts.find((d) => tx >= d.x0 && tx <= d.x1 && ty >= d.y0 && ty <= d.y1)?.slug;

/** The pictures a tree's tile is dealt from: by its neighbourhood, and by what lies round it. */
export function growsOn(map: Town, tx: number, ty: number): readonly string[] {
  const at = (x: number, y: number) => tileAt(map, x, y);
  const paved = (x: number, y: number) => PAVED.includes(at(x, y));
  const slug = districtAt(map, tx, ty);
  if (!slug) {
    if (paved(tx - 1, ty) && paved(tx + 1, ty)) return ISLAND;
    if (tx === 0 || tx === map.cols - 1) return WOODS.side;
    return at(tx, ty + 1) === "t" ? WOODS.inside : WOODS.front;
  }
  if (paved(tx, ty - 1) || paved(tx, ty - 2)) return GREEN[slug].low;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(tx + dx, ty + dy) === "l") return LAKESIDE;
  return GREEN[slug].tall;
}

/** Everything that stands on the map, back to front. A building's picture is "b." and its key; the newsstands share one. */
export function thingsOn(map: Town & { decor: readonly WorldDecor[] }, buildings: readonly Standing[]): Thing[] {
  const out: Thing[] = [];
  const at = (tx: number, ty: number) => tileAt(map, tx, ty);
  const run = (c: string) => c === "h" || c === "G";
  const stands = (tx: number, ty: number) => "BdLthG".includes(at(tx, ty));

  /**
   * One of `names` for a tile, the tiles taken in reading order: by the tile's own hash, among those that do not stand
   * already within reach along the row or in the rows above. When every one of them does, the one whose twin is furthest
   * off. A plain hash dealt the same palm six times running. Before any of that, every picture of a list is dealt once,
   * in the list's own order: so a neighbourhood with three trees has three kinds, its own first, and none is drawn for
   * nothing.
   */
  const grown = new Map<number, string>();
  const dealtFrom = new Map<readonly string[], Set<string>>();
  const grow = (names: readonly string[], tx: number, ty: number): string => {
    const near = new Map<string, number>();
    for (let up = 0; up <= TWIN_REACH.up; up++)
      for (let dx = -TWIN_REACH.along; dx <= (up ? TWIN_REACH.along : -1); dx++) {
        const twin = grown.get(tileKey(tx + dx, ty - up));
        // A row up counts for two tiles along: a crown hides most of what stands right behind it.
        if (twin !== undefined) near.set(twin, Math.min(near.get(twin) ?? Infinity, Math.abs(dx) + 2 * up));
      }
    const used = dealtFrom.get(names) ?? new Set<string>();
    dealtFrom.set(names, used);
    const free = names.filter((name) => !near.has(name));
    const fresh = free.filter((name) => !used.has(name));
    const from = free.length ? free : names;
    let name = fresh[0] ?? from[dealt(tx, ty, from.length)];
    if (!free.length) for (const other of names) if (near.get(other)! > near.get(name)!) name = other;
    grown.set(tileKey(tx, ty), name);
    used.add(name);
    return name;
  };
  /**
   * A lamp's kind. The Mile has its own, with a ring of bulbs. Everywhere else something hangs on the post: a basket of
   * flowers in town (`lamp` on its right, `lamp.left`), by the water a life ring on the right (`lamp.dock`) or a pennant
   * on the left (`lamp.pier`). It hangs clear of a wall and of whatever stands by the post, and never on the right when
   * something stands right there, which would be drawn over it. Down the pier it hangs out over the sea.
   */
  const lamp = (tx: number, ty: number): string => {
    const slug = districtAt(map, tx, ty);
    if (slug === "neon-mile") return "lamp.neon";
    const crowd = (side: 1 | -1) => (stands(tx + side, ty) ? 2 : stands(tx + 2 * side, ty) ? 1 : 0);
    const [left, right] = [crowd(-1), crowd(1)];
    const shore = "s~".includes(at(tx, ty - 1)) || "s~".includes(at(tx, ty + 1));
    const seaward = !shore ? 0 : at(tx + 1, ty) === "w" ? -1 : at(tx - 1, ty) === "w" ? 1 : 0;
    const onRight = right === 2 ? false : seaward ? seaward === 1 : right > left ? false : left > right ? true : dealt(tx, ty, 2) === 1;
    if (seaward || slug === "the-docks") return onRight ? "lamp.dock" : "lamp.pier";
    return onRight ? "lamp" : "lamp.left";
  };

  for (let ty = 0; ty < map.rows; ty++)
    for (let tx = 0; tx < map.cols; tx++) {
      const c = at(tx, ty);
      const one = (name: string) => out.push({ name, tx, ty, w: 1, h: 1 });
      if (c === "t") one(grow(growsOn(map, tx, ty), tx, ty));
      else if (c === "L") one(lamp(tx, ty));
      else if (c === "G") one(at(tx - 1, ty) !== "G" ? "gate.l" : at(tx + 1, ty) !== "G" ? "gate.r" : "gate.m");
      else if (c !== "h") continue;
      // The sea wall has a railing, with a heart on every fourth panel; everywhere else the fence is the house's, white
      // pickets with a climber on two tiles in five.
      else if (districtAt(map, tx, ty) === "the-front") one(tx % 4 ? "rail.h" : "rail.h.heart");
      else if (run(at(tx - 1, ty)) || run(at(tx + 1, ty))) one(tx % 5 === 4 ? "fence.h.flower" : tx % 5 === 2 ? "fence.h.leaf" : "fence.h");
      else one(FENCE_DOWN[(tx + ty) % FENCE_DOWN.length]);
    }
  for (const d of map.decor) out.push({ name: d.kind === "fountain" ? "fountain.0" : d.kind, tx: d.tx, ty: d.ty, w: d.w, h: d.h });
  for (const b of buildings) out.push({ name: b.kind === "newsstand" ? "b.newsstand" : `b.${b.key}`, tx: b.tx, ty: b.ty, w: b.w, h: b.h });
  return out.sort((a, b) => a.ty + a.h - (b.ty + b.h) || a.tx - b.tx);
}
