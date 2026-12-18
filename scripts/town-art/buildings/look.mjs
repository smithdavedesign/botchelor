#!/usr/bin/env node
/**
 * node scripts/town-art/buildings/look.mjs <out dir> <key ...|all> [x y w h]
 *
 * Buildings on their own, big: by day, late at night, and as a plain black shape, which is how a stranger has to know it.
 * Under each: what is wrong with it, in words. With four numbers, only that part of the picture, at 12 times its size.
 * Quicker than closeup.mjs, which puts a building in its street; use that one too. Nothing in the game loads this file.
 *
 *   node scripts/town-art/buildings/look.mjs /tmp/mine jazz_bar
 *   node scripts/town-art/buildings/look.mjs /tmp/mine jazz_bar 10 0 60 50
 */
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HOURS, lay } from "../compose.mjs";
import { P, edge, strays } from "../palette.mjs";
import { Pix, rgba } from "../pix.mjs";
import { doorways } from "./kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const light = (c) => {
  const [r, g, b] = rgba(c);
  return r * 0.3 + g * 0.59 + b * 0.11;
};
const percent = (n, all) => `${Math.round((n / all) * 100)}%`;

/** A building as the game shows it late at night: the day picture in the night's tint, its lights on top. */
const atNight = (a) => {
  const out = new Pix(a.pix.w, a.pix.h);
  lay(out, a.pix, 0, 0, HOURS.late.tint);
  if (a.lights) lay(out, a.lights, 0, 0);
  return out;
};

/** A thing that runs out of the picture: a pixel on its edge that is not the outline of something inside it. */
function cutOff(pix, row, col) {
  const here = [];
  for (let k = 0; k < (row === null ? pix.h : pix.w); k++) {
    const [x, y] = row === null ? [col, k] : [k, row];
    if (!pix.opaque(x, y)) continue;
    const c = pix.get(x, y);
    const near = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([i, j]) => pix.inside(x + i, y + j) && pix.opaque(x + i, y + j) && edge(pix.get(x + i, y + j)));
    if (!near.includes(c) && light(c) > 62) here.push(k);
  }
  return here;
}

/** What is wrong with a building, in words: { bad: [...], note: [...], and its numbers }. `again` is the same one drawn twice. */
export function faults(a, again) {
  const { pix, sign, lights } = a;
  const [bad, note] = [[], []];
  const venue = pix.w >= 80;
  const foot = pix.h - 2;
  const differs = (p, q) => p.data.some((v, i) => v !== q.data[i]);
  if (pix.w % 16) bad.push(`it is ${pix.w} wide, not whole tiles`);
  if (differs(pix, again.pix) || (lights && differs(lights, again.lights))) bad.push("it comes out different the second time");
  const off = strays(pix);
  if (off.length) bad.push(`${off.length} day colours are not in the palette: ${off.slice(0, 4).map(String).join(", ")}`);
  if (!lights) bad.push("it has no lights");
  else if (lights.w !== pix.w || lights.h !== pix.h) bad.push("its lights are another size than its day picture");
  if (!Array.from({ length: pix.w }, (_, i) => pix.opaque(i, pix.h - 1)).some(Boolean)) bad.push("nothing stands on the bottom row");

  for (const [name, row, col] of [["top", 0, null], ["left", null, 0], ["right", null, pix.w - 1]]) {
    const cut = cutOff(pix, row, col);
    if (cut.length > 2) bad.push(`something is cut off by the ${name} edge (${row === null ? "rows" : "columns"} ${cut[0]} to ${cut.at(-1)}): leave one pixel for its outline`);
  }

  // how dark by day, how bright at night: all of it but the board, which is as it has to be
  const night = atNight(a);
  const onBoard = (x, y) => sign && x >= sign.x && y >= sign.y && x < sign.x + sign.w && y < sign.y + sign.h;
  let [all, sum, dark, bright] = [0, 0, 0, 0];
  for (let y = 0; y < pix.h; y++)
    for (let x = 0; x < pix.w; x++) {
      if (!pix.opaque(x, y) || onBoard(x, y)) continue;
      const l = light(pix.get(x, y));
      all++;
      sum += l;
      if (l < 60) dark++;
      if (light(night.get(x, y)) > 110) bright++;
    }
  if (dark / all > 0.2) bad.push(`${percent(dark, all)} of it is nearly black by day: 20% at most, outlines and all, and 15% is better`);
  if (bright / all > 0.48) bad.push(`${percent(bright, all)} of it shines at night: leave half of it dark`);
  if (bright / all < 0.03) bad.push("hardly anything is lit at night");

  const doors = doorways(pix);
  if (venue) {
    if (!doors.length) note.push("it has no door() on it: its way in has to be 16 by 34 at least all the same, on the middle tile");
    else if (!doors.some((d) => Math.abs(d.x + d.w / 2 - pix.w / 2) <= 3)) bad.push("none of its doors is on the middle tile, where the game lets people in");
    for (const d of doors) if (d.w < 16 || d.h < 34) bad.push(`a doorway is ${d.w} by ${d.h}: 16 by 34 at least`);
  }

  if (!sign) bad.push("it has no board for its name");
  else {
    const least = pix.w >= 112 ? 92 : venue ? 72 : 28;
    if (sign.w < least) bad.push(`the board is ${sign.w} wide: ${least} at least, or long names shrink`);
    if (sign.h < 11 || sign.h > 13) bad.push(`the board is ${sign.h} tall: 11 to 13`);
    if (Math.abs(sign.x + sign.w / 2 - pix.w / 2) > 2) bad.push("the board is not over the middle, where the door is");
    if (venue && (sign.y < foot - 62 || sign.y + sign.h - 1 > foot - 41)) bad.push(`the board's face is on rows ${sign.y} to ${sign.y + sign.h - 1}: between ${foot - 62} and ${foot - 41}, or the screen's edge or a speech bubble hides it`);
    const face = new Map();
    for (let y = sign.y; y < sign.y + sign.h; y++)
      for (let x = sign.x; x < sign.x + sign.w; x++) face.set(pix.get(x, y), (face.get(pix.get(x, y)) ?? 0) + 1);
    const [main, count] = [...face].sort((p, q) => q[1] - p[1])[0];
    if (count < sign.w * sign.h) bad.push(`${sign.w * sign.h - count} pixels of something lie on the board's face, where the name goes`);
    if (!sign.ink) bad.push("the board names no ink");
    else if (Math.abs(light(main) - light(sign.ink)) < 70) bad.push("the board's ink hardly shows on it");
  }
  return { bad, note, mean: Math.round(sum / all), dark: percent(dark, all), bright: percent(bright, all), doors };
}

/** The file that draws a building: its own (<key>.mjs), one it shares, or the drafts. */
async function everyBuilding() {
  const found = new Map();
  const files = readdirSync(HERE).filter((f) => f.endsWith(".mjs") && !["kit.mjs", "look.mjs", "examples.mjs"].includes(f)).sort();
  for (const f of [...files, "examples.mjs"])
    try {
      for (const [key, draw] of Object.entries((await import(`./${f}`)).BUILDINGS ?? {})) if (!found.has(key)) found.set(key, { draw, file: f });
    } catch (err) {
      console.error(`  ! ${f} does not load: ${String(err?.message ?? err).split("\n")[0]}`);
    }
  return found;
}

async function main() {
  const [dir, ...rest] = process.argv.slice(2);
  const at = rest.findIndex((s) => /^\d+$/.test(s));
  const keys = at < 0 ? rest : rest.slice(0, at);
  const crop = at < 0 ? null : rest.slice(at, at + 4).map(Number);
  const known = await everyBuilding();
  if (!dir || !keys.length || (crop && crop.length < 4)) {
    console.error(`Usage: node scripts/town-art/buildings/look.mjs <out dir> <key ...|all> [x y w h]\n  ${[...known.keys()].join(" ")}`);
    process.exit(1);
  }
  mkdirSync(dir, { recursive: true });
  for (const key of keys.includes("all") ? [...known.keys()] : keys) {
    const one = known.get(key);
    if (!one) {
      console.error(`  ! there is no building called ${key}. There are ${[...known.keys()].join(", ")}.`);
      process.exitCode = 1;
      continue;
    }
    const a = one.draw();
    const { pix } = a;
    const [w, h] = [pix.w + 8, pix.h + 10];
    const street = new Pix(w, h, P.g3).rect(0, h - 8, w, 8, P.road1);
    const views = [null, HOURS.late.tint].map((tint) => {
      const view = new Pix(w, h);
      lay(view, street, 0, 0, tint);
      lay(view, pix, 4, 2, tint);
      if (tint && a.lights) lay(view, a.lights, 4, 2);
      return view;
    });
    const shape = new Pix(w, h, P.cream);
    for (let y = 0; y < pix.h; y++) for (let x = 0; x < pix.w; x++) if (pix.opaque(x, y)) shape.set(x + 4, y + 2, P.ink);
    const three = [...views, shape].map((p) => (crop ? p.crop(crop[0] + 4, crop[1] + 2, crop[2], crop[3]) : p));
    const sheet = new Pix(three[0].w * 3 + 4, three[0].h, P.plum1);
    three.forEach((p, i) => sheet.blit(p, i * (p.w + 2), 0));
    const file = join(dir, `${key}.png`);
    sheet.scale(crop ? 12 : pix.w > 100 ? 5 : pix.w > 60 ? 6 : 10).save(file);
    const f = faults(a, one.draw());
    console.log(`  ${key} (${one.file}): ${pix.w}x${pix.h}, rises ${a.anchor[1]}, brightness ${f.mean}, ${f.dark} nearly black by day, ${f.bright} bright at night\n     ${file}`);
    for (const line of f.bad) console.log(`     WRONG: ${line}`);
    for (const line of f.note) console.log(`     note: ${line}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
