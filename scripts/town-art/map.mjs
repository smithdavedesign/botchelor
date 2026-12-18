#!/usr/bin/env node
/**
 * node scripts/town-art/map.mjs <out dir> [neighbourhood...]
 *
 * The whole town as the game puts it together (compose.mjs), in a few seconds with plain node, with people standing
 * where the game would stand them. One building on a checker says little about a street; this is where a building too
 * loud for its neighbours, a seam in the ground or a tree over a sign shows. Writes into <out dir>:
 *
 *   town.day.png, town.night.png                       the whole map at its real size
 *   <neighbourhood>.day.png, <neighbourhood>.night.png each neighbourhood, three times its size (or only those named)
 *   view.phone.png, view.wide.png                      what a phone (390x844) and a wide screen (1440x900) really show
 *
 *   node scripts/town-art/map.mjs /tmp/town neon-mile the-front
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HOURS, TILE, compose } from "./compose.mjs";
import { loadArt, loadPeople } from "./load.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * What stands where, back to front, in art pixels: the game's own list (lib/town-things.ts), which the bake keeps in the
 * sample map. That map has the villa on it and the lawn that is there when the villa isn't: what grows on the lawn is
 * left out, as it is in the game while the villa stands.
 */
export function standingOn(world) {
  const plots = world.buildings.filter((b) => b.kind === "villa");
  const onPlot = (t) => t.w === 1 && t.h === 1 && plots.some((b) => t.tx >= b.tx && t.tx < b.tx + b.w && t.ty >= b.ty && t.ty < b.ty + b.h);
  return world.things.filter((t) => !onPlot(t)).map(({ name, tx, ty, w, h }) => ({ name, x: tx * TILE, y: ty * TILE, w: w * TILE, h: h * TILE }));
}

/** Two or three people at each door: the cast and the locals first, then people of nobody's in particular. */
export async function crowd(world) {
  const p = await loadPeople();
  const named = [...Object.entries(p.cast), ...Object.entries(p.locals)];
  const out = [];
  let n = 0;
  for (const b of world.buildings)
    for (const spot of b.spots.slice(0, 1 + (n % 3))) {
      const look = named[n]?.[1] ?? p.seed(`seed-${n}`, (n * 47) % 360);
      const side = n % 5 === 3;
      out.push({ sheet: p.sheet(look), w: p.W, h: p.H, x: spot.tx * TILE + 8, y: spot.ty * TILE + 12, row: side ? 2 : 0, frame: side ? 2 + (n % 4) : 0, flip: n % 10 === 8 });
      n++;
    }
  const d = world.districts.find((one) => one.slug === "neon-mile") ?? world.districts[0];
  out.push({ sheet: p.sheet(p.visitors[0]?.look ?? p.seed("you")), w: p.W, h: p.H, x: (d.spawn.tx + 3) * TILE + 8, y: d.spawn.ty * TILE + 14, row: 0, frame: 0, flip: false, marks: ["ui.you.0"], you: true });
  return out;
}

async function main() {
  const [dir, ...only] = process.argv.slice(2);
  if (!dir || dir.startsWith("-")) {
    console.error("Usage: node scripts/town-art/map.mjs <out dir> [neighbourhood...]   (for example: /tmp/town neon-mile the-front)");
    process.exit(1);
  }
  const world = JSON.parse(readFileSync(join(HERE, "world.sample.json"), "utf8"));
  const signs = join(HERE, "signs.json");
  const names = existsSync(signs) ? JSON.parse(readFileSync(signs, "utf8")) : {};
  const { sprites, drawn, ground } = await loadArt(world);
  const people = await crowd(world);
  const standing = standingOn(world);
  const missing = new Set();
  const painted = ground(world);
  const day = compose({ ground: painted, sprites, standing, people, names, missing });
  const night = compose({ ground: painted, sprites, standing, people, names, missing, hour: HOURS.late });

  const save = (pix, file) => {
    pix.save(join(dir, file));
    console.log(`  ${join(dir, file)}  ${pix.w}x${pix.h}`);
  };
  save(day, "town.day.png");
  save(night, "town.night.png");
  for (const d of world.districts) {
    if (only.length && !only.includes(d.slug)) continue;
    const x = Math.max(0, d.x0 - 1) * TILE;
    const y = Math.max(0, d.y0 - 2) * TILE;
    const w = Math.min(day.w - x, (d.x1 - d.x0 + 3) * TILE);
    const h = Math.min(day.h - y, (d.y1 - d.y0 + 5) * TILE);
    save(day.crop(x, y, w, h).scale(3), `${d.slug}.day.png`);
    save(night.crop(x, y, w, h).scale(3), `${d.slug}.night.png`);
  }
  // What a screen shows at the game's own zoom (lib/town-walk.ts viewScale): 4 CSS pixels to one art pixel on a
  // 1440x900 window, 7 of a phone's own pixels at three to one.
  const you = people.find((p) => p.you);
  const view = (w, h, scale, file) => {
    const x = Math.max(0, Math.min(day.w - w, you.x - (w >> 1)));
    const y = Math.max(0, Math.min(day.h - h, you.y - (h >> 1)));
    save(day.crop(x, y, w, h).scale(scale), file);
  };
  view(167, 361, 3, "view.phone.png");
  view(360, 225, 4, "view.wide.png");
  const todo = [...new Set([...missing, ...world.things.map((t) => t.name).filter((n) => !drawn.has(n))])].sort();
  if (todo.length) console.log(`  still to draw (${todo.length}): ${todo.join(", ")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
