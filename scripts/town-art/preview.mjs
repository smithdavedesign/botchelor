#!/usr/bin/env node
/**
 * node scripts/town-art/preview.mjs <out dir> [name prefix...]
 *
 * Look at the town's art in a second, with plain node and no bake (docs/town-art.md). Draws the sprites whose names
 * start with one of the prefixes (all of them when none is given) from scripts/town-art/art.mjs, each enlarged six
 * times, and writes into <out dir>:
 *
 *   <name>.png          the picture on a checker of half-tile squares that starts at its anchor, with a cross on the
 *                       anchor: the corner of the footprint for something on tiles, the marked point for a mark
 *   <name>.lights.png   for a sprite with lights: how it looks at night (the picture dimmed, its lights on top)
 *   ground.png          for the prefix "ground" (or no prefix): the whole ground at its real size, over the water
 *
 *   node scripts/town-art/preview.mjs /tmp/town b.retro tree ui.
 *
 * The world it draws for is scripts/town-art/world.sample.json, a snapshot of the real map that `npm run town:art`
 * keeps up to date (plain node cannot build the map itself: lib/town-world.ts is TypeScript with imports of its own).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { drawGround, drawSprites } from "./art.mjs";
import { TILE, checkSprite } from "./bake.mjs";
import { Pix } from "./pix.mjs";

const SAMPLE = join(dirname(fileURLToPath(import.meta.url)), "world.sample.json");
const SCALE = 6;
/** Half a tile, in art pixels: the checker's squares, and the margin round each picture. */
const CELL = TILE / 2;
const DAY = ["#e9e4ee", "#d3ccdb"];
const NIGHT = ["#2c2438", "#231c2e"];
/**
 * What every colour is multiplied by late on a clear night: the game's own light, lib/town-scene-plan.ts
 * worldLight("late", "clear"), as red, green and blue. Copied, because plain node cannot import that file;
 * tests/town-art.test.ts checks the two agree.
 */
const LATE = [105, 107, 181];

/** A picture on a checker that starts at its anchor, enlarged, with a cross where the anchor is. */
function onChecker(pix, [ax, ay], [one, two]) {
  const out = new Pix(pix.w + CELL * 2, pix.h + CELL * 2);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.set(x, y, (Math.floor((x - CELL - ax) / CELL) + Math.floor((y - CELL - ay) / CELL)) % 2 === 0 ? one : two);
  const big = out.blit(pix, CELL, CELL).scale(SCALE);
  const x = (CELL + ax) * SCALE;
  const y = (CELL + ay) * SCALE;
  big.rect(x - 7, y - 2, 14, 4, "#2a1a2b").rect(x - 2, y - 7, 4, 14, "#2a1a2b");
  return big.rect(x - 6, y - 1, 12, 2, "#ff4fd8").rect(x - 1, y - 6, 2, 12, "#ff4fd8");
}

/** A sprite as the game shows it late at night: every pixel dimmed to the hour's light, then its lights at full brightness. */
function atNight(pix, lights) {
  const out = pix.clone();
  for (let i = 0; i < out.data.length; i += 4) for (let c = 0; c < 3; c++) out.data[i + c] = (out.data[i + c] * LATE[c]) / 255;
  return out.blit(lights);
}

function main() {
  const [dir, ...prefixes] = process.argv.slice(2);
  if (!dir || dir.startsWith("-")) {
    console.error("Usage: node scripts/town-art/preview.mjs <out dir> [name prefix...]   (for example: /tmp/town b.retro tree ui.)");
    process.exit(1);
  }
  if (!existsSync(SAMPLE)) {
    console.error(`${SAMPLE} is missing: run \`npm run town:art\` once to write it.`);
    process.exit(1);
  }
  const world = JSON.parse(readFileSync(SAMPLE, "utf8"));
  const wanted = (name) => !prefixes.length || prefixes.some((prefix) => name.startsWith(prefix));
  const sprites = drawSprites(world);
  let written = 0;
  let broken = 0;
  const save = (pix, file, note) => {
    pix.save(join(dir, file));
    written++;
    console.log(`  ${join(dir, file)}  ${note}`);
  };

  for (const sprite of sprites) {
    if (!wanted(String(sprite?.name))) continue;
    try {
      checkSprite(sprite);
    } catch (err) {
      // A sprite that breaks the contract is named and skipped, so one mistake does not hide the rest.
      console.error(`  ✗ ${err instanceof Error ? err.message : err}`);
      broken++;
      continue;
    }
    const note = `${sprite.pix.w}x${sprite.pix.h}, anchor ${sprite.anchor.join(",")}`;
    save(onChecker(sprite.pix, sprite.anchor, DAY), `${sprite.name}.png`, note);
    if (sprite.lights) save(onChecker(atNight(sprite.pix, sprite.lights), sprite.anchor, NIGHT), `${sprite.name}.lights.png`, "at night, its lights on");
  }

  if (wanted("ground")) {
    const ground = drawGround(world);
    // Over the water's first frame, as the game shows it: a hole in the land shows as sea.
    const water = sprites.find((sprite) => sprite.name === "water.0")?.pix;
    const out = new Pix(ground.w, ground.h);
    if (water) for (let y = 0; y < ground.h; y += water.h) for (let x = 0; x < ground.w; x += water.w) out.blit(water, x, y);
    save(out.blit(ground), "ground.png", `${ground.w}x${ground.h}, ${TILE} pixels a tile`);
  }

  if (!written && !broken) console.error(`No sprite's name starts with ${prefixes.map((p) => `"${p}"`).join(" or ")}.`);
  if (!written || broken) process.exit(1);
}

main();
