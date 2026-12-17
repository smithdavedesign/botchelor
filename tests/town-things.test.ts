import sharp from "sharp";
import { describe, expect, it } from "vitest";
import art from "@/lib/town-art.json";
import { thingsOn } from "@/lib/town-things";
import { ART_TILE, type Tile } from "@/lib/town-walk";
import { buildWorld } from "@/lib/town-world";

const atlas = await sharp(`public/town/art/${art.atlas.file}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

describe.each([["with the villa", true], ["without the villa", false]] as const)("what stands where in the town (lib/town-things.ts), %s", (_, villa) => {
  const world = buildWorld({ villa });
  const things = thingsOn(world, world.buildings);
  const letters = world.grid.join("");
  const count = (ch: string) => letters.split(ch).length - 1;

  it("names only pictures the bake has made", () => {
    const missing = [...new Set(things.map((t) => t.name))].filter((name) => !(name in art.frames));
    expect(missing).toEqual([]);
  });

  it("stands one thing on every tile that says something stands there, and nothing anywhere else", () => {
    const single = things.filter((t) => /^(tree|pine|palm|lamp|fence|rail|gate)\b/.test(t.name));
    expect(single).toHaveLength(count("t") + count("L") + count("h") + count("G"));
    expect(things).toHaveLength(single.length + world.decor.length + world.buildings.length);
    for (const b of world.buildings) expect(things.filter((t) => t.tx === b.tx && t.ty === b.ty && t.w === b.w && t.name === (b.kind === "newsstand" ? "b.newsstand" : `b.${b.key}`)), b.key).toHaveLength(1);
  });

  it("lists them back to front, so what is nearer is drawn over what is behind it", () => {
    for (let i = 1; i < things.length; i++) expect(things[i].ty + things[i].h).toBeGreaterThanOrEqual(things[i - 1].ty + things[i - 1].h);
  });

  it("reads the house's gate as one gate, and gives the sea wall a railing and the house a fence", () => {
    const gate = things.filter((t) => t.name.startsWith("gate.")).sort((a, b) => a.tx - b.tx);
    expect(gate.map((t) => t.name)).toEqual(["gate.l", "gate.m", "gate.r"]);
    expect(new Set(things.filter((t) => t.name === "rail.h").map((t) => t.ty)).size).toBe(1);
    expect(things.filter((t) => t.name === "fence.h").length).toBeGreaterThan(4);
    expect(things.filter((t) => t.name === "fence.v").length).toBeGreaterThan(4);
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
  });

  it("is the same on every visit, and plants palms by the sea and no palms on the hill", () => {
    expect(thingsOn(world, world.buildings)).toEqual(things);
    const heights = world.districts.find((d) => d.slug === "the-heights")!;
    expect(things.some((t) => t.name.startsWith("palm."))).toBe(true);
    expect(things.filter((t) => t.name.startsWith("palm.") && t.tx >= heights.x0 && t.tx <= heights.x1 && t.ty >= heights.y0 && t.ty <= heights.y1)).toEqual([]);
  });
});
