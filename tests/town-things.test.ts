import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BOT_ISLAND } from "@/lib/bot-island-config";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { TOWN_SPOTS } from "@/lib/town";
import art from "@/lib/town-art.json";
import { isLamp } from "@/lib/town-light";
import { townWorld, type TownFacts } from "@/lib/town-now";
import { RISE, TWIN_REACH, crowned, growsOn, thingsOn, type Thing } from "@/lib/town-things";
import { ART_TILE, WALKABLE, tileKey, type Tile } from "@/lib/town-walk";
import { buildWorld, type WorldDistrict } from "@/lib/town-world";

const atlas = await sharp(`public/town/art/${art.atlas.file}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const FRAMES = art.frames as Record<string, number[]>;

/** Whatever grows: what a tree's tile is dealt, and what was planted by hand. */
const GROWS = /^(tree|pine|palm|cypress|bush|hedge|fern|stump|grass)\b/;
const inside = (d: WorldDistrict, t: Tile) => t.tx >= d.x0 && t.tx <= d.x1 && t.ty >= d.y0 && t.ty <= d.y1;

describe.each([["with the villa", true], ["without the villa", false]] as const)("what stands where in the town (lib/town-things.ts), %s", (_, villa) => {
  const world = buildWorld({ villa });
  const things = thingsOn(world, world.buildings);
  const letters = world.grid.join("");
  const count = (ch: string) => letters.split(ch).length - 1;
  const on = new Map(things.filter((t) => t.w === 1 && t.h === 1).map((t) => [tileKey(t.tx, t.ty), t.name]));
  const district = (slug: string) => world.districts.find((d) => d.slug === slug)!;
  const named = (test: (name: string) => boolean) => things.filter((t) => test(t.name));

  /** A picture as it stands on the map, in art pixels, and whether it has anything drawn at a point. */
  const drawn = (t: Thing) => {
    const [x, y, w, h, ax, ay] = FRAMES[t.name];
    const [x0, y0] = [t.tx * ART_TILE - ax, t.ty * ART_TILE - ay];
    return { t, x0, y0, x1: x0 + w, y1: y0 + h, at: (px: number, py: number) => px >= x0 && py >= y0 && px < x0 + w && py < y0 + h && atlas.data[((y + py - y0) * atlas.info.width + x + px - x0) * 4 + 3] > 0 };
  };
  const pictures = things.filter((t) => t.name in FRAMES).map(drawn);
  /** How much of a box of the map is behind the pictures drawn after one of them: those nearer, and those level with it to its right. */
  const behind = (of: Thing, x0: number, y0: number, w: number, h: number, only: (name: string) => boolean = () => true): number => {
    const mine = things.indexOf(of);
    const front = pictures.filter((p) => things.indexOf(p.t) > mine && only(p.t.name) && p.x0 < x0 + w && p.x1 > x0 && p.y0 < y0 + h && p.y1 > y0);
    let n = 0;
    for (let py = y0; py < y0 + h; py++) for (let px = x0; px < x0 + w; px++) if (front.some((p) => p.at(px, py))) n++;
    return n / (w * h);
  };
  /** How much of a picture's own drawn pixels is behind the pictures drawn after it. */
  const covered = (of: Thing): number => {
    const me = drawn(of);
    const mine = things.indexOf(of);
    const front = pictures.filter((p) => things.indexOf(p.t) > mine && p.x0 < me.x1 && p.x1 > me.x0 && p.y0 < me.y1 && p.y1 > me.y0);
    let [solid, hid] = [0, 0];
    for (let py = me.y0; py < me.y1; py++)
      for (let px = me.x0; px < me.x1; px++)
        if (me.at(px, py)) {
          solid++;
          if (front.some((p) => p.at(px, py))) hid++;
        }
    return hid / solid;
  };
  /**
   * Somebody standing on a tile: about 16 art pixels wide and 33 tall, their feet in the middle of it. How many of their
   * pixels are behind the pictures in front of them (`only` those), out of 528.
   */
  const over = (s: Tile, only: (t: Thing) => boolean = () => true): number => {
    const feet = (s.ty + 0.5) * ART_TILE;
    const left = s.tx * ART_TILE;
    const front = pictures.filter((p) => (p.t.ty + p.t.h) * ART_TILE > feet && only(p.t) && p.x0 < left + 16 && p.x1 > left && p.y0 < feet && p.y1 > feet - 33);
    let n = 0;
    for (let py = feet - 33; py < feet; py++) for (let px = left; px < left + 16; px++) if (front.some((p) => p.at(px, py))) n++;
    return n;
  };
  /** Every tile somebody can walk to from where you arrive. */
  const open = (() => {
    const start = world.districts[0].spawn;
    const seen = new Set([tileKey(start.tx, start.ty)]);
    const queue = [start];
    for (const at of queue)
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const t = { tx: at.tx + dx, ty: at.ty + dy };
        if (seen.has(tileKey(t.tx, t.ty)) || !WALKABLE.includes(world.grid[t.ty]?.[t.tx] ?? "~")) continue;
        seen.add(tileKey(t.tx, t.ty));
        queue.push(t);
      }
    return seen;
  })();

  it("names only pictures the bake has made", () => {
    const missing = [...new Set(things.map((t) => t.name))].filter((name) => !(name in art.frames));
    expect(missing).toEqual([]);
  });

  it("stands one thing on every tile that says something stands there, and nothing anywhere else", () => {
    const kinds: Record<string, (name: string) => boolean> = { t: (name) => GROWS.test(name), L: isLamp, h: (name) => /^(fence|rail)\./.test(name), G: (name) => name.startsWith("gate.") };
    let single = 0;
    world.grid.forEach((row, ty) =>
      [...row].forEach((letter, tx) => {
        const here = things.filter((t) => t.tx === tx && t.ty === ty && t.w === 1 && t.h === 1);
        if (!kinds[letter]) return;
        single++;
        expect(here.map((t) => t.name), `${tx},${ty}`).toHaveLength(1);
        expect(kinds[letter](here[0].name), `${here[0].name} on "${letter}" at ${tx},${ty}`).toBe(true);
      }),
    );
    expect(single).toBe(count("t") + count("L") + count("h") + count("G"));
    expect(things).toHaveLength(single + world.decor.length + world.buildings.length);
    for (const d of world.decor) expect(things.filter((t) => t.tx === d.tx && t.ty === d.ty && t.w === d.w && t.h === d.h && t.name.startsWith(d.kind)), d.kind).toHaveLength(1);
    for (const b of world.buildings) expect(things.filter((t) => t.tx === b.tx && t.ty === b.ty && t.w === b.w && t.name === (b.kind === "newsstand" ? "b.newsstand" : `b.${b.key}`)), b.key).toHaveLength(1);
  });

  it("lists them back to front, so what is nearer is drawn over what is behind it", () => {
    for (let i = 1; i < things.length; i++) expect(things[i].ty + things[i].h).toBeGreaterThanOrEqual(things[i - 1].ty + things[i - 1].h);
  });

  it("reads the house's gate as one gate, and gives the sea wall a railing and the house a fence, neither the same on every tile", () => {
    const gate = named((name) => name.startsWith("gate.")).sort((a, b) => a.tx - b.tx);
    expect(gate.map((t) => t.name)).toEqual(["gate.l", "gate.m", "gate.r"]);
    // The railing, with a heart on a panel in four and never on two running.
    const rail = named((name) => name.startsWith("rail.")).sort((a, b) => a.tx - b.tx);
    expect(new Set(rail.map((t) => t.ty)).size).toBe(1);
    const hearts = rail.filter((t) => t.name === "rail.h.heart");
    expect(hearts.length).toBeGreaterThanOrEqual(4);
    expect(hearts.length).toBeLessThanOrEqual(rail.length / 3);
    for (const t of hearts) expect(on.get(tileKey(t.tx + 1, t.ty)), `the railing at ${t.tx + 1}`).not.toBe("rail.h.heart");
    // The fence across: mostly plain pickets, something growing on it here and there, and never on the tile after the gate
    // (its leaves hang over the tile on its left).
    const across = named((name) => name.startsWith("fence.h"));
    expect(across.filter((t) => t.name === "fence.h").length).toBeGreaterThan(across.length / 2);
    expect(across.some((t) => t.name === "fence.h.flower") && across.some((t) => t.name === "fence.h.leaf")).toBe(true);
    expect(on.get(tileKey(gate[2].tx + 1, gate[2].ty))).toBe("fence.h");
    // The fence down: a post on every second tile, bare rail between, and something growing on some of the posts.
    const down = named((name) => name.startsWith("fence.v")).sort((a, b) => a.tx - b.tx || a.ty - b.ty);
    expect(down.length).toBeGreaterThan(12);
    for (const t of down) {
      const next = on.get(tileKey(t.tx, t.ty + 1));
      if (next?.startsWith("fence.v")) expect(next === "fence.v.rail", `the fence at ${t.tx},${t.ty + 1}`).toBe(t.name !== "fence.v.rail");
    }
    for (const name of ["fence.v", "fence.v.rail", "fence.v.leaf", "fence.v.flower"]) expect(down.some((t) => t.name === name), name).toBe(true);
  });

  it("gives every part of town its own trees: palms on the Front, willows by the lake, wind-bent pines at the Docks", () => {
    const only = (test: (name: string) => boolean, where: (t: Thing) => boolean, what: string) => {
      const found = named(test);
      expect(found.length, what).toBeGreaterThan(0);
      expect(found.filter((t) => !where(t)).map((t) => `${t.name} at ${t.tx},${t.ty}`), what).toEqual([]);
    };
    only((name) => name.startsWith("palm."), (t) => inside(district("the-front"), t), "palms");
    only((name) => name === "pine.wind", (t) => inside(district("the-docks"), t), "wind-bent pines");
    only((name) => name === "tree.willow", (t) => inside(district("gardenside"), t), "willows");
    only((name) => name === "tree.plum", (t) => inside(district("old-town"), t) || inside(district("neon-mile"), t), "plum trees");
    only((name) => name === "tree.blossom", (t) => inside(district("the-heights"), t) || inside(district("gardenside"), t), "blossom");
    // Every neighbourhood has at least four pictures of its own growing in it, and the woods have their ferns.
    for (const d of world.districts) expect(new Set(things.filter((t) => GROWS.test(t.name) && inside(d, t)).map((t) => t.name)).size, d.slug).toBeGreaterThanOrEqual(4);
    expect(things.filter((t) => t.name === "fern").every((t) => !world.districts.some((d) => inside(d, t)))).toBe(true);
    // Where a lane or a road lies one or two rows above, nothing with a crown wider than a person: the Front's verge too,
    // where its palms used to stand over the road.
    const paved = (tx: number, ty: number) => "rcpw".includes(world.grid[ty]?.[tx] ?? "");
    const tall = things.filter((t) => world.grid[t.ty][t.tx] === "t" && world.districts.some((d) => inside(d, t)) && (paved(t.tx, t.ty - 1) || paved(t.tx, t.ty - 2)) && FRAMES[t.name][2] > 28);
    expect(tall.map((t) => `${t.name} at ${t.tx},${t.ty}`)).toEqual([]);
  });

  it("plants nothing whose picture reaches over anybody on the main road or on the two streets that cross it down to the sea", () => {
    // The main road runs off the map at both ends; the streets down from it run unbroken from its kerb to the sea front.
    // Whoever walks on any tile of them stays in front of every tree, palm and bush: its crown hangs over none of them.
    const main = (ty: number) => world.grid[ty][0] === "r" && world.grid[ty][world.cols - 1] === "r";
    const below = Math.max(...world.grid.map((_, ty) => ty).filter(main)) + 1;
    const down = [...world.grid[below]].flatMap((_, tx) => (world.grid.slice(below, 61).every((row) => "rcpwL".includes(row[tx])) ? [tx] : []));
    expect(down.length).toBe(6);
    const roads: Tile[] = [];
    world.grid.forEach((row, ty) => [...row].forEach((c, tx) => (main(ty) || (ty >= below && ty <= 60 && down.includes(tx))) && "rcpw".includes(c) && open.has(tileKey(tx, ty)) && roads.push({ tx, ty })));
    expect(roads.length).toBeGreaterThan(400);
    const reached = roads.flatMap((s) => {
      const n = over(s, (t) => GROWS.test(t.name));
      return n ? [`${s.tx},${s.ty}: ${n} pixels`] : [];
    });
    expect(reached).toEqual([]);
  });

  it("stands nothing with a crown in front of anybody on the west shore, where a walker behind a pine turns into a see-through ghost by the sea", () => {
    // The shore's clumps are the map's first two columns: on every tile there and in the next that somebody can walk to,
    // no tree, pine or palm of theirs draws a pixel over them. A bush or the beach's grass may brush their feet.
    const ghosts: string[] = [];
    for (let ty = 0; ty < world.rows; ty++)
      for (let tx = 0; tx <= 2; tx++) {
        if (!open.has(tileKey(tx, ty))) continue;
        const n = over({ tx, ty }, (t) => t.tx <= 1 && world.grid[t.ty][t.tx] === "t" && crowned(t.name));
        if (n) ghosts.push(`${tx},${ty}: ${n} pixels`);
      }
    expect(ghosts).toEqual([]);
    // And the shore is still a wood: pines stand in its clumps, where nobody walks in front of them.
    expect(things.filter((t) => t.tx === 0 && /^pine\./.test(t.name)).length).toBeGreaterThanOrEqual(6);
  });

  it("hangs no crown over anybody down the avenues from the woods to the main road, and keeps them green with lower planting", () => {
    // An avenue is two lanes paved all the way from the woods to the main road, with a strip of beds between them. Nobody
    // who walks down either lane, or steps into a bed, is under a crown: the strip is planted low, and beside an avenue
    // the trees stand a tile back. A bush may brush their feet.
    const road = world.grid.findIndex((row) => row[0] === "r" && row[world.cols - 1] === "r");
    const lanes = [...world.grid[2]].flatMap((_, tx) => (world.grid.slice(2, road).every((row) => "rcpw".includes(row[tx])) ? [tx] : []));
    expect(lanes).toEqual([28, 30, 58, 60]);
    const strips = lanes.filter((tx) => lanes.includes(tx + 2)).map((tx) => tx + 1);
    const hung: string[] = [];
    let walked = 0;
    for (let ty = 2; ty < road; ty++)
      for (const tx of [...lanes, ...strips]) {
        if (!open.has(tileKey(tx, ty))) continue;
        walked++;
        const n = over({ tx, ty }, (t) => crowned(t.name));
        if (n) hung.push(`${tx},${ty}: ${n} pixels`);
      }
    expect(walked).toBeGreaterThan(150);
    expect(hung).toEqual([]);
    // Green all the same: something grows in every third bed of a strip, flowers in the others, and beside the avenues
    // flowers stand where the trees did.
    for (const tx of strips) {
      const beds = world.grid.slice(2, road).map((row) => row[tx]);
      expect(beds.filter((c) => c === "t").length, `the strip down ${tx}`).toBeGreaterThanOrEqual(4);
      expect(beds.filter((c) => c === "f").length, `the strip down ${tx}`).toBeGreaterThanOrEqual(8);
    }
    for (const tx of [...strips.map((x) => x - 2), ...strips.map((x) => x + 2)]) {
      const verge = world.grid.slice(2, road).map((row) => row[tx]);
      expect(verge.filter((c) => c === "f").length, `beside the avenue at ${tx}`).toBeGreaterThanOrEqual(5);
    }
  });

  it("knows how high every plant it deals rises over its tile, as the art draws it", () => {
    for (const [name, rise] of Object.entries(RISE)) expect(FRAMES[name]?.[5], name).toBe(rise);
    for (const name of new Set(things.filter((t) => world.grid[t.ty][t.tx] === "t").map((t) => t.name))) expect(RISE[name], name).toBeDefined();
  });

  it("keeps in sight what was found covered: the food van's wheels, the blue cottage's way out, the slip's chain and the ferry's sign", () => {
    const one = (name: string) => things.find((t) => t.name === name)!;
    // The van's tables stand a row clear of its wheels.
    expect(covered(one("foodvan"))).toBeLessThan(0.02);
    // Two clear tiles of path down from each cottage's step: nothing stands in front of whoever walks out of the door.
    for (const kind of ["home.small.0", "home.small.1"]) {
      const home = world.decor.find((d) => d.kind === kind)!;
      for (const dy of [0, 1]) expect(over({ tx: home.tx + Math.floor(home.w / 2), ty: home.ty + home.h + dy }, (t) => !GROWS.test(t.name)), `${kind}, ${dy + 1} out`).toBe(0);
    }
    // The slip's chain and the ferry's sign, on the verge above the slip beside its lamp. (Until the bake draws them, the
    // test above that names only baked pictures fails for them.)
    for (const [name, most] of [["slipchain", 0.05], ["ferrypost", 0.2]] as const) if (name in FRAMES) expect(covered(one(name)), name).toBeLessThanOrEqual(most);
    // Nothing on the verge below the slip rises over its setts, which run down into the sea west of the chain.
    const chain = one("slipchain");
    const [sx1, sy0, sy1] = [chain.tx * ART_TILE, chain.ty * ART_TILE, (chain.ty + chain.h) * ART_TILE];
    for (const p of pictures.filter((p) => p.t.tx <= chain.tx && p.t.ty >= chain.ty + chain.h && p.t.ty <= chain.ty + chain.h + 3)) {
      let n = 0;
      for (let py = Math.max(sy0, p.y0); py < Math.min(sy1, p.y1); py++) for (let px = Math.max(0, p.x0); px < Math.min(sx1, p.x1); px++) if (p.at(px, py)) n++;
      expect(n, `${p.t.name} at ${p.t.tx},${p.t.ty}: pixels over the slip`).toBe(0);
    }
  });

  it("never deals a picture twice within six tiles along a row or in the three rows above while it has another to deal", () => {
    const plants = things.filter((t) => world.grid[t.ty][t.tx] === "t");
    expect(plants.length).toBeGreaterThan(300);
    /** How near the same picture already stands, for each picture within reach of a tile: tiles along, a row up counting for two. */
    const near = (tx: number, ty: number) => {
      const found = new Map<string, number>();
      for (let up = 0; up <= TWIN_REACH.up; up++)
        for (let dx = -TWIN_REACH.along; dx <= (up ? TWIN_REACH.along : -1); dx++) {
          const name = world.grid[ty - up]?.[tx + dx] === "t" ? on.get(tileKey(tx + dx, ty - up)) : undefined;
          if (name) found.set(name, Math.min(found.get(name) ?? Infinity, Math.abs(dx) + 2 * up));
        }
      return found;
    };
    let twins = 0;
    for (const t of plants) {
      const names = growsOn(world, t.tx, t.ty);
      expect(names, `${t.name} at ${t.tx},${t.ty}`).toContain(t.name);
      const found = near(t.tx, t.ty);
      if (!found.has(t.name)) continue;
      twins++;
      // It has a twin in reach: then every picture it could have been has one, and none of them further off.
      for (const other of names) expect(found.get(other) ?? Infinity, `${t.name} at ${t.tx},${t.ty} could have been ${other}`).toBeLessThanOrEqual(found.get(t.name)!);
    }
    // In the neighbourhoods, where trunks stand apart, that is rare; and nowhere, not even in the thick of the woods, do
    // two of one picture stand side by side or one right behind the other.
    const town = plants.filter((t) => world.districts.some((d) => inside(d, t)));
    expect(town.filter((t) => near(t.tx, t.ty).has(t.name)).length).toBeLessThan(town.length / 4);
    expect(twins).toBeLessThan(plants.length / 2);
    const beside = plants.filter((t) => [[1, 0], [0, 1]].some(([dx, dy]) => world.grid[t.ty + dy]?.[t.tx + dx] === "t" && on.get(tileKey(t.tx + dx, t.ty + dy)) === t.name));
    expect(beside.map((t) => `${t.name} at ${t.tx},${t.ty}`)).toEqual([]);
  });

  it("hangs a lamp's basket, ring or pennant where there is room for it, and lights every kind of lamp", () => {
    const lamps = named(isLamp);
    expect(lamps).toHaveLength(count("L"));
    for (const t of lamps) {
      expect(`${t.name}.lit` in FRAMES && `${t.name}.lit.lights` in FRAMES, `${t.name} has no lit picture`).toBe(true);
      expect(FRAMES[`${t.name}.lit`].slice(2), `${t.name}.lit`).toEqual(FRAMES[t.name].slice(2));
    }
    // The Mile has its own lamps, the quays theirs. Down the pier a pennant hangs on the left and a ring on the right, out
    // over the sea; but for the first lamp on the right, which has the town's name in big letters standing beside it.
    expect(lamps.filter((t) => inside(district("neon-mile"), t)).every((t) => t.name === "lamp.neon")).toBe(true);
    expect(lamps.filter((t) => t.name === "lamp.neon").every((t) => inside(district("neon-mile"), t))).toBe(true);
    expect(lamps.filter((t) => inside(district("the-docks"), t)).every((t) => t.name === "lamp.dock" || t.name === "lamp.pier")).toBe(true);
    const pier = lamps.filter((t) => t.ty > 51 && inside({ ...district("the-front"), y1: world.rows }, t)).sort((a, b) => a.ty - b.ty || a.tx - b.tx);
    expect(pier.map((t) => t.name)).toEqual(["lamp.pier", "lamp.pier", "lamp.pier", "lamp.dock", "lamp.pier", "lamp.dock"]);
    for (const name of ["lamp", "lamp.left", "lamp.neon", "lamp.dock", "lamp.pier"]) expect(lamps.some((t) => t.name === name), name).toBe(true);
    // Whatever hangs on the right of a post is drawn before what stands on the next tile, and would be cut off by it.
    const stands = (tx: number, ty: number) => "BdLthG".includes(world.grid[ty][tx]);
    for (const t of lamps) if (stands(t.tx + 1, t.ty)) expect(["lamp.left", "lamp.pier", "lamp.neon"], `the lamp at ${t.tx},${t.ty}`).toContain(t.name);
    // And no post is lost behind the thing beside it.
    const lost = lamps.filter((t) => behind(t, drawn(t).x0 + 12, drawn(t).y0, 12, 50) > 0.34).map((t) => `${t.name} at ${t.tx},${t.ty}`);
    expect(lost).toEqual([]);
  });

  it("hides nobody: three quarters of whoever stands anywhere can be seen past the pictures in front of them", () => {
    // Somebody is about 16 art pixels wide and 33 tall, with their feet in the middle of their tile.
    const hidden = (s: Tile): number => {
      const feet = (s.ty + 0.5) * ART_TILE;
      const left = s.tx * ART_TILE;
      const front = things.flatMap((t) => {
        const f = (art.frames as Record<string, number[]>)[t.name];
        if (!f || (t.ty + t.h) * ART_TILE <= feet) return [];
        const [x, y, w, h, ax, ay] = f;
        const [dx, dy] = [left - t.tx * ART_TILE + ax, feet - 33 - t.ty * ART_TILE + ay];
        return dx > -16 && dx < w && dy > -33 && dy < h ? [{ x, y, w, h, dx, dy }] : [];
      });
      let n = 0;
      for (let py = 0; py < 33; py++) for (let px = 0; px < 16; px++) if (front.some((f) => px + f.dx >= 0 && px + f.dx < f.w && py + f.dy >= 0 && py + f.dy < f.h && atlas.data[((f.y + py + f.dy) * atlas.info.width + f.x + px + f.dx) * 4 + 3] > 0)) n++;
      return n / (33 * 16);
    };
    // The house's own people stand behind its gate, which is meant to be in front of them.
    const stand = [...world.buildings.flatMap((b) => [b.door, ...b.spots].map((s) => ({ ...s, who: b.key }))), ...world.districts.map((d) => ({ ...d.spawn, who: `arriving in ${d.slug}` }))];
    expect(stand.filter((s) => hidden(s) > 0.25).map((s) => `${s.who} at ${s.tx},${s.ty}`)).toEqual([]);
    // Where you arrive you are seen whole, or as good as: it is the first a visitor sees of themselves. A tile further
    // along the lane, the jazz bar's saxophone hid the legs of whoever arrived in Old Town.
    expect(stand.filter((s) => s.who.startsWith("arriving") && hidden(s) > 0.1).map((s) => `${s.who} at ${s.tx},${s.ty}: ${Math.round(hidden(s) * 100)}%`)).toEqual([]);
  });

  it("stands nobody out of sight when a door is crowded: with three dates and two residents at every venue, or six, a fifth of everybody shows", () => {
    // Whoever finds every place at a door taken stands on the open ground beyond (lib/town-now.ts townWorld): never in
    // the rows behind a building, whose roof rises over them, or behind a stall (lib/town-world.ts inSight). Held less
    // strictly than the places themselves (above): a lamp or a bush may stand in front of them. The street stands on
    // this world, so with the villa Bot Island is out in front of it too; whoever is behind the House's gate is left out.
    // Six dates at one door send some a long way out, where the map's letters don't tell everything that hides somebody
    // (an old tree, a shed's roof): so near the door first, where there is room. Further out first, the stargazing
    // hill's second resident stood 99% behind the old tree at 2,25.
    const face = (id: string, name: string) => ({ id, name, portrait: `/cast/${id}-v5.webp`, hue: 200 });
    const yards = new Set(world.buildings.filter((b) => b.inside.length).map((b) => b.key));
    const crowds = [
      [["house-teo", "house-kaz", "house-ines"], ["evening", "late"]],
      [["house-rafe", "house-juniper", "house-dex", "house-marisol", "house-teo", "house-nell"], ["evening"]],
    ] as const;
    const hid: string[] = [];
    for (const venue of NEIGHBOURHOODS.flatMap((n) => n.venues))
      for (const [daters, phases] of crowds)
        for (const phase of phases) {
          const facts: TownFacts = {
            now: "2026-11-10T19:30:00Z",
            cast: Object.keys(TOWN_SPOTS).map((id) => face(id, `${id} Test`)),
            onSeason: [],
            lead: null,
            villa: villa ? [...BOT_ISLAND.cast, BOT_ISLAND.bombshell!].map((c) => face(c.id, c.name)) : null,
            dates: daters.map((id, i) => ({ episode_id: `e${i}`, venue, aired: false, a: { ...face(id, "One Test"), house: true }, b: { ...face(`oc-${i}`, `Guest ${i}`), house: false } })),
            history: {},
            stories: [],
            paper_day: null,
            apart: [],
            race: [],
            ceremony_on: null,
            residents: [0, 1].map((i) => ({ ...face(`res-${venue}-${i}`, `Res ${i}`), venue, role: "regular" as const, companion: true })),
            overheard: null,
            weather: "clear",
            event: null,
          };
          for (const g of townWorld(facts, "neon-mile", phase)!.figures)
            if (!(g.inside && yards.has(g.place)) && over(g) > 0.8 * 528) hid.push(`${g.id} at ${g.tx},${g.ty} for ${g.place}, ${daters.length} dates at ${venue}, ${phase}: ${Math.round(over(g) / 5.28)}%`);
        }
    expect(hid).toEqual([]);
  });

  it("stands nothing in front of a sign or a door, and no tree in front of what was put there to be looked at", () => {
    const signs = art.signs as unknown as Record<string, [number, number, number, number, string]>;
    const covered: string[] = [];
    for (const b of world.buildings) {
      const t = things.find((one) => one.tx === b.tx && one.ty === b.ty && one.name.startsWith("b."))!;
      const { x0, y0 } = drawn(t);
      const [sx, sy, sw, sh] = signs[t.name];
      // A lamp's pennant may touch the end of a newsstand's board; nothing reaches the words.
      if (behind(t, x0 + sx, y0 + sy, sw, sh) > 0.05) covered.push(`the sign of ${b.key}`);
      if (b.kind !== "newsstand" && behind(t, (b.tx + Math.floor(b.w / 2)) * ART_TILE, (b.ty + b.h) * ART_TILE - 28, ART_TILE, 28) > 0) covered.push(`the door of ${b.key}`);
    }
    expect(covered).toEqual([]);
    // A bench, a stall, a boat: what grows may brush it, and no more.
    const shaded = things.filter((t) => t.name in FRAMES && !GROWS.test(t.name) && !isLamp(t.name) && !/^(fence|rail|gate)/.test(t.name)).filter((t) => {
      const p = drawn(t);
      return behind(t, p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0, (name) => GROWS.test(name)) > 0.08;
    });
    expect(shaded.map((t) => `${t.name} at ${t.tx},${t.ty}`)).toEqual([]);
  });

  it("is the same on every visit", () => {
    expect(thingsOn(world, world.buildings)).toEqual(things);
    expect(thingsOn(buildWorld({ villa }), world.buildings)).toEqual(things);
  });
});

describe("how a tree's tile is dealt its picture (lib/town-things.ts)", () => {
  /**
   * A strip of one neighbourhood with trees wherever `rows` has a "t", two columns of grass in from the map's west edge:
   * the first two columns of any map are its west shore, where nothing with a crown stands in front of anybody.
   */
  const strip = (slug: string, rows: string[]) => {
    const grid = rows.map((row) => `gg${row}`);
    const map = { cols: grid[0].length, rows: grid.length, grid, decor: [], districts: [{ slug, name: slug, x0: 0, y0: 0, x1: grid[0].length - 1, y1: grid.length - 1, spawn: { tx: 0, ty: 0 } }] };
    return thingsOn(map, []).map((t) => t.name);
  };

  it("deals three palms in turn where a plain hash dealt one six times running", () => {
    const palms = strip("the-front", ["g".repeat(12), "g".repeat(12), "t".repeat(12)]);
    expect(new Set(palms).size).toBe(3);
    for (let i = 2; i < palms.length; i++) expect(new Set(palms.slice(i - 2, i + 1)).size, `palms ${i - 2} to ${i}`).toBe(3);
  });

  it("repeats nothing within six tiles where it has seven pictures to choose from", () => {
    const hill = strip("the-heights", ["g".repeat(40), "g".repeat(40), "tg".repeat(20), "gt".repeat(20)]);
    expect(hill).toHaveLength(40);
    const row = hill.slice(0, 20);
    for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length && (j - i) * 2 <= TWIN_REACH.along; j++) expect(row[j], `trees ${i} and ${j}`).not.toBe(row[i]);
  });

  it("deals low things under a lane, willows by the lake, small trees in a bed between two paths and bushes down an avenue's middle", () => {
    expect(new Set(strip("gardenside", ["p".repeat(30), "tg".repeat(15)])).size).toBe(3);
    for (const name of strip("gardenside", ["p".repeat(30), "tg".repeat(15)])) expect(["bush.1", "tree.street.0", "tree.3"]).toContain(name);
    expect(strip("gardenside", ["g".repeat(30), "g".repeat(30), "tgg".repeat(10), "l".repeat(30)])).toContain("tree.willow");
    const beds = Array.from({ length: 12 }, (_, i) => (i % 2 ? "ggptp" : "ggpfp"));
    const between = { cols: 5, rows: 12, grid: beds, decor: [], districts: [] };
    const middle = thingsOn(between, []).map((t) => t.name);
    expect(middle.length).toBe(6);
    for (const name of middle) expect(name).toMatch(/^(tree\.street\.\d|tree\.3|bush\.\d)$/);
    expect(middle.some(crowned)).toBe(true);
    // The same beds between two lanes that run on from the woods down to the main road: an avenue, where nothing with a
    // crown grows in the middle, which would hang over the lanes.
    const grid = ["ttttt", "ttttt", ...beds, "rrrrr"];
    const avenue = thingsOn({ cols: 5, rows: grid.length, grid, decor: [], districts: [] }, []).filter((t) => t.tx === 3 && t.ty > 1).map((t) => t.name);
    expect(avenue.length).toBe(6);
    for (const name of avenue) expect(name).toMatch(/^bush\.\d$/);
  });

  it("plants low under the main road and a palm only where its crown lands on the lawn", () => {
    // The Front under a road that runs off both edges of the map, a tree on every row below it.
    const grid = ["r".repeat(10), ...Array.from({ length: 7 }, () => "ggggtggggg")];
    const map = { cols: 10, rows: grid.length, grid, decor: [], districts: [{ slug: "the-front", name: "the Front", x0: 0, y0: 0, x1: 9, y1: grid.length - 1, spawn: { tx: 0, ty: 0 } }] };
    const dealt = thingsOn(map, []).map((t) => t.name);
    expect(dealt.slice(0, 3).filter(crowned), "within three rows of the road").toEqual([]);
    expect(dealt[3], "four rows down, the short palm").toBe("palm.1");
    for (const name of dealt.slice(4)) expect(name, "five rows down and further").toMatch(/^palm\./);
  });

  it("deals the west shore's pines only where nobody walks within their height, and the beach's grass and bushes in front of them", () => {
    // The map's first column, open grass beside its first four rows and the clump's undergrowth beside the rest.
    const grid = ["tggggg", "tggggg", "tggggg", "tggggg", "ttgggg", "ttgggg", "ttgggg", "ttgggg"];
    const dealt = thingsOn({ cols: 6, rows: grid.length, grid, decor: [], districts: [] }, []).filter((t) => t.tx === 0);
    expect(dealt.slice(0, 5).filter((t) => crowned(t.name)).map((t) => `${t.name} at ${t.ty}`), "with somebody beside it or in the row above").toEqual([]);
    // Below that the nearest open ground is the last open row, j rows up, where a walker's feet are 16j - 8 pixels over
    // the tile's top: a crown rises no higher than that.
    for (const t of dealt.slice(5)) if (crowned(t.name)) expect(RISE[t.name], `${t.name} at ${t.ty}`).toBeLessThanOrEqual(16 * (t.ty - 3) - 8);
    expect(dealt[7].name, "deep in the clump, a pine").toMatch(/^pine\./);
  });
});
