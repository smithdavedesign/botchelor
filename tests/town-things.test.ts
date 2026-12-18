import sharp from "sharp";
import { describe, expect, it } from "vitest";
import art from "@/lib/town-art.json";
import { isLamp } from "@/lib/town-light";
import { TWIN_REACH, growsOn, thingsOn, type Thing } from "@/lib/town-things";
import { ART_TILE, tileKey, type Tile } from "@/lib/town-walk";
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
    // Where a lane or a road lies one or two rows above, nothing with a crown wider than a person, the Front's palms apart.
    const paved = (tx: number, ty: number) => "rcpw".includes(world.grid[ty]?.[tx] ?? "");
    const tall = things.filter((t) => world.grid[t.ty][t.tx] === "t" && world.districts.some((d) => inside(d, t)) && (paved(t.tx, t.ty - 1) || paved(t.tx, t.ty - 2)) && FRAMES[t.name][2] > 28 && !t.name.startsWith("palm."));
    expect(tall.map((t) => `${t.name} at ${t.tx},${t.ty}`)).toEqual([]);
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
  /** A strip of one neighbourhood with trees wherever `rows` has a "t". */
  const strip = (slug: string, rows: string[]) => {
    const map = { cols: rows[0].length, rows: rows.length, grid: rows, decor: [], districts: [{ slug, name: slug, x0: 0, y0: 0, x1: rows[0].length - 1, y1: rows.length - 1, spawn: { tx: 0, ty: 0 } }] };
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

  it("deals low things under a lane, willows by the lake and small trees down the middle of an avenue", () => {
    expect(new Set(strip("gardenside", ["p".repeat(30), "tg".repeat(15)])).size).toBe(3);
    for (const name of strip("gardenside", ["p".repeat(30), "tg".repeat(15)])) expect(["bush.1", "tree.street.0", "tree.3"]).toContain(name);
    expect(strip("gardenside", ["g".repeat(30), "g".repeat(30), "tgg".repeat(10), "l".repeat(30)])).toContain("tree.willow");
    const avenue = { cols: 3, rows: 12, grid: Array.from({ length: 12 }, (_, i) => (i % 2 ? "ptp" : "pfp")), decor: [], districts: [] };
    for (const t of thingsOn(avenue, [])) expect(t.name).toMatch(/^(tree\.street\.\d|tree\.3|bush\.\d)$/);
  });
});
