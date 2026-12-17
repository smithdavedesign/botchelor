import { describe, expect, it } from "vitest";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { HOUSE_SPOT, NEWSSTAND_SPOT, TOWN_SLUGS, VILLA_SPOT } from "@/lib/town-map";
import { sceneParticles, worldLight } from "@/lib/town-scene-plan";
import { TALK_REACH_INSIDE, WALKABLE, districtAt, findPath, openTile, tileKey, type Tile } from "@/lib/town-walk";
import { WORLD_COLS, WORLD_ROWS, buildWorld, type World } from "@/lib/town-world";

const none = new Set<number>();
const last = (path: Tile[] | null, from: Tile): Tile => path?.[path.length - 1] ?? from;

/** Every tile that can be walked to from a spot. */
function reachable(world: World, from: Tile): Set<number> {
  const seen = new Set([tileKey(from.tx, from.ty)]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++)
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const t = { tx: queue[i].tx + dx, ty: queue[i].ty + dy };
      if (seen.has(tileKey(t.tx, t.ty)) || !openTile(world, none, t.tx, t.ty)) continue;
      seen.add(tileKey(t.tx, t.ty));
      queue.push(t);
    }
  return seen;
}

// The town with Bot Island's villa on the Front, and without it: both are drawn, whichever show is running.
describe.each([["with the villa", true], ["without the villa", false]] as const)("Heartsease as one map (lib/town-world.ts), %s", (_, villa) => {
  const world = buildWorld({ villa });

  it("is a grid of the size it says, made only of letters the game knows", () => {
    expect(world.grid).toHaveLength(WORLD_ROWS);
    for (const row of world.grid) {
      expect(row).toHaveLength(WORLD_COLS);
      expect(row).toMatch(/^[gfrcpsw~lthGBLd]+$/);
    }
  });

  it("is the same town every time it is built", () => {
    expect(buildWorld({ villa })).toEqual(world);
  });

  it("has a building for every date venue in its own neighbourhood, a newsstand in each, the house and the villa", () => {
    for (const n of NEIGHBOURHOODS) {
      const slug = n.key.replace(/^neighbourhood:/, "");
      for (const v of n.venues) expect(world.buildings.find((b) => b.key === v)?.slug, v).toBe(slug);
      expect(world.buildings.filter((b) => b.slug === slug && b.id === NEWSSTAND_SPOT)).toHaveLength(1);
    }
    expect(world.buildings.find((b) => b.id === HOUSE_SPOT)?.slug).toBe("the-heights");
    expect(world.buildings.find((b) => b.id === VILLA_SPOT)?.slug).toBe(villa ? "the-front" : undefined);
    expect(new Set(world.buildings.map((b) => b.key)).size).toBe(world.buildings.length);
  });

  it("stands every building and every other thing on tiles of its own, inside the map", () => {
    const taken = new Map<number, string>();
    for (const t of [...world.buildings.map((b) => ({ ...b, name: b.key, on: "B" })), ...world.decor.map((d) => ({ ...d, name: d.kind, on: "d~l" }))])
      for (let ty = t.ty; ty < t.ty + t.h; ty++)
        for (let tx = t.tx; tx < t.tx + t.w; tx++) {
          expect(t.on, `${t.name} at ${tx},${ty}`).toContain(world.grid[ty]?.[tx] ?? "outside the map");
          expect(taken.get(tileKey(tx, ty)), `${t.name} at ${tx},${ty} overlaps`).toBeUndefined();
          taken.set(tileKey(tx, ty), t.name);
        }
  });

  it("puts a building's door in the middle of its front, so the art can draw it there", () => {
    for (const b of world.buildings) {
      if (b.kind === "newsstand") continue;
      expect(b.w % 2, `${b.key} is an even number of tiles wide`).toBe(1);
      expect(b.door.tx, b.key).toBe(b.tx + Math.floor(b.w / 2));
      // The house's doorstep is out on the lane, in front of its gate.
      if (b.kind !== "house") expect(b.door.ty, b.key).toBe(b.ty + b.h);
    }
  });

  it("can be walked from any neighbourhood's arrival point to every door and every other arrival point", () => {
    expect(world.districts.map((d) => d.slug).sort()).toEqual([...TOWN_SLUGS].sort());
    const from = world.districts[0].spawn;
    for (const d of world.districts) {
      expect(openTile(world, none, d.spawn.tx, d.spawn.ty), d.slug).toBe(true);
      expect(last(findPath(world, none, from, d.spawn), from), d.slug).toEqual(d.spawn);
    }
    for (const b of world.buildings) expect(last(findPath(world, none, from, b.door), from), b.key).toEqual(b.door);
  });

  it("leaves no street, square or beach cut off, only the house's own yard", () => {
    const seen = reachable(world, world.districts[0].spawn);
    const house = world.buildings.find((b) => b.id === HOUSE_SPOT)!;
    const yard = (tx: number, ty: number) => Math.abs(tx - house.door.tx) < 7 && ty < house.door.ty && ty >= house.ty;
    for (let ty = 0; ty < world.rows; ty++) for (let tx = 0; tx < world.cols; tx++) if ("rcpsw".includes(world.grid[ty][tx]) && !yard(tx, ty)) expect(seen.has(tileKey(tx, ty)), `${world.grid[ty][tx]} at ${tx},${ty} can't be walked to`).toBe(true);
  });

  it("lets you walk straight through every paved way between two fronts, from the lane behind to the lane they stand on", () => {
    const steps = (from: Tile, to: Tile) => {
      const path = findPath(world, none, from, to);
      return path && last(path, from).tx === to.tx && last(path, from).ty === to.ty ? path.length : Infinity;
    };
    let ways = 0;
    for (const b of [...world.buildings, ...world.decor]) {
      const x = b.tx + b.w;
      const beside = world.grid[b.ty].slice(x, x + 3);
      if (b.h !== 4 || !/^[rcpw]{2}[Bd]$/.test(beside)) continue;
      ways++;
      // Two tiles wide, and a lamp may stand in the mouth of it: whichever side is quicker.
      const straight = Math.min(...[x, x + 1].flatMap((a) => [x, x + 1].map((z) => steps({ tx: a, ty: b.ty - 3 }, { tx: z, ty: b.ty + 4 }))));
      expect(straight, `the way through at ${x},${b.ty}`).toBeLessThanOrEqual(12);
    }
    expect(ways).toBe(13);
  });

  it("gives every building at least three places to stand outside, all open ground, none on a doorstep or shared", () => {
    const seen = new Set<number>();
    const clear = new Set([...world.buildings.map((b) => tileKey(b.door.tx, b.door.ty)), ...world.districts.map((d) => tileKey(d.spawn.tx, d.spawn.ty))]);
    const open = reachable(world, world.districts[0].spawn);
    for (const b of world.buildings) {
      expect(b.spots.length, b.key).toBeGreaterThanOrEqual(3);
      for (const s of b.spots) {
        expect(WALKABLE, `${b.key} spot`).toContain(world.grid[s.ty][s.tx]);
        expect(clear.has(tileKey(s.tx, s.ty)), `${b.key} spot on a doorstep or where people arrive`).toBe(false);
        expect(seen.has(tileKey(s.tx, s.ty)), `${b.key} shares a spot`).toBe(false);
        expect(open.has(tileKey(s.tx, s.ty)), `${b.key} has a spot nobody can walk to`).toBe(true);
        seen.add(tileKey(s.tx, s.ty));
      }
    }
  });

  it("hides nobody behind a tree: none stands right below a place to stand or where you arrive", () => {
    const hidden: string[] = [];
    for (const s of [...world.buildings.flatMap((b) => b.spots), ...world.districts.map((d) => d.spawn)])
      for (const dy of [1, 2]) for (const dx of [-1, 0, 1]) if (world.grid[s.ty + dy]?.[s.tx + dx] === "t") hidden.push(`${s.tx},${s.ty}`);
    expect(hidden).toEqual([]);
    for (const d of world.districts) expect("L".includes(world.grid[d.spawn.ty + 2][d.spawn.tx]), `${d.slug}: a lamp post in front of you`).toBe(false);
  });

  it("keeps the house's yard behind a fence with a shut gate: the cast inside can be seen and talked to, not reached", () => {
    const house = world.buildings.find((b) => b.id === HOUSE_SPOT)!;
    expect(house.inside.length).toBeGreaterThanOrEqual(6);
    for (const s of house.inside) {
      expect(WALKABLE).toContain(world.grid[s.ty][s.tx]);
      const end = last(findPath(world, none, house.door, s), house.door);
      expect(end, "the yard was walked into").not.toEqual(s);
      expect(Math.hypot(end.tx - s.tx, end.ty - s.ty)).toBeLessThanOrEqual(TALK_REACH_INSIDE);
    }
    expect(world.grid[house.door.ty - 1].slice(house.door.tx - 1, house.door.tx + 2)).toBe("GGG");
  });

  it("has the sea along the south, with a pier and two jetties you can walk out on", () => {
    expect(world.grid[WORLD_ROWS - 1]).toMatch(/^~+$/);
    const pier = world.buildings.find((b) => b.key === "pier_at_night")!;
    expect(pier.ty).toBeGreaterThan(60);
    expect(world.grid[pier.door.ty][pier.door.tx]).toBe("w");
    const open = reachable(world, world.districts[0].spawn);
    for (const t of [{ tx: 65, ty: 70 }, { tx: 77, ty: 72 }]) expect(open.has(tileKey(t.tx, t.ty)), `the jetty at ${t.tx}`).toBe(true);
  });

  it("knows which neighbourhood any tile is in, the roads, the pier and the jetties included", () => {
    for (const b of world.buildings) expect(districtAt(world.districts, b.door).slug, b.key).toBe(b.slug);
    expect(districtAt(world.districts, { tx: 44, ty: 74 }).slug).toBe("the-front");
    expect(districtAt(world.districts, { tx: 65, ty: 69 }).slug).toBe("the-docks");
  });
});

describe("the town's light and weather, as a plan (lib/town-scene-plan.ts)", () => {
  it("lights the town by the hour: white at noon, lamps on in the evening, darkest late, greyer under cloud", () => {
    expect(worldLight("afternoon", "clear")).toEqual({ night: false, tint: [0, 0, 100], glow: 0 });
    expect(worldLight("evening", "clear").glow).toBeGreaterThan(0);
    expect(worldLight("late", "clear").tint[2]).toBeLessThan(worldLight("evening", "clear").tint[2]);
    expect(worldLight("afternoon", "rain").tint[2]).toBeLessThan(100);
    expect(worldLight("afternoon", "storm").glow).toBeGreaterThan(0);
    // Never so dark the map can't be read.
    for (const phase of ["morning", "afternoon", "evening", "late"] as const) for (const w of ["clear", "rain", "fog", "wind", "storm"] as const) expect(worldLight(phase, w).tint[2]).toBeGreaterThanOrEqual(40);
  });

  it("throws nothing across the screen for someone who asked for less motion", () => {
    expect(sceneParticles("storm", false).count).toBeGreaterThan(0);
    expect(sceneParticles("storm", true)).toMatchObject({ kind: "none", count: 0, lightning: false });
  });
});
