import { describe, expect, it } from "vitest";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { HOUSE_SPOT, NEWSSTAND_SPOT, TOWN_SLUGS, VILLA_SPOT } from "@/lib/town-map";
import { frontStyle, sceneParticles, worldLight } from "@/lib/town-scene-plan";
import { WALKABLE, districtAt, findPath, openTile, tileKey } from "@/lib/town-walk";
import { WORLD_COLS, WORLD_ROWS, buildWorld } from "@/lib/town-world";

const none = new Set<number>();

describe("Heartsease as one map (lib/town-world.ts)", () => {
  const world = buildWorld({ villa: true });

  it("is a grid of the size it says, made only of letters the game knows", () => {
    expect(world.grid).toHaveLength(WORLD_ROWS);
    for (const row of world.grid) {
      expect(row).toHaveLength(WORLD_COLS);
      expect(row).toMatch(/^[gfrcpsw~lthGBkLFb]+$/);
    }
  });

  it("is the same town every time it is built", () => {
    expect(buildWorld({ villa: true })).toEqual(world);
  });

  it("has a building for every date venue in its own neighbourhood, a newsstand in each, the house and the villa", () => {
    for (const n of NEIGHBOURHOODS) {
      const slug = n.key.replace(/^neighbourhood:/, "");
      for (const v of n.venues) expect(world.buildings.find((b) => b.key === v)?.slug, v).toBe(slug);
      expect(world.buildings.filter((b) => b.slug === slug && b.id === NEWSSTAND_SPOT)).toHaveLength(1);
    }
    expect(world.buildings.find((b) => b.id === HOUSE_SPOT)?.slug).toBe("the-heights");
    expect(world.buildings.find((b) => b.id === VILLA_SPOT)?.slug).toBe("the-front");
    expect(buildWorld().buildings.some((b) => b.id === VILLA_SPOT)).toBe(false);
    expect(new Set(world.buildings.map((b) => b.key)).size).toBe(world.buildings.length);
  });

  it("stands every building on tiles of its own, inside the map", () => {
    const taken = new Set<number>();
    for (const b of world.buildings)
      for (let ty = b.ty; ty < b.ty + b.h; ty++)
        for (let tx = b.tx; tx < b.tx + b.w; tx++) {
          expect(world.grid[ty][tx], `${b.key} at ${tx},${ty}`).toBe("B");
          expect(taken.has(tileKey(tx, ty)), `${b.key} overlaps`).toBe(false);
          taken.add(tileKey(tx, ty));
        }
  });

  it("can be walked from any neighbourhood's arrival point to every door and every other arrival point", () => {
    expect(world.districts.map((d) => d.slug).sort()).toEqual([...TOWN_SLUGS].sort());
    const from = world.districts[0].spawn;
    for (const d of world.districts) {
      expect(openTile(world, none, d.spawn.tx, d.spawn.ty), d.slug).toBe(true);
      const path = findPath(world, none, from, d.spawn)!;
      if (d !== world.districts[0]) expect(path[path.length - 1], d.slug).toEqual(d.spawn);
    }
    for (const b of world.buildings) {
      const path = findPath(world, none, from, b.door)!;
      expect(path[path.length - 1], b.key).toEqual(b.door);
    }
  });

  it("gives every building at least three places to stand outside, all open ground, none on a doorstep or shared", () => {
    const seen = new Set<number>();
    const doors = new Set(world.buildings.map((b) => tileKey(b.door.tx, b.door.ty)));
    for (const b of world.buildings) {
      expect(b.spots.length, b.key).toBeGreaterThanOrEqual(3);
      for (const s of b.spots) {
        expect(WALKABLE, `${b.key} spot`).toContain(world.grid[s.ty][s.tx]);
        expect(doors.has(tileKey(s.tx, s.ty)), `${b.key} spot on a doorstep`).toBe(false);
        expect(seen.has(tileKey(s.tx, s.ty)), `${b.key} shares a spot`).toBe(false);
        seen.add(tileKey(s.tx, s.ty));
      }
    }
  });

  it("keeps the house's yard behind a fence with a shut gate: the cast inside can be seen, not reached", () => {
    const house = world.buildings.find((b) => b.id === HOUSE_SPOT)!;
    expect(house.inside.length).toBeGreaterThanOrEqual(6);
    for (const s of house.inside) {
      expect(WALKABLE).toContain(world.grid[s.ty][s.tx]);
      const path = findPath(world, none, house.door, s)!;
      const end = path[path.length - 1] ?? house.door;
      expect(end, "the yard was walked into").not.toEqual(s);
      expect(Math.hypot(end.tx - s.tx, end.ty - s.ty)).toBeLessThanOrEqual(2.6);
    }
    expect(world.grid[house.door.ty - 1].slice(house.door.tx, house.door.tx + 2)).toBe("GG");
  });

  it("has the sea along the south, with a pier and a jetty you can walk out on", () => {
    expect(world.grid[WORLD_ROWS - 1]).toMatch(/^~+$/);
    const pier = world.buildings.find((b) => b.key === "pier_at_night")!;
    expect(pier.ty).toBeGreaterThan(43);
    expect(world.grid[pier.door.ty][pier.door.tx]).toBe("w");
  });

  it("knows which neighbourhood any tile is in, the roads and the pier included", () => {
    for (const b of world.buildings) expect(districtAt(world.districts, b.door).slug, b.key).toBe(b.slug);
    expect(districtAt(world.districts, { tx: 36, ty: 49 }).slug).toBe("the-front");
    expect(districtAt(world.districts, { tx: 60, ty: 47 }).slug).toBe("the-docks");
  });
});

describe("the town's look, as a plan (lib/town-scene-plan.ts)", () => {
  it("lights the town by the hour: white at noon, lamps on in the evening, darkest late, greyer under cloud", () => {
    expect(worldLight("afternoon", "clear")).toEqual({ night: false, tint: [0, 0, 100], glow: 0 });
    expect(worldLight("evening", "clear").glow).toBeGreaterThan(0);
    expect(worldLight("late", "clear").tint[2]).toBeLessThan(worldLight("evening", "clear").tint[2]);
    expect(worldLight("afternoon", "rain").tint[2]).toBeLessThan(100);
    expect(worldLight("afternoon", "storm").glow).toBeGreaterThan(0);
    // Never so dark the map can't be read.
    for (const phase of ["morning", "afternoon", "evening", "late"] as const) for (const w of ["clear", "rain", "fog", "wind", "storm"] as const) expect(worldLight(phase, w).tint[2]).toBeGreaterThanOrEqual(40);
  });

  it("dresses a building the same way every time, with neon only on Neon Mile", () => {
    expect(frontStyle("old-town", "corner_cafe")).toEqual(frontStyle("old-town", "corner_cafe"));
    expect(frontStyle("neon-mile", "retro_arcade").neon).not.toBeNull();
    expect(frontStyle("old-town", "corner_cafe").neon).toBeNull();
  });

  it("throws nothing across the screen for someone who asked for less motion", () => {
    expect(sceneParticles("storm", false).count).toBeGreaterThan(0);
    expect(sceneParticles("storm", true)).toMatchObject({ kind: "none", count: 0, lightning: false });
  });
});
