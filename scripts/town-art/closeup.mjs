#!/usr/bin/env node
/**
 * node scripts/town-art/closeup.mjs <out dir> <picture or neighbourhood> [...]
 *
 * Pictures where they really stand: each one cut out of the finished town by day and at night, with its neighbours,
 * the people at its door and the name on its sign, four times its size. Also checks each one against the contract
 * (docs/town-art.md) and prints a line about it, so a mistake is found here and not by a test. A few seconds.
 *
 *   node scripts/town-art/closeup.mjs /tmp/mine b.jazz_bar clocktower well      <name>@4x.png for each
 *   node scripts/town-art/closeup.mjs /tmp/mine old-town                        everything drawn that stands in Old Town
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HOURS, TILE, compose } from "./compose.mjs";
import { loadArt } from "./load.mjs";
import { crowd } from "./map.mjs";
import { strays } from "./palette.mjs";
import { Pix } from "./pix.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** How far above its ground a picture may rise, in pixels, where it isn't the usual 48. */
const RISE = { "b.the_house": 60, "b.night_beach": 32, "b.pier_at_night": 72, "b.newsstand": 32, clocktower: 72, crane: 88 };

/** What is wrong with a picture, in words. */
export function faults(s, thing) {
  const out = [];
  const [w, h] = [thing.w * TILE, thing.h * TILE];
  const building = s.name.startsWith("b.") || /^(home|shed)/.test(s.name);
  const rise = s.anchor[1];
  if (rise > (RISE[s.name] ?? (building ? 48 : 64))) out.push(`rises ${rise} px above its ground (${RISE[s.name] ?? (building ? 48 : 64)} at most)`);
  if (building && (s.pix.w !== w || s.anchor[0] !== 0)) out.push(`is ${s.pix.w} px wide on ${w} px of ground`);
  if (!building && (s.anchor[0] > 12 || s.pix.w - s.anchor[0] - w > 12)) out.push(`hangs ${Math.max(s.anchor[0], s.pix.w - s.anchor[0] - w)} px over its side (12 at most)`);
  if (s.pix.h - rise !== h) out.push(`ends ${s.pix.h - rise - h} px below its ground`);
  if (s.lights && (s.lights.w !== s.pix.w || s.lights.h !== s.pix.h)) out.push("its lights are another size");
  if (building && !s.lights) out.push("has no lights");
  let see = 0;
  for (let i = 3; i < s.pix.data.length; i += 4) if (s.pix.data[i] !== 0 && s.pix.data[i] !== 255) see++;
  if (see) out.push(`${see} see-through pixels by day`);
  const off = strays(s.pix);
  if (off.length) out.push(`${off.length} colours off the palette: ${off.slice(0, 6).map(String).join(" ")}`);
  if (s.name.startsWith("b.")) {
    const b = s.sign;
    const need = s.name === "b.newsstand" ? 28 : thing.w <= 5 ? 72 : 92;
    if (!b) out.push("has no sign board");
    else {
      if (b.w < need || b.h < 11) out.push(`its sign board is ${b.w}x${b.h} (${need}x11 at least)`);
      const faces = new Set();
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) faces.add(s.pix.data.slice((y * s.pix.w + x) * 4, (y * s.pix.w + x) * 4 + 4).join());
      if (faces.size > 2) out.push(`its sign board isn't blank (${faces.size} colours on it)`);
      if (!b.ink) out.push("its sign board names no ink");
    }
  }
  return out;
}

async function main() {
  const [dir, ...wanted] = process.argv.slice(2);
  if (!dir || !wanted.length) {
    console.error("Usage: node scripts/town-art/closeup.mjs <out dir> <picture or neighbourhood> [...]   (for example: /tmp/mine b.jazz_bar old-town)");
    process.exit(1);
  }
  mkdirSync(dir, { recursive: true });
  const world = JSON.parse(readFileSync(join(HERE, "world.sample.json"), "utf8"));
  const signs = join(HERE, "signs.json");
  const names = existsSync(signs) ? JSON.parse(readFileSync(signs, "utf8")) : {};
  const { sprites, drawn, ground } = await loadArt(world);
  const people = await crowd(world);
  const standing = world.things.map(({ name, tx, ty, w, h }) => ({ name, x: tx * TILE, y: ty * TILE, w: w * TILE, h: h * TILE }));
  const painted = ground(world);
  const shot = (hour, list = standing) => compose({ ground: painted, sprites, standing: list, people, names, hour });
  const day = shot(HOURS.afternoon);
  const night = shot(HOURS.late);

  const seen = new Set();
  const pick = [];
  for (const want of wanted) {
    const d = world.districts.find((one) => one.slug === want);
    let here = world.things.filter((t) => (d ? drawn.has(t.name) && t.tx >= d.x0 && t.tx <= d.x1 && t.ty >= d.y0 && t.ty <= d.y1 && !/^(tree|pine|palm|lamp|fence|rail|gate)/.test(t.name) : t.name === want || t.name === `b.${want}`));
    // A second frame (fountain.1) stands where its first one does.
    if (!here.length && drawn.has(want)) here = world.things.filter((t) => t.name === want.replace(/\.\d$/, ".0")).map((t) => ({ ...t, name: want, as: t.name }));
    if (!here.length) console.log(`  ! nothing called ${want} stands in the town`);
    for (const t of here) if (!seen.has(t.name)) {
      seen.add(t.name);
      pick.push(t);
    }
  }
  let bad = 0;
  for (const t of pick) {
    const s = sprites.get(t.name);
    if (!s || !drawn.has(t.name)) {
      console.log(`  ! ${t.name} is not drawn yet`);
      continue;
    }
    const wrong = faults(s, t);
    bad += wrong.length;
    console.log(`  ${t.name}: ${s.pix.w}x${s.pix.h}, rises ${s.anchor[1]}${s.sign ? `, sign ${s.sign.w}x${s.sign.h}` : ""}${s.lights ? ", lit at night" : ""}${wrong.length ? `\n     WRONG: ${wrong.join("; ")}` : ""}`);
    const x = Math.max(0, t.tx * TILE - 28);
    const y = Math.max(0, t.ty * TILE - s.anchor[1] - 14);
    const w = Math.min(day.w - x, t.w * TILE + 56);
    const h = Math.min(day.h - y, t.h * TILE + s.anchor[1] + 46);
    const list = t.as ? standing.map((one) => (one.name === t.as ? { ...one, name: t.name } : one)) : null;
    const out = new Pix(w * 2 + 3, h, "#fffaf0");
    out.blit((list ? shot(HOURS.afternoon, list) : day).crop(x, y, w, h), 0, 0).blit((list ? shot(HOURS.late, list) : night).crop(x, y, w, h), w + 3, 0);
    const file = join(dir, `${t.name.replace(/^b\./, "")}@4x.png`);
    out.scale(4).save(file);
    console.log(`     ${file}`);
  }
  console.log(bad ? `  ${bad} things to put right` : "  every one keeps to the contract");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
