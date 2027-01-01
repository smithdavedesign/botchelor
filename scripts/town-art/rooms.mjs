/**
 * A room you walk into (lib/town-rooms.ts), as the game draws it, without baking anything: its own ground, everything
 * that stands on its floor, and somebody on each of its spots, by day and late at night.
 *
 *   node scripts/town-art/rooms.mjs <out dir> [room...]        for example: /tmp/town villa
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { drawRoomGround } from "./art.mjs";
import { HOURS, TILE, compose } from "./compose.mjs";
import { loadArt, loadPeople } from "./load.mjs";
import { ROOM_IDS, buildRoom } from "../../lib/town-rooms.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Somebody on each spot, the cast and the locals first, and you on the mat. */
async function crowd(room) {
  const p = await loadPeople();
  const named = [...Object.values(p.cast), ...Object.values(p.locals)];

  const out = room.spots.map((s, n) => {
    const side = n % 4 === 3;

    return { sheet: p.sheet(named[n * 3] ?? p.seed(`seed-${n}`, (n * 47) % 360)), w: p.W, h: p.H, x: s.tx * TILE + 8, y: s.ty * TILE + 12, row: side ? 2 : 0, frame: side ? 2 : 0, flip: n % 8 === 7 };
  });

  out.push({ sheet: p.sheet(p.visitors[0]?.look ?? p.seed("you")), w: p.W, h: p.H, x: room.mat.tx * TILE + 8, y: room.mat.ty * TILE + 12, row: 0, frame: 0, flip: false, marks: ["ui.you.0"] });

  return out;
}

async function main() {
  const [dir, ...only] = process.argv.slice(2);

  if (!dir || dir.startsWith("-")) {
    console.error("Usage: node scripts/town-art/rooms.mjs <out dir> [room...]   (for example: /tmp/town villa)");
    process.exit(1);
  }

  const world = JSON.parse(readFileSync(join(HERE, "world.sample.json"), "utf8"));
  const { sprites } = await loadArt(world);

  for (const id of ROOM_IDS) {
    if (only.length && !only.includes(id)) continue;
    const room = buildRoom(id);
    const ground = drawRoomGround(room);
    const standing = room.decor.filter((d) => d.kind !== "doorway").map((d) => ({ name: d.kind, x: d.tx * TILE, y: d.ty * TILE, w: d.w * TILE, h: d.h * TILE }));
    const people = await crowd(room);
    const missing = new Set();
    const { tx, ty, cols, rows } = room.inner;

    for (const [name, hour] of [["day", HOURS.afternoon], ["night", HOURS.late]]) {
      const all = compose({ ground, sprites, standing, people, hour, missing });
      const file = join(dir, `room-${id}.${name}.png`);
      all.crop((tx - 1) * TILE, (ty - 1) * TILE, (cols + 2) * TILE, (rows + 2) * TILE).scale(4).save(file);
      console.log(`  ${file}`);
    }

    if (missing.size) console.log(`  still to draw: ${[...missing].sort().join(", ")}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
