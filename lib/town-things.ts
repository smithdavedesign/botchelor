/**
 * Which picture stands on which tile of the walkable town (docs/town-art.md): every tree, lamp, piece of fence, café
 * table and building on the map (lib/town-world.ts), by the name the art is baked under (lib/town-art.json). The game's
 * scene (app/town/TownWorldScene.ts) draws this list and knows nothing of tiles; scripts/town-art/map.mjs draws the
 * same list, so what an artist looks at is what the game shows. Pure, and the same on every visit.
 */
import type { WorldBuilding, WorldDecor, WorldDistrict } from "./town-world";
import { tileAt, type WorldMap } from "./town-walk";

/** A picture and the ground it takes up, in tiles. What is nearer the bottom of the map stands in front. */
export type Thing = { name: string; tx: number; ty: number; w: number; h: number };
type Standing = { key: string; kind: WorldBuilding["kind"]; tx: number; ty: number; w: number; h: number };

/** A number from 0 to n - 1 dealt by where something stands: the same tree every visit. Whole-number arithmetic only. */
const dealt = (tx: number, ty: number, n: number): number => ((Math.imul(tx + 11, 73856093) ^ Math.imul(ty + 7, 19349663)) >>> 8) % n;

/** The trees of each part of town, the commoner ones named more than once. The woods round the map are pines and leafy trees. */
const TREES: Record<string, readonly string[]> = {
  "the-front": ["palm.0", "palm.1"],
  "the-heights": ["tree.0", "tree.1", "pine.0", "tree.blossom", "tree.2"],
  gardenside: ["tree.0", "tree.2", "tree.blossom", "tree.1", "tree.blossom"],
  "the-docks": ["tree.1", "pine.0"],
};
/** What moves by itself: its pictures, one after another (TownWorldScene.ts). */
export const ANIMATED: Readonly<Record<string, readonly string[]>> = { "fountain.0": ["fountain.0", "fountain.1"] };

const LEAFY = ["tree.0", "tree.1", "tree.2"] as const;
const WOODS = ["pine.0", "tree.0", "tree.1", "pine.0", "tree.2"] as const;

const within = (d: WorldDistrict, tx: number, ty: number): boolean => tx >= d.x0 && tx <= d.x1 && ty >= d.y0 && ty <= d.y1;

/** Everything that stands on the map, back to front. A building's picture is "b." and its key; the newsstands share one. */
export function thingsOn(map: WorldMap & { decor: readonly WorldDecor[]; districts: readonly WorldDistrict[] }, buildings: readonly Standing[]): Thing[] {
  const out: Thing[] = [];
  const at = (tx: number, ty: number) => tileAt(map, tx, ty);
  const run = (c: string) => c === "h" || c === "G";
  for (let ty = 0; ty < map.rows; ty++)
    for (let tx = 0; tx < map.cols; tx++) {
      const c = at(tx, ty);
      const one = (name: string) => out.push({ name, tx, ty, w: 1, h: 1 });
      if (c === "t") {
        const slug = map.districts.find((d) => within(d, tx, ty))?.slug;
        const trees = slug ? (TREES[slug] ?? LEAFY) : WOODS;
        one(trees[dealt(tx, ty, trees.length)]);
      } else if (c === "L") one("lamp");
      else if (c === "h") {
        // The sea wall has a railing; everywhere else the fence is the house's.
        const across = run(at(tx - 1, ty)) || run(at(tx + 1, ty));
        one(map.districts.some((d) => d.slug === "the-front" && within(d, tx, ty)) ? "rail.h" : across ? "fence.h" : "fence.v");
      } else if (c === "G") one(at(tx - 1, ty) !== "G" ? "gate.l" : at(tx + 1, ty) !== "G" ? "gate.r" : "gate.m");
    }
  for (const d of map.decor) out.push({ name: d.kind === "fountain" ? "fountain.0" : d.kind, tx: d.tx, ty: d.ty, w: d.w, h: d.h });
  for (const b of buildings) out.push({ name: b.kind === "newsstand" ? "b.newsstand" : `b.${b.key}`, tx: b.tx, ty: b.ty, w: b.w, h: b.h });
  return out.sort((a, b) => a.ty + a.h - (b.ty + b.h) || a.tx - b.tx);
}
