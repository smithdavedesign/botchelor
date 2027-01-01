import { describe, expect, it } from "vitest";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { HOUSE_SPOT, NEWSSTAND_SPOT, TOWN_SLUGS, VILLA_SPOT } from "@/lib/town-map";
import { afloat, sceneBirds, sceneParticles, worldLight } from "@/lib/town-scene-plan";
import { TALK_REACH_INSIDE, TILE, WALKABLE, districtAt, findPath, openTile, tileKey, viewScale, type Tile } from "@/lib/town-walk";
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

  it("leaves no street, square or beach cut off, only the house's own yard and the slip behind its chain", () => {
    const seen = reachable(world, world.districts[0].spawn);
    const house = world.buildings.find((b) => b.id === HOUSE_SPOT)!;
    const yard = (tx: number, ty: number) => Math.abs(tx - house.door.tx) < 7 && ty < house.door.ty && ty >= house.ty;
    const chain = world.decor.find((d) => d.kind === "slipchain")!;
    const slip = (tx: number, ty: number) => tx < chain.tx && ty >= chain.ty && ty < chain.ty + chain.h;
    for (let ty = 0; ty < world.rows; ty++) for (let tx = 0; tx < world.cols; tx++) if ("rcpsw".includes(world.grid[ty][tx]) && !yard(tx, ty) && !slip(tx, ty)) expect(seen.has(tileKey(tx, ty)), `${world.grid[ty][tx]} at ${tx},${ty} can't be walked to`).toBe(true);
  });

  it("ends the main road at a ferry slip down into the sea that nobody walks onto, and breaks the shore's file of pines into clumps", () => {
    // The slip is the road's last tile, behind a chain across its head: walkers stop a tile short of the chain. A lamp
    // stands on the verge above it, so it is a lit place at night, and the ferry's sign beside the lamp at the sea's edge,
    // where it stands in front of nothing; on the verge below, nothing but a life ring, on the third row below the slip
    // (tests/town-things.test.ts measures that nothing there rises over the slip).
    const chain = world.decor.find((d) => d.kind === "slipchain")!;
    expect([chain.tx, chain.ty, chain.w, chain.h]).toEqual([1, 31, 1, 3]);
    const open = reachable(world, world.districts[0].spawn);
    for (const ty of [31, 32, 33]) {
      expect(world.grid[ty].slice(0, 3), `row ${ty}`).toBe("rdr");
      expect(open.has(tileKey(0, ty)), `the slip at 0,${ty}`).toBe(false);
      expect(open.has(tileKey(2, ty)), `the road at 2,${ty}`).toBe(true);
    }
    expect(world.grid[chain.ty - 1][chain.tx]).toBe("L");
    expect(world.decor.filter((d) => d.kind === "ferrypost").map((d) => [d.tx, d.ty])).toEqual([[chain.tx - 1, chain.ty - 1]]);
    const below = world.decor.filter((d) => d.tx <= chain.tx && d.ty >= chain.ty + chain.h && d.ty <= chain.ty + chain.h + 2);
    expect(below.map((d) => [d.kind, d.tx, d.ty])).toEqual([["lifering", chain.tx - 1, chain.ty + chain.h + 2]]);
    // Nothing stands beyond the map's west edge, and the shore along it is not one file of pines: clumps, with ground left
    // open between them, rocks, and trees a column in, in front of some.
    expect(world.decor.filter((d) => d.tx < 0)).toEqual([]);
    const west = world.grid.slice(2, 61).map((row) => row[0]).join("");
    const runs = west.match(/t+/g)!.map((run) => run.length);
    expect(Math.max(...runs), west).toBeLessThanOrEqual(8);
    expect(runs.length, west).toBeGreaterThanOrEqual(6);
    expect(world.decor.filter((d) => d.tx === 0 && d.kind.startsWith("rocks.")).length).toBeGreaterThanOrEqual(2);
    expect(world.grid.slice(2, 61).filter((row) => row.startsWith("tt")).length).toBeGreaterThanOrEqual(6);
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

  it("seals no way through with what stands in it: Neon Mile's yards, the cottages' paths, the steps down to the sand", () => {
    const walk = (tx: number, ty: number) => WALKABLE.includes(world.grid[ty]?.[tx] ?? "~");
    // Between two of the Mile's fronts the ground is a paved yard: of its two tiles one is open at its foot.
    let yards = 0;
    for (const b of world.buildings.filter((one) => one.slug === "neon-mile" && one.h === 4)) {
      const x = b.tx + b.w;
      const foot = b.ty + b.h - 1;
      if (world.grid[foot][x + 2] !== "B" || world.grid[foot][x] === "B" || world.grid[foot][x + 1] === "B") continue;
      yards++;
      expect(walk(x, foot) || walk(x + 1, foot), `the yard at ${x},${foot}`).toBe(true);
    }
    expect(yards).toBeGreaterThanOrEqual(4);
    // A paved path from each cottage's door down to the lane, and the hill's way through up to it: all of one piece.
    // The paving is followed inside the Heights only: east of the block lies the avenue, where every lane's paving meets
    // every other's, and a walk that reached it would find any tile, a broken path's far end too.
    const heights = world.districts.find((d) => d.slug === "the-heights")!;
    const paved = (from: Tile): Set<number> => {
      const seen = new Set([tileKey(from.tx, from.ty)]);
      const queue = [from];
      for (const at of queue)
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const t = { tx: at.tx + dx, ty: at.ty + dy };
          if (seen.has(tileKey(t.tx, t.ty)) || world.grid[t.ty]?.[t.tx] !== "p" || t.tx > heights.x1) continue;
          seen.add(tileKey(t.tx, t.ty));
          queue.push(t);
        }
      return seen;
    };
    for (const kind of ["home.small.0", "home.small.1"]) {
      const home = world.decor.find((d) => d.kind === kind)!;
      const step = { tx: home.tx + Math.floor(home.w / 2), ty: home.ty + home.h };
      expect(world.grid[step.ty][step.tx], kind).toBe("p");
      expect(paved(step).has(tileKey(step.tx, 16)) || paved(step).has(tileKey(27, 16)), `${kind}'s path ends short of the lane`).toBe(true);
    }
    const hill = world.buildings.find((b) => b.key === "stargazing_hill")!;
    expect(paved({ tx: hill.tx + hill.w, ty: hill.ty + hill.h }).has(tileKey(hill.tx + hill.w, 18))).toBe(true);
    // The railing's gaps are steps: none comes down behind a building, where it could not be seen.
    const rail = world.grid.findIndex((row) => /h{3}[rcpw]{2}h/.test(row.slice(31, 58)));
    expect(rail).toBeGreaterThan(40);
    const gaps = [...world.grid[rail]].flatMap((c, tx) => (tx > 31 && tx < 57 && c !== "h" ? [tx] : []));
    expect(gaps.length).toBeGreaterThanOrEqual(6);
    for (const tx of gaps) expect(world.buildings.filter((b) => tx >= b.tx && tx < b.tx + b.w && b.ty > rail && b.ty - rail <= 3).map((b) => b.key), `the steps at ${tx}`).toEqual([]);
    // And the bandstand's steps come down onto a path, not into a flower bed.
    const band = world.decor.find((d) => d.kind === "bandstand")!;
    expect(world.grid[band.ty + band.h][band.tx + 1]).toBe("p");
  });

  it("lets the main road and the quay run out of the picture, and the light into the woods round the map", () => {
    for (const ty of [31, 32, 33]) expect(world.grid[ty][0] + world.grid[ty][WORLD_COLS - 1], `row ${ty}`).toBe("rr");
    expect(world.grid[59][WORLD_COLS - 1]).toBe("w");
    // Two rows of wood along the north: the back one whole, the front one with a bare tile in six or so and two stumps.
    expect(world.grid[0]).toMatch(/^t+$/);
    expect(world.grid[1]).toMatch(/^t[tgd]+t$/);
    const count = (row: string, ch: string) => row.split(ch).length - 1;
    expect(count(world.grid[1], "g")).toBeGreaterThan(6);
    expect(count(world.grid[1], "g")).toBeLessThan(WORLD_COLS / 4);
    expect(world.grid[1]).not.toMatch(/g{4}/);
    expect(world.decor.filter((d) => d.kind === "stump").map((d) => d.ty)).toEqual([1, 1]);
    // And one down the east side as far as the quay, with glades in it. (The west side is the shore: the test above.)
    const side = world.grid.slice(2, 58).map((row) => row[WORLD_COLS - 1]).join("");
    expect(side).toMatch(/^[tgr]+$/);
    expect(count(side, "t")).toBeGreaterThan(side.length / 2);
    expect(count(side, "g")).toBeGreaterThan(4);
  });

  it("plants no two trunks side by side or one right behind the other, and no tree in front of what is there to be seen", () => {
    const tree = (tx: number, ty: number) => world.grid[ty]?.[tx] === "t";
    const close: string[] = [];
    // (But for the shore's clumps in the map's first two columns, where what grows is dealt so that no crown stands in
    // front of anybody, and a clump's trees stand together: tests/town-things.test.ts.)
    for (const d of world.districts)
      for (let ty = d.y0; ty <= d.y1; ty++)
        for (let tx = Math.max(d.x0, 2); tx <= d.x1; tx++) if (tree(tx, ty) && ((tx > d.x0 && tree(tx - 1, ty)) || (ty > d.y0 && tree(tx, ty - 1)))) close.push(`${tx},${ty}`);
    expect(close).toEqual([]);
    const front: string[] = [];
    for (const d of world.decor) {
      // The two rows below anything that stands there, the tiles beside it when it is low, the tile right of a tall one's
      // foot (drawn after it, a crown there lies across its side), and the row right behind it.
      for (let tx = d.tx - 1; tx <= d.tx + d.w; tx++) for (let ty = d.h > 2 ? d.ty + d.h : d.ty; ty <= d.ty + d.h + 1; ty++) if (tree(tx, ty)) front.push(`${d.kind} at ${d.tx},${d.ty}: a tree at ${tx},${ty}`);
      if (d.h > 2 && tree(d.tx + d.w, d.ty + d.h - 1)) front.push(`${d.kind} at ${d.tx},${d.ty}: a tree beside its foot`);
      // (The wood's back row stays whole behind its own stumps: there it is the backdrop.)
      for (let tx = d.tx; tx < d.tx + d.w; tx++) if (d.ty > 1 && tree(tx, d.ty - 1)) front.push(`behind ${d.kind} at ${d.tx},${d.ty}: a tree at ${tx},${d.ty - 1}`);
    }
    for (const b of world.buildings) {
      // Below a door, and right behind a roof, where a tuft of it would only muddle what is on top.
      for (const dy of [1, 2]) for (const dx of [-1, 0, 1]) if (tree(b.door.tx + dx, b.door.ty + dy)) front.push(`${b.key}'s door: a tree at ${b.door.tx + dx},${b.door.ty + dy}`);
      for (let tx = b.tx; tx < b.tx + b.w; tx++) if (tree(tx, b.ty - 1)) front.push(`behind ${b.key}: a tree at ${tx},${b.ty - 1}`);
    }
    expect(front).toEqual([]);
    // Planted by hand: four old trees, and hedges with a left end, a right end and only hedge between.
    expect(world.decor.filter((d) => d.kind === "tree.old")).toHaveLength(4);
    const hedges = world.decor.filter((d) => d.kind.startsWith("hedge.")).sort((a, b) => a.ty - b.ty || a.tx - b.tx);
    expect(hedges.map((d) => d.kind).join(" ")).toMatch(/^(hedge\.l( hedge\.m)+ hedge\.r ?)+$/);
    hedges.forEach((d, i) => {
      if (d.kind !== "hedge.l") expect([hedges[i - 1].tx + 1, hedges[i - 1].ty], `the hedge at ${d.tx},${d.ty}`).toEqual([d.tx, d.ty]);
    });
  });

  it("stands nobody in front of the hatch on the pier or the fire by the beach huts, and lamps where they stand at the house", () => {
    for (const key of ["pier_at_night", "night_beach"]) {
      const b = world.buildings.find((one) => one.key === key)!;
      expect(b.spots.map((s) => `${s.tx - b.door.tx},${s.ty - b.door.ty}`), key).not.toContain("2,0");
      expect(b.spots.length, key).toBeGreaterThanOrEqual(4);
    }
    const house = world.buildings.find((b) => b.id === HOUSE_SPOT)!;
    const lamps = [...world.grid[house.door.ty]].flatMap((c, tx) => (c === "L" ? [tx] : []));
    expect(lamps).toHaveLength(2);
    expect(lamps[0]).toBeLessThan(Math.min(...house.spots.map((s) => s.tx)));
    expect(lamps[1]).toBeGreaterThan(Math.max(...house.spots.map((s) => s.tx)));
    // A lamp at a street's corner has room: nothing wide stands on the next tile, where it would hide the post.
    const squeezed = world.decor.filter((d) => d.h <= 2 && d.w === 1 && world.grid[d.ty + d.h - 1][d.tx - 1] === "L" && world.grid[d.ty + d.h - 1][d.tx - 2] === "B" && !/^(crate|postbox|topiary|planter)/.test(d.kind));
    expect(squeezed.map((d) => `${d.kind} at ${d.tx},${d.ty}`)).toEqual([]);
  });

  it("gives every building at least three places to stand outside, a newsstand one for whoever greets you, all open ground, none on a doorstep or shared", () => {
    const seen = new Set<number>();
    const clear = new Set([...world.buildings.map((b) => tileKey(b.door.tx, b.door.ty)), ...world.districts.map((d) => tileKey(d.spawn.tx, d.spawn.ty))]);
    const open = reachable(world, world.districts[0].spawn);
    for (const b of world.buildings) {
      expect(b.spots.length, b.key).toBeGreaterThanOrEqual(b.kind === "newsstand" ? 1 : 3);
      for (const s of b.spots) {
        expect(WALKABLE, `${b.key} spot`).toContain(world.grid[s.ty][s.tx]);
        expect(clear.has(tileKey(s.tx, s.ty)), `${b.key} spot on a doorstep or where people arrive`).toBe(false);
        expect(seen.has(tileKey(s.tx, s.ty)), `${b.key} shares a spot`).toBe(false);
        expect(open.has(tileKey(s.tx, s.ty)), `${b.key} has a spot nobody can walk to`).toBe(true);
        seen.add(tileKey(s.tx, s.ty));
      }
    }
  });

  it("stands no two people a tile apart, corners included, nor one right behind another two rows back: not at a door, in the house's yard or between two neighbours", () => {
    // A figure is wider than its tile: a tile apart, two people stand in each other, and two rows behind somebody the name
    // under your feet lands on their face. Every place that can be taken while another is: the house's yard and its lane,
    // two doors' places side by side, a newsstand's against its neighbours'. A newsstand's own two are for one person, who
    // greets you at whichever is free; and nobody stands within a tile of where you arrive.
    const places = world.buildings.flatMap((b) => [...b.spots, ...b.inside].map((s) => ({ ...s, who: b.key, one: b.kind === "newsstand" })));
    const close: string[] = [];
    places.forEach((p, i) =>
      places.slice(i + 1).forEach((q) => {
        const [dx, dy] = [Math.abs(p.tx - q.tx), Math.abs(p.ty - q.ty)];
        if (!(p.one && p.who === q.who) && ((dx <= 1 && dy <= 1) || (dx === 0 && dy === 2))) close.push(`${p.who} ${p.tx},${p.ty} and ${q.who} ${q.tx},${q.ty}`);
      }),
    );
    expect(close).toEqual([]);
    for (const { spawn } of world.districts) expect(places.filter((p) => Math.abs(p.tx - spawn.tx) <= 1 && Math.abs(p.ty - spawn.ty) <= 1).map((p) => p.who)).toEqual([]);
  });

  it("hides nobody behind a tree: none stands right below a place to stand or where you arrive", () => {
    const hidden: string[] = [];
    for (const s of world.buildings.flatMap((b) => b.spots))
      for (const dy of [1, 2]) for (const dx of [-1, 0, 1]) if (world.grid[s.ty + dy]?.[s.tx + dx] === "t") hidden.push(`${s.tx},${s.ty}`);
    // Where you arrive, too; but the wood along the map's own edge stays, beside you (tests/town-things.test.ts measures
    // on the pictures that it hides nothing of you).
    for (const { spawn: s } of world.districts)
      for (const dy of [1, 2]) for (const dx of [-1, 0, 1]) if (s.tx + dx > 0 && s.tx + dx < WORLD_COLS - 1 && world.grid[s.ty + dy]?.[s.tx + dx] === "t") hidden.push(`${s.tx},${s.ty}`);
    expect(hidden).toEqual([]);
    // You arrive in front of the newsstand, a row or two out: below its door, or a tile along from there. In the Heights
    // further along its lane, toward the House's gate (the test below).
    for (const d of world.districts) {
      const stand = world.buildings.find((b) => b.slug === d.slug && b.id === NEWSSTAND_SPOT)!;
      expect([1, 2], d.slug).toContain(d.spawn.ty - stand.door.ty);
      if (d.slug === "the-heights") expect(d.spawn.tx - stand.door.tx, d.slug).toBeGreaterThan(1);
      else expect([0, 1], d.slug).toContain(d.spawn.tx - stand.door.tx);
    }
    for (const d of world.districts) expect("L".includes(world.grid[d.spawn.ty + 2][d.spawn.tx]), `${d.slug}: a lamp post in front of you`).toBe(false);
  });

  it("arrives where each street is about: in the Front's square by the fountain, under the House's fence in sight of its gate, by the bandstand on the swan-boat lane", () => {
    const at = (slug: string) => world.districts.find((d) => d.slug === slug)!.spawn;
    const thing = (kind: string) => world.decor.find((d) => d.kind === kind)!;
    const building = (key: string) => world.buildings.find((b) => b.key === key)!;
    // The Front: in the square, a few tiles off the fountain's north-west corner and below the rooftop bar.
    const [front, fountain, bar] = [at("the-front"), thing("fountain"), building("rooftop_bar")];
    expect(front.tx, "west of the fountain").toBeLessThan(fountain.tx);
    expect(Math.hypot(front.tx - fountain.tx, front.ty - fountain.ty), "by its north-west corner").toBeLessThanOrEqual(3.2);
    expect(front.ty, "below the bar's lane").toBeGreaterThan(bar.door.ty + 2);
    expect(front.tx >= bar.tx && front.tx <= bar.tx + bar.w).toBe(true);
    // The Heights: on the lane under the House's fence, between the newsstand in the corner west of it and the gate. An
    // upright phone (390 by 844) shows 10.4 tiles across, centred on you (lib/town-walk.ts, viewScale and cameraFor): its
    // first frame has most of the newsstand and of the gate, the House above it, and whoever greets you a tile clear of
    // its sides, at the newsstand's place or the House's first on the lane, so the camera has no need to lean to them.
    const [heights, house] = [at("the-heights"), world.buildings.find((b) => b.id === HOUSE_SPOT)!];
    const stand = world.buildings.find((b) => b.slug === "the-heights" && b.id === NEWSSTAND_SPOT)!;
    expect(heights.ty - house.door.ty, "on the lane under the fence").toBeGreaterThanOrEqual(0);
    expect(heights.ty - house.door.ty, "on the lane under the fence").toBeLessThanOrEqual(2);
    const gate = [...world.grid[house.door.ty - 1]].flatMap((c, tx) => (c === "G" ? [tx] : []));
    expect(heights.tx, "west of the gate").toBeLessThan(gate[0]);
    expect(heights.tx, "east of the newsstand").toBeGreaterThanOrEqual(stand.tx + stand.w);
    const across = 390 / viewScale(390, 844, 3) / TILE;
    const [x0, x1] = [heights.tx + 0.5 - across / 2, heights.tx + 0.5 + across / 2];
    const shown = (a: number, b: number) => (Math.min(b, x1) - Math.max(a, x0)) / (b - a);
    expect(shown(stand.tx, stand.tx + stand.w), "the newsstand in the first frame").toBeGreaterThanOrEqual(0.8);
    expect(shown(gate[0], gate[gate.length - 1] + 1), "the gate in the first frame").toBeGreaterThanOrEqual(0.8);
    for (const s of [stand.spots[0], house.spots[0]]) expect(s.tx + 0.5 >= x0 + 1 && s.tx + 0.5 <= x1 - 1, `whoever greets you at ${s.tx},${s.ty}`).toBe(true);
    // Gardenside: on the lane in front of the swan boats, at the foot of the bandstand's path.
    const [garden, band, swans] = [at("gardenside"), thing("bandstand"), building("swan_pedalo")];
    expect(garden.ty - swans.door.ty, "on the swan-boat lane").toBeGreaterThanOrEqual(0);
    expect(garden.ty - swans.door.ty, "on the swan-boat lane").toBeLessThanOrEqual(2);
    expect(garden.tx, "by the bandstand").toBeGreaterThanOrEqual(band.tx);
    expect(garden.tx, "by the bandstand").toBeLessThanOrEqual(band.tx + band.w + 1);
  });

  it("keeps the house's yard behind a fence with a shut gate: the cast inside can be seen and talked to, not reached", () => {
    const house = world.buildings.find((b) => b.id === HOUSE_SPOT)!;
    expect(house.inside.length).toBeGreaterThanOrEqual(6);
    // In a loose group, not a line-up: the first four who go in are not all on one row.
    expect(new Set(house.inside.slice(0, 4).map((s) => s.ty)).size).toBeGreaterThan(1);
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

  it("sends gulls over the town by day, fewer as it gets late, and none at night, in fog or a storm, indoors, or for someone who asked for less motion", () => {
    expect((["morning", "afternoon", "evening", "late"] as const).map((phase) => sceneBirds(phase, "clear", false, false))).toEqual([4, 3, 2, 0]);
    // They ride the wind; one braves the rain; none flies in fog or a storm.
    expect(sceneBirds("morning", "wind", false, false)).toBe(4);
    expect(sceneBirds("morning", "rain", false, false)).toBe(1);
    expect(sceneBirds("late", "rain", false, false)).toBe(0);
    expect([sceneBirds("morning", "fog", false, false), sceneBirds("afternoon", "storm", false, false)]).toEqual([0, 0]);

    // Nothing flies in a room, and a gull is nothing but its moving: none for a visitor who asked for less motion.
    for (const phase of ["morning", "afternoon", "evening", "late"] as const) {
      for (const weather of ["clear", "rain", "fog", "wind", "storm"] as const) {
        expect(sceneBirds(phase, weather, false, true)).toBe(0);
        expect(sceneBirds(phase, weather, true, false)).toBe(0);
      }
    }
  });

  it("knows what rides the water: the boats at their moorings and the swans on the lake, and nothing on land", () => {
    // Every one of them stands on the map's water: the sea or the lake.
    const world = buildWorld();
    const riding = world.decor.filter((d) => afloat(d.kind));
    expect(riding.length).toBeGreaterThan(0);

    for (const d of riding) expect("~l", `${d.kind} at ${d.tx},${d.ty}`).toContain(world.grid[d.ty + d.h - 1][d.tx]);
    expect(riding.map((d) => d.kind).sort()).toEqual(["boat.0", "boat.1", "boat.2", "swanboat", "swanboat.1"]);
    expect(["b.dive_bar", "bench", "boathouse", "boat", "lamp"].filter(afloat)).toEqual(["boat"]);
  });
});
